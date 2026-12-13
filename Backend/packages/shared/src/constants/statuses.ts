export const JOB_STATUSES = ['DRAFT', 'PUBLISHED', 'PAUSED', 'CLOSED'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const EMPLOYMENT_TYPES = [
  'FULL_TIME',
  'PART_TIME',
  'CONTRACT',
  'INTERNSHIP',
  'TEMPORARY',
] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export const APPLICATION_STATUSES = [
  'NEW',
  'PROCESSING',
  'SCREENED',
  'REVIEW_NEEDED',
  'SHORTLISTED',
  'INTERVIEW',
  'OFFER',
  'HIRED',
  'REJECTED',
  'WITHDRAWN',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const HUMAN_REQUIRED_STATUSES: ReadonlySet<ApplicationStatus> = new Set([
  'SHORTLISTED',
  'INTERVIEW',
  'OFFER',
  'HIRED',
  'REJECTED',
]);

export const ALLOWED_APPLICATION_TRANSITIONS: Record<
  ApplicationStatus,
  readonly ApplicationStatus[]
> = {
  NEW: ['PROCESSING', 'REVIEW_NEEDED', 'SHORTLISTED', 'REJECTED', 'WITHDRAWN'],
  PROCESSING: ['SCREENED', 'REVIEW_NEEDED', 'WITHDRAWN'],
  SCREENED: ['REVIEW_NEEDED', 'SHORTLISTED', 'INTERVIEW', 'REJECTED', 'WITHDRAWN'],
  REVIEW_NEEDED: ['PROCESSING', 'SCREENED', 'SHORTLISTED', 'INTERVIEW', 'REJECTED', 'WITHDRAWN'],
  SHORTLISTED: ['INTERVIEW', 'OFFER', 'REJECTED', 'WITHDRAWN'],
  INTERVIEW: ['OFFER', 'SHORTLISTED', 'REJECTED', 'WITHDRAWN'],
  OFFER: ['HIRED', 'REJECTED', 'WITHDRAWN'],
  HIRED: [],
  REJECTED: [],
  WITHDRAWN: [],
};

export interface TransitionCheckResult {
  allowed: boolean;
  reason?: string;
}

export function validateApplicationTransition(
  from: ApplicationStatus,
  to: ApplicationStatus,
  actorType: 'HUMAN' | 'SYSTEM'
): TransitionCheckResult {
  if (from === to) {
    return { allowed: false, reason: `Application is already in status ${to}.` };
  }

  const allowedTargets = ALLOWED_APPLICATION_TRANSITIONS[from];
  if (!allowedTargets.includes(to)) {
    return {
      allowed: false,
      reason: `Transition from ${from} to ${to} is not permitted.`,
    };
  }

  if (actorType === 'SYSTEM' && HUMAN_REQUIRED_STATUSES.has(to)) {
    return {
      allowed: false,
      reason: `Transition to ${to} requires explicit human recruiter action.`,
    };
  }

  return { allowed: true };
}

export const PARSING_STATUSES = [
  'PENDING',
  'PARSING',
  'EXTRACTED',
  'NEEDS_OCR_OR_MANUAL_REVIEW',
  'FAILED',
] as const;
export type ParsingStatus = (typeof PARSING_STATUSES)[number];

export const SCREENING_STATUSES = [
  'QUEUED',
  'RUNNING',
  'COMPLETED',
  'INSUFFICIENT_EVIDENCE',
  'FAILED',
] as const;
export type ScreeningStatus = (typeof SCREENING_STATUSES)[number];

export const EVIDENCE_STATUSES = [
  'DEMONSTRATED',
  'PARTIAL',
  'CONTRADICTED',
  'NOT_FOUND',
  'UNCLEAR',
] as const;
export type EvidenceStatus = (typeof EVIDENCE_STATUSES)[number];
