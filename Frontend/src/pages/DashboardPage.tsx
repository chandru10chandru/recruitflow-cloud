import { useAuth } from '@clerk/react';
import { useQuery } from '@tanstack/react-query';
import {
  Briefcase,
  CheckCircle2,
  Clock,
  FileCheck,
  Sparkles,
  UserCheck,
  Users,
  Video,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '../components/ui/Badge.js';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card.js';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../components/ui/States.js';
import { apiRequest } from '../lib/api.js';
import { formatDateTime } from '../lib/utils.js';

interface DashboardSummary {
  totalJobs: number;
  activeJobs: number;
  totalCandidates: number;
  totalApplications: number;
  awaitingReview: number;
  shortlistedCandidates: number;
  interviews: number;
  hiredCandidates: number;
}

interface ApplicationStats {
  applicationsOverTime: Array<{ date: string; count: number }>;
  statusDistribution: Array<{ status: string; count: number }>;
  pipeline: Array<{ stage: string; count: number }>;
}

interface JobStat {
  jobId: string;
  title: string;
  department: string;
  status: string;
  total: number;
  shortlisted: number;
  interviewed: number;
  hired: number;
}

interface ActivityLog {
  _id: string;
  action: string;
  entityType: string;
  entityId: string;
  timestamp: string;
  newValue?: Record<string, unknown>;
}

const CHART_COLORS = ['#0b1d3a', '#5b7cf0', '#2fe0d0', '#6366f1', '#10b981', '#f59e0b'];

export function DashboardPage() {
  const { getToken } = useAuth();

  const summaryQuery = useQuery({
    queryKey: ['dashboard', 'summary'],
    queryFn: () => apiRequest<DashboardSummary>('/dashboard/summary', { getToken }).then((r) => r.data),
  });

  const statsQuery = useQuery({
    queryKey: ['dashboard', 'application-stats'],
    queryFn: () =>
      apiRequest<ApplicationStats>('/dashboard/application-stats', { getToken }).then((r) => r.data),
  });

  const jobStatsQuery = useQuery({
    queryKey: ['dashboard', 'job-stats'],
    queryFn: () => apiRequest<JobStat[]>('/dashboard/job-stats', { getToken }).then((r) => r.data),
  });

  const activityQuery = useQuery({
    queryKey: ['dashboard', 'recruitment-activity'],
    queryFn: () =>
      apiRequest<ActivityLog[]>('/dashboard/recruitment-activity', { getToken }).then((r) => r.data),
  });

  const isLoading = summaryQuery.isLoading || statsQuery.isLoading;

  if (summaryQuery.isError) {
    return (
      <ErrorBanner
        message={summaryQuery.error instanceof Error ? summaryQuery.error.message : 'Failed to load dashboard'}
        onRetry={() => void summaryQuery.refetch()}
      />
    );
  }

  const s = summaryQuery.data;
  const kpis = [
    { label: 'Total Jobs', value: s?.totalJobs ?? 0, icon: Briefcase, to: '/jobs' },
    { label: 'Active Jobs', value: s?.activeJobs ?? 0, icon: Sparkles, to: '/jobs' },
    { label: 'Total Candidates', value: s?.totalCandidates ?? 0, icon: Users, to: '/candidates' },
    { label: 'Total Applications', value: s?.totalApplications ?? 0, icon: FileCheck, to: '/applications' },
    { label: 'Awaiting Review', value: s?.awaitingReview ?? 0, icon: Clock, to: '/applications' },
    { label: 'Shortlisted', value: s?.shortlistedCandidates ?? 0, icon: UserCheck, to: '/applications' },
    { label: 'Interviews', value: s?.interviews ?? 0, icon: Video, to: '/applications' },
    { label: 'Hired', value: s?.hiredCandidates ?? 0, icon: CheckCircle2, to: '/applications' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Recruitment Overview
          </h1>
          <p className="text-sm text-slate-500">
            Organization-scoped metrics from live MongoDB records and AI screening runs.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/jobs/new"
            className="inline-flex h-10 items-center rounded-xl bg-[#0b1d3a] px-4 text-sm font-medium text-white hover:bg-[#162d55]"
          >
            + Create Job
          </Link>
        </div>
      </div>

      {isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {kpis.map((kpi) => {
              const Icon = kpi.icon;
              return (
                <Link key={kpi.label} to={kpi.to}>
                  <Card className="hover:border-slate-300 transition-colors">
                    <CardContent className="pt-5 pb-5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-slate-500">{kpi.label}</span>
                        <Icon className="h-4 w-4 text-indigo-500" />
                      </div>
                      <div className="mt-2 text-2xl font-semibold text-slate-900">{kpi.value}</div>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Applications Over Time</CardTitle>
                <CardDescription>Daily submission volume across the last 30 days</CardDescription>
              </CardHeader>
              <CardContent className="h-64">
                {statsQuery.data?.applicationsOverTime.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={statsQuery.data.applicationsOverTime}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Area
                        type="monotone"
                        dataKey="count"
                        stroke="#5b7cf0"
                        fill="#d2daff"
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <EmptyState
                    title="No recent submissions"
                    description="Applications submitted over the past 30 days will appear here."
                  />
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Recruitment Pipeline</CardTitle>
                <CardDescription>Candidate distribution across hiring stages</CardDescription>
              </CardHeader>
              <CardContent className="h-64">
                {statsQuery.data?.pipeline.some((p) => p.count > 0) ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={statsQuery.data.pipeline}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="stage" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                        {statsQuery.data.pipeline.map((_, i) => (
                          <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <EmptyState
                    title="Pipeline is empty"
                    description="Create a job and add applications to visualize pipeline stages."
                  />
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Job-Wise Applicant Statistics</CardTitle>
                <CardDescription>Total applicants vs shortlisted & hired per role</CardDescription>
              </CardHeader>
              <CardContent>
                {jobStatsQuery.data && jobStatsQuery.data.length > 0 ? (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={jobStatsQuery.data}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="title" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="total" name="Total" fill="#0b1d3a" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="shortlisted" name="Shortlisted" fill="#5b7cf0" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="hired" name="Hired" fill="#10b981" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <EmptyState
                    title="No jobs created yet"
                    description="Publish your first job to track applicant conversion."
                  />
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Recent Recruitment Activity</CardTitle>
                <CardDescription>Latest applications, resume parses, screenings & stage updates</CardDescription>
              </CardHeader>
              <CardContent>
                {activityQuery.data && activityQuery.data.length > 0 ? (
                  <ul className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                    {activityQuery.data.map((log) => (
                      <li key={log._id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <Badge tone="indigo">{log.action.replace(/_/g, ' ')}</Badge>
                            <span className="text-xs text-slate-500 truncate">{log.entityType}</span>
                          </div>
                        </div>
                        <span className="text-xs text-slate-400 shrink-0">
                          {formatDateTime(log.timestamp)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState
                    title="No recent activity"
                    description="Activity events appear automatically as candidates and recruiters interact."
                  />
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
