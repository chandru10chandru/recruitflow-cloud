import { useAuth } from '@clerk/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RubricCriterion } from '@recruit/shared';
import { Edit, ExternalLink, Pause, Play, XCircle } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Badge, statusBadgeTone } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card.js';
import { ErrorBanner, LoadingSkeleton } from '../../components/ui/States.js';
import { apiRequest } from '../../lib/api.js';

interface JobDetail {
  _id: string;
  title: string;
  slug: string;
  department: string;
  location: string;
  employmentType: string;
  description: string;
  requiredSkills: string[];
  preferredSkills: string[];
  requiredExperience: string;
  qualifications: string[];
  screeningRubric: RubricCriterion[];
  status: string;
  rubricVersion: number;
  applicationCounts: { total: number; byStatus: Record<string, number> };
}

export function JobDetailPage() {
  const { id } = useParams();
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const jobQuery = useQuery({
    queryKey: ['jobs', id],
    queryFn: () => apiRequest<JobDetail>(`/jobs/${id}`, { getToken }).then((r) => r.data),
  });

  const lifecycleMutation = useMutation({
    mutationFn: (action: 'publish' | 'pause' | 'close') =>
      apiRequest(`/jobs/${id}/${action}`, { method: 'POST', getToken }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
    },
  });

  if (jobQuery.isLoading) return <LoadingSkeleton rows={6} />;
  if (jobQuery.isError || !jobQuery.data) {
    return (
      <ErrorBanner
        message={jobQuery.error instanceof Error ? jobQuery.error.message : 'Job not found'}
        onRetry={() => void jobQuery.refetch()}
      />
    );
  }

  const job = jobQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{job.title}</h1>
            <Badge tone={statusBadgeTone(job.status)}>{job.status}</Badge>
            <Badge tone="slate">Rubric v{job.rubricVersion}</Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            {job.department} · {job.location} · {job.employmentType.replace('_', ' ')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {job.status === 'PUBLISHED' && (
            <Link to={`/careers/${job.slug}`} target="_blank">
              <Button variant="outline" size="sm">
                <ExternalLink className="h-4 w-4" />
                Public Listing
              </Button>
            </Link>
          )}
          <Button variant="outline" size="sm" onClick={() => navigate(`/jobs/${job._id}/edit`)}>
            <Edit className="h-4 w-4" />
            Edit
          </Button>
          {job.status !== 'PUBLISHED' && (
            <Button
              size="sm"
              disabled={lifecycleMutation.isPending}
              onClick={() => lifecycleMutation.mutate('publish')}
            >
              <Play className="h-4 w-4" />
              Publish
            </Button>
          )}
          {job.status === 'PUBLISHED' && (
            <Button
              variant="secondary"
              size="sm"
              disabled={lifecycleMutation.isPending}
              onClick={() => lifecycleMutation.mutate('pause')}
            >
              <Pause className="h-4 w-4" />
              Pause
            </Button>
          )}
          {job.status !== 'CLOSED' && (
            <Button
              variant="danger"
              size="sm"
              disabled={lifecycleMutation.isPending}
              onClick={() => lifecycleMutation.mutate('close')}
            >
              <XCircle className="h-4 w-4" />
              Close
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Role Description</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                {job.description}
              </p>
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Required Skills
                </h4>
                <div className="flex flex-wrap gap-2">
                  {job.requiredSkills.map((s) => (
                    <Badge key={s} tone="indigo">
                      {s}
                    </Badge>
                  ))}
                </div>
              </div>
              {job.preferredSkills.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Preferred Skills
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {job.preferredSkills.map((s) => (
                      <Badge key={s} tone="slate">
                        {s}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Screening Rubric (v{job.rubricVersion})</CardTitle>
              <CardDescription>Deterministic 100-point weighted evaluation criteria</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {job.screeningRubric.map((c) => (
                <div
                  key={c.criterionId}
                  className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 p-3.5"
                >
                  <div>
                    <div className="font-medium text-slate-900">{c.name}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{c.description}</div>
                  </div>
                  <Badge tone="blue">{c.weight} pts</Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Applicant Pipeline</CardTitle>
              <CardDescription>{job.applicationCounts.total} total applications</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {Object.entries(job.applicationCounts.byStatus).length === 0 ? (
                <p className="text-sm text-slate-500">No applications received yet.</p>
              ) : (
                Object.entries(job.applicationCounts.byStatus).map(([st, count]) => (
                  <div key={st} className="flex items-center justify-between text-sm">
                    <Badge tone={statusBadgeTone(st)}>{st}</Badge>
                    <span className="font-semibold text-slate-900">{count}</span>
                  </div>
                ))
              )}
              <div className="pt-2">
                <Link to={`/applications?jobId=${job._id}`}>
                  <Button variant="outline" className="w-full">
                    View Applications
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
