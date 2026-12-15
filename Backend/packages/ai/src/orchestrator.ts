import pino from 'pino';
import {
  ASSESSED_EVIDENCE_STATUSES,
  calculateDeterministicScore,
  verifyEvidenceExcerpt,
  type RubricCriterion,
  type ValidatedCriterionResult,
} from '@recruit/shared';
import { redactResumePii, type CandidatePiiHints } from './sanitizer.js';
import type {
  AIProvider,
  AIScreeningPayload,
  OrchestratedScreeningResult,
  ScreenResumeInput,
} from './types.js';

export interface OrchestratorConfig {
  primaryProvider: AIProvider;
  fallbackProvider: AIProvider;
  timeoutMs: number;
  maxRetries: number;
  evidenceCoverageThreshold: number;
  logger?: pino.Logger;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function backoffWithJitter(attempt: number): number {
  const base = Math.min(8000, 400 * Math.pow(2, attempt));
  const jitter = Math.floor(Math.random() * 250);
  return base + jitter;
}

export function validateAndGroundCriteria(
  rubric: readonly RubricCriterion[],
  aiPayload: AIScreeningPayload,
  sourceResumeText: string
): {
  results: ValidatedCriterionResult[];
  extraLimitations: string[];
} {
  const resultMap = new Map(aiPayload.criterionResults.map((r) => [r.criterionId, r]));
  const extraLimitations: string[] = [];
  const validated: ValidatedCriterionResult[] = [];

  for (const criterion of rubric) {
    const raw = resultMap.get(criterion.criterionId);
    if (!raw) {
      extraLimitations.push(`AI provider omitted criterion "${criterion.name}"; marked UNCLEAR.`);
      validated.push({
        criterionId: criterion.criterionId,
        criterionName: criterion.name,
        weight: criterion.weight,
        rating: null,
        evidenceStatus: 'UNCLEAR',
        evidenceExcerpt: '',
        pageNumber: null,
        explanation: 'Criterion was not returned in provider output and requires manual review.',
        evidenceVerified: false,
      });
      continue;
    }

    if (!ASSESSED_EVIDENCE_STATUSES.has(raw.evidenceStatus)) {
      validated.push({
        criterionId: criterion.criterionId,
        criterionName: criterion.name,
        weight: criterion.weight,
        rating: null,
        evidenceStatus: raw.evidenceStatus,
        evidenceExcerpt: '',
        pageNumber: raw.pageNumber ?? null,
        explanation: raw.explanation,
        evidenceVerified: true,
      });
      continue;
    }

    const excerptVerified = verifyEvidenceExcerpt(raw.evidenceExcerpt, sourceResumeText);
    if (!excerptVerified) {
      // Do not save invented/unsupported evidence as factual evidence or let it affect score
      extraLimitations.push(
        `Evidence excerpt for "${criterion.name}" could not be verified verbatim in resume text and was downgraded to UNCLEAR.`
      );
      validated.push({
        criterionId: criterion.criterionId,
        criterionName: criterion.name,
        weight: criterion.weight,
        rating: null,
        evidenceStatus: 'UNCLEAR',
        evidenceExcerpt: '',
        pageNumber: null,
        explanation: `${raw.explanation} [Automated check: cited excerpt not verified in source text]`,
        evidenceVerified: false,
      });
      continue;
    }

    validated.push({
      criterionId: criterion.criterionId,
      criterionName: criterion.name,
      weight: criterion.weight,
      rating: raw.rating,
      evidenceStatus: raw.evidenceStatus,
      evidenceExcerpt: raw.evidenceExcerpt,
      pageNumber: raw.pageNumber ?? null,
      explanation: raw.explanation,
      evidenceVerified: true,
    });
  }

  return { results: validated, extraLimitations };
}

export class ScreeningOrchestrator {
  private readonly logger: pino.Logger;

  constructor(private readonly config: OrchestratorConfig) {
    this.logger =
      config.logger ??
      pino({
        level: 'silent',
      });
  }

  private async runWithRetries(
    provider: AIProvider,
    input: ScreenResumeInput,
    attemptsLog: OrchestratedScreeningResult['processingMetadata']['attempts']
  ): Promise<{
    payload: AIScreeningPayload;
    provider: string;
    model: string;
  }> {
    if (!provider.isConfigured()) {
      const msg = `${provider.name} is not configured`;
      attemptsLog.push({ provider: provider.name, model: provider.model, ok: false, error: msg, latencyMs: 0 });
      throw new Error(msg);
    }

    let lastError: unknown;
    const totalAttempts = 1 + Math.max(0, this.config.maxRetries);

    for (let attempt = 0; attempt < totalAttempts; attempt++) {
      const attemptStart = Date.now();
      try {
        const out = await provider.screenResume(input, this.config.timeoutMs);
        attemptsLog.push({
          provider: out.metadata.provider,
          model: out.metadata.model,
          ok: true,
          latencyMs: out.metadata.latencyMs,
        });
        return {
          payload: out.payload,
          provider: out.metadata.provider,
          model: out.metadata.model,
        };
      } catch (err: unknown) {
        lastError = err;
        const errMsg = err instanceof Error ? err.message : 'Unknown AI provider error';
        attemptsLog.push({
          provider: provider.name,
          model: provider.model,
          ok: false,
          error: errMsg,
          latencyMs: Date.now() - attemptStart,
        });
        this.logger.warn(
          { provider: provider.name, model: provider.model, attempt: attempt + 1, errMsg },
          'AI screening attempt failed'
        );
        if (attempt < totalAttempts - 1) {
          await sleep(backoffWithJitter(attempt));
        }
      }
    }

    throw lastError instanceof Error ? lastError : new Error('AI provider attempts exhausted');
  }

  async screen(
    rawInput: Omit<ScreenResumeInput, 'redactedResumeText'> & {
      rawResumeText: string;
      candidateHints?: CandidatePiiHints;
    }
  ): Promise<OrchestratedScreeningResult> {
    const startTotal = Date.now();
    const redactedResumeText = redactResumePii(rawInput.rawResumeText, rawInput.candidateHints);
    const input: ScreenResumeInput = {
      ...rawInput,
      redactedResumeText,
    };

    const attempts: OrchestratedScreeningResult['processingMetadata']['attempts'] = [];
    let fallbackUsed = false;
    let fallbackReason: string | undefined;
    let providerOut: { payload: AIScreeningPayload; provider: string; model: string };

    try {
      providerOut = await this.runWithRetries(this.config.primaryProvider, input, attempts);
    } catch (primaryErr: unknown) {
      fallbackUsed = true;
      fallbackReason =
        primaryErr instanceof Error ? primaryErr.message : 'Primary provider failed';

      this.logger.info(
        { primaryProvider: this.config.primaryProvider.name, fallbackProvider: this.config.fallbackProvider.name },
        'Falling back to secondary AI provider'
      );

      providerOut = await this.runWithRetries(this.config.fallbackProvider, input, attempts);
    }

    const { results, extraLimitations } = validateAndGroundCriteria(
      input.rubric,
      providerOut.payload,
      redactedResumeText
    );

    const scoring = calculateDeterministicScore(
      input.rubric,
      results,
      this.config.evidenceCoverageThreshold
    );

    const limitations = [...providerOut.payload.limitations, ...extraLimitations];
    if (scoring.status === 'INSUFFICIENT_EVIDENCE') {
      limitations.push(
        `Evidence coverage (${scoring.evidenceCoverage}%) is below the ${this.config.evidenceCoverageThreshold}% threshold.`
      );
    }

    return {
      provider: providerOut.provider,
      model: providerOut.model,
      criterionResults: results,
      scoring,
      skillAssessment: providerOut.payload.skillAssessment,
      experienceAssessment: providerOut.payload.experienceAssessment,
      missingOrUnclearInfo: providerOut.payload.missingOrUnclearInfo,
      summary: providerOut.payload.summary,
      limitations,
      processingMetadata: {
        attempts,
        fallbackUsed,
        fallbackReason,
        totalLatencyMs: Date.now() - startTotal,
      },
    };
  }
}
