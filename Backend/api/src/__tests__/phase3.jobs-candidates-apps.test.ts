import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ApplicationModel,
  AuditLogModel,
  CandidateModel,
  JobModel,
  MembershipModel,
  OrganizationModel,
  UserModel,
  connectDatabase,
  disconnectDatabase,
} from '@recruit/db';
import { createApp } from '../app.js';
import type { AuthVerifier } from '../middleware/auth.js';
import type { AuthenticatedUser } from '../types/express.d.js';

const USERS: Record<string, AuthenticatedUser> = {
  owner: {
    clerkUserId: 'user_p3_owner',
    email: 'owner@p3.com',
    name: 'P3 Owner',
    avatar: '',
  },
  recruiter: {
    clerkUserId: 'user_p3_recruiter',
    email: 'recruiter@p3.com',
    name: 'P3 Recruiter',
    avatar: '',
  },
  reviewer: {
    clerkUserId: 'user_p3_reviewer',
    email: 'reviewer@p3.com',
    name: 'P3 Reviewer',
    avatar: '',
  },
};

const testAuthVerifier: AuthVerifier = async (req) => {
  const token = req.headers['x-test-user'];
  if (typeof token === 'string' && USERS[token]) {
    return USERS[token];
  }
  return null;
};

const validRubric = [
  { criterionId: 'react', name: 'React proficiency', description: 'React 18+', weight: 40, required: true },
  { criterionId: 'node', name: 'Node.js proficiency', description: 'Express', weight: 35, required: true },
  { criterionId: 'mongo', name: 'MongoDB experience', description: 'Mongoose', weight: 25, required: true },
];

describe('Phase 3: Jobs, Candidates, Applications, Transitions, Public Careers & Dashboard', () => {
  const app = createApp({ authVerifier: testAuthVerifier, enableRateLimit: false });
  let orgId = '';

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
      AuditLogModel.deleteMany({}),
    ]);

    const orgRes = await request(app)
      .post('/api/v1/organizations')
      .set('x-test-user', 'owner')
      .send({ name: 'Phase 3 Org' });
    orgId = orgRes.body.data.organization._id;

    await request(app)
      .post(`/api/v1/organizations/${orgId}/members`)
      .set('x-test-user', 'owner')
      .send({ email: 'recruiter@p3.com', role: 'RECRUITER' });
    await request(app)
      .post(`/api/v1/organizations/${orgId}/members`)
      .set('x-test-user', 'owner')
      .send({ email: 'reviewer@p3.com', role: 'REVIEWER' });
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('validates rubric weights=100, publishes job, increments rubricVersion on published edit', async () => {
    const badJob = await request(app)
      .post('/api/v1/jobs')
      .set('x-test-user', 'recruiter')
      .send({
        title: 'Full Stack Engineer',
        department: 'Engineering',
        location: 'Remote',
        employmentType: 'FULL_TIME',
        description: 'Build reliable cloud APIs and React frontends for enterprise hiring.',
        requiredSkills: ['React', 'Node.js'],
        requiredExperience: '3+ years',
        screeningRubric: [
          { criterionId: 'react', name: 'React', description: 'React', weight: 50, required: true },
        ],
      });
    expect(badJob.status).toBe(400);

    const createJob = await request(app)
      .post('/api/v1/jobs')
      .set('x-test-user', 'recruiter')
      .send({
        title: 'Full Stack Engineer',
        department: 'Engineering',
        location: 'Remote',
        employmentType: 'FULL_TIME',
        description: 'Build reliable cloud APIs and React frontends for enterprise hiring.',
        requiredSkills: ['React', 'Node.js', 'MongoDB'],
        requiredExperience: '3+ years',
        screeningRubric: validRubric,
      });
    expect(createJob.status).toBe(201);
    const jobId = createJob.body.data._id;
    expect(createJob.body.data.status).toBe('DRAFT');
    expect(createJob.body.data.rubricVersion).toBe(1);

    // Public list should not include DRAFT job
    const publicBefore = await request(app).get('/api/v1/public/jobs');
    expect(publicBefore.body.data).toHaveLength(0);

    // Publish
    const pubRes = await request(app)
      .post(`/api/v1/jobs/${jobId}/publish`)
      .set('x-test-user', 'recruiter');
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.status).toBe('PUBLISHED');

    // Public list now includes job without screeningRubric
    const publicAfter = await request(app).get('/api/v1/public/jobs');
    expect(publicAfter.body.data).toHaveLength(1);
    expect(publicAfter.body.data[0].screeningRubric).toBeUndefined();

    // Update rubric while PUBLISHED -> rubricVersion increments to 2
    const updatedRubric = [
      { criterionId: 'react', name: 'React proficiency', description: 'React 18+', weight: 50, required: true },
      { criterionId: 'node', name: 'Node.js proficiency', description: 'Express', weight: 30, required: true },
      { criterionId: 'mongo', name: 'MongoDB experience', description: 'Mongoose', weight: 20, required: true },
    ];
    const patchRes = await request(app)
      .patch(`/api/v1/jobs/${jobId}`)
      .set('x-test-user', 'recruiter')
      .send({ screeningRubric: updatedRubric });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.rubricVersion).toBe(2);
  });

  it('prevents duplicate candidates/applications, enforces status transitions, and populates dashboard', async () => {
    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('x-test-user', 'recruiter')
      .send({
        title: 'Backend Engineer',
        department: 'Platform',
        location: 'Hybrid',
        employmentType: 'FULL_TIME',
        description: 'Architect distributed APIs and BullMQ workers with MongoDB.',
        requiredSkills: ['Node.js', 'MongoDB'],
        requiredExperience: '4+ years',
        screeningRubric: validRubric,
        status: 'PUBLISHED',
      });
    const jobId = jobRes.body.data._id;
    const jobSlug = jobRes.body.data.slug;

    // Public application without consent fails
    const noConsent = await request(app)
      .post(`/api/v1/public/jobs/${jobSlug}/applications`)
      .send({ fullName: 'Alice Candidate', email: 'Alice@Example.com', consentGranted: false });
    expect(noConsent.status).toBe(400);

    // Public application with consent succeeds
    const pubApp = await request(app)
      .post(`/api/v1/public/jobs/${jobSlug}/applications`)
      .send({
        fullName: 'Alice Candidate',
        email: '  ALICE@Example.com ',
        consentGranted: true,
        coverNote: 'Excited to apply!',
      });
    expect(pubApp.status).toBe(201);
    const appId = pubApp.body.data.applicationId;

    // Duplicate public application for same job & normalized email returns 409
    const dupPub = await request(app)
      .post(`/api/v1/public/jobs/${jobSlug}/applications`)
      .send({
        fullName: 'Alice Candidate',
        email: 'alice@example.com',
        consentGranted: true,
      });
    expect(dupPub.status).toBe(409);

    // Invalid status transition NEW -> HIRED returns 422
    const badTransition = await request(app)
      .patch(`/api/v1/applications/${appId}/status`)
      .set('x-test-user', 'recruiter')
      .send({ status: 'HIRED' });
    expect(badTransition.status).toBe(422);

    // Valid transition NEW -> SHORTLISTED -> INTERVIEW
    const shortlist = await request(app)
      .patch(`/api/v1/applications/${appId}/status`)
      .set('x-test-user', 'recruiter')
      .send({ status: 'SHORTLISTED', reason: 'Strong backend portfolio' });
    expect(shortlist.status).toBe(200);
    expect(shortlist.body.data.status).toBe('SHORTLISTED');

    // Reviewer can add review notes, cannot change status
    const reviewerNote = await request(app)
      .post(`/api/v1/applications/${appId}/notes`)
      .set('x-test-user', 'reviewer')
      .send({ content: 'Solid distributed systems depth.', category: 'REVIEW_FEEDBACK' });
    expect(reviewerNote.status).toBe(201);

    const reviewerStatusFail = await request(app)
      .patch(`/api/v1/applications/${appId}/status`)
      .set('x-test-user', 'reviewer')
      .send({ status: 'INTERVIEW' });
    expect(reviewerStatusFail.status).toBe(403);

    // Dashboard summary reflects real counts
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

    // Audit logs visible to OWNER, forbidden to RECRUITER
    const ownerAudit = await request(app).get('/api/v1/audit-logs').set('x-test-user', 'owner');
    expect(ownerAudit.status).toBe(200);
    expect(ownerAudit.body.data.length).toBeGreaterThanOrEqual(3);

    const recruiterAudit = await request(app)
      .get('/api/v1/audit-logs')
      .set('x-test-user', 'recruiter');
    expect(recruiterAudit.status).toBe(403);
    expect(jobId).toBeTruthy();
  });
});
