import { useAuth } from '@clerk/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Badge, statusBadgeTone } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card.js';
import { ErrorBanner, LoadingSkeleton } from '../../components/ui/States.js';
import { apiRequest, downloadAuthorizedFile } from '../../lib/api.js';
import { formatDate, formatDateTime } from '../../lib/utils.js';

interface CandidateProfilePayload {
  candidate: {
    _id: string;
    fullName: string;
    email: string;
    phone?: string;
    location?: string;
    linkedinUrl?: string;
    portfolioUrl?: string;
    source: string;
    consent: { granted: boolean; grantedAt?: string; policyVersion: string };
    retainUntil?: string;
    createdAt: string;
  };
  applications: Array<{
    _id: string;
    status: string;
    createdAt: string;
    jobId?: { _id: string; title: string; department: string };
    latestScreeningRunId?: { overallScore: number | null; evidenceCoverage: number } | null;
  }>;
  resumes: Array<{
    _id: string;
    originalFilename: string;
    fileType: string;
    parsingStatus: string;
    createdAt: string;
  }>;
}

export function CandidateProfilePage() {
  const { id } = useParams();
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['candidates', id],
    queryFn: () =>
      apiRequest<CandidateProfilePayload>(`/candidates/${id}`, { getToken }).then((r) => r.data),
  });

  const deleteMutation = useMutation({
    mutationFn: () => apiRequest(`/candidates/${id}`, { method: 'DELETE', getToken }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['candidates'] });
      navigate('/candidates');
    },
  });

  if (query.isLoading) return <LoadingSkeleton rows={5} />;
  if (query.isError || !query.data) {
    return (
      <ErrorBanner
        message={query.error instanceof Error ? query.error.message : 'Candidate not found'}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const { candidate, applications, resumes } = query.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {candidate.fullName}
          </h1>
          <p className="text-sm text-slate-500">
            {candidate.email} {candidate.location ? `· ${candidate.location}` : ''}
          </p>
        </div>

        <Button
          variant="danger"
          size="sm"
          disabled={deleteMutation.isPending}
          onClick={() => {
            if (window.confirm('Permanently delete this candidate, applications, and resumes?')) {
              deleteMutation.mutate();
            }
          }}
        >
          <Trash2 className="h-4 w-4" />
          Erase Candidate Data
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Profile & Consent</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>
              <span className="text-slate-500">Phone:</span>{' '}
              <span className="text-slate-900">{candidate.phone || '—'}</span>
            </div>
            <div>
              <span className="text-slate-500">Source:</span>{' '}
              <Badge tone="slate">{candidate.source}</Badge>
            </div>
            <div>
              <span className="text-slate-500">Consent:</span>{' '}
              <Badge tone={candidate.consent.granted ? 'emerald' : 'amber'}>
                {candidate.consent.granted ? 'Granted' : 'Pending'}
              </Badge>
            </div>
            <div>
              <span className="text-slate-500">Retention Until:</span>{' '}
              <span className="text-slate-900">{formatDate(candidate.retainUntil)}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Application History</CardTitle>
            <CardDescription>{applications.length} applications in this organization</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {applications.length === 0 ? (
              <p className="text-sm text-slate-500">No applications yet.</p>
            ) : (
              applications.map((app) => (
                <Link
                  key={app._id}
                  to={`/applications/${app._id}`}
                  className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5 hover:bg-slate-50"
                >
                  <div>
                    <div className="font-medium text-slate-900">{app.jobId?.title}</div>
                    <div className="text-xs text-slate-500">{formatDateTime(app.createdAt)}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    {app.latestScreeningRunId?.overallScore !== null &&
                      app.latestScreeningRunId?.overallScore !== undefined && (
                        <Badge tone="indigo">Score {app.latestScreeningRunId.overallScore}%</Badge>
                      )}
                    <Badge tone={statusBadgeTone(app.status)}>{app.status}</Badge>
                  </div>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Uploaded Resumes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {resumes.length === 0 ? (
            <p className="text-sm text-slate-500">No resumes stored.</p>
          ) : (
            resumes.map((r) => (
              <div
                key={r._id}
                className="flex items-center justify-between rounded-xl border border-slate-200 p-3"
              >
                <div>
                  <div className="text-sm font-medium text-slate-900">{r.originalFilename}</div>
                  <div className="text-xs text-slate-500">
                    {r.fileType.toUpperCase()} · {formatDateTime(r.createdAt)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={statusBadgeTone(r.parsingStatus)}>{r.parsingStatus}</Badge>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void downloadAuthorizedFile(
                        `/resumes/${r._id}/download`,
                        r.originalFilename,
                        getToken
                      )
                    }
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
