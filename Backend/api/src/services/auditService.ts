import type mongoose from 'mongoose';
import { AuditLogModel } from '@recruit/db';

export interface RecordAuditParams {
  organizationId: mongoose.Types.ObjectId;
  userId: string;
  action: string;
  entityType: string;
  entityId: string;
  oldValue?: unknown;
  newValue?: unknown;
  metadata?: Record<string, unknown>;
}

export async function recordAuditLog(params: RecordAuditParams): Promise<void> {
  await AuditLogModel.create({
    organizationId: params.organizationId,
    userId: params.userId,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    oldValue: params.oldValue ?? null,
    newValue: params.newValue ?? null,
    metadata: params.metadata ?? {},
    timestamp: new Date(),
  });
}
