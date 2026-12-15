import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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
import { createApp } from '../app.js';
import type { AuthVerifier } from '../middleware/auth.js';
import type { QueueService } from '../queues/queues.js';
import type { AuthenticatedUser } from '../types/express.d.js';

const USERS: Record<string, AuthenticatedUser> = {
  owner: { clerkUserId: 'u_p5_owner', email: 'owner@p5.com', name: 'P5 Owner', avatar: '' },
};

const testAuthVerifier: AuthVerifier = async (req) => {
  const token = req.headers['x-test-user'];
  return typeof token === 'string' ? (USERS[token] ?? null) : null;
};

describe('Phase 5 API: Screening Queuing, Idempotency & History', () => {
  const enqueueAiScreening = vi.fn().mockResolvedValue('screen-job-1');
  const queueService: QueueService = {
    enqueueResumeParsing: vi.fn().mockResolvedValue('parse-1'),
    enqueueAiScreening,
    checkHealth: vi.fn().mockResolvedValue(true),
    close: vi.fn().mockResolvedValue(undefined),
  };

  const app = createApp({
    authVerifier: testAuthVerifier,
    enableRateLimit: false,
    queueService,
  });

  beforeAll(async () => {
    const uri = process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/recruit_ai_cloud_test';
    await connectDatabase(uri);
  });

  beforeEach(async () => {
    enqueueAiScreening.mockClear();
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
    await disconnectDatabase();
  });

  it('queues screening idempotently and preserves full screening history on forceReRun', async () => {
    const orgRes = await request(app)
      .post('/api/v1/organizations')
      .set('x-test-user', 'owner')
      .send({ name: 'P5 Org' });
    const orgId = orgRes.body.data.organization._id;

    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('x-test-user', 'owner')
      .send({
        title: 'Platform Engineer',
        department: 'Infra',
        location: 'Remote',
        employmentType: 'FULL_TIME',
        description: 'Build cloud services and scalable recruitment pipelines.',
        requiredSkills: ['TypeScript'],
        requiredExperience: '3+ years',
        screeningRubric: [
          {
            criterionId: 'ts',
            name: 'TypeScript',
            description: 'TypeScript proficiency',
            weight: 100,
            required: true,
          },
        ],
        status: 'PUBLISHED',
      });
    expect(jobRes.status).toBe(201);
    const candRes = await request(app)
      .post('/api/v1/candidates')
      .set('x-test-user', 'owner')
      .send({ fullName: 'Dan Engineer', email: 'dan@eng.com' });
    const appRes = await request(app)
      .post('/api/v1/applications')
      .set('x-test-user', 'owner')
      .send({ jobId: jobRes.body.data._id, candidateId: candRes.body.data._id });
    const appId = appRes.body.data._id as string;

    // Seed an extracted resume document
    const resume = await ResumeDocumentModel.create({
      organizationId: orgId,
      candidateId: candRes.body.data._id,
      applicationId: appId,
      originalFilename: 'dan.pdf',
      generatedStorageKey: `orgs/${orgId}/resumes/dan.pdf`,
      storageProvider: 'local',
      fileType: 'pdf',
      fileSize: 1024,
      fileHash: 'sha256-dan-v1',
      extractedText: '5 years of TypeScript and Node.js backend architecture.',
      parsingStatus: 'EXTRACTED',
      safetyCheckStatus: 'PASSED',
    });
    await ApplicationModel.findByIdAndUpdate(appId, { resumeDocumentId: resume._id });

    // First screen -> 202 Queued
    const first = await request(app)
      .post(`/api/v1/applications/${appId}/screen`)
      .set('x-test-user', 'owner')
      .send({});
    expect(first.status).toBe(202);
    expect(first.body.data.idempotentHit).toBe(false);
    expect(enqueueAiScreening).toHaveBeenCalledTimes(1);

    // Second screen with same hash/rubricVersion/promptVersion -> 200 idempotent hit
    const second = await request(app)
      .post(`/api/v1/applications/${appId}/screen`)
      .set('x-test-user', 'owner')
      .send({});
    expect(second.status).toBe(200);
    expect(second.body.data.idempotentHit).toBe(true);
    expect(second.body.data.screeningRunId).toBe(first.body.data.screeningRunId);
    expect(enqueueAiScreening).toHaveBeenCalledTimes(1);

    // Force re-run -> 202 new ScreeningRun created without overwriting first
    const rerun = await request(app)
      .post(`/api/v1/applications/${appId}/screen`)
      .set('x-test-user', 'owner')
      .send({ forceReRun: true });
    expect(rerun.status).toBe(202);
    expect(rerun.body.data.screeningRunId).not.toBe(first.body.data.screeningRunId);
    expect(enqueueAiScreening).toHaveBeenCalledTimes(2);

    const historyRes = await request(app)
      .get(`/api/v1/applications/${appId}/screening-history`)
      .set('x-test-user', 'owner');
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data).toHaveLength(2);
  });
});
