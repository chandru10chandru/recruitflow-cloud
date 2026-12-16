import { useAuth } from '@clerk/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrganizationRole } from '@recruit/shared';
import * as React from 'react';
import { apiRequest, setActiveOrganizationId } from '../lib/api.js';

export interface OrganizationRecord {
  _id: string;
  name: string;
  slug: string;
  ownerId: string;
  settings: {
    evidenceCoverageThreshold: number;
    resumeRetentionDays: number;
    requireExplicitConsent: boolean;
  };
}

export interface MePayload {
  user: {
    clerkUserId: string;
    email: string;
    name: string;
    avatar: string;
  };
  activeOrganization: OrganizationRecord | null;
  activeRole: OrganizationRole | null;
  memberships: Array<{
    _id: string;
    organizationId: string;
    role: OrganizationRole;
    status: string;
    organization: OrganizationRecord | null;
  }>;
}

interface OrgContextValue {
  me: MePayload | null;
  activeOrg: OrganizationRecord | null;
  activeRole: OrganizationRole | null;
  isLoading: boolean;
  error: Error | null;
  switchOrganization: (orgId: string) => void;
  refreshOrg: () => Promise<void>;
}

const OrgContext = React.createContext<OrgContextValue | undefined>(undefined);

export function OrgProvider({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const queryClient = useQueryClient();
  const [selectedOrgId, setSelectedOrgId] = React.useState<string | null>(() => {
    try {
      return localStorage.getItem('recruitflow_active_org_id');
    } catch {
      return null;
    }
  });

  React.useEffect(() => {
    setActiveOrganizationId(selectedOrgId);
  }, [selectedOrgId]);

  const query = useQuery({
    queryKey: ['organizations', 'me', selectedOrgId],
    enabled: Boolean(isLoaded && isSignedIn),
    queryFn: async () => {
      const res = await apiRequest<MePayload>('/organizations/me', { getToken });
      if (res.data.activeOrganization) {
        setActiveOrganizationId(res.data.activeOrganization._id);
      }
      return res.data;
    },
    retry: 1,
  });

  const switchOrganization = React.useCallback(
    (orgId: string) => {
      setSelectedOrgId(orgId);
      setActiveOrganizationId(orgId);
      try {
        localStorage.setItem('recruitflow_active_org_id', orgId);
      } catch {
        // ignore storage restrictions
      }
      void queryClient.invalidateQueries();
    },
    [queryClient]
  );

  const refreshOrg = React.useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['organizations', 'me'] });
  }, [queryClient]);

  return (
    <OrgContext.Provider
      value={{
        me: query.data ?? null,
        activeOrg: query.data?.activeOrganization ?? null,
        activeRole: query.data?.activeRole ?? null,
        isLoading: Boolean(isSignedIn && query.isLoading),
        error: query.error as Error | null,
        switchOrganization,
        refreshOrg,
      }}
    >
      {children}
    </OrgContext.Provider>
  );
}

export function useOrg(): OrgContextValue {
  const ctx = React.useContext(OrgContext);
  if (!ctx) {
    throw new Error('useOrg must be used within OrgProvider');
  }
  return ctx;
}
