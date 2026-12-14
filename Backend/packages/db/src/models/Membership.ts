import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';
import { MEMBERSHIP_STATUSES, ORGANIZATION_ROLES } from '@recruit/shared';

const membershipSchema = new Schema(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    clerkUserId: { type: String, default: null },
    invitedEmail: { type: String, lowercase: true, trim: true, default: null },
    role: { type: String, enum: ORGANIZATION_ROLES, required: true, default: 'RECRUITER' },
    status: { type: String, enum: MEMBERSHIP_STATUSES, required: true, default: 'ACTIVE' },
  },
  { timestamps: true }
);

membershipSchema.index(
  { organizationId: 1, clerkUserId: 1 },
  {
    unique: true,
    partialFilterExpression: { clerkUserId: { $type: 'string' } },
  }
);
membershipSchema.index(
  { organizationId: 1, invitedEmail: 1 },
  {
    unique: true,
    partialFilterExpression: { invitedEmail: { $type: 'string' } },
  }
);
membershipSchema.index({ clerkUserId: 1, status: 1 });

export type MembershipDoc = InferSchemaType<typeof membershipSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const MembershipModel: Model<MembershipDoc> =
  (mongoose.models.Membership as Model<MembershipDoc> | undefined) ??
  mongoose.model<MembershipDoc>('Membership', membershipSchema);
