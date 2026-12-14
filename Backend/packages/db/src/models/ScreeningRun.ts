import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';
import { EVIDENCE_STATUSES, SCREENING_STATUSES } from '@recruit/shared';

const criterionResultSubSchema = new Schema(
  {
    criterionId: { type: String, required: true },
    criterionName: { type: String, required: true },
    weight: { type: Number, required: true },
    rating: { type: Number, min: 0, max: 4, default: null },
    evidenceStatus: { type: String, enum: EVIDENCE_STATUSES, required: true },
    evidenceExcerpt: { type: String, default: '' },
    pageNumber: { type: Number, default: null },
    explanation: { type: String, required: true },
    evidenceVerified: { type: Boolean, required: true, default: false },
  },
  { _id: false }
);

const screeningRunSchema = new Schema(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    jobId: { type: Schema.Types.ObjectId, ref: 'Job', required: true },
    candidateId: { type: Schema.Types.ObjectId, ref: 'Candidate', required: true },
    applicationId: { type: Schema.Types.ObjectId, ref: 'Application', required: true },
    resumeDocumentId: { type: Schema.Types.ObjectId, ref: 'ResumeDocument', required: true },
    rubricVersion: { type: Number, required: true },
    promptVersion: { type: String, required: true },
    idempotencyKey: { type: String, required: true },
    provider: { type: String, default: '' },
    model: { type: String, default: '' },
    status: { type: String, enum: SCREENING_STATUSES, required: true, default: 'QUEUED' },
    criterionResults: { type: [criterionResultSubSchema], default: [] },
    overallScore: { type: Number, default: null },
    evidenceCoverage: { type: Number, default: 0 },
    assessedWeight: { type: Number, default: 0 },
    totalRubricWeight: { type: Number, default: 100 },
    summary: { type: String, default: '' },
    limitations: { type: [String], default: [] },
    skillAssessment: { type: String, default: '' },
    experienceAssessment: { type: String, default: '' },
    missingOrUnclearInfo: { type: [String], default: [] },
    errorMessage: { type: String, default: '' },
    processingMetadata: {
      type: Schema.Types.Mixed,
      default: () => ({}),
    },
  },
  { timestamps: true }
);

screeningRunSchema.index({ organizationId: 1, applicationId: 1, createdAt: -1 });
screeningRunSchema.index({ organizationId: 1, idempotencyKey: 1 });
screeningRunSchema.index({ organizationId: 1, status: 1 });

export type ScreeningRunDoc = InferSchemaType<typeof screeningRunSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ScreeningRunModel: Model<ScreeningRunDoc> =
  (mongoose.models.ScreeningRun as Model<ScreeningRunDoc> | undefined) ??
  mongoose.model<ScreeningRunDoc>('ScreeningRun', screeningRunSchema);
