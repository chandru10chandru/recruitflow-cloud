import { z } from 'zod';
import { EVIDENCE_STATUSES, type EvidenceStatus, type ScreeningStatus } from '../constants/statuses.js';
import type { RubricCriterion } from './rubric.js';

export const ASSESSED_EVIDENCE_STATUSES: ReadonlySet<EvidenceStatus> = new Set([
  'DEMONSTRATED',
  'PARTIAL',
  'CONTRADICTED',
]);

export const rawCriterionAssessmentSchema = z
  .object({
    criterionId: z.string().trim().min(1),
    criterionName: z.string().trim().min(1),
    rating: z.number().int().min(0).max(4).nullable(),
    evidenceStatus: z.enum(EVIDENCE_STATUSES),
    evidenceExcerpt: z.string().trim().max(1500).default(''),
    pageNumber: z.number().int().min(1).nullable().optional(),
    explanation: z.string().trim().min(1).max(1500),
  })
  .superRefine((val, ctx) => {
    if (val.evidenceStatus === 'NOT_FOUND' || val.evidenceStatus === 'UNCLEAR') {
      if (val.rating !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Rating must be null when evidenceStatus is ${val.evidenceStatus}`,
          path: ['rating'],
        });
      }
    } else if (val.rating === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Rating must be an integer 0..4 when evidenceStatus is ${val.evidenceStatus}`,
        path: ['rating'],
      });
    }
  });

export type RawCriterionAssessment = z.infer<typeof rawCriterionAssessmentSchema>;

export const validatedCriterionResultSchema = rawCriterionAssessmentSchema.and(
  z.object({
    weight: z.number().int().min(1).max(100),
    evidenceVerified: z.boolean(),
  })
);

export type ValidatedCriterionResult = z.infer<typeof validatedCriterionResultSchema>;

export interface DeterministicScoreResult {
  assessedWeight: number;
  totalRubricWeight: number;
  evidenceCoverage: number;
  overallScore: number | null;
  status: Extract<ScreeningStatus, 'COMPLETED' | 'INSUFFICIENT_EVIDENCE'>;
}

export function normalizeTextForMatching(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^a-z0-9+.#@/\-\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function verifyEvidenceExcerpt(excerpt: string, sourceResumeText: string): boolean {
  const cleanExcerpt = normalizeTextForMatching(excerpt);
  if (!cleanExcerpt || cleanExcerpt.length < 4) {
    return false;
  }
  const cleanSource = normalizeTextForMatching(sourceResumeText);
  if (cleanSource.includes(cleanExcerpt)) {
    return true;
  }
  // Check token subsequence / high overlap when PDF line breaks or minor punctuation differ
  const excerptTokens = cleanExcerpt.split(' ').filter((t) => t.length > 1);
  if (excerptTokens.length === 0) {
    return false;
  }
  let matched = 0;
  for (const token of excerptTokens) {
    if (cleanSource.includes(token)) {
      matched += 1;
    }
  }
  return matched / excerptTokens.length >= 0.85;
}

export function calculateDeterministicScore(
  rubric: readonly RubricCriterion[],
  criterionResults: readonly RawCriterionAssessment[],
  evidenceCoverageThreshold = 60
): DeterministicScoreResult {
  const totalRubricWeight = rubric.reduce((sum, c) => sum + c.weight, 0);
  const rubricById = new Map<string, RubricCriterion>(rubric.map((c) => [c.criterionId, c]));

  let assessedWeight = 0;
  let weightedScoreSum = 0;

  for (const result of criterionResults) {
    const criterion = rubricById.get(result.criterionId);
    if (!criterion) continue;

    if (ASSESSED_EVIDENCE_STATUSES.has(result.evidenceStatus) && result.rating !== null) {
      assessedWeight += criterion.weight;
      weightedScoreSum += criterion.weight * (result.rating / 4);
    }
  }

  const evidenceCoverage =
    totalRubricWeight > 0 ? Number(((assessedWeight / totalRubricWeight) * 100).toFixed(2)) : 0;

  const overallScore =
    assessedWeight > 0 ? Number(((weightedScoreSum / assessedWeight) * 100).toFixed(2)) : null;

  const status: DeterministicScoreResult['status'] =
    evidenceCoverage < evidenceCoverageThreshold ? 'INSUFFICIENT_EVIDENCE' : 'COMPLETED';

  return {
    assessedWeight,
    totalRubricWeight,
    evidenceCoverage,
    overallScore,
    status,
  };
}
