import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScreeningOrchestrator, type AIProvider } from '@recruit/ai';
import {
  ApplicationModel,
  AuditLogModel,
  CandidateModel,
  JobModel,
  OrganizationModel,
  ResumeDocumentModel,
  ScreeningRunModel,
  connectDatabase,
  disconnectDatabase,
} from '@recruit/db';
import { LocalStorageAdapter } from '@recruit/storage';
import { processAiScreeningJob } from '../workers/aiScreeningWorker.js';
import { processResumeParsingJob } from '../workers/resumeParsingWorker.js';

async function buildDocx(text: string): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
  );
  zip.file(
    'word/document.xml',
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`
  );
  return zip.generateAsync({ type: 'nodebuffer' });
}

describe('Phase 5 Worker: Resume Parsing + AI Screening Fallback & Failure Handling', () => {
  const storage = new LocalStorageAdapter(path.join(os.tmpdir(), `recruit-w5-${Date.now()}`));

  beforeAll(async () => {
    const uri =
      process.env.TEST_WORKER_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/recruit_ai_cloud_worker_test';
    await connectDatabase(uri);
  });

  beforeEach(async () => {
    await Promise.all([
      OrganizationModel.deleteMany({}),
      JobModel.deleteMany({}),
      CandidateModel.deleteMany({}),
      ApplicationModel.deleteMany({}),
      ResumeDocumentModel.deleteMany({}),
      ScreeningRunModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  async function seedApplicationFixture(resumeText: string) {
    const org = await OrganizationModel.create({
      name: 'Worker Test Org',
      slug: `worker-org-${Date.now()}`,
      ownerId: 'user_w5',
    });
    const job = await JobModel.create({
      organizationId: org._id,
      title: 'Full Stack Developer',
      slug: `fs-${Date.now()}`,
      department: 'Engineering',
      location: 'Remote',
      employmentType: 'FULL_TIME',
      description: 'Build React and Node.js systems with MongoDB.',
      requiredSkills: ['React', 'Node.js', 'MongoDB'],
      requiredExperience: '3+ years',
      screeningRubric: [
        { criterionId: 'react', name: 'React proficiency', description: 'React', weight: 50, required: true },
        { criterionId: 'node', name: 'Node.js proficiency', description: 'Node.js', weight: 50, required: true },
      ],
      status: 'PUBLISHED',
      rubricVersion: 1,
      createdBy: 'user_w5',
    });
    const candidate = await CandidateModel.create({
      organizationId: org._id,
      fullName: 'Sam Applicant',
      email: 'sam@example.com',
      consent: { granted: true, grantedAt: new Date(), policyVersion: '1.0' },
    });
    const app = await ApplicationModel.create({
      organizationId: org._id,
      jobId: job._id,
      candidateId: candidate._id,
      status: 'PROCESSING',
    });

    const storageKey = `orgs/${org._id.toString()}/resumes/sample-${Date.now()}.docx`;
    const buf = await buildDocx(resumeText);
    await storage.putObject(storageKey, buf);

    const resume = await ResumeDocumentModel.create({
      organizationId: org._id,
      candidateId: candidate._id,
      applicationId: app._id,
      originalFilename: 'sam_cv.docx',
      generatedStorageKey: storageKey,
      storageProvider: 'local',
      fileType: 'docx',
      fileSize: buf.length,
      fileHash: 'hash123',
      parsingStatus: 'PENDING',
      safetyCheckStatus: 'PASSED',
    });
    app.resumeDocumentId = resume._id;
    await app.save();

    const run = await ScreeningRunModel.create({
      organizationId: org._id,
      jobId: job._id,
      candidateId: candidate._id,
      applicationId: app._id,
      resumeDocumentId: resume._id,
      rubricVersion: 1,
      promptVersion: 'v1.0.0',
      idempotencyKey: `idem-${Date.now()}`,
      status: 'QUEUED',
    });

    return { org, job, candidate, app, resume, run };
  }

  it('parses DOCX, runs fallback OpenRouter when Gemini fails, computes deterministic score, and transitions app to SCREENED', async () => {
    const resumeText =
      'Built production React 18 dashboards for 4 years and engineered Node.js Express microservices with MongoDB.';
    const { org, app, resume, run } = await seedApplicationFixture(resumeText);

    const parseOut = await processResumeParsingJob(
      {
        organizationId: org._id.toString(),
        applicationId: app._id.toString(),
        resumeDocumentId: resume._id.toString(),
        triggeredBy: 'user_w5',
      },
      storage
    );
    expect(parseOut.status).toBe('EXTRACTED');

    const failingPrimary: AIProvider = {
      name: 'gemini',
      model: 'gemini-2.5-flash',
      isConfigured: () => true,
      screenResume: vi.fn().mockRejectedValue(new Error('Gemini timeout')),
      extractCandidateInformation: vi.fn(),
      healthCheck: vi.fn(),
    };
    const workingFallback: AIProvider = {
      name: 'openrouter',
      model: 'google/gemini-2.5-flash',
      isConfigured: () => true,
      screenResume: vi.fn().mockResolvedValue({
        metadata: { provider: 'openrouter', model: 'google/gemini-2.5-flash', latencyMs: 50 },
        payload: {
          criterionResults: [
            {
              criterionId: 'react',
              criterionName: 'React proficiency',
              rating: 4,
              evidenceStatus: 'DEMONSTRATED',
              evidenceExcerpt: 'Built production React 18 dashboards for 4 years',
              pageNumber: 1,
              explanation: '4 years of React 18.',
            },
            {
              criterionId: 'node',
              criterionName: 'Node.js proficiency',
              rating: 4,
              evidenceStatus: 'DEMONSTRATED',
              evidenceExcerpt: 'engineered Node.js Express microservices with MongoDB.',
              pageNumber: 1,
              explanation: 'Production Node.js microservices.',
            },
          ],
          skillAssessment: 'Strong React and Node.js.',
          experienceAssessment: '4+ years.',
          missingOrUnclearInfo: [],
          summary: 'High alignment with rubric.',
          limitations: [],
        },
      }),
      extractCandidateInformation: vi.fn(),
      healthCheck: vi.fn(),
    };

    const screenOut = await processAiScreeningJob(
      {
        organizationId: org._id.toString(),
        applicationId: app._id.toString(),
        screeningRunId: run._id.toString(),
        triggeredBy: 'user_w5',
      },
      (threshold) =>
        new ScreeningOrchestrator({
          primaryProvider: failingPrimary,
          fallbackProvider: workingFallback,
          timeoutMs: 3000,
          maxRetries: 0,
          evidenceCoverageThreshold: threshold,
        })
    );

    expect(screenOut.status).toBe('COMPLETED');
    const updatedRun = await ScreeningRunModel.findById(run._id).lean();
    expect(updatedRun?.provider).toBe('openrouter');
    expect(updatedRun?.overallScore).toBe(100);
    expect(updatedRun?.evidenceCoverage).toBe(100);

    const updatedApp = await ApplicationModel.findById(app._id).lean();
    // Never auto-shortlist/reject/hire; moves to SCREENED for human decision
    expect(updatedApp?.status).toBe('SCREENED');
  });

  it('marks ScreeningRun FAILED with safe error message when both providers fail', async () => {
    const resumeText =
      'Built production React 18 dashboards and Node.js Express microservices with MongoDB.';
    const { org, app, resume, run } = await seedApplicationFixture(resumeText);

    await processResumeParsingJob(
      {
        organizationId: org._id.toString(),
        applicationId: app._id.toString(),
        resumeDocumentId: resume._id.toString(),
        triggeredBy: 'user_w5',
      },
      storage
    );

    const downProvider = (name: string): AIProvider => ({
      name,
      model: 'test-model',
      isConfigured: () => true,
      screenResume: vi.fn().mockRejectedValue(new Error('Provider outage sk_secret_key')),
      extractCandidateInformation: vi.fn(),
      healthCheck: vi.fn(),
    });

    await expect(
      processAiScreeningJob(
        {
          organizationId: org._id.toString(),
          applicationId: app._id.toString(),
          screeningRunId: run._id.toString(),
          triggeredBy: 'user_w5',
        },
        (threshold) =>
          new ScreeningOrchestrator({
            primaryProvider: downProvider('gemini'),
            fallbackProvider: downProvider('openrouter'),
            timeoutMs: 3000,
            maxRetries: 0,
            evidenceCoverageThreshold: threshold,
          })
      )
    ).rejects.toThrow();

    const failedRun = await ScreeningRunModel.findById(run._id).lean();
    expect(failedRun?.status).toBe('FAILED');
    expect(failedRun?.errorMessage).not.toContain('sk_secret_key');
    const updatedApp = await ApplicationModel.findById(app._id).lean();
    expect(updatedApp?.status).toBe('REVIEW_NEEDED');
  });
});
