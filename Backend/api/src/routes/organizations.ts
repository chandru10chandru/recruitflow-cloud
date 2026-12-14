import { Router } from 'express';
import mongoose from 'mongoose';
import { MembershipModel, OrganizationModel, UserModel } from '@recruit/db';
import {
  PERMISSIONS,
  addOrganizationMemberSchema,
  canAssignRole,
  createOrganizationSchema,
  normalizeEmail,
  slugify,
  updateMemberRoleSchema,
  updateOrganizationSchema,
  type OrganizationRole,
} from '@recruit/shared';
import { requireOrgContext, requirePermission } from '../middleware/auth.js';
import { validateBody } from '../middleware/security.js';
import { recordAuditLog } from '../services/auditService.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export function createOrganizationsRouter(): Router {
  const router = Router();

  // First-time user onboarding: create organization and assign creating user OWNER
  router.post(
    '/',
    validateBody(createOrganizationSchema),
    asyncHandler(async (req, res) => {
      const user = req.authUser!;
      const { name, slug, evidenceCoverageThreshold } = req.body as {
        name: string;
        slug?: string;
        evidenceCoverageThreshold: number;
      };

      const baseSlug = slugify(slug || name) || 'org';
      let finalSlug = baseSlug;
      const existingSlug = await OrganizationModel.findOne({ slug: finalSlug }).lean();
      if (existingSlug) {
        finalSlug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
      }

      const org = await OrganizationModel.create({
        name,
        slug: finalSlug,
        ownerId: user.clerkUserId,
        settings: {
          evidenceCoverageThreshold,
          resumeRetentionDays: 365,
          requireExplicitConsent: true,
        },
      });

      const membership = await MembershipModel.create({
        organizationId: org._id,
        clerkUserId: user.clerkUserId,
        invitedEmail: normalizeEmail(user.email),
        role: 'OWNER',
        status: 'ACTIVE',
      });

      await recordAuditLog({
        organizationId: org._id,
        userId: user.clerkUserId,
        action: 'ORGANIZATION_CREATED',
        entityType: 'Organization',
        entityId: org._id.toString(),
        newValue: { name: org.name, slug: org.slug },
        metadata: { requestId: req.requestId },
      });

      res.status(201).json({
        success: true,
        data: {
          organization: org,
          membership,
        },
      });
    })
  );

  // Get current user profile, active organization, and all memberships
  router.get(
    '/me',
    asyncHandler(async (req, res) => {
      const user = req.authUser!;
      const userDoc = await UserModel.findOne({ clerkUserId: user.clerkUserId }).lean();
      const memberships = await MembershipModel.find({
        clerkUserId: user.clerkUserId,
        status: 'ACTIVE',
      })
        .sort({ createdAt: 1 })
        .lean();

      const orgIds = memberships.map((m) => m.organizationId);
      const organizations = await OrganizationModel.find({ _id: { $in: orgIds } }).lean();
      const orgMap = new Map(organizations.map((o) => [o._id.toString(), o]));

      const requestedOrgId = req.headers['x-organization-id'];
      let activeMembership = memberships[0] ?? null;
      if (typeof requestedOrgId === 'string' && mongoose.Types.ObjectId.isValid(requestedOrgId)) {
        const matched = memberships.find((m) => m.organizationId.toString() === requestedOrgId);
        if (matched) activeMembership = matched;
      }

      const activeOrganization = activeMembership
        ? (orgMap.get(activeMembership.organizationId.toString()) ?? null)
        : null;

      res.json({
        success: true,
        data: {
          user: userDoc ?? user,
          activeOrganization,
          activeRole: activeMembership?.role ?? null,
          memberships: memberships.map((m) => ({
            ...m,
            organization: orgMap.get(m.organizationId.toString()) ?? null,
          })),
        },
      });
    })
  );

  // Update organization settings (OWNER only)
  router.patch(
    '/:id',
    requireOrgContext,
    requirePermission(PERMISSIONS.ORG_UPDATE),
    validateBody(updateOrganizationSchema),
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const orgCtx = req.orgContext!;
      if (id !== orgCtx.organizationId.toString()) {
        throw AppError.forbidden('Cannot modify another organization');
      }

      const existing = await OrganizationModel.findById(orgCtx.organizationId).lean();
      if (!existing) {
        throw AppError.notFound('Organization not found');
      }

      const body = req.body as {
        name?: string;
        settings?: {
          evidenceCoverageThreshold?: number;
          resumeRetentionDays?: number;
          requireExplicitConsent?: boolean;
        };
      };

      const updateFields: Record<string, unknown> = {};
      if (body.name) updateFields.name = body.name;
      if (body.settings) {
        updateFields.settings = {
          ...existing.settings,
          ...body.settings,
        };
      }

      const updated = await OrganizationModel.findByIdAndUpdate(
        orgCtx.organizationId,
        { $set: updateFields },
        { new: true }
      ).lean();

      await recordAuditLog({
        organizationId: orgCtx.organizationId,
        userId: req.authUser!.clerkUserId,
        action: 'ORGANIZATION_UPDATED',
        entityType: 'Organization',
        entityId: orgCtx.organizationId.toString(),
        oldValue: { name: existing.name, settings: existing.settings },
        newValue: { name: updated?.name, settings: updated?.settings },
        metadata: { requestId: req.requestId },
      });

      res.json({ success: true, data: updated });
    })
  );

  // List organization members
  router.get(
    '/:id/members',
    requireOrgContext,
    requirePermission(PERMISSIONS.ORG_MEMBERS_READ),
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const orgCtx = req.orgContext!;
      if (id !== orgCtx.organizationId.toString()) {
        throw AppError.forbidden('Cannot access members of another organization');
      }

      const members = await MembershipModel.find({ organizationId: orgCtx.organizationId })
        .sort({ createdAt: 1 })
        .lean();

      const clerkUserIds = members.map((m) => m.clerkUserId).filter((uid): uid is string => Boolean(uid));
      const users = await UserModel.find({ clerkUserId: { $in: clerkUserIds } }).lean();
      const userMap = new Map(users.map((u) => [u.clerkUserId, u]));

      const enriched = members.map((m) => ({
        ...m,
        user: m.clerkUserId ? (userMap.get(m.clerkUserId) ?? null) : null,
      }));

      res.json({ success: true, data: enriched });
    })
  );

  // Add or invite organization member
  router.post(
    '/:id/members',
    requireOrgContext,
    requirePermission(PERMISSIONS.ORG_MEMBERS_MANAGE),
    validateBody(addOrganizationMemberSchema),
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const orgCtx = req.orgContext!;
      if (id !== orgCtx.organizationId.toString()) {
        throw AppError.forbidden('Cannot add members to another organization');
      }

      const { email, role } = req.body as { email: string; role: OrganizationRole };
      if (!canAssignRole(orgCtx.role, role)) {
        throw AppError.forbidden(`Your role (${orgCtx.role}) cannot assign role ${role}`);
      }

      const existingUser = await UserModel.findOne({ email }).lean();

      const existingMembership = await MembershipModel.findOne({
        organizationId: orgCtx.organizationId,
        $or: [
          ...(existingUser ? [{ clerkUserId: existingUser.clerkUserId }] : []),
          { invitedEmail: email },
        ],
      }).lean();

      if (existingMembership) {
        throw AppError.conflict('User is already a member or invited to this organization');
      }

      const membership = await MembershipModel.create({
        organizationId: orgCtx.organizationId,
        clerkUserId: existingUser?.clerkUserId ?? null,
        invitedEmail: email,
        role,
        status: existingUser ? 'ACTIVE' : 'INVITED',
      });

      await recordAuditLog({
        organizationId: orgCtx.organizationId,
        userId: req.authUser!.clerkUserId,
        action: 'MEMBER_ADDED',
        entityType: 'Membership',
        entityId: membership._id.toString(),
        newValue: { email, role, status: membership.status },
        metadata: { requestId: req.requestId },
      });

      res.status(201).json({ success: true, data: membership });
    })
  );

  // Update member role
  router.patch(
    '/:id/members/:memberId',
    requireOrgContext,
    requirePermission(PERMISSIONS.ORG_MEMBERS_MANAGE),
    validateBody(updateMemberRoleSchema),
    asyncHandler(async (req, res) => {
      const { id, memberId } = req.params;
      const orgCtx = req.orgContext!;
      if (id !== orgCtx.organizationId.toString()) {
        throw AppError.forbidden('Cannot modify members of another organization');
      }

      const target = await MembershipModel.findOne({
        _id: memberId,
        organizationId: orgCtx.organizationId,
      });
      if (!target) {
        throw AppError.notFound('Membership not found');
      }

      const { role } = req.body as { role: OrganizationRole };
      if (!canAssignRole(orgCtx.role, role, target.role as OrganizationRole)) {
        throw AppError.forbidden(
          `Your role (${orgCtx.role}) cannot change a ${target.role} to ${role}`
        );
      }

      if (target.role === 'OWNER' && role !== 'OWNER') {
        const ownerCount = await MembershipModel.countDocuments({
          organizationId: orgCtx.organizationId,
          role: 'OWNER',
          status: 'ACTIVE',
        });
        if (ownerCount <= 1) {
          throw AppError.conflict('Organization must retain at least one active OWNER');
        }
      }

      const oldRole = target.role;
      target.role = role;
      await target.save();

      await recordAuditLog({
        organizationId: orgCtx.organizationId,
        userId: req.authUser!.clerkUserId,
        action: 'MEMBER_ROLE_UPDATED',
        entityType: 'Membership',
        entityId: target._id.toString(),
        oldValue: { role: oldRole },
        newValue: { role },
        metadata: { requestId: req.requestId },
      });

      res.json({ success: true, data: target });
    })
  );

  // Remove organization member
  router.delete(
    '/:id/members/:memberId',
    requireOrgContext,
    requirePermission(PERMISSIONS.ORG_MEMBERS_MANAGE),
    asyncHandler(async (req, res) => {
      const { id, memberId } = req.params;
      const orgCtx = req.orgContext!;
      if (id !== orgCtx.organizationId.toString()) {
        throw AppError.forbidden('Cannot remove members of another organization');
      }

      const target = await MembershipModel.findOne({
        _id: memberId,
        organizationId: orgCtx.organizationId,
      });
      if (!target) {
        throw AppError.notFound('Membership not found');
      }
      if (target.role === 'OWNER') {
        const ownerCount = await MembershipModel.countDocuments({
          organizationId: orgCtx.organizationId,
          role: 'OWNER',
          status: 'ACTIVE',
        });
        if (ownerCount <= 1) {
          throw AppError.conflict('Cannot remove the last OWNER of an organization');
        }
      }

      await MembershipModel.deleteOne({ _id: target._id });

      await recordAuditLog({
        organizationId: orgCtx.organizationId,
        userId: req.authUser!.clerkUserId,
        action: 'MEMBER_REMOVED',
        entityType: 'Membership',
        entityId: target._id.toString(),
        oldValue: { role: target.role, invitedEmail: target.invitedEmail },
        metadata: { requestId: req.requestId },
      });

      res.json({ success: true, data: { deleted: true } });
    })
  );

  return router;
}
