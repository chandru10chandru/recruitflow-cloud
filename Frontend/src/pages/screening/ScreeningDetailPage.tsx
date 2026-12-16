import { useAuth } from '@clerk/react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, CheckCircle2, Quote, ShieldAlert } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Badge, statusBadgeTone } from '../../components/ui/Badge.js';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card.js';
import { ErrorBanner, LoadingSkeleton } from '../../components/ui/States.js';
import { apiRequest } from '../../lib/api.js';
import { formatDateTime } from '../../lib/utils.js';

interface ScreeningRunDetail {
  _id: string;
  status: string;
  provider: string;
  model: string;
  rubricVersion: number;
  promptVersion: string;
  overallScore: number | null;
  evidenceCoverage: number;
  assessedWeight: number;
  totalRubricWeight: number;
  summary: string;
  skillAssessment: string;
  experienceAssessment: string;
  missingOrUnclearInfo: string[];
  limitations: string[];
  errorMessage?: string;
  createdAt: string;
  jobId?: { _id: string; title: string; department: string };
  candidateId?: { _id: string; fullName: string; email: string };
  applicationId?: { _id: string; status: string };
  criterionResults: Array<{
    criterionId: string;
    criterionName: string;
    weight: number;
    rating: number | null;
    evidenceStatus: string;
    evidenceExcerpt: string;
    pageNumber: number | null;
    explanation: string;
    evidenceVerified: boolean;
  }>;
  processingMetadata?: {
    fallbackUsed?: boolean;
    fallbackReason?: string;
    totalLatencyMs?: number;
  };
}

export function ScreeningDetailPage() {
  const { id } = useParams();
  const { getToken } = useAuth();

  const query = useQuery({
    queryKey: ['screening', id],
    queryFn: () => apiRequest<ScreeningRunDetail>(`/screening/${id}`, { getToken }).then((r) => r.data),
    refetchInterval: (q) => {
      const st = q.state.data?.status;
      return st === 'QUEUED' || st === 'RUNNING' ? 2000 : false;
    },
  });

  if (query.isLoading) return <LoadingSkeleton rows={6} />;
  if (query.isError || !query.data) {
    return (
      <ErrorBanner
        message={query.error instanceof Error ? query.error.message : 'Screening run not found'}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const run = query.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          {run.applicationId && (
            <Link
              to={`/applications/${run.applicationId._id}`}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:underline mb-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Application
            </Link>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              AI Screening Assessment
            </h1>
            <Badge tone={statusBadgeTone(run.status)}>{run.status}</Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            {run.candidateId?.fullName} · {run.jobId?.title} (Rubric v{run.rubricVersion})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <Badge tone="slate">
            Provider: {run.provider || 'pending'} ({run.model || '—'})
          </Badge>
          {run.processingMetadata?.fallbackUsed && (
            <Badge tone="amber">OpenRouter Fallback Used</Badge>
          )}
        </div>
      </div>

      {run.status === 'INSUFFICIENT_EVIDENCE' && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
          <div>
            <strong>Insufficient Evidence Coverage ({run.evidenceCoverage}%)</strong>
            <p className="mt-0.5 text-xs text-amber-800">
              Less than the configured rubric weight threshold was verifiable in the resume. Human
              recruiter review is required before making a hiring decision.
            </p>
          </div>
        </div>
      )}

      {run.status === 'FAILED' && (
        <ErrorBanner message={run.errorMessage || 'AI screening failed across providers.'} />
      )}

      {/* Deterministic Score vs Evidence Coverage */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-5 pb-5">
            <div className="text-xs font-medium text-slate-500">Deterministic Score</div>
            <div className="mt-1 text-3xl font-semibold text-slate-900">
              {run.overallScore !== null ? `${run.overallScore}%` : 'N/A'}
            </div>
            <div className="mt-1 text-xs text-slate-400">
              Calculated from assessed rubric criteria only
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5 pb-5">
            <div className="text-xs font-medium text-slate-500">Evidence Coverage</div>
            <div className="mt-1 text-3xl font-semibold text-slate-900">
              {run.evidenceCoverage}%
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {run.assessedWeight} / {run.totalRubricWeight} rubric points evidenced
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5 pb-5">
            <div className="text-xs font-medium text-slate-500">Run Timestamp</div>
            <div className="mt-2 text-sm font-semibold text-slate-900">
              {formatDateTime(run.createdAt)}
            </div>
            <div className="mt-1 text-xs text-slate-400">Prompt {run.promptVersion}</div>
          </CardContent>
        </Card>
      </div>

      {/* Executive Summary */}
      {run.summary && (
        <Card>
          <CardHeader>
            <CardTitle>Assessment Summary</CardTitle>
            <CardDescription>
              Decision-support synthesis grounded exclusively in job-related qualifications
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-slate-700">
            <p className="leading-relaxed">{run.summary}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div className="rounded-xl bg-slate-50 p-4 border border-slate-200/70">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Skills Assessment
                </h4>
                <p className="text-slate-700">{run.skillAssessment}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 border border-slate-200/70">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Experience Assessment
                </h4>
                <p className="text-slate-700">{run.experienceAssessment}</p>
              </div>
            </div>
            {(run.missingOrUnclearInfo.length > 0 || run.limitations.length > 0) && (
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-4 space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-amber-800">
                  Missing Information & Limitations
                </h4>
                <ul className="list-disc pl-5 text-xs text-amber-900 space-y-1">
                  {run.missingOrUnclearInfo.map((m, i) => (
                    <li key={`m-${i}`}>{m}</li>
                  ))}
                  {run.limitations.map((l, i) => (
                    <li key={`l-${i}`}>{l}</li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Criterion-by-criterion Evidence Breakdown */}
      <Card>
        <CardHeader>
          <CardTitle>Rubric Criterion Evidence</CardTitle>
          <CardDescription>
            Every quoted excerpt is verified verbatim against the extracted resume text.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {run.criterionResults.map((c) => (
            <div key={c.criterionId} className="rounded-2xl border border-slate-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="font-semibold text-slate-900">{c.criterionName}</span>
                  <Badge tone="slate">{c.weight} pts</Badge>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={statusBadgeTone(c.evidenceStatus)}>{c.evidenceStatus}</Badge>
                  <Badge tone={c.rating !== null ? 'indigo' : 'slate'}>
                    Rating: {c.rating !== null ? `${c.rating} / 4` : 'N/A'}
                  </Badge>
                </div>
              </div>

              <p className="text-sm text-slate-700">{c.explanation}</p>

              {c.evidenceExcerpt && (
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 text-xs text-slate-700 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                    <span className="flex items-center gap-1.5">
                      <Quote className="h-3.5 w-3.5 text-indigo-500" />
                      Source Resume Excerpt {c.pageNumber ? `(Page ${c.pageNumber})` : ''}
                    </span>
                    {c.evidenceVerified ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Verified in Resume
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-amber-700">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Unverified
                      </span>
                    )}
                  </div>
                  <blockquote className="italic text-slate-800">"{c.evidenceExcerpt}"</blockquote>
                </div>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
