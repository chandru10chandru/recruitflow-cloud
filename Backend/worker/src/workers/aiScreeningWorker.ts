import { Worker, type Job as BullJob } from 'bullmq';
import type { Redis } from 'ioredis';
import {
  GeminiProvider,
  OpenRouterProvider,
  ScreeningOrchestrator,
} from '@recruit/ai';
import {
  ApplicationModel,
  AuditLogModel,
  CandidateModel,
  JobModel,
  OrganizationModel,
  ResumeDocumentModel,
  ScreeningRunModel,
} from '@recruit/db';
import {
  validateApplicationTransition,
  type ApplicationStatus,
  type RubricCriterion,
} from '@recruit/shared';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

export interface AiScreeningPayload {
  organizationId: string;
  applicationId: string;
  screeningRunId: string;
  triggeredBy: string;
}

export function createDefaultOrchestrator(coverageThreshold: number): ScreeningOrchestrator {
  return new ScreeningOrchestrator({
    primaryProvider: new GeminiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL),
    fallbackProvider: new OpenRouterProvider(env.OPENROUTER_API_KEY, env.OPENROUTER_MODEL),
    timeoutMs: env.AI_TIMEOUT_MS,
    maxRetries: env.AI_MAX_RETRIES,
    evidenceCoverageThreshold: coverageThreshold,
    logger,
  });
}

export async function processAiScreeningJob(
  payload: AiScreeningPayload,
  orchestratorFactory: (threshold: number) => ScreeningOrchestrator = createDefaultOrchestrator
): Promise<{ status: string }> {
  const screeningRun = await ScreeningRunModel.findOne({
    _id: payload.screeningRunId,
    organizationId: payload.organizationId,
  });

  if (!screeningRun) {
    throw new Error(`ScreeningRun ${payload.screeningRunId} not found`);
  }

  // Idempotent guard
  if (screeningRun.status === 'COMPLETED' || screeningRun.status === 'INSUFFICIENT_EVIDENCE') {
    return { status: screeningRun.status };
  }

  const [job, candidate, application, resume, org] = await Promise.all([
    JobModel.findOne({ _id: screeningRun.jobId, organizationId: payload.organizationId }).lean(),
    CandidateModel.findOne({
      _id: screeningRun.candidateId,
      organizationId: payload.organizationId,
    }).lean(),
    ApplicationModel.findOne({
      _id: screeningRun.applicationId,
      organizationId: payload.organizationId,
    }),
    ResumeDocumentModel.findOne({
      _id: screeningRun.resumeDocumentId,
      organizationId: payload.organizationId,
    }).lean(),
    OrganizationModel.findById(payload.organizationId).lean(),
  ]);

  if (!job || !candidate || !application || !resume) {
    screeningRun.status = 'FAILED';
    screeningRun.errorMessage = 'Required job, candidate, application, or resume record not found.';
    await screeningRun.save();
    return { status: 'FAILED' };
  }

  if (resume.parsingStatus !== 'EXTRACTED' || !resume.extractedText) {
    screeningRun.status = 'FAILED';
    screeningRun.errorMessage = `Resume is not ready for screening (parsingStatus=${resume.parsingStatus}).`;
    await screeningRun.save();
    return { status: 'FAILED' };
  }

  screeningRun.status = 'RUNNING';
  const startedAt = new Date();
  await screeningRun.save();

  const threshold = org?.settings?.evidenceCoverageThreshold ?? env.EVIDENCE_COVERAGE_THRESHOLD;
  const orchestrator = orchestratorFactory(threshold);

  try {
    const result = await orchestrator.screen({
      jobTitle: job.title,
      jobDescription: job.description,
      requiredSkills: job.requiredSkills,
      preferredSkills: job.preferredSkills,
      requiredExperience: job.requiredExperience,
      qualifications: job.qualifications,
      rubric: job.screeningRubric as unknown as RubricCriterion[],
      rubricVersion: screeningRun.rubricVersion,
      promptVersion: screeningRun.promptVersion,
      rawResumeText: resume.extractedText,
      extractedPages: (resume.extractedPages ?? []).map((p) => ({
        pageNumber: p.pageNumber,
        text: p.text ?? '',
      })),
      candidateHints: {
        fullName: candidate.fullName,
        email: candidate.email,
        phone: candidate.phone,
      },
    });

    screeningRun.provider = result.provider;
    screeningRun.set('model', result.model);
    screeningRun.status = result.scoring.status;
    screeningRun.set('criterionResults', result.criterionResults);
    screeningRun.overallScore = result.scoring.overallScore;
    screeningRun.evidenceCoverage = result.scoring.evidenceCoverage;
    screeningRun.assessedWeight = result.scoring.assessedWeight;
    screeningRun.totalRubricWeight = result.scoring.totalRubricWeight;
    screeningRun.skillAssessment = result.skillAssessment;
    screeningRun.experienceAssessment = result.experienceAssessment;
    screeningRun.missingOrUnclearInfo = result.missingOrUnclearInfo;
    screeningRun.summary = result.summary;
    screeningRun.limitations = result.limitations;
    screeningRun.errorMessage = '';
    screeningRun.processingMetadata = {
      ...result.processingMetadata,
      startedAt,
      completedAt: new Date(),
    };
    await screeningRun.save();

    // Update application to SCREENED or REVIEW_NEEDED (never auto-shortlist/reject/hire)
    const targetAppStatus: ApplicationStatus =
      result.scoring.status === 'INSUFFICIENT_EVIDENCE' ? 'REVIEW_NEEDED' : 'SCREENED';
    const check = validateApplicationTransition(
      application.status as ApplicationStatus,
      targetAppStatus,
      'SYSTEM'
    );
    application.latestScreeningRunId = screeningRun._id;
    if (check.allowed) {
      const prev = application.status;
      application.status = targetAppStatus;
      application.statusHistory.push({
        from: prev,
        to: targetAppStatus,
        changedBy: 'worker:ai-screener',
        actorType: 'SYSTEM',
        reason:
          targetAppStatus === 'REVIEW_NEEDED'
            ? 'AI screening completed with insufficient evidence coverage'
            : 'AI screening completed',
        changedAt: new Date(),
      });
    }
    await application.save();

    await AuditLogModel.create({
      organizationId: screeningRun.organizationId,
      userId: payload.triggeredBy || 'system',
      action: 'SCREENING_COMPLETED',
      entityType: 'ScreeningRun',
      entityId: screeningRun._id.toString(),
      newValue: {
        status: screeningRun.status,
        provider: screeningRun.provider,
        model: screeningRun.model,
        overallScore: screeningRun.overallScore,
        evidenceCoverage: screeningRun.evidenceCoverage,
      },
      timestamp: new Date(),
    });

    return { status: screeningRun.status };
  } catch (err: unknown) {
    const safeErrorMessage =
      'AI screening failed across primary and fallback providers. Please retry or review manually.';
    logger.error(
      {
        screeningRunId: screeningRun._id.toString(),
        err: err instanceof Error ? err.message : 'Unknown screening error',
      },
      'AI screening run failed'
    );

    screeningRun.status = 'FAILED';
    screeningRun.errorMessage = safeErrorMessage;
    screeningRun.processingMetadata = {
      startedAt,
      completedAt: new Date(),
      failureDetail: err instanceof Error ? err.message : 'Unknown error',
    };
    await screeningRun.save();

    const check = validateApplicationTransition(
      application.status as ApplicationStatus,
      'REVIEW_NEEDED',
      'SYSTEM'
    );
    if (check.allowed) {
      const prev = application.status;
      application.status = 'REVIEW_NEEDED';
      application.statusHistory.push({
        from: prev,
        to: 'REVIEW_NEEDED',
        changedBy: 'worker:ai-screener',
        actorType: 'SYSTEM',
        reason: 'AI screening failed; manual review needed',
        changedAt: new Date(),
      });
      await application.save();
    }

    throw err;
  }
}

export function startAiScreeningWorker(
  connection: Redis,
  concurrency: number
): Worker<AiScreeningPayload> {
  const worker = new Worker<AiScreeningPayload>(
    'ai-screening',
    async (job: BullJob<AiScreeningPayload>) => {
      logger.info(
        { jobId: job.id, screeningRunId: job.data.screeningRunId },
        'Processing AI screening job'
      );
      return processAiScreeningJob(job.data);
    },
    {
      connection,
      concurrency,
    }
  );

  worker.on('failed', (job, err) => {
    logger.error(
      { jobId: job?.id, screeningRunId: job?.data?.screeningRunId, err: err.message },
      'AI screening job failed'
    );
  });

  return worker;
}
