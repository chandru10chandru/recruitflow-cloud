import { createHash } from 'node:crypto';
import { Router } from 'express';
import {
  ApplicationModel,
  JobModel,
  ResumeDocumentModel,
  ScreeningRunModel,
} from '@recruit/db';
import {
  PERMISSIONS,
  triggerScreeningSchema,
  validateApplicationTransition,
  type ApplicationStatus,
} from '@recruit/shared';
import { env } from '../config/env.js';
import { requirePermission } from '../middleware/auth.js';
import { validateBody } from '../middleware/security.js';
import type { QueueService } from '../queues/queues.js';
import { recordAuditLog } from '../services/auditService.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export function buildScreeningIdempotencyKey(params: {
  applicationId: string;
  fileHash: string;
  rubricVersion: number;
  promptVersion: string;
}): string {
  return createHash('sha256')
    .update(
      `${params.applicationId}:${params.fileHash}:${params.rubricVersion}:${params.promptVersion}`
    )
    .digest('hex');
}

export function createScreeningRouter(queueService?: QueueService): Router {
  const router = Router();

  // POST /api/v1/applications/:id/screen
  router.post(
    '/applications/:id/screen',
    requirePermission(PERMISSIONS.SCREENING_START),
    validateBody(triggerScreeningSchema),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const userId = req.authUser!.clerkUserId;
      const { forceReRun } = req.body as { forceReRun?: boolean };

      const application = await ApplicationModel.findOne({
        _id: req.params.id,
        organizationId: orgId,
      });
      if (!application) throw AppError.notFound('Application not found');

      if (!application.resumeDocumentId) {
        throw AppError.validation('Upload a resume before starting AI screening');
      }

      const [job, resume] = await Promise.all([
        JobModel.findOne({ _id: application.jobId, organizationId: orgId }).lean(),
        ResumeDocumentModel.findOne({
          _id: application.resumeDocumentId,
          organizationId: orgId,
        })
          .select('-extractedText -extractedPages')
          .lean(),
      ]);

      if (!job) throw AppError.notFound('Associated job not found');
      if (!resume) throw AppError.notFound('Associated resume document not found');

      if (resume.parsingStatus !== 'EXTRACTED') {
        throw AppError.conflict(
          `Cannot start AI screening while resume parsingStatus is ${resume.parsingStatus}`
        );
      }

      const idempotencyKey = buildScreeningIdempotencyKey({
        applicationId: application._id.toString(),
        fileHash: resume.fileHash,
        rubricVersion: job.rubricVersion,
        promptVersion: env.SCREENING_PROMPT_VERSION,
      });

      if (!forceReRun) {
        const existingRun = await ScreeningRunModel.findOne({
          organizationId: orgId,
          applicationId: application._id,
          idempotencyKey,
          status: { $in: ['QUEUED', 'RUNNING', 'COMPLETED', 'INSUFFICIENT_EVIDENCE'] },
        })
          .sort({ createdAt: -1 })
          .lean();

        if (existingRun) {
          res.status(200).json({
            success: true,
            data: {
              screeningRunId: existingRun._id,
              status: existingRun.status,
              idempotentHit: true,
            },
          });
          return;
        }
      }

      const screeningRun = await ScreeningRunModel.create({
        organizationId: orgId,
        jobId: job._id,
        candidateId: application.candidateId,
        applicationId: application._id,
        resumeDocumentId: resume._id,
        rubricVersion: job.rubricVersion,
        promptVersion: env.SCREENING_PROMPT_VERSION,
        idempotencyKey: forceReRun ? `${idempotencyKey}:${Date.now()}` : idempotencyKey,
        status: 'QUEUED',
        totalRubricWeight: 100,
      });

      application.latestScreeningRunId = screeningRun._id;
      const transition = validateApplicationTransition(
        application.status as ApplicationStatus,
        'PROCESSING',
        'SYSTEM'
      );
      if (transition.allowed) {
        const prev = application.status;
        application.status = 'PROCESSING';
        application.statusHistory.push({
          from: prev,
          to: 'PROCESSING',
          changedBy: userId,
          actorType: 'SYSTEM',
          reason: 'Queued for AI screening',
          changedAt: new Date(),
        });
      }
      await application.save();

      if (queueService) {
        await queueService.enqueueAiScreening({
          organizationId: orgId.toString(),
          applicationId: application._id.toString(),
          screeningRunId: screeningRun._id.toString(),
          triggeredBy: userId,
        });
      }

      await recordAuditLog({
        organizationId: orgId,
        userId,
        action: 'SCREENING_QUEUED',
        entityType: 'ScreeningRun',
        entityId: screeningRun._id.toString(),
        newValue: {
          applicationId: application._id.toString(),
          rubricVersion: job.rubricVersion,
          promptVersion: env.SCREENING_PROMPT_VERSION,
        },
        metadata: { requestId: req.requestId },
      });

      res.status(202).json({
        success: true,
        data: {
          screeningRunId: screeningRun._id,
          status: screeningRun.status,
          idempotentHit: false,
        },
      });
    })
  );

  // GET /api/v1/screening/:id
  router.get(
    '/screening/:id',
    requirePermission(PERMISSIONS.SCREENING_READ),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const run = await ScreeningRunModel.findOne({
        _id: req.params.id,
        organizationId: orgId,
      })
        .populate('jobId', 'title department rubricVersion screeningRubric')
        .populate('candidateId', 'fullName email location')
        .populate('applicationId', 'status')
        .lean();

      if (!run) throw AppError.notFound('Screening run not found');
      res.json({ success: true, data: run });
    })
  );

  // GET /api/v1/applications/:id/screening-history
  router.get(
    '/applications/:id/screening-history',
    requirePermission(PERMISSIONS.SCREENING_READ),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const history = await ScreeningRunModel.find({
        organizationId: orgId,
        applicationId: req.params.id,
      })
        .sort({ createdAt: -1 })
        .lean();

      res.json({ success: true, data: history });
    })
  );

  return router;
}
