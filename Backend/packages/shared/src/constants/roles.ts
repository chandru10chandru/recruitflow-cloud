export const ORGANIZATION_ROLES = ['OWNER', 'ADMIN', 'RECRUITER', 'REVIEWER'] as const;
export type OrganizationRole = (typeof ORGANIZATION_ROLES)[number];

export const MEMBERSHIP_STATUSES = ['ACTIVE', 'INVITED', 'SUSPENDED'] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const PERMISSIONS = {
  ORG_READ: 'org:read',
  ORG_UPDATE: 'org:update',
  ORG_MEMBERS_READ: 'org:members:read',
  ORG_MEMBERS_MANAGE: 'org:members:manage',
  ORG_ROLES_ASSIGN: 'org:roles:assign',
  JOBS_READ: 'jobs:read',
  JOBS_CREATE: 'jobs:create',
  JOBS_UPDATE: 'jobs:update',
  JOBS_DELETE: 'jobs:delete',
  JOBS_LIFECYCLE: 'jobs:lifecycle',
  CANDIDATES_READ: 'candidates:read',
  CANDIDATES_CREATE: 'candidates:create',
  CANDIDATES_UPDATE: 'candidates:update',
  CANDIDATES_DELETE: 'candidates:delete',
  APPLICATIONS_READ: 'applications:read',
  APPLICATIONS_CREATE: 'applications:create',
  APPLICATIONS_ASSIGN: 'applications:assign',
  APPLICATIONS_STATUS_UPDATE: 'applications:status:update',
  APPLICATIONS_NOTE_ADD: 'applications:note:add',
  RESUMES_UPLOAD: 'resumes:upload',
  RESUMES_DOWNLOAD: 'resumes:download',
  SCREENING_START: 'screening:start',
  SCREENING_READ: 'screening:read',
  REPORTS_READ: 'reports:read',
  AUDIT_LOGS_READ: 'audit:read',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

const ALL_PERMISSIONS = Object.values(PERMISSIONS);

export const ROLE_PERMISSIONS: Record<OrganizationRole, readonly Permission[]> = {
  OWNER: ALL_PERMISSIONS,
  ADMIN: [
    PERMISSIONS.ORG_READ,
    PERMISSIONS.ORG_MEMBERS_READ,
    PERMISSIONS.ORG_MEMBERS_MANAGE,
    PERMISSIONS.JOBS_READ,
    PERMISSIONS.JOBS_CREATE,
    PERMISSIONS.JOBS_UPDATE,
    PERMISSIONS.JOBS_DELETE,
    PERMISSIONS.JOBS_LIFECYCLE,
    PERMISSIONS.CANDIDATES_READ,
    PERMISSIONS.CANDIDATES_CREATE,
    PERMISSIONS.CANDIDATES_UPDATE,
    PERMISSIONS.CANDIDATES_DELETE,
    PERMISSIONS.APPLICATIONS_READ,
    PERMISSIONS.APPLICATIONS_CREATE,
    PERMISSIONS.APPLICATIONS_ASSIGN,
    PERMISSIONS.APPLICATIONS_STATUS_UPDATE,
    PERMISSIONS.APPLICATIONS_NOTE_ADD,
    PERMISSIONS.RESUMES_UPLOAD,
    PERMISSIONS.RESUMES_DOWNLOAD,
    PERMISSIONS.SCREENING_START,
    PERMISSIONS.SCREENING_READ,
    PERMISSIONS.REPORTS_READ,
  ],
  RECRUITER: [
    PERMISSIONS.ORG_READ,
    PERMISSIONS.ORG_MEMBERS_READ,
    PERMISSIONS.JOBS_READ,
    PERMISSIONS.JOBS_CREATE,
    PERMISSIONS.JOBS_UPDATE,
    PERMISSIONS.JOBS_LIFECYCLE,
    PERMISSIONS.CANDIDATES_READ,
    PERMISSIONS.CANDIDATES_CREATE,
    PERMISSIONS.CANDIDATES_UPDATE,
    PERMISSIONS.APPLICATIONS_READ,
    PERMISSIONS.APPLICATIONS_CREATE,
    PERMISSIONS.APPLICATIONS_ASSIGN,
    PERMISSIONS.APPLICATIONS_STATUS_UPDATE,
    PERMISSIONS.APPLICATIONS_NOTE_ADD,
    PERMISSIONS.RESUMES_UPLOAD,
    PERMISSIONS.RESUMES_DOWNLOAD,
    PERMISSIONS.SCREENING_START,
    PERMISSIONS.SCREENING_READ,
    PERMISSIONS.REPORTS_READ,
  ],
  REVIEWER: [
    PERMISSIONS.ORG_READ,
    PERMISSIONS.JOBS_READ,
    PERMISSIONS.CANDIDATES_READ,
    PERMISSIONS.APPLICATIONS_READ,
    PERMISSIONS.APPLICATIONS_NOTE_ADD,
    PERMISSIONS.RESUMES_DOWNLOAD,
    PERMISSIONS.SCREENING_READ,
  ],
};

export function hasPermission(role: OrganizationRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function hasAllPermissions(role: OrganizationRole, permissions: readonly Permission[]): boolean {
  return permissions.every((p) => hasPermission(role, p));
}

export function canAssignRole(
  actorRole: OrganizationRole,
  targetRole: OrganizationRole,
  currentTargetRole?: OrganizationRole
): boolean {
  if (actorRole === 'OWNER') {
    return true;
  }
  if (actorRole === 'ADMIN') {
    if (targetRole === 'OWNER' || currentTargetRole === 'OWNER') {
      return false;
    }
    return targetRole === 'ADMIN' || targetRole === 'RECRUITER' || targetRole === 'REVIEWER';
  }
  return false;
}
