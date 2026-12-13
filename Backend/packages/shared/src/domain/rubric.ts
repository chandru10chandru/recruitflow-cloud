import { z } from 'zod';

export const rubricCriterionSchema = z.object({
  criterionId: z.string().trim().min(1).max(64),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(3).max(500).default(''),
  weight: z.number().int().min(1).max(100),
  required: z.boolean().default(true),
});

export type RubricCriterion = z.infer<typeof rubricCriterionSchema>;

export const screeningRubricSchema = z
  .array(rubricCriterionSchema)
  .min(1, 'At least one screening criterion is required')
  .max(20, 'Maximum 20 screening criteria allowed')
  .superRefine((criteria, ctx) => {
    const ids = new Set<string>();
    let totalWeight = 0;

    for (let i = 0; i < criteria.length; i++) {
      const c = criteria[i];
      if (!c) continue;
      if (ids.has(c.criterionId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate criterionId: ${c.criterionId}`,
          path: [i, 'criterionId'],
        });
      }
      ids.add(c.criterionId);
      totalWeight += c.weight;
    }

    if (totalWeight !== 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Screening rubric weights must total exactly 100 (currently ${totalWeight})`,
      });
    }
  });

export function validateRubricWeights(criteria: readonly RubricCriterion[]): {
  valid: boolean;
  totalWeight: number;
  error?: string;
} {
  if (criteria.length === 0) {
    return { valid: false, totalWeight: 0, error: 'At least one screening criterion is required' };
  }
  const ids = new Set<string>();
  let totalWeight = 0;
  for (const c of criteria) {
    if (ids.has(c.criterionId)) {
      return { valid: false, totalWeight, error: `Duplicate criterionId: ${c.criterionId}` };
    }
    if (!Number.isInteger(c.weight) || c.weight < 1 || c.weight > 100) {
      return {
        valid: false,
        totalWeight,
        error: `Invalid weight for criterion ${c.name}: must be an integer between 1 and 100`,
      };
    }
    ids.add(c.criterionId);
    totalWeight += c.weight;
  }
  if (totalWeight !== 100) {
    return {
      valid: false,
      totalWeight,
      error: `Screening rubric weights must total exactly 100 (currently ${totalWeight})`,
    };
  }
  return { valid: true, totalWeight };
}

export function normalizeRubricEqual(a: readonly RubricCriterion[], b: readonly RubricCriterion[]): boolean {
  if (a.length !== b.length) return false;
  const sortFn = (x: RubricCriterion, y: RubricCriterion) =>
    x.criterionId.localeCompare(y.criterionId);
  const sa = [...a].sort(sortFn);
  const sb = [...b].sort(sortFn);
  return sa.every((item, idx) => {
    const other = sb[idx];
    return (
      other &&
      item.criterionId === other.criterionId &&
      item.name === other.name &&
      item.description === other.description &&
      item.weight === other.weight &&
      item.required === other.required
    );
  });
}
