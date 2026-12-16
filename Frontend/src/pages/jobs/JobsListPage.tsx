import { useAuth } from '@clerk/react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge, statusBadgeTone } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { DataTable, type DataTableColumn } from '../../components/ui/DataTable.js';
import { Select } from '../../components/ui/Input.js';
import { ErrorBanner } from '../../components/ui/States.js';
import { apiRequest } from '../../lib/api.js';
import { formatDate } from '../../lib/utils.js';

export interface JobItem {
  _id: string;
  title: string;
  slug: string;
  department: string;
  location: string;
  employmentType: string;
  status: string;
  rubricVersion: number;
  createdAt: string;
  applicationCounts?: { total: number; byStatus: Record<string, number> };
}

export function JobsListPage() {
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = React.useState('');
  const [status, setStatus] = React.useState('');
  const [page, setPage] = React.useState(1);

  const query = useQuery({
    queryKey: ['jobs', { search, status, page }],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: '15' });
      if (search.trim()) params.set('search', search.trim());
      if (status) params.set('status', status);
      return apiRequest<JobItem[]>(`/jobs?${params.toString()}`, { getToken });
    },
  });

  const columns: DataTableColumn<JobItem>[] = [
    {
      key: 'title',
      header: 'Role Title',
      render: (job) => (
        <div>
          <div className="font-medium text-slate-900">{job.title}</div>
          <div className="text-xs text-slate-500">
            {job.department} · {job.location}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (job) => <Badge tone={statusBadgeTone(job.status)}>{job.status}</Badge>,
    },
    {
      key: 'rubricVersion',
      header: 'Rubric',
      render: (job) => <span className="text-slate-600">v{job.rubricVersion}</span>,
    },
    {
      key: 'applicants',
      header: 'Applicants',
      render: (job) => (
        <span className="font-medium text-slate-900">{job.applicationCounts?.total ?? 0}</span>
      ),
    },
    {
      key: 'createdAt',
      header: 'Created',
      render: (job) => <span className="text-slate-500">{formatDate(job.createdAt)}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Jobs</h1>
          <p className="text-sm text-slate-500">
            Manage open positions, structured 100-point screening rubrics, and job lifecycle states.
          </p>
        </div>
        <Link to="/jobs/new">
          <Button>
            <Plus className="h-4 w-4" />
            Create Job
          </Button>
        </Link>
      </div>

      {query.isError && (
        <ErrorBanner
          message={query.error instanceof Error ? query.error.message : 'Failed to load jobs'}
          onRetry={() => void query.refetch()}
        />
      )}

      <DataTable
        columns={columns}
        data={query.data?.data ?? []}
        rowKey={(j) => j._id}
        isLoading={query.isLoading}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search jobs by title, department, or location..."
        filterSlot={
          <Select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="w-40"
          >
            <option value="">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="PUBLISHED">Published</option>
            <option value="PAUSED">Paused</option>
            <option value="CLOSED">Closed</option>
          </Select>
        }
        page={page}
        totalPages={query.data?.meta?.totalPages ?? 1}
        onPageChange={setPage}
        onRowClick={(job) => navigate(`/jobs/${job._id}`)}
        emptyTitle="No jobs created yet"
        emptyDescription="Create your first role with a 100-point screening rubric."
        emptyAction={
          <Link to="/jobs/new">
            <Button>Create Job</Button>
          </Link>
        }
      />
    </div>
  );
}
