import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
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
  UserModel,
  connectDatabase,
  disconnectDatabase,
} from '@recruit/db';
import { LocalStorageAdapter } from '@recruit/storage';
import { createApp } from '../app.js';
import type { AuthVerifier } from '../middleware/auth.js';
import type { QueueService } from '../queues/queues.js';
import type { AuthenticatedUser } from '../types/express.d.js';

const USERS: Record<string, AuthenticatedUser> = {
  ownerA: { clerkUserId: 'u_p4_a', email: 'a@p4.com', name: 'Owner A', avatar: '' },
  ownerB: { clerkUserId: 'u_p4_b', email: 'b@p4.com', name: 'Owner B', avatar: '' },
};

const testAuthVerifier: AuthVerifier = async (req) => {
  const token = req.headers['x-test-user'];
  return typeof token === 'string' ? (USERS[token] ?? null) : null;
};

async function makeDocx(): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
  );
  zip.file(
    'word/document.xml',
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Experienced Node.js, React, and MongoDB engineer with 5 years of production cloud systems experience.</w:t></w:r></w:p></w:body></w:document>'
  );
  return zip.generateAsync({ type: 'nodebuffer' });
}

describe('Phase 4: Secure Resume Upload, Private Storage & Queue Integration', () => {
  const storage = new LocalStorageAdapter(path.join(os.tmpdir(), `recruit-p4-${Date.now()}`));
  const enqueueResumeParsing = vi.fn().mockResolvedValue('parse-job-1');
  const queueService: QueueService = {
    enqueueResumeParsing,
    enqueueAiScreening: vi.fn().mockResolvedValue('screen-job-1'),
    checkHealth: vi.fn().mockResolvedValue(true),
    close: vi.fn().mockResolvedValue(undefined),
  };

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
    enqueueResumeParsing.mockClear();
    await Promise.all([
      UserModel.deleteMany({}),
      OrganizationModel.deleteMany({}),
      MembershipModel.deleteMany({}),
      JobModel.deleteMany({}),
      CandidateModel.deleteMany({}),
      ApplicationModel.deleteMany({}),
      ResumeDocumentModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('rejects spoofed PDF files, accepts valid DOCX, stores privately, and blocks cross-tenant download', async () => {
    await request(app).post('/api/v1/organizations').set('x-test-user', 'ownerA').send({ name: 'Org A' });
    await request(app).post('/api/v1/organizations').set('x-test-user', 'ownerB').send({ name: 'Org B' });

    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('x-test-user', 'ownerA')
      .send({
        title: 'Cloud Engineer',
        department: 'Eng',
        location: 'Remote',
        employmentType: 'FULL_TIME',
        description: 'Build cloud services and scalable recruitment platforms.',
        requiredSkills: ['Node.js'],
        requiredExperience: '3+ years',
        screeningRubric: [
          { criterionId: 'node', name: 'Node.js', description: 'Node', weight: 100, required: true },
        ],
        status: 'PUBLISHED',
      });
    const candRes = await request(app)
      .post('/api/v1/candidates')
      .set('x-test-user', 'ownerA')
      .send({ fullName: 'Bob Dev', email: 'bob@dev.com' });
    const appRes = await request(app)
      .post('/api/v1/applications')
      .set('x-test-user', 'ownerA')
      .send({ jobId: jobRes.body.data._id, candidateId: candRes.body.data._id });
    const appId = appRes.body.data._id as string;

    // 1. Spoofed PDF rejected with 415
    const badUpload = await request(app)
      .post(`/api/v1/applications/${appId}/resume`)
      .set('x-test-user', 'ownerA')
      .attach('resume', Buffer.from('not a pdf'), 'fake.pdf');
    expect(badUpload.status).toBe(415);

    // 2. Valid DOCX accepted with 202 and queued
    const docxBuffer = await makeDocx();
    const okUpload = await request(app)
      .post(`/api/v1/applications/${appId}/resume`)
      .set('x-test-user', 'ownerA')
      .attach('resume', docxBuffer, 'bob_resume.docx');
    expect(okUpload.status).toBe(202);
    expect(okUpload.body.data.parsingStatus).toBe('PENDING');
    expect(enqueueResumeParsing).toHaveBeenCalledTimes(1);

    const resumeId = okUpload.body.data.resumeDocumentId as string;

    // 3. Authorized download succeeds
    const dlOk = await request(app)
      .get(`/api/v1/resumes/${resumeId}/download`)
      .set('x-test-user', 'ownerA');
    expect(dlOk.status).toBe(200);
    expect(dlOk.headers['content-disposition']).toContain('bob_resume.docx');

    // 4. Cross-tenant download fails
    const dlForbidden = await request(app)
      .get(`/api/v1/resumes/${resumeId}/download`)
      .set('x-test-user', 'ownerB');
    expect(dlForbidden.status).toBe(404);
  });
});
