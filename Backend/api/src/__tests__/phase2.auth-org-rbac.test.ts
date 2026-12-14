import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  AuditLogModel,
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
  ownerA: {
    clerkUserId: 'user_owner_a',
    email: 'owner-a@example.com',
    name: 'Owner A',
    avatar: '',
  },
  recruiterA: {
    clerkUserId: 'user_recruiter_a',
    email: 'recruiter-a@example.com',
    name: 'Recruiter A',
    avatar: '',
  },
  reviewerA: {
    clerkUserId: 'user_reviewer_a',
    email: 'reviewer-a@example.com',
    name: 'Reviewer A',
    avatar: '',
  },
  ownerB: {
    clerkUserId: 'user_owner_b',
    email: 'owner-b@example.com',
    name: 'Owner B',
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

describe('Phase 2: Organizations, Clerk Auth Boundary, RBAC & Tenant Isolation', () => {
  const app = createApp({ authVerifier: testAuthVerifier, enableRateLimit: false });

  beforeAll(async () => {
    const uri = process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/recruit_ai_cloud_test';
    await connectDatabase(uri);
  });

  beforeEach(async () => {
    await Promise.all([
      UserModel.deleteMany({}),
      OrganizationModel.deleteMany({}),
      MembershipModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/v1/organizations/me');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('creates an organization during onboarding and enforces OWNER, RECRUITER, REVIEWER & tenant isolation', async () => {
    // 1. Owner A creates Org A
    const createRes = await request(app)
      .post('/api/v1/organizations')
      .set('x-test-user', 'ownerA')
      .send({ name: 'Acme Talent Corp' });

    expect(createRes.status).toBe(201);
    const orgAId = createRes.body.data.organization._id as string;
    expect(createRes.body.data.membership.role).toBe('OWNER');

    // 2. Owner A invites/adds Recruiter A and Reviewer A
    const addRecruiter = await request(app)
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('x-test-user', 'ownerA')
      .send({ email: 'recruiter-a@example.com', role: 'RECRUITER' });
    expect(addRecruiter.status).toBe(201);
    expect(addRecruiter.body.data.status).toBe('INVITED');

    const addReviewer = await request(app)
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('x-test-user', 'ownerA')
      .send({ email: 'reviewer-a@example.com', role: 'REVIEWER' });
    expect(addReviewer.status).toBe(201);

    // 3. Reviewer A signs in -> membership activates automatically, but Reviewer cannot update org settings or add members
    const reviewerMe = await request(app)
      .get('/api/v1/organizations/me')
      .set('x-test-user', 'reviewerA');
    expect(reviewerMe.status).toBe(200);
    expect(reviewerMe.body.data.activeRole).toBe('REVIEWER');

    const reviewerPatchOrg = await request(app)
      .patch(`/api/v1/organizations/${orgAId}`)
      .set('x-test-user', 'reviewerA')
      .send({ name: 'Hacked Org' });
    expect(reviewerPatchOrg.status).toBe(403);

    const reviewerAddMember = await request(app)
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('x-test-user', 'reviewerA')
      .send({ email: 'someone@example.com', role: 'ADMIN' });
    expect(reviewerAddMember.status).toBe(403);

    // 4. Owner B creates Org B -> cannot access Org A even if forging x-organization-id
    const createB = await request(app)
      .post('/api/v1/organizations')
      .set('x-test-user', 'ownerB')
      .send({ name: 'Beta Staffing' });
    expect(createB.status).toBe(201);

    const crossTenantAttempt = await request(app)
      .get(`/api/v1/organizations/${orgAId}/members`)
      .set('x-test-user', 'ownerB')
      .set('x-organization-id', orgAId);
    expect(crossTenantAttempt.status).toBe(403);

    const crossTenantDirectUrl = await request(app)
      .get(`/api/v1/organizations/${orgAId}/members`)
      .set('x-test-user', 'ownerB');
    expect(crossTenantDirectUrl.status).toBe(403);
  });
});
