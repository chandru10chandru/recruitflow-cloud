import { Worker, type Job as BullJob } from 'bullmq';
import type { Redis } from 'ioredis';
import { ApplicationModel, AuditLogModel, ResumeDocumentModel } from '@recruit/db';
import { validateApplicationTransition, type ApplicationStatus } from '@recruit/shared';
import type { StorageAdapter } from '@recruit/storage';
import { logger } from '../config/logger.js';
import { extractResumeContent } from '../processors/resumeExtractor.js';

export interface ResumeParsingPayload {
  organizationId: string;
  applicationId: string;
  resumeDocumentId: string;
  triggeredBy: string;
}

export async function processResumeParsingJob(
  payload: ResumeParsingPayload,
  storage: StorageAdapter
): Promise<{ status: string }> {
  const resume = await ResumeDocumentModel.findOne({
    _id: payload.resumeDocumentId,
    organizationId: payload.organizationId,
  });

  if (!resume) {
    throw new Error(`ResumeDocument ${payload.resumeDocumentId} not found`);
  }

  if (resume.safetyCheckStatus !== 'PASSED') {
    resume.parsingStatus = 'FAILED';
    resume.parsingError = 'Document has not passed safety verification.';
    await resume.save();
    return { status: 'FAILED' };
  }

  // Idempotent guard if already extracted cleanly
  if (resume.parsingStatus === 'EXTRACTED' && resume.extractedText.length > 0) {
    return { status: 'EXTRACTED' };
  }

  resume.parsingStatus = 'PARSING';
  await resume.save();

  try {
    const buffer = await storage.getObjectBuffer(resume.generatedStorageKey);
    const extracted = await extractResumeContent(buffer, resume.fileType as 'pdf' | 'docx');

    resume.extractedText = extracted.extractedText;
    resume.set('extractedPages', extracted.extractedPages);
    resume.set('structuredProfile', extracted.structuredProfile);

    if (extracted.isScannedOrUnreadable) {
      resume.parsingStatus = 'NEEDS_OCR_OR_MANUAL_REVIEW';
      resume.parsingError =
        'Document contains insufficient selectable text (possible scanned PDF). Requires OCR or manual review.';
      await resume.save();

      const application = await ApplicationModel.findById(payload.applicationId);
      if (application) {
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
            changedBy: 'worker:resume-parser',
            actorType: 'SYSTEM',
            reason: 'Resume appears scanned or unreadable; manual review required',
            changedAt: new Date(),
          });
          await application.save();
        }
      }
    } else {
      resume.parsingStatus = 'EXTRACTED';
      resume.parsingError = '';
      await resume.save();
    }

    await AuditLogModel.create({
      organizationId: resume.organizationId,
      userId: payload.triggeredBy || 'system',
      action: 'RESUME_PROCESSED',
      entityType: 'ResumeDocument',
      entityId: resume._id.toString(),
      newValue: {
        parsingStatus: resume.parsingStatus,
        pageCount: extracted.extractedPages.length,
      },
      timestamp: new Date(),
    });

    return { status: resume.parsingStatus };
  } catch (err: unknown) {
    resume.parsingStatus = 'FAILED';
    resume.parsingError = err instanceof Error ? err.message : 'Resume extraction failed';
    await resume.save();

    const application = await ApplicationModel.findById(payload.applicationId);
    if (application) {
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
          changedBy: 'worker:resume-parser',
          actorType: 'SYSTEM',
          reason: 'Resume parsing failed; manual review required',
          changedAt: new Date(),
        });
        await application.save();
      }
    }

    throw err;
  }
}

export function startResumeParsingWorker(
  connection: Redis,
  storage: StorageAdapter,
  concurrency: number
): Worker<ResumeParsingPayload> {
  const worker = new Worker<ResumeParsingPayload>(
    'resume-parsing',
    async (job: BullJob<ResumeParsingPayload>) => {
      logger.info(
        { jobId: job.id, resumeDocumentId: job.data.resumeDocumentId },
        'Processing resume parsing job'
      );
      return processResumeParsingJob(job.data, storage);
    },
    {
      connection,
      concurrency,
    }
  );

  worker.on('failed', (job, err) => {
    logger.error(
      { jobId: job?.id, resumeDocumentId: job?.data?.resumeDocumentId, err: err.message },
      'Resume parsing job failed'
    );
  });

  return worker;
}
