import { Router } from 'express';
import {
  ApplicationModel,
  AuditLogModel,
  CandidateModel,
  JobModel,
} from '@recruit/db';
import { APPLICATION_STATUSES, PERMISSIONS } from '@recruit/shared';
import { requirePermission } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export function createDashboardRouter(): Router {
  const router = Router();

  router.get(
    '/summary',
    requirePermission(PERMISSIONS.JOBS_READ),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const [
        totalJobs,
        activeJobs,
        totalCandidates,
        totalApplications,
        statusCountsAgg,
      ] = await Promise.all([
        JobModel.countDocuments({ organizationId: orgId }),
        JobModel.countDocuments({ organizationId: orgId, status: 'PUBLISHED' }),
        CandidateModel.countDocuments({ organizationId: orgId }),
        ApplicationModel.countDocuments({ organizationId: orgId }),
        ApplicationModel.aggregate<{ _id: string; count: number }>([
          { $match: { organizationId: orgId } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]),
      ]);

      const countByStatus = new Map(statusCountsAgg.map((r) => [r._id, r.count]));
      const awaitingReview =
        (countByStatus.get('NEW') ?? 0) +
        (countByStatus.get('SCREENED') ?? 0) +
        (countByStatus.get('REVIEW_NEEDED') ?? 0);

      res.json({
        success: true,
        data: {
          totalJobs,
          activeJobs,
          totalCandidates,
          totalApplications,
          awaitingReview,
          shortlistedCandidates: countByStatus.get('SHORTLISTED') ?? 0,
          interviews: countByStatus.get('INTERVIEW') ?? 0,
          hiredCandidates: countByStatus.get('HIRED') ?? 0,
        },
      });
    })
  );

  router.get(
    '/application-stats',
    requirePermission(PERMISSIONS.JOBS_READ),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const thirtyDaysAgo = new Date(Date.now() - 30 * 86400 * 1000);

      const [overTimeAgg, statusAgg] = await Promise.all([
        ApplicationModel.aggregate<{ _id: string; count: number }>([
          { $match: { organizationId: orgId, createdAt: { $gte: thirtyDaysAgo } } },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
              count: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ]),
        ApplicationModel.aggregate<{ _id: string; count: number }>([
          { $match: { organizationId: orgId } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]),
      ]);

      const statusMap = new Map(statusAgg.map((s) => [s._id, s.count]));
      const statusDistribution = APPLICATION_STATUSES.map((status) => ({
        status,
        count: statusMap.get(status) ?? 0,
      }));

      res.json({
        success: true,
        data: {
          applicationsOverTime: overTimeAgg.map((d) => ({ date: d._id, count: d.count })),
          statusDistribution,
          pipeline: [
            { stage: 'Applied', count: statusMap.get('NEW') ?? 0 },
            { stage: 'Screened', count: statusMap.get('SCREENED') ?? 0 },
            { stage: 'Shortlisted', count: statusMap.get('SHORTLISTED') ?? 0 },
            { stage: 'Interview', count: statusMap.get('INTERVIEW') ?? 0 },
            { stage: 'Offer', count: statusMap.get('OFFER') ?? 0 },
            { stage: 'Hired', count: statusMap.get('HIRED') ?? 0 },
          ],
        },
      });
    })
  );

  router.get(
    '/job-stats',
    requirePermission(PERMISSIONS.JOBS_READ),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const jobs = await JobModel.find({ organizationId: orgId })
        .select('title department status')
        .sort({ createdAt: -1 })
        .limit(12)
        .lean();

      const jobIds = jobs.map((j) => j._id);
      const statsAgg = await ApplicationModel.aggregate<{
        _id: { jobId: string; status: string };
        count: number;
      }>([
        { $match: { organizationId: orgId, jobId: { $in: jobIds } } },
        {
          $group: {
            _id: { jobId: { $toString: '$jobId' }, status: '$status' },
            count: { $sum: 1 },
          },
        },
      ]);

      const byJob = new Map<string, { total: number; shortlisted: number; interviewed: number; hired: number }>();
      for (const row of statsAgg) {
        const current = byJob.get(row._id.jobId) ?? {
          total: 0,
          shortlisted: 0,
          interviewed: 0,
          hired: 0,
        };
        current.total += row.count;
        if (row._id.status === 'SHORTLISTED') current.shortlisted += row.count;
        if (row._id.status === 'INTERVIEW') current.interviewed += row.count;
        if (row._id.status === 'HIRED') current.hired += row.count;
        byJob.set(row._id.jobId, current);
      }

      res.json({
        success: true,
        data: jobs.map((j) => ({
          jobId: j._id.toString(),
          title: j.title,
          department: j.department,
          status: j.status,
          ...(byJob.get(j._id.toString()) ?? {
            total: 0,
            shortlisted: 0,
            interviewed: 0,
            hired: 0,
          }),
        })),
      });
    })
  );

  router.get(
    '/recruitment-activity',
    requirePermission(PERMISSIONS.JOBS_READ),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const logs = await AuditLogModel.find({
        organizationId: orgId,
        action: {
          $in: [
            'APPLICATION_CREATED',
            'PUBLIC_APPLICATION_SUBMITTED',
            'RESUME_UPLOADED',
            'RESUME_PROCESSED',
            'SCREENING_COMPLETED',
            'APPLICATION_STATUS_CHANGED',
            'JOB_PUBLISHED',
          ],
        },
      })
        .sort({ timestamp: -1 })
        .limit(25)
        .lean();

      res.json({ success: true, data: logs });
    })
  );

  return router;
}
