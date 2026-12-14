import { Router } from 'express';
import mongoose from 'mongoose';
import { ApplicationModel, JobModel } from '@recruit/db';
import {
  PERMISSIONS,
  createJobSchema,
  normalizeRubricEqual,
  paginationQuerySchema,
  slugify,
  updateJobSchema,
  type RubricCriterion,
} from '@recruit/shared';
import { requirePermission } from '../middleware/auth.js';
import { validateBody } from '../middleware/security.js';
import { recordAuditLog } from '../services/auditService.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

async function generateUniqueJobSlug(title: string): Promise<string> {
  const base = slugify(title) || 'job';
  const existing = await JobModel.findOne({ slug: base }).lean();
  if (!existing) return base;
  return `${base}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createJobsRouter(): Router {
  const router = Router();

  router.get(
    '/',
    requirePermission(PERMISSIONS.JOBS_READ),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const parsed = paginationQuerySchema.parse(req.query);
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const department = typeof req.query.department === 'string' ? req.query.department : undefined;

      const filter: Record<string, unknown> = { organizationId: orgId };
      if (status) filter.status = status;
      if (department) filter.department = department;
      if (parsed.search) {
        const regex = new RegExp(parsed.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        filter.$or = [{ title: regex }, { department: regex }, { location: regex }];
      }

      const skip = (parsed.page - 1) * parsed.limit;
      const [jobs, total] = await Promise.all([
        JobModel.find(filter)
          .sort({ [parsed.sortBy || 'createdAt']: parsed.sortOrder === 'asc' ? 1 : -1 })
          .skip(skip)
          .limit(parsed.limit)
          .lean(),
        JobModel.countDocuments(filter),
      ]);

      const jobIds = jobs.map((j) => j._id);
      const statusCountsAgg = await ApplicationModel.aggregate<{
        _id: { jobId: mongoose.Types.ObjectId; status: string };
        count: number;
      }>([
        { $match: { organizationId: orgId, jobId: { $in: jobIds } } },
        { $group: { _id: { jobId: '$jobId', status: '$status' }, count: { $sum: 1 } } },
      ]);

      const countsByJob = new Map<string, { total: number; byStatus: Record<string, number> }>();
      for (const row of statusCountsAgg) {
        const key = row._id.jobId.toString();
        const entry = countsByJob.get(key) ?? { total: 0, byStatus: {} };
        entry.byStatus[row._id.status] = row.count;
        entry.total += row.count;
        countsByJob.set(key, entry);
      }

      const enriched = jobs.map((job) => ({
        ...job,
        applicationCounts: countsByJob.get(job._id.toString()) ?? { total: 0, byStatus: {} },
      }));

      res.json({
        success: true,
        data: enriched,
        meta: {
          page: parsed.page,
          limit: parsed.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / parsed.limit)),
        },
      });
    })
  );

  router.post(
    '/',
    requirePermission(PERMISSIONS.JOBS_CREATE),
    validateBody(createJobSchema),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const userId = req.authUser!.clerkUserId;
      const body = req.body as ReturnType<typeof createJobSchema.parse>;

      const slug = await generateUniqueJobSlug(body.title);
      const initialStatus = body.status ?? 'DRAFT';

      const job = await JobModel.create({
        ...body,
        organizationId: orgId,
        slug,
        status: initialStatus,
        rubricVersion: 1,
        createdBy: userId,
        publishedAt: initialStatus === 'PUBLISHED' ? new Date() : null,
      });

      await recordAuditLog({
        organizationId: orgId,
        userId,
        action: 'JOB_CREATED',
        entityType: 'Job',
        entityId: job._id.toString(),
        newValue: { title: job.title, status: job.status, rubricVersion: job.rubricVersion },
        metadata: { requestId: req.requestId },
      });

      res.status(201).json({ success: true, data: job });
    })
  );

  router.get(
    '/:id',
    requirePermission(PERMISSIONS.JOBS_READ),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const job = await JobModel.findOne({ _id: req.params.id, organizationId: orgId }).lean();
      if (!job) throw AppError.notFound('Job not found');

      const countsAgg = await ApplicationModel.aggregate<{ _id: string; count: number }>([
        { $match: { organizationId: orgId, jobId: job._id } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]);

      const byStatus: Record<string, number> = {};
      let total = 0;
      for (const row of countsAgg) {
        byStatus[row._id] = row.count;
        total += row.count;
      }

      res.json({
        success: true,
        data: {
          ...job,
          applicationCounts: { total, byStatus },
        },
      });
    })
  );

  router.patch(
    '/:id',
    requirePermission(PERMISSIONS.JOBS_UPDATE),
    validateBody(updateJobSchema),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const userId = req.authUser!.clerkUserId;
      const existing = await JobModel.findOne({ _id: req.params.id, organizationId: orgId });
      if (!existing) throw AppError.notFound('Job not found');

      const updates = req.body as ReturnType<typeof updateJobSchema.parse>;
      const oldSnapshot = {
        title: existing.title,
        status: existing.status,
        rubricVersion: existing.rubricVersion,
      };

      let newRubricVersion = existing.rubricVersion;
      if (updates.screeningRubric) {
        const changed = !normalizeRubricEqual(
          existing.screeningRubric as unknown as RubricCriterion[],
          updates.screeningRubric
        );
        if (changed && existing.status === 'PUBLISHED') {
          newRubricVersion += 1;
        }
      }

      Object.assign(existing, updates, { rubricVersion: newRubricVersion });
      await existing.save();

      await recordAuditLog({
        organizationId: orgId,
        userId,
        action: 'JOB_UPDATED',
        entityType: 'Job',
        entityId: existing._id.toString(),
        oldValue: oldSnapshot,
        newValue: {
          title: existing.title,
          status: existing.status,
          rubricVersion: existing.rubricVersion,
        },
        metadata: { requestId: req.requestId },
      });

      res.json({ success: true, data: existing });
    })
  );

  router.delete(
    '/:id',
    requirePermission(PERMISSIONS.JOBS_DELETE),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const userId = req.authUser!.clerkUserId;
      const job = await JobModel.findOne({ _id: req.params.id, organizationId: orgId }).lean();
      if (!job) throw AppError.notFound('Job not found');

      const appCount = await ApplicationModel.countDocuments({
        organizationId: orgId,
        jobId: job._id,
      });
      if (appCount > 0) {
        throw AppError.conflict(
          'Cannot delete a job that has existing applications. Close the job instead.'
        );
      }

      await JobModel.deleteOne({ _id: job._id, organizationId: orgId });

      await recordAuditLog({
        organizationId: orgId,
        userId,
        action: 'JOB_DELETED',
        entityType: 'Job',
        entityId: job._id.toString(),
        oldValue: { title: job.title, status: job.status },
        metadata: { requestId: req.requestId },
      });

      res.json({ success: true, data: { deleted: true } });
    })
  );

  async function transitionJobStatus(
    jobId: string | undefined,
    orgId: mongoose.Types.ObjectId,
    userId: string,
    targetStatus: 'PUBLISHED' | 'PAUSED' | 'CLOSED',
    requestId?: string
  ) {
    const job = await JobModel.findOne({ _id: jobId, organizationId: orgId });
    if (!job) throw AppError.notFound('Job not found');

    const prevStatus = job.status;
    job.status = targetStatus;
    if (targetStatus === 'PUBLISHED' && !job.publishedAt) {
      job.publishedAt = new Date();
    }
    await job.save();

    await recordAuditLog({
      organizationId: orgId,
      userId,
      action: `JOB_${targetStatus}`,
      entityType: 'Job',
      entityId: job._id.toString(),
      oldValue: { status: prevStatus },
      newValue: { status: targetStatus },
      metadata: { requestId },
    });

    return job;
  }

  router.post(
    '/:id/publish',
    requirePermission(PERMISSIONS.JOBS_LIFECYCLE),
    asyncHandler(async (req, res) => {
      const job = await transitionJobStatus(
        String(req.params.id ?? ''),
        req.orgContext!.organizationId,
        req.authUser!.clerkUserId,
        'PUBLISHED',
        req.requestId
      );
      res.json({ success: true, data: job });
    })
  );

  router.post(
    '/:id/pause',
    requirePermission(PERMISSIONS.JOBS_LIFECYCLE),
    asyncHandler(async (req, res) => {
      const job = await transitionJobStatus(
        String(req.params.id ?? ''),
        req.orgContext!.organizationId,
        req.authUser!.clerkUserId,
        'PAUSED',
        req.requestId
      );
      res.json({ success: true, data: job });
    })
  );

  router.post(
    '/:id/close',
    requirePermission(PERMISSIONS.JOBS_LIFECYCLE),
    asyncHandler(async (req, res) => {
      const job = await transitionJobStatus(
        String(req.params.id ?? ''),
        req.orgContext!.organizationId,
        req.authUser!.clerkUserId,
        'CLOSED',
        req.requestId
      );
      res.json({ success: true, data: job });
    })
  );

  return router;
}
