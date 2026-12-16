import { useAuth } from '@clerk/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ORGANIZATION_ROLES, type OrganizationRole } from '@recruit/shared';
import { Trash2, UserPlus } from 'lucide-react';
import * as React from 'react';
import { Badge, statusBadgeTone } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card.js';
import { Input, Label, Select } from '../../components/ui/Input.js';
import { ErrorBanner, LoadingSkeleton } from '../../components/ui/States.js';
import { useOrg } from '../../context/OrgContext.js';
import { apiRequest } from '../../lib/api.js';

interface MemberRow {
  _id: string;
  clerkUserId: string | null;
  invitedEmail: string | null;
  role: OrganizationRole;
  status: string;
  user?: { name: string; email: string } | null;
}

export function TeamPage() {
  const { getToken } = useAuth();
  const { activeOrg, activeRole } = useOrg();
  const queryClient = useQueryClient();

  const [email, setEmail] = React.useState('');
  const [role, setRole] = React.useState<OrganizationRole>('RECRUITER');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const canManage = activeRole === 'OWNER' || activeRole === 'ADMIN';

  const membersQuery = useQuery({
    queryKey: ['organizations', activeOrg?._id, 'members'],
    enabled: Boolean(activeOrg?._id),
    queryFn: () =>
      apiRequest<MemberRow[]>(`/organizations/${activeOrg!._id}/members`, { getToken }).then(
        (r) => r.data
      ),
  });

  const addMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/organizations/${activeOrg!._id}/members`, {
        method: 'POST',
        getToken,
        body: { email: email.trim(), role },
      }),
    onSuccess: () => {
      setEmail('');
      setErrorMsg(null);
      void queryClient.invalidateQueries({ queryKey: ['organizations', activeOrg?._id, 'members'] });
    },
    onError: (err: unknown) => {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to invite member');
    },
  });

  const updateRoleMutation = useMutation({
    mutationFn: ({ memberId, nextRole }: { memberId: string; nextRole: OrganizationRole }) =>
      apiRequest(`/organizations/${activeOrg!._id}/members/${memberId}`, {
        method: 'PATCH',
        getToken,
        body: { role: nextRole },
      }),
    onSuccess: () => {
      setErrorMsg(null);
      void queryClient.invalidateQueries({ queryKey: ['organizations', activeOrg?._id, 'members'] });
    },
    onError: (err: unknown) => {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update role');
    },
  });

  const removeMutation = useMutation({
    mutationFn: (memberId: string) =>
      apiRequest(`/organizations/${activeOrg!._id}/members/${memberId}`, {
        method: 'DELETE',
        getToken,
      }),
    onSuccess: () => {
      setErrorMsg(null);
      void queryClient.invalidateQueries({ queryKey: ['organizations', activeOrg?._id, 'members'] });
    },
    onError: (err: unknown) => {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove member');
    },
  });

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Team Members</h1>
        <p className="text-sm text-slate-500">
          Manage organization access and RBAC roles (OWNER, ADMIN, RECRUITER, REVIEWER).
        </p>
      </div>

      {errorMsg && <ErrorBanner message={errorMsg} />}

      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle>Invite Team Member</CardTitle>
            <CardDescription>
              Invited users activate automatically upon signing in with Clerk using the same email.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addMutation.mutate();
              }}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
            >
              <div className="sm:col-span-6">
                <Label>Work Email</Label>
                <Input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="teammate@company.com"
                />
              </div>
              <div className="sm:col-span-3">
                <Label>Role</Label>
                <Select
                  value={role}
                  onChange={(e) => setRole(e.target.value as OrganizationRole)}
                >
                  {ORGANIZATION_ROLES.filter((r) => activeRole === 'OWNER' || r !== 'OWNER').map(
                    (r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    )
                  )}
                </Select>
              </div>
              <div className="sm:col-span-3">
                <Button type="submit" className="w-full" disabled={addMutation.isPending}>
                  <UserPlus className="h-4 w-4" />
                  Add Member
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Directory</CardTitle>
        </CardHeader>
        <CardContent>
          {membersQuery.isLoading ? (
            <LoadingSkeleton rows={3} />
          ) : (
            <div className="divide-y divide-slate-100">
              {membersQuery.data?.map((m) => (
                <div key={m._id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-slate-900">
                      {m.user?.name || m.invitedEmail || m.clerkUserId}
                    </div>
                    <div className="text-xs text-slate-500">
                      {m.user?.email || m.invitedEmail}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Badge tone={statusBadgeTone(m.status)}>{m.status}</Badge>
                    {canManage ? (
                      <>
                        <Select
                          value={m.role}
                          onChange={(e) =>
                            updateRoleMutation.mutate({
                              memberId: m._id,
                              nextRole: e.target.value as OrganizationRole,
                            })
                          }
                          className="w-36 h-8 text-xs"
                        >
                          {ORGANIZATION_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </Select>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => removeMutation.mutate(m._id)}
                          aria-label="Remove member"
                        >
                          <Trash2 className="h-4 w-4 text-rose-500" />
                        </Button>
                      </>
                    ) : (
                      <Badge tone="indigo">{m.role}</Badge>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
