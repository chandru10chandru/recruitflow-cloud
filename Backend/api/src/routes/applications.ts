import { Router } from 'express';
import {
  ApplicationModel,
  CandidateModel,
  JobModel,
  MembershipModel,
  ResumeDocumentModel,
  ScreeningRunModel,
} from '@recruit/db';
import {
  PERMISSIONS,
  addApplicationNoteSchema,
  assignApplicationSchema,
  createApplicationSchema,
  paginationQuerySchema,
  updateApplicationStatusSchema,
  validateApplicationTransition,
  type ApplicationStatus,
} from '@recruit/shared';
import { requirePermission } from '../middleware/auth.js';
import { validateBody } from '../middleware/security.js';
import { recordAuditLog } from '../services/auditService.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export function createApplicationsRouter(): Router {
  const router = Router();

  router.get(
    '/',
    requirePermission(PERMISSIONS.APPLICATIONS_READ),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const parsed = paginationQuerySchema.parse(req.query);

      const filter: Record<string, unknown> = { organizationId: orgId };
      if (typeof req.query.jobId === 'string' && req.query.jobId) {
        filter.jobId = req.query.jobId;
      }
      if (typeof req.query.status === 'string' && req.query.status) {
        filter.status = req.query.status;
      }
      if (typeof req.query.assignedRecruiterId === 'string' && req.query.assignedRecruiterId) {
        filter.assignedRecruiterId = req.query.assignedRecruiterId;
      }

      if (parsed.search) {
        const regex = new RegExp(parsed.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        const matchingCandidates = await CandidateModel.find({
          organizationId: orgId,
          $or: [{ fullName: regex }, { email: regex }],
        })
          .select('_id')
          .lean();
        filter.candidateId = { $in: matchingCandidates.map((c) => c._id) };
      }

      const skip = (parsed.page - 1) * parsed.limit;
      const [applications, total] = await Promise.all([
        ApplicationModel.find(filter)
          .populate('jobId', 'title department location status rubricVersion')
          .populate('candidateId', 'fullName email phone location source')
          .populate('resumeDocumentId', 'originalFilename fileType fileSize parsingStatus createdAt')
          .populate(
            'latestScreeningRunId',
            'status overallScore evidenceCoverage provider model createdAt'
          )
          .sort({ [parsed.sortBy || 'createdAt']: parsed.sortOrder === 'asc' ? 1 : -1 })
          .skip(skip)
          .limit(parsed.limit)
          .lean(),
        ApplicationModel.countDocuments(filter),
      ]);

      res.json({
        success: true,
        data: applications,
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
    requirePermission(PERMISSIONS.APPLICATIONS_CREATE),
    validateBody(createApplicationSchema),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const user = req.authUser!;
      const body = req.body as ReturnType<typeof createApplicationSchema.parse>;

      const [job, candidate] = await Promise.all([
        JobModel.findOne({ _id: body.jobId, organizationId: orgId }).lean(),
        CandidateModel.findOne({ _id: body.candidateId, organizationId: orgId }).lean(),
      ]);

      if (!job) throw AppError.notFound('Job not found in your organization');
      if (!candidate) throw AppError.notFound('Candidate not found in your organization');

      const existing = await ApplicationModel.findOne({
        organizationId: orgId,
        jobId: job._id,
        candidateId: candidate._id,
      }).lean();

      if (existing) {
        throw AppError.conflict('Candidate has already applied to this job');
      }

      if (body.assignedRecruiterId) {
        const assignee = await MembershipModel.findOne({
          organizationId: orgId,
          clerkUserId: body.assignedRecruiterId,
          status: 'ACTIVE',
        }).lean();
        if (!assignee) {
          throw AppError.validation('Assigned recruiter is not an active member of this organization');
        }
      }

      const application = await ApplicationModel.create({
        organizationId: orgId,
        jobId: job._id,
        candidateId: candidate._id,
        status: 'NEW',
        assignedRecruiterId: body.assignedRecruiterId ?? user.clerkUserId,
        notes: body.initialNote
          ? [
              {
                authorId: user.clerkUserId,
                authorName: user.name,
                authorRole: req.orgContext!.role,
                content: body.initialNote,
                category: 'GENERAL',
              },
            ]
          : [],
        statusHistory: [
          {
            from: null,
            to: 'NEW',
            changedBy: user.clerkUserId,
            actorType: 'HUMAN',
            reason: 'Application created by recruiter',
          },
        ],
      });

      await recordAuditLog({
        organizationId: orgId,
        userId: user.clerkUserId,
        action: 'APPLICATION_CREATED',
        entityType: 'Application',
        entityId: application._id.toString(),
        newValue: { jobId: job._id.toString(), candidateId: candidate._id.toString(), status: 'NEW' },
        metadata: { requestId: req.requestId },
      });

      res.status(201).json({ success: true, data: application });
    })
  );

  router.get(
    '/:id',
    requirePermission(PERMISSIONS.APPLICATIONS_READ),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const application = await ApplicationModel.findOne({
        _id: req.params.id,
        organizationId: orgId,
      })
        .populate('jobId')
        .populate('candidateId')
        .populate('resumeDocumentId', '-extractedText -extractedPages')
        .populate('latestScreeningRunId')
        .lean();

      if (!application) throw AppError.notFound('Application not found');

      const [resumes, screeningHistory] = await Promise.all([
        ResumeDocumentModel.find({ organizationId: orgId, applicationId: application._id })
          .select('-extractedText -extractedPages')
          .sort({ createdAt: -1 })
          .lean(),
        ScreeningRunModel.find({ organizationId: orgId, applicationId: application._id })
          .sort({ createdAt: -1 })
          .lean(),
      ]);

      res.json({
        success: true,
        data: {
          application,
          resumes,
          screeningHistory,
        },
      });
    })
  );

  router.patch(
    '/:id/status',
    requirePermission(PERMISSIONS.APPLICATIONS_STATUS_UPDATE),
    validateBody(updateApplicationStatusSchema),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const userId = req.authUser!.clerkUserId;
      const { status: nextStatus, reason } = req.body as ReturnType<
        typeof updateApplicationStatusSchema.parse
      >;

      const application = await ApplicationModel.findOne({
        _id: req.params.id,
        organizationId: orgId,
      });
      if (!application) throw AppError.notFound('Application not found');

      const check = validateApplicationTransition(
        application.status as ApplicationStatus,
        nextStatus,
        'HUMAN'
      );
      if (!check.allowed) {
        throw AppError.invalidTransition(check.reason ?? 'Invalid status transition');
      }

      const previousStatus = application.status;
      application.status = nextStatus;
      application.statusHistory.push({
        from: previousStatus,
        to: nextStatus,
        changedBy: userId,
        actorType: 'HUMAN',
        reason: reason ?? '',
        changedAt: new Date(),
      });
      await application.save();

      await recordAuditLog({
        organizationId: orgId,
        userId,
        action: 'APPLICATION_STATUS_CHANGED',
        entityType: 'Application',
        entityId: application._id.toString(),
        oldValue: { status: previousStatus },
        newValue: { status: nextStatus, reason: reason ?? '' },
        metadata: { requestId: req.requestId },
      });

      res.json({ success: true, data: application });
    })
  );

  router.post(
    '/:id/notes',
    requirePermission(PERMISSIONS.APPLICATIONS_NOTE_ADD),
    validateBody(addApplicationNoteSchema),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const user = req.authUser!;
      const body = req.body as ReturnType<typeof addApplicationNoteSchema.parse>;

      const application = await ApplicationModel.findOne({
        _id: req.params.id,
        organizationId: orgId,
      });
      if (!application) throw AppError.notFound('Application not found');

      application.notes.push({
        authorId: user.clerkUserId,
        authorName: user.name,
        authorRole: req.orgContext!.role,
        content: body.content,
        category: body.category,
        createdAt: new Date(),
      });
      await application.save();

      await recordAuditLog({
        organizationId: orgId,
        userId: user.clerkUserId,
        action: 'APPLICATION_NOTE_ADDED',
        entityType: 'Application',
        entityId: application._id.toString(),
        newValue: { category: body.category },
        metadata: { requestId: req.requestId },
      });

      res.status(201).json({ success: true, data: application });
    })
  );

  router.post(
    '/:id/assign',
    requirePermission(PERMISSIONS.APPLICATIONS_ASSIGN),
    validateBody(assignApplicationSchema),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const userId = req.authUser!.clerkUserId;
      const { assignedRecruiterId } = req.body as ReturnType<typeof assignApplicationSchema.parse>;

      const [application, member] = await Promise.all([
        ApplicationModel.findOne({ _id: req.params.id, organizationId: orgId }),
        MembershipModel.findOne({
          organizationId: orgId,
          clerkUserId: assignedRecruiterId,
          status: 'ACTIVE',
        }).lean(),
      ]);

      if (!application) throw AppError.notFound('Application not found');
      if (!member) {
        throw AppError.validation('Assignee must be an active member of this organization');
      }

      const oldAssignee = application.assignedRecruiterId;
      application.assignedRecruiterId = assignedRecruiterId;
      await application.save();

      await recordAuditLog({
        organizationId: orgId,
        userId,
        action: 'APPLICATION_ASSIGNED',
        entityType: 'Application',
        entityId: application._id.toString(),
        oldValue: { assignedRecruiterId: oldAssignee },
        newValue: { assignedRecruiterId },
        metadata: { requestId: req.requestId },
      });

      res.json({ success: true, data: application });
    })
  );

  return router;
}
