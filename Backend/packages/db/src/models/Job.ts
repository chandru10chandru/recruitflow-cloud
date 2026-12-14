import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';
import { EMPLOYMENT_TYPES, JOB_STATUSES } from '@recruit/shared';

const rubricCriterionSubSchema = new Schema(
  {
    criterionId: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    weight: { type: Number, required: true, min: 1, max: 100 },
    required: { type: Boolean, default: true },
  },
  { _id: false }
);

const jobSchema = new Schema(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, lowercase: true, trim: true },
    department: { type: String, required: true, trim: true },
    location: { type: String, required: true, trim: true },
    employmentType: { type: String, enum: EMPLOYMENT_TYPES, required: true },
    description: { type: String, required: true },
    requiredSkills: { type: [String], default: [] },
    preferredSkills: { type: [String], default: [] },
    requiredExperience: { type: String, required: true },
    qualifications: { type: [String], default: [] },
    screeningRubric: { type: [rubricCriterionSubSchema], required: true },
    status: { type: String, enum: JOB_STATUSES, required: true, default: 'DRAFT' },
    rubricVersion: { type: Number, required: true, default: 1, min: 1 },
    createdBy: { type: String, required: true },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

jobSchema.index({ organizationId: 1, slug: 1 }, { unique: true });
jobSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
jobSchema.index({ status: 1, publishedAt: -1 });
jobSchema.index({ slug: 1, status: 1 });

export type JobDoc = InferSchemaType<typeof jobSchema> & { _id: mongoose.Types.ObjectId };

export const JobModel: Model<JobDoc> =
  (mongoose.models.Job as Model<JobDoc> | undefined) ?? mongoose.model<JobDoc>('Job', jobSchema);
