import { describe, expect, it } from 'vitest';
import {
  PERMISSIONS,
  calculateDeterministicScore,
  canAssignRole,
  hasPermission,
  normalizeEmail,
  normalizeRubricEqual,
  publicApplicationSchema,
  rawCriterionAssessmentSchema,
  screeningRubricSchema,
  validateApplicationTransition,
  validateRubricWeights,
  verifyEvidenceExcerpt,
  type RubricCriterion,
} from '../index.js';

describe('RBAC & Permissions', () => {
  it('grants OWNER all permissions including org management and audit logs', () => {
    expect(hasPermission('OWNER', PERMISSIONS.ORG_UPDATE)).toBe(true);
    expect(hasPermission('OWNER', PERMISSIONS.ORG_ROLES_ASSIGN)).toBe(true);
    expect(hasPermission('OWNER', PERMISSIONS.AUDIT_LOGS_READ)).toBe(true);
    expect(hasPermission('OWNER', PERMISSIONS.JOBS_CREATE)).toBe(true);
  });

  it('restricts REVIEWER from mutating org settings, memberships, jobs, or status transitions', () => {
    expect(hasPermission('REVIEWER', PERMISSIONS.SCREENING_READ)).toBe(true);
    expect(hasPermission('REVIEWER', PERMISSIONS.APPLICATIONS_NOTE_ADD)).toBe(true);
    expect(hasPermission('REVIEWER', PERMISSIONS.ORG_UPDATE)).toBe(false);
    expect(hasPermission('REVIEWER', PERMISSIONS.ORG_MEMBERS_MANAGE)).toBe(false);
    expect(hasPermission('REVIEWER', PERMISSIONS.JOBS_CREATE)).toBe(false);
    expect(hasPermission('REVIEWER', PERMISSIONS.APPLICATIONS_STATUS_UPDATE)).toBe(false);
  });

  it('prevents ADMIN from assigning or modifying OWNER role', () => {
    expect(canAssignRole('ADMIN', 'RECRUITER', 'REVIEWER')).toBe(true);
    expect(canAssignRole('ADMIN', 'OWNER', 'ADMIN')).toBe(false);
    expect(canAssignRole('ADMIN', 'RECRUITER', 'OWNER')).toBe(false);
    expect(canAssignRole('OWNER', 'OWNER', 'ADMIN')).toBe(true);
    expect(canAssignRole('RECRUITER', 'REVIEWER')).toBe(false);
  });
});

describe('Application Status Transitions', () => {
  it('allows valid human transitions and blocks invalid transitions', () => {
    expect(validateApplicationTransition('NEW', 'PROCESSING', 'SYSTEM')).toEqual({
      allowed: true,
    });
    expect(validateApplicationTransition('SCREENED', 'SHORTLISTED', 'HUMAN')).toEqual({
      allowed: true,
    });
    expect(validateApplicationTransition('NEW', 'HIRED', 'HUMAN').allowed).toBe(false);
    expect(validateApplicationTransition('HIRED', 'REJECTED', 'HUMAN').allowed).toBe(false);
    expect(validateApplicationTransition('SCREENED', 'SCREENED', 'HUMAN').allowed).toBe(false);
  });

  it('requires human actor for SHORTLISTED, INTERVIEW, OFFER, HIRED, REJECTED', () => {
    expect(validateApplicationTransition('SCREENED', 'SHORTLISTED', 'SYSTEM').allowed).toBe(false);
    expect(validateApplicationTransition('SCREENED', 'REJECTED', 'SYSTEM').allowed).toBe(false);
    expect(validateApplicationTransition('INTERVIEW', 'OFFER', 'SYSTEM').allowed).toBe(false);
    expect(validateApplicationTransition('OFFER', 'HIRED', 'SYSTEM').allowed).toBe(false);
  });
});

describe('Screening Rubric Validation', () => {
  const validRubric: RubricCriterion[] = [
    { criterionId: 'react', name: 'React', description: 'React 18+', weight: 25, required: true },
    { criterionId: 'node', name: 'Node.js', description: 'Express API', weight: 25, required: true },
    { criterionId: 'mongo', name: 'MongoDB', description: 'Mongoose', weight: 20, required: true },
    { criterionId: 'rest', name: 'REST API', description: 'REST design', weight: 15, required: true },
    { criterionId: 'exp', name: 'Experience', description: '3+ years', weight: 15, required: false },
  ];

  it('validates that rubric weights sum to exactly 100', () => {
    expect(validateRubricWeights(validRubric)).toEqual({ valid: true, totalWeight: 100 });
    expect(screeningRubricSchema.safeParse(validRubric).success).toBe(true);

    const invalid = validRubric.map((c, i) => (i === 0 ? { ...c, weight: 30 } : c));
    expect(validateRubricWeights(invalid).valid).toBe(false);
    expect(screeningRubricSchema.safeParse(invalid).success).toBe(false);
  });

  it('detects duplicate criterionId and rubric changes', () => {
    const dup: RubricCriterion[] = [
      { ...validRubric[0]!, weight: 50 },
      { ...validRubric[0]!, weight: 50 },
    ];
    expect(validateRubricWeights(dup).valid).toBe(false);
    expect(normalizeRubricEqual(validRubric, [...validRubric].reverse())).toBe(true);
    const modified = validRubric.map((c, i) => (i === 0 ? { ...c, weight: 24 } : i === 1 ? { ...c, weight: 26 } : c));
    expect(normalizeRubricEqual(validRubric, modified)).toBe(false);
  });
});

describe('Deterministic Scoring & Evidence Validation', () => {
  const rubric: RubricCriterion[] = [
    { criterionId: 'c1', name: 'React', description: 'React', weight: 40, required: true },
    { criterionId: 'c2', name: 'Node.js', description: 'Node', weight: 40, required: true },
    { criterionId: 'c3', name: 'MongoDB', description: 'Mongo', weight: 20, required: false },
  ];

  it('calculates exact deterministic score and evidence coverage', () => {
    // c1: weight 40, DEMONSTRATED, rating 4 => 40 * (4/4) = 40
    // c2: weight 40, PARTIAL, rating 2 => 40 * (2/4) = 20
    // c3: weight 20, NOT_FOUND, rating null => excluded from assessedWeight
    // assessedWeight = 80, coverage = 80%, score = ((40 + 20) / 80) * 100 = 75
    const result = calculateDeterministicScore(
      rubric,
      [
        {
          criterionId: 'c1',
          criterionName: 'React',
          rating: 4,
          evidenceStatus: 'DEMONSTRATED',
          evidenceExcerpt: 'Built React SPAs for 4 years',
          pageNumber: 1,
          explanation: 'Strong React experience.',
        },
        {
          criterionId: 'c2',
          criterionName: 'Node.js',
          rating: 2,
          evidenceStatus: 'PARTIAL',
          evidenceExcerpt: 'Maintained Express endpoints',
          pageNumber: 1,
          explanation: 'Some Node work.',
        },
        {
          criterionId: 'c3',
          criterionName: 'MongoDB',
          rating: null,
          evidenceStatus: 'NOT_FOUND',
          evidenceExcerpt: '',
          pageNumber: null,
          explanation: 'No MongoDB mention found.',
        },
      ],
      60
    );

    expect(result).toEqual({
      assessedWeight: 80,
      totalRubricWeight: 100,
      evidenceCoverage: 80,
      overallScore: 75,
      status: 'COMPLETED',
    });
  });

  it('marks INSUFFICIENT_EVIDENCE when evidence coverage is below threshold', () => {
    const result = calculateDeterministicScore(
      rubric,
      [
        {
          criterionId: 'c1',
          criterionName: 'React',
          rating: 4,
          evidenceStatus: 'DEMONSTRATED',
          evidenceExcerpt: 'React lead',
          explanation: 'Good',
        },
        {
          criterionId: 'c2',
          criterionName: 'Node.js',
          rating: null,
          evidenceStatus: 'NOT_FOUND',
          evidenceExcerpt: '',
          explanation: 'Not mentioned',
        },
        {
          criterionId: 'c3',
          criterionName: 'MongoDB',
          rating: null,
          evidenceStatus: 'UNCLEAR',
          evidenceExcerpt: '',
          explanation: 'Unclear database usage',
        },
      ],
      60
    );

    expect(result.evidenceCoverage).toBe(40);
    expect(result.overallScore).toBe(100);
    expect(result.status).toBe('INSUFFICIENT_EVIDENCE');
  });

  it('returns null overallScore when assessedWeight is 0', () => {
    const result = calculateDeterministicScore(rubric, [
      {
        criterionId: 'c1',
        criterionName: 'React',
        rating: null,
        evidenceStatus: 'NOT_FOUND',
        evidenceExcerpt: '',
        explanation: 'Missing',
      },
    ]);
    expect(result.assessedWeight).toBe(0);
    expect(result.evidenceCoverage).toBe(0);
    expect(result.overallScore).toBeNull();
    expect(result.status).toBe('INSUFFICIENT_EVIDENCE');
  });

  it('enforces null rating for NOT_FOUND and UNCLEAR in criterion schema', () => {
    const invalid = rawCriterionAssessmentSchema.safeParse({
      criterionId: 'c1',
      criterionName: 'React',
      rating: 1,
      evidenceStatus: 'NOT_FOUND',
      evidenceExcerpt: '',
      explanation: 'Not found',
    });
    expect(invalid.success).toBe(false);

    const missingRating = rawCriterionAssessmentSchema.safeParse({
      criterionId: 'c1',
      criterionName: 'React',
      rating: null,
      evidenceStatus: 'DEMONSTRATED',
      evidenceExcerpt: 'React 18',
      explanation: 'Demonstrated',
    });
    expect(missingRating.success).toBe(false);
  });

  it('verifies evidence excerpts against source resume text', () => {
    const resumeText = 'Senior Software Engineer at Acme Corp (2021-2025). Built TypeScript, React, and Node.js microservices.';
    expect(verifyEvidenceExcerpt('Built TypeScript, React, and Node.js microservices', resumeText)).toBe(true);
    expect(verifyEvidenceExcerpt('Led Kubernetes cluster migrations in AWS EKS', resumeText)).toBe(false);
  });
});

describe('Schemas & Normalization', () => {
  it('normalizes email addresses and enforces explicit consent on public applications', () => {
    expect(normalizeEmail('  Jane.Doe+Hiring@Example.COM ')).toBe('jane.doe+hiring@example.com');

    const bad = publicApplicationSchema.safeParse({
      fullName: 'Jane Doe',
      email: 'Jane@Example.com',
      consentGranted: false,
    });
    expect(bad.success).toBe(false);

    const good = publicApplicationSchema.safeParse({
      fullName: 'Jane Doe',
      email: '  Jane@Example.com ',
      consentGranted: 'true',
    });
    expect(good.success).toBe(true);
    if (good.success) {
      expect(good.data.email).toBe('jane@example.com');
      expect(good.data.consentGranted).toBe(true);
    }
  });
});
