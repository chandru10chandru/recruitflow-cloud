import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { ApplicationModel, ResumeDocumentModel } from '@recruit/db';
import {
  ERROR_CODES,
  PERMISSIONS,
  validateApplicationTransition,
  type ApplicationStatus,
} from '@recruit/shared';
import {
  generateStorageKey,
  validateResumeFile,
  type MalwareScannerAdapter,
  type StorageAdapter,
} from '@recruit/storage';
import { env } from '../config/env.js';
import { requirePermission } from '../middleware/auth.js';
import type { QueueService } from '../queues/queues.js';
import { recordAuditLog } from '../services/auditService.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export function createResumeUploadMiddleware(): RequestHandler {
  const maxBytes = env.MAX_RESUME_SIZE_MB * 1024 * 1024;
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxBytes,
      files: 1,
    },
  });
  return (req, res, next) => {
    upload.single('resume')(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          next(
            new AppError(
              413,
              ERROR_CODES.PAYLOAD_TOO_LARGE,
              `File exceeds maximum size of ${env.MAX_RESUME_SIZE_MB} MB.`
            )
          );
          return;
        }
        next(AppError.validation(err.message));
        return;
      }
      if (err) {
        next(err);
        return;
      }
      next();
    });
  };
}

export async function ingestValidatedResume(params: {
  file: Express.Multer.File;
  organizationId: string;
  candidateId: string;
  applicationId: string;
  retainUntil: Date;
  triggeredBy: string;
  storage: StorageAdapter;
  scanner: MalwareScannerAdapter;
  queueService?: QueueService;
  requestId?: string;
}) {
  const maxBytes = env.MAX_RESUME_SIZE_MB * 1024 * 1024;
  const validation = await validateResumeFile(
    params.file.buffer,
    params.file.originalname,
    maxBytes
  );
  if (!validation.valid || !validation.fileType || !validation.fileHash) {
    throw new AppError(
      415,
      ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
      validation.error ?? 'Invalid resume file.'
    );
  }

  const scanResult = await params.scanner.scan(params.file.buffer);
  if (!scanResult.clean) {
    throw new AppError(
      422,
      ERROR_CODES.SECURITY_CHECK_FAILED,
      `Resume failed security inspection (${scanResult.threat ?? 'unsafe content'}).`
    );
  }

  const storageKey = generateStorageKey(params.organizationId, validation.fileType);
  const contentType =
    validation.fileType === 'pdf'
      ? 'application/pdf'
      : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  await params.storage.putObject(storageKey, params.file.buffer, contentType);

  const resumeDoc = await ResumeDocumentModel.create({
    organizationId: params.organizationId,
    candidateId: params.candidateId,
    applicationId: params.applicationId,
    originalFilename: validation.sanitizedOriginalName ?? params.file.originalname,
    generatedStorageKey: storageKey,
    storageProvider: params.storage.provider,
    fileType: validation.fileType,
    fileSize: params.file.size,
    fileHash: validation.fileHash,
    parsingStatus: 'PENDING',
    safetyCheckStatus: 'PASSED',
    retainUntil: params.retainUntil,
  });

  const application = await ApplicationModel.findById(params.applicationId);
  if (application) {
    application.resumeDocumentId = resumeDoc._id;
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
        changedBy: params.triggeredBy,
        actorType: 'SYSTEM',
        reason: 'Resume uploaded and queued for parsing',
        changedAt: new Date(),
      });
    }
    await application.save();
  }

  if (params.queueService) {
    await params.queueService.enqueueResumeParsing({
      organizationId: params.organizationId,
      applicationId: params.applicationId,
      resumeDocumentId: resumeDoc._id.toString(),
      triggeredBy: params.triggeredBy,
    });
  }

  await recordAuditLog({
    organizationId: resumeDoc.organizationId,
    userId: params.triggeredBy,
    action: 'RESUME_UPLOADED',
    entityType: 'ResumeDocument',
    entityId: resumeDoc._id.toString(),
    newValue: {
      fileType: resumeDoc.fileType,
      fileSize: resumeDoc.fileSize,
      fileHash: resumeDoc.fileHash,
    },
    metadata: { requestId: params.requestId },
  });

  return resumeDoc;
}

export function createResumesRouter(deps: {
  storage: StorageAdapter;
  scanner: MalwareScannerAdapter;
  queueService?: QueueService;
}): Router {
  const router = Router();
  const uploadMw = createResumeUploadMiddleware();

  // POST /api/v1/applications/:id/resume
  router.post(
    '/applications/:id/resume',
    requirePermission(PERMISSIONS.RESUMES_UPLOAD),
    uploadMw,
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const userId = req.authUser!.clerkUserId;
      if (!req.file) {
        throw AppError.validation('A PDF or DOCX file in the "resume" field is required.');
      }

      const application = await ApplicationModel.findOne({
        _id: req.params.id,
        organizationId: orgId,
      }).lean();
      if (!application) {
        throw AppError.notFound('Application not found');
      }

      const retainUntil = new Date(Date.now() + env.RESUME_RETENTION_DAYS * 86400 * 1000);
      const resumeDoc = await ingestValidatedResume({
        file: req.file,
        organizationId: orgId.toString(),
        candidateId: application.candidateId.toString(),
        applicationId: application._id.toString(),
        retainUntil,
        triggeredBy: userId,
        storage: deps.storage,
        scanner: deps.scanner,
        queueService: deps.queueService,
        requestId: req.requestId,
      });

      res.status(202).json({
        success: true,
        data: {
          resumeDocumentId: resumeDoc._id,
          parsingStatus: resumeDoc.parsingStatus,
          fileType: resumeDoc.fileType,
          fileSize: resumeDoc.fileSize,
          fileHash: resumeDoc.fileHash,
        },
      });
    })
  );

  // GET /api/v1/resumes/:id
  router.get(
    '/resumes/:id',
    requirePermission(PERMISSIONS.CANDIDATES_READ),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const resume = await ResumeDocumentModel.findOne({
        _id: req.params.id,
        organizationId: orgId,
      }).lean();

      if (!resume) throw AppError.notFound('Resume document not found');
      res.json({ success: true, data: resume });
    })
  );

  // GET /api/v1/resumes/:id/download
  router.get(
    '/resumes/:id/download',
    requirePermission(PERMISSIONS.RESUMES_DOWNLOAD),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const resume = await ResumeDocumentModel.findOne({
        _id: req.params.id,
        organizationId: orgId,
      }).lean();

      if (!resume) throw AppError.notFound('Resume document not found');

      await recordAuditLog({
        organizationId: orgId,
        userId: req.authUser!.clerkUserId,
        action: 'RESUME_DOWNLOADED',
        entityType: 'ResumeDocument',
        entityId: resume._id.toString(),
        metadata: { requestId: req.requestId },
      });

      if (deps.storage.provider === 's3' && deps.storage.getSignedDownloadUrl && req.query.mode === 'url') {
        const signedUrl = await deps.storage.getSignedDownloadUrl(
          resume.generatedStorageKey,
          300,
          resume.originalFilename
        );
        res.json({ success: true, data: { signedUrl, expiresInSeconds: 300 } });
        return;
      }

      const fileBuffer = await deps.storage.getObjectBuffer(resume.generatedStorageKey);
      const mimeType =
        resume.fileType === 'pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

      res.setHeader('Content-Type', mimeType);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${resume.originalFilename.replace(/"/g, '')}"`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(fileBuffer);
    })
  );

  return router;
}
