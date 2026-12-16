import { UserProfile } from '@clerk/react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card.js';
import { useOrg } from '../../context/OrgContext.js';

export function AccountSettingsPage() {
  const { me } = useOrg();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Account Settings</h1>
        <p className="text-sm text-slate-500">
          Manage your Clerk profile, security sessions, and synced recruiter identity.
        </p>
      </div>

      {me && (
        <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle>{me.user.name}</CardTitle>
            <CardDescription>{me.user.email}</CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-slate-500 font-mono">
            Clerk ID: {me.user.clerkUserId}
          </CardContent>
        </Card>
      )}

      <div className="overflow-x-auto">
        <UserProfile routing="hash" />
      </div>
    </div>
  );
}
