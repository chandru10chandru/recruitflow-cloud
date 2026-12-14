import { Router } from 'express';
import { AuditLogModel } from '@recruit/db';
import { PERMISSIONS, paginationQuerySchema } from '@recruit/shared';
import { requirePermission } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export function createAuditRouter(): Router {
  const router = Router();

  router.get(
    '/',
    requirePermission(PERMISSIONS.AUDIT_LOGS_READ),
    asyncHandler(async (req, res) => {
      const orgId = req.orgContext!.organizationId;
      const parsed = paginationQuerySchema.parse(req.query);
      const filter: Record<string, unknown> = { organizationId: orgId };

      if (typeof req.query.entityType === 'string' && req.query.entityType) {
        filter.entityType = req.query.entityType;
      }
      if (typeof req.query.action === 'string' && req.query.action) {
        filter.action = req.query.action;
      }

      const skip = (parsed.page - 1) * parsed.limit;
      const [logs, total] = await Promise.all([
        AuditLogModel.find(filter).sort({ timestamp: -1 }).skip(skip).limit(parsed.limit).lean(),
        AuditLogModel.countDocuments(filter),
      ]);

      res.json({
        success: true,
        data: logs,
        meta: {
          page: parsed.page,
          limit: parsed.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / parsed.limit)),
        },
      });
    })
  );

  return router;
}
