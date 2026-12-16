import { useAuth } from '@clerk/react';
import { Building2, CheckCircle2 } from 'lucide-react';
import * as React from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AuthSplitLayout, InputGroup } from '../components/auth/AuthLayout.js';
import { useOrg } from '../context/OrgContext.js';
import { apiRequest } from '../lib/api.js';

export function OnboardingPage() {
  const { getToken } = useAuth();
  const { activeOrg, isLoading, refreshOrg } = useOrg();
  const navigate = useNavigate();

  const [name, setName] = React.useState('');
  const [slug, setSlug] = React.useState('');
  const [threshold, setThreshold] = React.useState(60);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  if (!isLoading && activeOrg) {
    return <Navigate to="/dashboard" replace />;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiRequest('/organizations', {
        method: 'POST',
        getToken,
        body: {
          name: name.trim(),
          ...(slug.trim() ? { slug: slug.trim().toLowerCase() } : {}),
          evidenceCoverageThreshold: threshold,
        },
      });
      await refreshOrg();
      navigate('/dashboard');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create organization.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthSplitLayout
      heroTitle="Create Workspace"
      heroSubtitle="Set up your organization to invite hiring managers and define job rubrics."
      activeStep={2}
    >
      <div className="space-y-2">
        <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
          <Building2 className="h-3.5 w-3.5" />
          First-Time Organization Onboarding
        </div>
        <h1 className="text-3xl font-medium tracking-tight text-slate-900">
          Provision Your Organization
        </h1>
        <p className="text-sm text-slate-500">
          You will be assigned the <strong className="text-slate-800">OWNER</strong> role with full
          access to jobs, candidates, AI screening, team members, and audit logs.
        </p>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <InputGroup
          label="Organization Name"
          placeholder="Acme Engineering"
          required
          minLength={2}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />

        <InputGroup
          label="Workspace Slug (optional)"
          placeholder="acme-engineering"
          pattern="[a-z0-9-]*"
          value={slug}
          onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
        />

        <div className="space-y-1.5">
          <label className="block text-sm font-medium text-slate-800">
            Minimum Evidence Coverage Threshold ({threshold}%)
          </label>
          <input
            type="range"
            min={30}
            max={90}
            step={5}
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            className="w-full accent-indigo-600"
          />
          <p className="text-xs text-slate-400">
            Screenings below this threshold are flagged as INSUFFICIENT_EVIDENCE for human review.
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || name.trim().length < 2}
          className="w-full h-14 bg-[#0b1d3a] text-white font-semibold rounded-xl hover:bg-[#162d55] active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
        >
          <CheckCircle2 className="h-4 w-4" />
          {submitting ? 'Creating Organization...' : 'Create Organization & Continue'}
        </button>
      </form>
    </AuthSplitLayout>
  );
}
