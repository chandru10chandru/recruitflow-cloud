import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScreeningOrchestrator, type AIProvider } from '@recruit/ai';
import {
  ApplicationModel,
  AuditLogModel,
  CandidateModel,
  JobModel,
  MembershipModel,
  OrganizationModel,
  ResumeDocumentModel,
  ScreeningRunModel,
  UserModel,
  connectDatabase,
  disconnectDatabase,
} from '@recruit/db';
import { LocalStorageAdapter } from '@recruit/storage';
import { createApp } from '../app.js';
import type { AuthVerifier } from '../middleware/auth.js';
import { createBullMqQueueService } from '../queues/queues.js';
import type { AuthenticatedUser } from '../types/express.d.js';

const USERS: Record<string, AuthenticatedUser> = {
  owner: { clerkUserId: 'u_e2e_owner', email: 'owner@e2e.com', name: 'E2E Owner', avatar: '' },
};

const testAuthVerifier: AuthVerifier = async (req) => {
  const token = req.headers['x-test-user'];
  return typeof token === 'string' ? (USERS[token] ?? null) : null;
};

async function createDocxResume(text: string): Promise<Buffer> {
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

describe('End-to-End Recruitment Pipeline (API + MongoDB + Redis + Storage + AI)', () => {
  const storage = new LocalStorageAdapter(path.join(os.tmpdir(), `recruit-e2e-${Date.now()}`));
  const queueService = createBullMqQueueService(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379');
  const app = createApp({
    authVerifier: testAuthVerifier,
    enableRateLimit: false,
    storage,
    queueService,
  });

  beforeAll(async () => {
    const uri = process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/recruit_ai_cloud_test';
    await connectDatabase(uri);
  });

  beforeEach(async () => {
    await Promise.all([
      UserModel.deleteMany({}),
      OrganizationModel.deleteMany({}),
      MembershipModel.deleteMany({}),
      JobModel.deleteMany({}),
      CandidateModel.deleteMany({}),
      ApplicationModel.deleteMany({}),
      ResumeDocumentModel.deleteMany({}),
      ScreeningRunModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await queueService.close();
    await disconnectDatabase();
  });

  it('completes onboarding -> job publish -> public application + resume -> screening -> human shortlist -> dashboard', async () => {
    // 0. Health & Readiness checks (MongoDB + Redis)
    const readyRes = await request(app).get('/api/v1/health/ready');
    expect(readyRes.status).toBe(200);
    expect(readyRes.body.data.checks).toEqual({ mongodb: 'up', redis: 'up' });

    // 1. Onboarding
    const orgRes = await request(app)
      .post('/api/v1/organizations')
      .set('x-test-user', 'owner')
      .send({ name: 'E2E Cloud Recruiting' });
    expect(orgRes.status).toBe(201);

    // 2. Create & publish job
    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('x-test-user', 'owner')
      .send({
        title: 'Senior React & Node Engineer',
        department: 'Product Engineering',
        location: 'Remote',
        employmentType: 'FULL_TIME',
        description: 'Architect full-stack TypeScript web platforms and APIs.',
        requiredSkills: ['React', 'Node.js', 'MongoDB'],
        requiredExperience: '4+ years',
        screeningRubric: [
          {
            criterionId: 'react',
            name: 'React Proficiency',
            description: 'React 18+ SPAs',
            weight: 50,
            required: true,
          },
          {
            criterionId: 'node',
            name: 'Node.js Proficiency',
            description: 'Express REST APIs',
            weight: 50,
            required: true,
          },
        ],
        status: 'PUBLISHED',
      });
    expect(jobRes.status).toBe(201);
    const jobSlug = jobRes.body.data.slug as string;

    // 3. Public candidate applies with DOCX resume & explicit consent
    const resumeText =
      'Senior Software Engineer with 5 years building React 18 applications and Node.js Express REST APIs backed by MongoDB.';
    const docx = await createDocxResume(resumeText);

    const applyRes = await request(app)
      .post(`/api/v1/public/jobs/${jobSlug}/applications`)
      .field('fullName', 'Maya Lin')
      .field('email', 'maya.lin@example.com')
      .field('consentGranted', 'true')
      .attach('resume', docx, 'maya_lin_resume.docx');
    expect(applyRes.status).toBe(201);
    const appId = applyRes.body.data.applicationId as string;
    const resumeId = applyRes.body.data.resumeDocumentId as string;

    // 4. Simulate worker completing extraction on stored buffer
    const resumeDoc = await ResumeDocumentModel.findById(resumeId);
    expect(resumeDoc).toBeTruthy();
    const storedBytes = await storage.getObjectBuffer(resumeDoc!.generatedStorageKey);
    expect(storedBytes.length).toBeGreaterThan(0);
    resumeDoc!.extractedText = resumeText;
    resumeDoc!.set('extractedPages', [{ pageNumber: 1, text: resumeText }]);
    resumeDoc!.parsingStatus = 'EXTRACTED';
    await resumeDoc!.save();

    // 5. Queue AI screening via API (202) and execute orchestrator
    const screenQueueRes = await request(app)
      .post(`/api/v1/applications/${appId}/screen`)
      .set('x-test-user', 'owner')
      .send({});
    expect(screenQueueRes.status).toBe(202);
    const screeningRunId = screenQueueRes.body.data.screeningRunId as string;

    const primary: AIProvider = {
      name: 'gemini',
      model: 'gemini-2.5-flash',
      isConfigured: () => true,
      screenResume: vi.fn().mockResolvedValue({
        metadata: { provider: 'gemini', model: 'gemini-2.5-flash', latencyMs: 85 },
        payload: {
          criterionResults: [
            {
              criterionId: 'react',
              criterionName: 'React Proficiency',
              rating: 4,
              evidenceStatus: 'DEMONSTRATED',
              evidenceExcerpt: '5 years building React 18 applications',
              pageNumber: 1,
              explanation: 'Meets React requirement.',
            },
            {
              criterionId: 'node',
              criterionName: 'Node.js Proficiency',
              rating: 4,
              evidenceStatus: 'DEMONSTRATED',
              evidenceExcerpt: 'Node.js Express REST APIs backed by MongoDB.',
              pageNumber: 1,
              explanation: 'Meets Node.js requirement.',
            },
          ],
          skillAssessment: 'Strong React and Node.js skills.',
          experienceAssessment: '5 years relevant experience.',
          missingOrUnclearInfo: [],
          summary: 'Strong technical alignment.',
          limitations: [],
        },
      }),
      extractCandidateInformation: vi.fn(),
      healthCheck: vi.fn(),
    };
    const fallback: AIProvider = {
      name: 'openrouter',
      model: 'google/gemini-2.5-flash',
      isConfigured: () => false,
      screenResume: vi.fn(),
      extractCandidateInformation: vi.fn(),
      healthCheck: vi.fn(),
    };

    const orchestrator = new ScreeningOrchestrator({
      primaryProvider: primary,
      fallbackProvider: fallback,
      timeoutMs: 3000,
      maxRetries: 0,
      evidenceCoverageThreshold: 60,
    });

    const orchestrated = await orchestrator.screen({
      jobTitle: jobRes.body.data.title,
      jobDescription: jobRes.body.data.description,
      requiredSkills: ['React', 'Node.js', 'MongoDB'],
      preferredSkills: [],
      requiredExperience: '4+ years',
      qualifications: [],
      rubric: jobRes.body.data.screeningRubric,
      rubricVersion: 1,
      promptVersion: 'v1.0.0',
      rawResumeText: resumeText,
      extractedPages: [{ pageNumber: 1, text: resumeText }],
    });

    await ScreeningRunModel.findByIdAndUpdate(screeningRunId, {
      $set: {
        provider: orchestrated.provider,
        model: orchestrated.model,
        status: orchestrated.scoring.status,
        criterionResults: orchestrated.criterionResults,
        overallScore: orchestrated.scoring.overallScore,
        evidenceCoverage: orchestrated.scoring.evidenceCoverage,
        assessedWeight: orchestrated.scoring.assessedWeight,
        summary: orchestrated.summary,
      },
    });
    await ApplicationModel.findByIdAndUpdate(appId, { $set: { status: 'SCREENED' } });

    // 6. Inspect screening report & human recruiter shortlists candidate
    const reportRes = await request(app)
      .get(`/api/v1/screening/${screeningRunId}`)
      .set('x-test-user', 'owner');
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.data.overallScore).toBe(100);
    expect(reportRes.body.data.evidenceCoverage).toBe(100);

    const shortlistRes = await request(app)
      .patch(`/api/v1/applications/${appId}/status`)
      .set('x-test-user', 'owner')
      .send({ status: 'SHORTLISTED', reason: 'Verified 100% score and strong evidence' });
    expect(shortlistRes.status).toBe(200);
    expect(shortlistRes.body.data.status).toBe('SHORTLISTED');

    // 7. Dashboard summary reflects full pipeline
    const dashRes = await request(app)
      .get('/api/v1/dashboard/summary')
      .set('x-test-user', 'owner');
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data).toMatchObject({
      totalJobs: 1,
      activeJobs: 1,
      totalCandidates: 1,
      totalApplications: 1,
      shortlistedCandidates: 1,
    });
  });
});
