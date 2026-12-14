import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';
import { PARSING_STATUSES } from '@recruit/shared';

const extractedPageSubSchema = new Schema(
  {
    pageNumber: { type: Number, required: true, min: 1 },
    text: { type: String, default: '' },
  },
  { _id: false }
);

const structuredProfileSubSchema = new Schema(
  {
    skills: { type: [String], default: [] },
    technologies: { type: [String], default: [] },
    experience: { type: [String], default: [] },
    education: { type: [String], default: [] },
    certifications: { type: [String], default: [] },
    projects: { type: [String], default: [] },
    achievements: { type: [String], default: [] },
  },
  { _id: false }
);

const resumeDocumentSchema = new Schema(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    candidateId: { type: Schema.Types.ObjectId, ref: 'Candidate', required: true },
    applicationId: { type: Schema.Types.ObjectId, ref: 'Application', required: true },
    originalFilename: { type: String, required: true },
    generatedStorageKey: { type: String, required: true, unique: true },
    storageProvider: { type: String, enum: ['local', 's3'], required: true },
    fileType: { type: String, enum: ['pdf', 'docx'], required: true },
    fileSize: { type: Number, required: true },
    fileHash: { type: String, required: true, index: true },
    extractedText: { type: String, default: '' },
    extractedPages: { type: [extractedPageSubSchema], default: [] },
    structuredProfile: {
      type: structuredProfileSubSchema,
      default: () => ({}),
    },
    parsingStatus: { type: String, enum: PARSING_STATUSES, required: true, default: 'PENDING' },
    parsingError: { type: String, default: '' },
    safetyCheckStatus: {
      type: String,
      enum: ['PENDING', 'PASSED', 'FAILED'],
      default: 'PENDING',
    },
    retainUntil: { type: Date, default: null },
  },
  { timestamps: true }
);

resumeDocumentSchema.index({ organizationId: 1, applicationId: 1, createdAt: -1 });
resumeDocumentSchema.index({ organizationId: 1, candidateId: 1 });
resumeDocumentSchema.index({ retainUntil: 1 });

export type ResumeDocumentDoc = InferSchemaType<typeof resumeDocumentSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ResumeDocumentModel: Model<ResumeDocumentDoc> =
  (mongoose.models.ResumeDocument as Model<ResumeDocumentDoc> | undefined) ??
  mongoose.model<ResumeDocumentDoc>('ResumeDocument', resumeDocumentSchema);
