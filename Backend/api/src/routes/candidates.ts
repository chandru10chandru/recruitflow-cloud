import { Router } from 'express';
import {
  ApplicationModel,
  CandidateModel,
  OrganizationModel,
  ResumeDocumentModel,
  ScreeningRunModel,
} from '@recruit/db';
import {
  PERMISSIONS,
  createCandidateSchema,
  normalizeEmail,
  paginationQuerySchema,
  updateCandidateSchema,
} from '@recruit/shared';
import { requirePermission } from '../middleware/auth.js';
import { validateBody } from '../middleware/security.js';
import { recordAuditLog } from '../services/auditService.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export function createCandidatesRouter(
  onDeleteResumeFiles?: (storageKeys: string[]) => Promise<void>
): Router {
  const router = Router();

  router.get(
    '/',
    requirePermission(PERMISSIONS.CANDIDATES_READ),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const parsed = paginationQuerySchema.parse(req.query);
      const filter: Record<string, unknown> = { organizationId: orgId };

      if (typeof req.query.source === 'string' && req.query.source) {
        filter.source = req.query.source;
      }
      if (parsed.search) {
        const regex = new RegExp(parsed.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        filter.$or = [{ fullName: regex }, { email: regex }, { location: regex }];
      }

      const skip = (parsed.page - 1) * parsed.limit;
      const [candidates, total] = await Promise.all([
        CandidateModel.find(filter)
          .sort({ [parsed.sortBy || 'createdAt']: parsed.sortOrder === 'asc' ? 1 : -1 })
          .skip(skip)
          .limit(parsed.limit)
          .lean(),
        CandidateModel.countDocuments(filter),
      ]);

      const candidateIds = candidates.map((c) => c._id);
      const appCounts = await ApplicationModel.aggregate<{ _id: string; count: number }>([
        { $match: { organizationId: orgId, candidateId: { $in: candidateIds } } },
        { $group: { _id: { $toString: '$candidateId' }, count: { $sum: 1 } } },
      ]);
      const countMap = new Map(appCounts.map((r) => [r._id, r.count]));

      res.json({
        success: true,
        data: candidates.map((c) => ({
          ...c,
          applicationCount: countMap.get(c._id.toString()) ?? 0,
        })),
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
    requirePermission(PERMISSIONS.CANDIDATES_CREATE),
    validateBody(createCandidateSchema),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const userId = req.authUser!.clerkUserId;
      const body = req.body as ReturnType<typeof createCandidateSchema.parse>;
      const email = normalizeEmail(body.email);

      const existing = await CandidateModel.findOne({ organizationId: orgId, email }).lean();
      if (existing) {
        throw AppError.conflict('A candidate with this email already exists in your organization');
      }

      const org = await OrganizationModel.findById(orgId).lean();
      const retentionDays = org?.settings?.resumeRetentionDays ?? 365;
      const retainUntil = new Date(Date.now() + retentionDays * 86400 * 1000);

      const candidate = await CandidateModel.create({
        ...body,
        email,
        organizationId: orgId,
        consent: {
          granted: body.consent?.granted ?? true,
          grantedAt: body.consent?.granted ? new Date() : null,
          policyVersion: body.consent?.policyVersion ?? '1.0',
        },
        retainUntil,
      });

      await recordAuditLog({
        organizationId: orgId,
        userId,
        action: 'CANDIDATE_CREATED',
        entityType: 'Candidate',
        entityId: candidate._id.toString(),
        newValue: { email: candidate.email, source: candidate.source },
        metadata: { requestId: req.requestId },
      });

      res.status(201).json({ success: true, data: candidate });
    })
  );

  router.get(
    '/:id',
    requirePermission(PERMISSIONS.CANDIDATES_READ),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const candidate = await CandidateModel.findOne({
        _id: req.params.id,
        organizationId: orgId,
      }).lean();
      if (!candidate) throw AppError.notFound('Candidate not found');

      const [applications, resumes] = await Promise.all([
        ApplicationModel.find({ organizationId: orgId, candidateId: candidate._id })
          .populate('jobId', 'title department location status')
          .populate('latestScreeningRunId', 'overallScore evidenceCoverage status provider model createdAt')
          .sort({ createdAt: -1 })
          .lean(),
        ResumeDocumentModel.find({ organizationId: orgId, candidateId: candidate._id })
          .select('-extractedText -extractedPages')
          .sort({ createdAt: -1 })
          .lean(),
      ]);

      res.json({
        success: true,
        data: {
          candidate,
          applications,
          resumes,
        },
      });
    })
  );

  router.patch(
    '/:id',
    requirePermission(PERMISSIONS.CANDIDATES_UPDATE),
    validateBody(updateCandidateSchema),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const userId = req.authUser!.clerkUserId;
      const existing = await CandidateModel.findOne({
        _id: req.params.id,
        organizationId: orgId,
      });
      if (!existing) throw AppError.notFound('Candidate not found');

      const updates = req.body as ReturnType<typeof updateCandidateSchema.parse>;
      if (updates.email) {
        const normalized = normalizeEmail(updates.email);
        const dup = await CandidateModel.findOne({
          organizationId: orgId,
          email: normalized,
          _id: { $ne: existing._id },
        }).lean();
        if (dup) {
          throw AppError.conflict('Another candidate in this organization uses that email');
        }
        updates.email = normalized;
      }

      const oldSnap = { fullName: existing.fullName, email: existing.email };
      Object.assign(existing, updates);
      await existing.save();

      await recordAuditLog({
        organizationId: orgId,
        userId,
        action: 'CANDIDATE_UPDATED',
        entityType: 'Candidate',
        entityId: existing._id.toString(),
        oldValue: oldSnap,
        newValue: { fullName: existing.fullName, email: existing.email },
        metadata: { requestId: req.requestId },
      });

      res.json({ success: true, data: existing });
    })
  );

  // Privacy / Data deletion endpoint
  router.delete(
    '/:id',
    requirePermission(PERMISSIONS.CANDIDATES_DELETE),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const userId = req.authUser!.clerkUserId;
      const candidate = await CandidateModel.findOne({
        _id: req.params.id,
        organizationId: orgId,
      }).lean();
      if (!candidate) throw AppError.notFound('Candidate not found');

      const resumes = await ResumeDocumentModel.find({
        organizationId: orgId,
        candidateId: candidate._id,
      })
        .select('generatedStorageKey')
        .lean();

      if (onDeleteResumeFiles && resumes.length > 0) {
        await onDeleteResumeFiles(resumes.map((r) => r.generatedStorageKey));
      }

      await Promise.all([
        ScreeningRunModel.deleteMany({ organizationId: orgId, candidateId: candidate._id }),
        ResumeDocumentModel.deleteMany({ organizationId: orgId, candidateId: candidate._id }),
        ApplicationModel.deleteMany({ organizationId: orgId, candidateId: candidate._id }),
        CandidateModel.deleteOne({ _id: candidate._id, organizationId: orgId }),
      ]);

      await recordAuditLog({
        organizationId: orgId,
        userId,
        action: 'CANDIDATE_DELETED',
        entityType: 'Candidate',
        entityId: candidate._id.toString(),
        oldValue: { email: candidate.email },
        metadata: { requestId: req.requestId, reason: 'GDPR_OR_ADMIN_DELETION' },
      });

      res.json({ success: true, data: { deleted: true } });
    })
  );

  return router;
}
