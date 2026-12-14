import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';
import { APPLICATION_STATUSES } from '@recruit/shared';

const applicationNoteSubSchema = new Schema(
  {
    authorId: { type: String, required: true },
    authorName: { type: String, required: true },
    authorRole: { type: String, required: true },
    content: { type: String, required: true },
    category: {
      type: String,
      enum: ['GENERAL', 'REVIEW_FEEDBACK', 'INTERVIEW', 'DECISION'],
      default: 'GENERAL',
    },
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: true }
);

const statusHistorySubSchema = new Schema(
  {
    from: { type: String, enum: APPLICATION_STATUSES, default: null },
    to: { type: String, enum: APPLICATION_STATUSES, required: true },
    changedBy: { type: String, required: true },
    actorType: { type: String, enum: ['HUMAN', 'SYSTEM'], required: true },
    reason: { type: String, default: '' },
    changedAt: { type: Date, default: () => new Date() },
  },
  { _id: false }
);

const applicationSchema = new Schema(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    jobId: { type: Schema.Types.ObjectId, ref: 'Job', required: true },
    candidateId: { type: Schema.Types.ObjectId, ref: 'Candidate', required: true },
    resumeDocumentId: { type: Schema.Types.ObjectId, ref: 'ResumeDocument', default: null },
    latestScreeningRunId: { type: Schema.Types.ObjectId, ref: 'ScreeningRun', default: null },
    status: { type: String, enum: APPLICATION_STATUSES, required: true, default: 'NEW' },
    assignedRecruiterId: { type: String, default: null },
    notes: { type: [applicationNoteSubSchema], default: [] },
    statusHistory: { type: [statusHistorySubSchema], default: [] },
  },
  { timestamps: true }
);

applicationSchema.index({ organizationId: 1, jobId: 1, candidateId: 1 }, { unique: true });
applicationSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
applicationSchema.index({ organizationId: 1, jobId: 1, status: 1 });
applicationSchema.index({ organizationId: 1, assignedRecruiterId: 1 });

export type ApplicationDoc = InferSchemaType<typeof applicationSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ApplicationModel: Model<ApplicationDoc> =
  (mongoose.models.Application as Model<ApplicationDoc> | undefined) ??
  mongoose.model<ApplicationDoc>('Application', applicationSchema);
