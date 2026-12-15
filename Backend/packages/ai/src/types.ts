import { z } from 'zod';
import {
  rawCriterionAssessmentSchema,
  type RubricCriterion,
  type ValidatedCriterionResult,
  type DeterministicScoreResult,
} from '@recruit/shared';

export const aiScreeningResponseSchema = z.object({
  criterionResults: z.array(rawCriterionAssessmentSchema).min(1),
  skillAssessment: z.string().trim().min(1).max(3000),
  experienceAssessment: z.string().trim().min(1).max(3000),
  missingOrUnclearInfo: z.array(z.string().trim().max(400)).default([]),
  summary: z.string().trim().min(1).max(3000),
  limitations: z.array(z.string().trim().max(400)).default([]),
});

export type AIScreeningPayload = z.infer<typeof aiScreeningResponseSchema>;

export const aiCandidateInfoSchema = z.object({
  skills: z.array(z.string().trim()).default([]),
  technologies: z.array(z.string().trim()).default([]),
  experienceHighlights: z.array(z.string().trim()).default([]),
  education: z.array(z.string().trim()).default([]),
  certifications: z.array(z.string().trim()).default([]),
  projects: z.array(z.string().trim()).default([]),
  achievements: z.array(z.string().trim()).default([]),
});

export type AICandidateInfoPayload = z.infer<typeof aiCandidateInfoSchema>;

export interface ScreenResumeInput {
  jobTitle: string;
  jobDescription: string;
  requiredSkills: string[];
  preferredSkills: string[];
  requiredExperience: string;
  qualifications: string[];
  rubric: RubricCriterion[];
  rubricVersion: number;
  promptVersion: string;
  redactedResumeText: string;
  extractedPages: Array<{ pageNumber: number; text: string }>;
}

export interface ProviderCallMetadata {
  provider: string;
  model: string;
  latencyMs: number;
}

export interface ProviderScreeningOutput {
  payload: AIScreeningPayload;
  metadata: ProviderCallMetadata;
}

export interface ProviderCandidateInfoOutput {
  payload: AICandidateInfoPayload;
  metadata: ProviderCallMetadata;
}

export interface ProviderHealthResult {
  provider: string;
  model: string;
  ok: boolean;
  configured: boolean;
  message?: string;
}

export interface AIProvider {
  readonly name: string;
  readonly model: string;
  isConfigured(): boolean;
  screenResume(input: ScreenResumeInput, timeoutMs: number): Promise<ProviderScreeningOutput>;
  extractCandidateInformation(
    redactedResumeText: string,
    timeoutMs: number
  ): Promise<ProviderCandidateInfoOutput>;
  healthCheck(): Promise<ProviderHealthResult>;
}

export interface OrchestratedScreeningResult {
  provider: string;
  model: string;
  criterionResults: ValidatedCriterionResult[];
  scoring: DeterministicScoreResult;
  skillAssessment: string;
  experienceAssessment: string;
  missingOrUnclearInfo: string[];
  summary: string;
  limitations: string[];
  processingMetadata: {
    attempts: Array<{ provider: string; model: string; ok: boolean; error?: string; latencyMs: number }>;
    fallbackUsed: boolean;
    fallbackReason?: string;
    totalLatencyMs: number;
  };
}

export const SCREENING_JSON_SCHEMA = {
  type: 'object',
  properties: {
    criterionResults: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          criterionId: { type: 'string' },
          criterionName: { type: 'string' },
          rating: { type: ['integer', 'null'], minimum: 0, maximum: 4 },
          evidenceStatus: {
            type: 'string',
            enum: ['DEMONSTRATED', 'PARTIAL', 'CONTRADICTED', 'NOT_FOUND', 'UNCLEAR'],
          },
          evidenceExcerpt: { type: 'string' },
          pageNumber: { type: ['integer', 'null'], minimum: 1 },
          explanation: { type: 'string' },
        },
        required: [
          'criterionId',
          'criterionName',
          'rating',
          'evidenceStatus',
          'evidenceExcerpt',
          'explanation',
        ],
      },
    },
    skillAssessment: { type: 'string' },
    experienceAssessment: { type: 'string' },
    missingOrUnclearInfo: { type: 'array', items: { type: 'string' } },
    summary: { type: 'string' },
    limitations: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'criterionResults',
    'skillAssessment',
    'experienceAssessment',
    'missingOrUnclearInfo',
    'summary',
    'limitations',
  ],
} as const;
