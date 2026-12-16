import { useAuth } from '@clerk/react';
import { useMutation } from '@tanstack/react-query';
import * as React from 'react';
import { Button } from '../../components/ui/Button.js';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card.js';
import { Input, Label } from '../../components/ui/Input.js';
import { ErrorBanner } from '../../components/ui/States.js';
import { useOrg } from '../../context/OrgContext.js';
import { apiRequest } from '../../lib/api.js';

export function OrgSettingsPage() {
  const { getToken } = useAuth();
  const { activeOrg, activeRole, refreshOrg } = useOrg();

  const [name, setName] = React.useState(activeOrg?.name ?? '');
  const [threshold, setThreshold] = React.useState(
    activeOrg?.settings.evidenceCoverageThreshold ?? 60
  );
  const [retentionDays, setRetentionDays] = React.useState(
    activeOrg?.settings.resumeRetentionDays ?? 365
  );
  const [savedMsg, setSavedMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (activeOrg) {
      setName(activeOrg.name);
      setThreshold(activeOrg.settings.evidenceCoverageThreshold);
      setRetentionDays(activeOrg.settings.resumeRetentionDays);
    }
  }, [activeOrg]);

  const mutation = useMutation({
    mutationFn: () =>
      apiRequest(`/organizations/${activeOrg!._id}`, {
        method: 'PATCH',
        getToken,
        body: {
          name: name.trim(),
          settings: {
            evidenceCoverageThreshold: Number(threshold),
            resumeRetentionDays: Number(retentionDays),
          },
        },
      }),
    onSuccess: async () => {
      await refreshOrg();
      setSavedMsg('Organization settings saved.');
    },
  });

  const isOwner = activeRole === 'OWNER';

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Organization Settings
        </h1>
        <p className="text-sm text-slate-500">
          Configure AI evidence thresholds and personal data retention policy.
        </p>
      </div>

      {mutation.isError && (
        <ErrorBanner
          message={
            mutation.error instanceof Error ? mutation.error.message : 'Failed to save settings'
          }
        />
      )}
      {savedMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {savedMsg}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{activeOrg?.name}</CardTitle>
          <CardDescription>Slug: {activeOrg?.slug}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label>Organization Name</Label>
            <Input
              value={name}
              disabled={!isOwner}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <Label>Evidence Coverage Threshold (%)</Label>
            <Input
              type="number"
              min={10}
              max={100}
              disabled={!isOwner}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
            />
          </div>
          <div>
            <Label>Resume Retention Period (Days)</Label>
            <Input
              type="number"
              min={30}
              max={3650}
              disabled={!isOwner}
              value={retentionDays}
              onChange={(e) => setRetentionDays(Number(e.target.value))}
            />
          </div>
          {isOwner ? (
            <Button disabled={mutation.isPending} onClick={() => mutation.mutate()}>
              {mutation.isPending ? 'Saving...' : 'Save Organization Settings'}
            </Button>
          ) : (
            <p className="text-xs text-slate-500">
              Only the organization OWNER can modify organization settings.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
