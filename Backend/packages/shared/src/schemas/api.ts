import { z } from 'zod';
import {
  APPLICATION_STATUSES,
  EMPLOYMENT_TYPES,
  JOB_STATUSES,
} from '../constants/statuses.js';
import { ORGANIZATION_ROLES } from '../constants/roles.js';
import { screeningRubricSchema } from '../domain/rubric.js';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  sortBy: z.string().trim().max(64).optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

// Organizations
export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'Slug must contain lowercase letters, numbers, and hyphens only')
    .optional(),
  evidenceCoverageThreshold: z.number().int().min(10).max(100).default(60),
});

export const updateOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  settings: z
    .object({
      evidenceCoverageThreshold: z.number().int().min(10).max(100).optional(),
      resumeRetentionDays: z.number().int().min(30).max(3650).optional(),
      requireExplicitConsent: z.boolean().optional(),
    })
    .optional(),
});

export const addOrganizationMemberSchema = z.object({
  email: z.string().trim().email().transform(normalizeEmail),
  name: z.string().trim().min(1).max(120).optional(),
  role: z.enum(ORGANIZATION_ROLES),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(ORGANIZATION_ROLES),
});

// Jobs
export const createJobSchema = z.object({
  title: z.string().trim().min(2).max(140),
  department: z.string().trim().min(2).max(80),
  location: z.string().trim().min(2).max(120),
  employmentType: z.enum(EMPLOYMENT_TYPES),
  description: z.string().trim().min(20).max(15000),
  requiredSkills: z.array(z.string().trim().min(1).max(60)).min(1).max(40),
  preferredSkills: z.array(z.string().trim().min(1).max(60)).max(40).default([]),
  requiredExperience: z.string().trim().min(1).max(500),
  qualifications: z.array(z.string().trim().min(1).max(300)).max(25).default([]),
  screeningRubric: screeningRubricSchema,
  status: z.enum(JOB_STATUSES).optional(),
});

export const updateJobSchema = z.object({
  title: z.string().trim().min(2).max(140).optional(),
  department: z.string().trim().min(2).max(80).optional(),
  location: z.string().trim().min(2).max(120).optional(),
  employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
  description: z.string().trim().min(20).max(15000).optional(),
  requiredSkills: z.array(z.string().trim().min(1).max(60)).min(1).max(40).optional(),
  preferredSkills: z.array(z.string().trim().min(1).max(60)).max(40).optional(),
  requiredExperience: z.string().trim().min(1).max(500).optional(),
  qualifications: z.array(z.string().trim().min(1).max(300)).max(25).optional(),
  screeningRubric: screeningRubricSchema.optional(),
});

// Candidates
export const consentSchema = z.object({
  granted: z.boolean(),
  grantedAt: z.string().datetime().optional(),
  policyVersion: z.string().trim().min(1).max(32).default('1.0'),
});

export const createCandidateSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().transform(normalizeEmail),
  phone: z.string().trim().max(40).optional().default(''),
  location: z.string().trim().max(120).optional().default(''),
  linkedinUrl: z.string().trim().url().or(z.literal('')).optional().default(''),
  portfolioUrl: z.string().trim().url().or(z.literal('')).optional().default(''),
  source: z
    .enum(['RECRUITER_MANUAL', 'PUBLIC_CAREERS', 'REFERRAL', 'IMPORT'])
    .default('RECRUITER_MANUAL'),
  consent: consentSchema.default({ granted: true, policyVersion: '1.0' }),
});

export const updateCandidateSchema = createCandidateSchema.partial();

// Applications
export const createApplicationSchema = z.object({
  jobId: z.string().trim().min(1),
  candidateId: z.string().trim().min(1),
  assignedRecruiterId: z.string().trim().optional(),
  initialNote: z.string().trim().max(2000).optional(),
});

export const updateApplicationStatusSchema = z.object({
  status: z.enum(APPLICATION_STATUSES),
  reason: z.string().trim().max(1000).optional(),
});

export const addApplicationNoteSchema = z.object({
  content: z.string().trim().min(1).max(4000),
  category: z.enum(['GENERAL', 'REVIEW_FEEDBACK', 'INTERVIEW', 'DECISION']).default('GENERAL'),
});

export const assignApplicationSchema = z.object({
  assignedRecruiterId: z.string().trim().min(1),
});

// Public Application
export const publicApplicationSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().transform(normalizeEmail),
  phone: z.string().trim().max(40).optional().default(''),
  location: z.string().trim().max(120).optional().default(''),
  linkedinUrl: z.string().trim().url().or(z.literal('')).optional().default(''),
  portfolioUrl: z.string().trim().url().or(z.literal('')).optional().default(''),
  coverNote: z.string().trim().max(2500).optional().default(''),
  consentGranted: z
    .union([z.boolean(), z.literal('true'), z.literal('false')])
    .transform((v) => v === true || v === 'true')
    .refine((v) => v === true, {
      message: 'Explicit consent to process your application data is required.',
    }),
});

export const triggerScreeningSchema = z.object({
  forceReRun: z.boolean().optional().default(false),
});
