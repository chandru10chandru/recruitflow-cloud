import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const consentSubSchema = new Schema(
  {
    granted: { type: Boolean, required: true, default: false },
    grantedAt: { type: Date, default: null },
    policyVersion: { type: String, default: '1.0' },
  },
  { _id: false }
);

const candidateSchema = new Schema(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, default: '', trim: true },
    location: { type: String, default: '', trim: true },
    linkedinUrl: { type: String, default: '', trim: true },
    portfolioUrl: { type: String, default: '', trim: true },
    source: {
      type: String,
      enum: ['RECRUITER_MANUAL', 'PUBLIC_CAREERS', 'REFERRAL', 'IMPORT'],
      default: 'RECRUITER_MANUAL',
    },
    consent: { type: consentSubSchema, required: true },
    retainUntil: { type: Date, default: null },
  },
  { timestamps: true }
);

candidateSchema.index({ organizationId: 1, email: 1 }, { unique: true });
candidateSchema.index({ organizationId: 1, fullName: 1 });
candidateSchema.index({ retainUntil: 1 });

export type CandidateDoc = InferSchemaType<typeof candidateSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const CandidateModel: Model<CandidateDoc> =
  (mongoose.models.Candidate as Model<CandidateDoc> | undefined) ??
  mongoose.model<CandidateDoc>('Candidate', candidateSchema);
