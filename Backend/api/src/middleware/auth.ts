import { clerkClient, getAuth } from '@clerk/express';
import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { MembershipModel, OrganizationModel, UserModel } from '@recruit/db';
import {
  hasPermission,
  normalizeEmail,
  type OrganizationRole,
  type Permission,
} from '@recruit/shared';
import { AppError } from '../utils/AppError.js';
import type { AuthenticatedUser } from '../types/express.d.js';
import { env } from '../config/env.js';

export type AuthVerifier = (req: Request) => Promise<AuthenticatedUser | null>;

export const clerkAuthVerifier: AuthVerifier = async (req: Request) => {
  if (!env.CLERK_SECRET_KEY || env.CLERK_SECRET_KEY.includes('replace_me')) {
    return null;
  }
  const auth = getAuth(req);
  if (!auth?.userId) {
    return null;
  }

  const existing = await UserModel.findOne({ clerkUserId: auth.userId }).lean();
  if (existing) {
    return {
      clerkUserId: existing.clerkUserId,
      email: existing.email,
      name: existing.name,
      avatar: existing.avatar ?? '',
    };
  }

  const clerkUser = await clerkClient.users.getUser(auth.userId);
  const primaryEmailObj =
    clerkUser.emailAddresses.find((e) => e.id === clerkUser.primaryEmailAddressId) ??
    clerkUser.emailAddresses[0];
  const email = normalizeEmail(primaryEmailObj?.emailAddress ?? `${auth.userId}@clerk.local`);
  const fullName =
    [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(' ').trim() ||
    clerkUser.username ||
    email.split('@')[0] ||
    'Recruiter';

  return {
    clerkUserId: auth.userId,
    email,
    name: fullName,
    avatar: clerkUser.imageUrl ?? '',
  };
};

async function syncUserAndInvites(authUser: AuthenticatedUser): Promise<void> {
  await UserModel.findOneAndUpdate(
    { clerkUserId: authUser.clerkUserId },
    {
      $set: {
        email: normalizeEmail(authUser.email),
        name: authUser.name,
        avatar: authUser.avatar,
      },
    },
    { upsert: true, new: true }
  );

  // Activate any pending email invitations for this verified user
  await MembershipModel.updateMany(
    {
      invitedEmail: normalizeEmail(authUser.email),
      status: 'INVITED',
      clerkUserId: null,
    },
    {
      $set: {
        clerkUserId: authUser.clerkUserId,
        status: 'ACTIVE',
      },
    }
  );
}

export function createAuthMiddleware(verifier: AuthVerifier = clerkAuthVerifier) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const authUser = await verifier(req);
      if (!authUser) {
        next(AppError.unauthorized('Valid authentication session is required'));
        return;
      }
      await syncUserAndInvites(authUser);
      req.authUser = authUser;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export async function requireOrgContext(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = req.authUser;
    if (!user) {
      next(AppError.unauthorized());
      return;
    }

    const requestedOrgId = req.headers['x-organization-id'];
    let membershipFilter: Record<string, unknown> = {
      clerkUserId: user.clerkUserId,
      status: 'ACTIVE',
    };

    if (typeof requestedOrgId === 'string' && requestedOrgId.trim()) {
      if (!mongoose.Types.ObjectId.isValid(requestedOrgId.trim())) {
        next(AppError.validation('Invalid x-organization-id header'));
        return;
      }
      membershipFilter = {
        ...membershipFilter,
        organizationId: new mongoose.Types.ObjectId(requestedOrgId.trim()),
      };
    }

    const membership = await MembershipModel.findOne(membershipFilter).sort({ createdAt: 1 }).lean();
    if (!membership) {
      next(
        AppError.forbidden(
          'No active organization membership found. Complete organization onboarding first.'
        )
      );
      return;
    }

    const org = await OrganizationModel.findById(membership.organizationId).lean();
    if (!org) {
      next(AppError.forbidden('Organization not found for membership'));
      return;
    }

    req.orgContext = {
      organizationId: org._id,
      organizationSlug: org.slug,
      organizationName: org.name,
      role: membership.role as OrganizationRole,
      membershipId: membership._id,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const orgContext = req.orgContext;
    if (!orgContext) {
      next(AppError.forbidden('Organization context is required'));
      return;
    }
    if (!hasPermission(orgContext.role, permission)) {
      next(AppError.forbidden(`Missing required permission: ${permission}`));
      return;
    }
    next();
  };
}
