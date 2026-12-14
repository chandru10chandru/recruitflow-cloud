import { Router, type RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import {
  ApplicationModel,
  CandidateModel,
  JobModel,
  OrganizationModel,
} from '@recruit/db';
import { normalizeEmail, paginationQuerySchema, publicApplicationSchema } from '@recruit/shared';
import { recordAuditLog } from '../services/auditService.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export interface PublicResumeHandler {
  uploadMiddleware: RequestHandler;
  processPublicResume?: (params: {
    file: Express.Multer.File;
    organizationId: string;
    candidateId: string;
    applicationId: string;
    retainUntil: Date;
  }) => Promise<string>;
}

export function createPublicRouter(
  enableRateLimit = true,
  resumeHandler?: PublicResumeHandler
): Router {
  const router = Router();

  if (enableRateLimit) {
    router.use(
      rateLimit({
        windowMs: 60 * 1000,
        limit: 60,
        standardHeaders: true,
        legacyHeaders: false,
      })
    );
  }

  // List published jobs across organizations (strictly non-sensitive public fields)
  router.get(
    '/jobs',
    asyncHandler(async (req, res) => {
      const parsed = paginationQuerySchema.parse(req.query);
      const filter: Record<string, unknown> = { status: 'PUBLISHED' };
      if (typeof req.query.department === 'string' && req.query.department) {
        filter.department = req.query.department;
      }
      if (typeof req.query.location === 'string' && req.query.location) {
        filter.location = new RegExp(
          req.query.location.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
          'i'
        );
      }
      if (parsed.search) {
        const regex = new RegExp(parsed.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        filter.$or = [{ title: regex }, { department: regex }, { location: regex }];
      }

      const skip = (parsed.page - 1) * parsed.limit;
      const [jobs, total] = await Promise.all([
        JobModel.find(filter)
          .select(
            'title slug department location employmentType description requiredSkills preferredSkills requiredExperience qualifications publishedAt organizationId'
          )
          .sort({ publishedAt: -1, createdAt: -1 })
          .skip(skip)
          .limit(parsed.limit)
          .lean(),
        JobModel.countDocuments(filter),
      ]);

      const orgIds = [...new Set(jobs.map((j) => j.organizationId.toString()))];
      const orgs = await OrganizationModel.find({ _id: { $in: orgIds } })
        .select('name slug')
        .lean();
      const orgMap = new Map(orgs.map((o) => [o._id.toString(), { name: o.name, slug: o.slug }]));

      const publicJobs = jobs.map((j) => ({
        _id: j._id,
        title: j.title,
        slug: j.slug,
        department: j.department,
        location: j.location,
        employmentType: j.employmentType,
        description: j.description,
        requiredSkills: j.requiredSkills,
        preferredSkills: j.preferredSkills,
        requiredExperience: j.requiredExperience,
        qualifications: j.qualifications,
        publishedAt: j.publishedAt,
        organization: orgMap.get(j.organizationId.toString()) ?? { name: 'Employer', slug: '' },
      }));

      res.json({
        success: true,
        data: publicJobs,
        meta: {
          page: parsed.page,
          limit: parsed.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / parsed.limit)),
        },
      });
    })
  );

  // Get single published job by slug
  router.get(
    '/jobs/:slug',
    asyncHandler(async (req, res) => {
      const job = await JobModel.findOne({
        slug: String(req.params.slug ?? '').toLowerCase(),
        status: 'PUBLISHED',
      })
        .select(
          'title slug department location employmentType description requiredSkills preferredSkills requiredExperience qualifications publishedAt organizationId'
        )
        .lean();

      if (!job) throw AppError.notFound('Published job not found');

      const org = await OrganizationModel.findById(job.organizationId).select('name slug').lean();

      res.json({
        success: true,
        data: {
          _id: job._id,
          title: job.title,
          slug: job.slug,
          department: job.department,
          location: job.location,
          employmentType: job.employmentType,
          description: job.description,
          requiredSkills: job.requiredSkills,
          preferredSkills: job.preferredSkills,
          requiredExperience: job.requiredExperience,
          qualifications: job.qualifications,
          publishedAt: job.publishedAt,
          organization: org ? { name: org.name, slug: org.slug } : { name: 'Employer', slug: '' },
        },
      });
    })
  );

  // Submit public application (supports optional multipart resume upload)
  const noopUpload: RequestHandler = (_req, _res, next) => next();
  const uploadMw = resumeHandler?.uploadMiddleware ?? noopUpload;

  router.post(
    '/jobs/:slug/applications',
    uploadMw,
    asyncHandler(async (req, res) => {
      const parsed = publicApplicationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw AppError.validation('Invalid application submission', {
          issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        });
      }

      const job = await JobModel.findOne({
        slug: String(req.params.slug ?? '').toLowerCase(),
        status: 'PUBLISHED',
      }).lean();
      if (!job) throw AppError.notFound('Published job not found or no longer accepting applications');

      const org = await OrganizationModel.findById(job.organizationId).lean();
      const retentionDays = org?.settings?.resumeRetentionDays ?? 365;
      const retainUntil = new Date(Date.now() + retentionDays * 86400 * 1000);
      const email = normalizeEmail(parsed.data.email);

      let candidate = await CandidateModel.findOne({
        organizationId: job.organizationId,
        email,
      });

      if (!candidate) {
        candidate = await CandidateModel.create({
          organizationId: job.organizationId,
          fullName: parsed.data.fullName,
          email,
          phone: parsed.data.phone ?? '',
          location: parsed.data.location ?? '',
          linkedinUrl: parsed.data.linkedinUrl ?? '',
          portfolioUrl: parsed.data.portfolioUrl ?? '',
          source: 'PUBLIC_CAREERS',
          consent: {
            granted: true,
            grantedAt: new Date(),
            policyVersion: '1.0',
          },
          retainUntil,
        });
      } else {
        candidate.fullName = parsed.data.fullName;
        if (parsed.data.phone) candidate.phone = parsed.data.phone;
        if (parsed.data.location) candidate.location = parsed.data.location;
        candidate.consent = {
          granted: true,
          grantedAt: new Date(),
          policyVersion: '1.0',
        };
        await candidate.save();
      }

      const existingApp = await ApplicationModel.findOne({
        organizationId: job.organizationId,
        jobId: job._id,
        candidateId: candidate._id,
      }).lean();

      if (existingApp) {
        throw AppError.conflict('You have already submitted an application for this position.');
      }

      const application = await ApplicationModel.create({
        organizationId: job.organizationId,
        jobId: job._id,
        candidateId: candidate._id,
        status: 'NEW',
        notes: parsed.data.coverNote
          ? [
              {
                authorId: 'public_applicant',
                authorName: candidate.fullName,
                authorRole: 'CANDIDATE',
                content: parsed.data.coverNote,
                category: 'GENERAL',
              },
            ]
          : [],
        statusHistory: [
          {
            from: null,
            to: 'NEW',
            changedBy: 'public_applicant',
            actorType: 'HUMAN',
            reason: 'Submitted via public careers portal',
          },
        ],
      });

      let resumeDocumentId: string | null = null;
      if (req.file && resumeHandler?.processPublicResume) {
        resumeDocumentId = await resumeHandler.processPublicResume({
          file: req.file,
          organizationId: job.organizationId.toString(),
          candidateId: candidate._id.toString(),
          applicationId: application._id.toString(),
          retainUntil,
        });
      }

      await recordAuditLog({
        organizationId: job.organizationId,
        userId: 'public_applicant',
        action: 'PUBLIC_APPLICATION_SUBMITTED',
        entityType: 'Application',
        entityId: application._id.toString(),
        newValue: { jobSlug: job.slug, hasResume: Boolean(resumeDocumentId) },
        metadata: { requestId: req.requestId },
      });

      res.status(201).json({
        success: true,
        data: {
          applicationId: application._id,
          jobTitle: job.title,
          status: application.status,
          resumeDocumentId,
          submittedAt: application.createdAt,
        },
      });
    })
  );

  return router;
}
