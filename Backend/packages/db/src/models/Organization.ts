import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const organizationSettingsSchema = new Schema(
  {
    evidenceCoverageThreshold: { type: Number, default: 60, min: 10, max: 100 },
    resumeRetentionDays: { type: Number, default: 365, min: 30, max: 3650 },
    requireExplicitConsent: { type: Boolean, default: true },
  },
  { _id: false }
);

const organizationSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    ownerId: { type: String, required: true, index: true },
    settings: {
      type: organizationSettingsSchema,
      default: () => ({
        evidenceCoverageThreshold: 60,
        resumeRetentionDays: 365,
        requireExplicitConsent: true,
      }),
    },
  },
  { timestamps: true }
);

export type OrganizationDoc = InferSchemaType<typeof organizationSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const OrganizationModel: Model<OrganizationDoc> =
  (mongoose.models.Organization as Model<OrganizationDoc> | undefined) ??
  mongoose.model<OrganizationDoc>('Organization', organizationSchema);
