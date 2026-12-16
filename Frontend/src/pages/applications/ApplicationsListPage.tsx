import { useAuth } from '@clerk/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { APPLICATION_STATUSES } from '@recruit/shared';
import { Plus } from 'lucide-react';
import * as React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Badge, statusBadgeTone } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { DataTable, type DataTableColumn } from '../../components/ui/DataTable.js';
import { Dialog, DialogContent } from '../../components/ui/Dialog.js';
import { Label, Select, Textarea } from '../../components/ui/Input.js';
import { ErrorBanner } from '../../components/ui/States.js';
import { apiRequest } from '../../lib/api.js';
import { formatDate } from '../../lib/utils.js';

interface ApplicationRow {
  _id: string;
  status: string;
  createdAt: string;
  jobId?: { _id: string; title: string; department: string };
  candidateId?: { _id: string; fullName: string; email: string };
  resumeDocumentId?: { _id: string; originalFilename: string; parsingStatus: string } | null;
  latestScreeningRunId?: {
    _id: string;
    status: string;
    overallScore: number | null;
    evidenceCoverage: number;
  } | null;
}

export function ApplicationsListPage() {
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [jobFilter, setJobFilter] = React.useState(searchParams.get('jobId') ?? '');
  const [page, setPage] = React.useState(1);
  const [createOpen, setCreateOpen] = React.useState(false);

  const [newJobId, setNewJobId] = React.useState('');
  const [newCandidateId, setNewCandidateId] = React.useState('');
  const [initialNote, setInitialNote] = React.useState('');

  const appsQuery = useQuery({
    queryKey: ['applications', { search, statusFilter, jobFilter, page }],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: '15' });
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter) params.set('status', statusFilter);
      if (jobFilter) params.set('jobId', jobFilter);
      return apiRequest<ApplicationRow[]>(`/applications?${params.toString()}`, { getToken });
    },
  });

  const jobsQuery = useQuery({
    queryKey: ['jobs', 'dropdown'],
    queryFn: () =>
      apiRequest<Array<{ _id: string; title: string }>>('/jobs?limit=100', { getToken }).then(
        (r) => r.data
      ),
  });

  const candidatesQuery = useQuery({
    queryKey: ['candidates', 'dropdown'],
    enabled: createOpen,
    queryFn: () =>
      apiRequest<Array<{ _id: string; fullName: string; email: string }>>('/candidates?limit=100', {
        getToken,
      }).then((r) => r.data),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ _id: string }>('/applications', {
        method: 'POST',
        getToken,
        body: {
          jobId: newJobId,
          candidateId: newCandidateId,
          ...(initialNote.trim() ? { initialNote: initialNote.trim() } : {}),
        },
      }),
    onSuccess: (res) => {
      setCreateOpen(false);
      setInitialNote('');
      void queryClient.invalidateQueries({ queryKey: ['applications'] });
      navigate(`/applications/${res.data._id}`);
    },
  });

  const columns: DataTableColumn<ApplicationRow>[] = [
    {
      key: 'candidate',
      header: 'Candidate',
      render: (row) => (
        <div>
          <div className="font-medium text-slate-900">{row.candidateId?.fullName ?? 'Candidate'}</div>
          <div className="text-xs text-slate-500">{row.candidateId?.email}</div>
        </div>
      ),
    },
    {
      key: 'job',
      header: 'Job',
      render: (row) => (
        <div>
          <div className="text-slate-800">{row.jobId?.title ?? '—'}</div>
          <div className="text-xs text-slate-500">{row.jobId?.department}</div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Stage',
      render: (row) => <Badge tone={statusBadgeTone(row.status)}>{row.status}</Badge>,
    },
    {
      key: 'resume',
      header: 'Resume',
      render: (row) =>
        row.resumeDocumentId ? (
          <Badge tone={statusBadgeTone(row.resumeDocumentId.parsingStatus)}>
            {row.resumeDocumentId.parsingStatus}
          </Badge>
        ) : (
          <span className="text-xs text-slate-400">Not uploaded</span>
        ),
    },
    {
      key: 'score',
      header: 'AI Score / Coverage',
      render: (row) =>
        row.latestScreeningRunId ? (
          <div className="text-xs">
            <span className="font-semibold text-slate-900">
              {row.latestScreeningRunId.overallScore !== null
                ? `${row.latestScreeningRunId.overallScore}%`
                : 'N/A'}
            </span>
            <span className="text-slate-500">
              {' '}
              · {row.latestScreeningRunId.evidenceCoverage}% cov
            </span>
          </div>
        ) : (
          <span className="text-xs text-slate-400">Not screened</span>
        ),
    },
    {
      key: 'createdAt',
      header: 'Applied',
      render: (row) => <span className="text-slate-500">{formatDate(row.createdAt)}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Applications</h1>
          <p className="text-sm text-slate-500">
            Review candidate resumes, trigger AI screening, and record recruiter decisions.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          New Application
        </Button>
      </div>

      {appsQuery.isError && (
        <ErrorBanner
          message={
            appsQuery.error instanceof Error ? appsQuery.error.message : 'Failed to load applications'
          }
          onRetry={() => void appsQuery.refetch()}
        />
      )}

      <DataTable
        columns={columns}
        data={appsQuery.data?.data ?? []}
        rowKey={(a) => a._id}
        isLoading={appsQuery.isLoading}
        searchValue={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Search by candidate name or email..."
        filterSlot={
          <>
            <Select
              value={jobFilter}
              onChange={(e) => {
                setJobFilter(e.target.value);
                setPage(1);
              }}
              className="w-48"
            >
              <option value="">All Jobs</option>
              {jobsQuery.data?.map((j) => (
                <option key={j._id} value={j._id}>
                  {j.title}
                </option>
              ))}
            </Select>
            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-44"
            >
              <option value="">All Stages</option>
              {APPLICATION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </>
        }
        page={page}
        totalPages={appsQuery.data?.meta?.totalPages ?? 1}
        onPageChange={setPage}
        onRowClick={(row) => navigate(`/applications/${row._id}`)}
        emptyTitle="No applications found"
        emptyDescription="Create an application manually or share your published job links on /careers."
      />

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent
          title="Create Application"
          description="Link an existing candidate in your organization to an open job."
        >
          <div className="space-y-4">
            <div>
              <Label>Job</Label>
              <Select value={newJobId} onChange={(e) => setNewJobId(e.target.value)}>
                <option value="">Select job...</option>
                {jobsQuery.data?.map((j) => (
                  <option key={j._id} value={j._id}>
                    {j.title}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Candidate</Label>
              <Select value={newCandidateId} onChange={(e) => setNewCandidateId(e.target.value)}>
                <option value="">Select candidate...</option>
                {candidatesQuery.data?.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.fullName} ({c.email})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Initial Note (optional)</Label>
              <Textarea
                rows={3}
                value={initialNote}
                onChange={(e) => setInitialNote(e.target.value)}
                placeholder="Referral source or initial recruiter summary..."
              />
            </div>
            {createMutation.isError && (
              <ErrorBanner
                message={
                  createMutation.error instanceof Error
                    ? createMutation.error.message
                    : 'Failed to create application'
                }
              />
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button
                disabled={!newJobId || !newCandidateId || createMutation.isPending}
                onClick={() => createMutation.mutate()}
              >
                {createMutation.isPending ? 'Creating...' : 'Create Application'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
