import type { OrganizationRole } from '@recruit/shared';
import type mongoose from 'mongoose';

export interface AuthenticatedUser {
  clerkUserId: string;
  email: string;
  name: string;
  avatar: string;
}

export interface OrganizationContext {
  organizationId: mongoose.Types.ObjectId;
  organizationSlug: string;
  organizationName: string;
  role: OrganizationRole;
  membershipId: mongoose.Types.ObjectId;
}

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      authUser?: AuthenticatedUser;
      orgContext?: OrganizationContext;
      validatedQuery?: unknown;
    }
  }
}

export {};
