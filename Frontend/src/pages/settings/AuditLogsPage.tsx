import { useAuth } from '@clerk/react';
import { useQuery } from '@tanstack/react-query';
import * as React from 'react';
import { Badge } from '../../components/ui/Badge.js';
import { DataTable, type DataTableColumn } from '../../components/ui/DataTable.js';
import { Select } from '../../components/ui/Input.js';
import { ErrorBanner } from '../../components/ui/States.js';
import { apiRequest } from '../../lib/api.js';
import { formatDateTime } from '../../lib/utils.js';

interface AuditRow {
  _id: string;
  userId: string;
  action: string;
  entityType: string;
  entityId: string;
  timestamp: string;
}

export function AuditLogsPage() {
  const { getToken } = useAuth();
  const [entityType, setEntityType] = React.useState('');
  const [page, setPage] = React.useState(1);

  const query = useQuery({
    queryKey: ['audit-logs', { entityType, page }],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: '25' });
      if (entityType) params.set('entityType', entityType);
      return apiRequest<AuditRow[]>(`/audit-logs?${params.toString()}`, { getToken });
    },
  });

  const columns: DataTableColumn<AuditRow>[] = [
    {
      key: 'action',
      header: 'Action',
      render: (r) => <Badge tone="indigo">{r.action}</Badge>,
    },
    {
      key: 'entity',
      header: 'Entity',
      render: (r) => (
        <div className="text-xs">
          <div className="font-medium text-slate-900">{r.entityType}</div>
          <div className="text-slate-400 font-mono">{r.entityId}</div>
        </div>
      ),
    },
    {
      key: 'user',
      header: 'Actor',
      render: (r) => <span className="text-xs font-mono text-slate-600">{r.userId}</span>,
    },
    {
      key: 'timestamp',
      header: 'Timestamp',
      render: (r) => <span className="text-xs text-slate-500">{formatDateTime(r.timestamp)}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Audit Logs</h1>
        <p className="text-sm text-slate-500">
          Immutable organization security and hiring decision trail (OWNER access only).
        </p>
      </div>

      {query.isError && (
        <ErrorBanner
          message={query.error instanceof Error ? query.error.message : 'Unable to load audit logs'}
          onRetry={() => void query.refetch()}
        />
      )}

      <DataTable
        columns={columns}
        data={query.data?.data ?? []}
        rowKey={(r) => r._id}
        isLoading={query.isLoading}
        filterSlot={
          <Select
            value={entityType}
            onChange={(e) => {
              setEntityType(e.target.value);
              setPage(1);
            }}
            className="w-48"
          >
            <option value="">All Entities</option>
            <option value="Organization">Organization</option>
            <option value="Membership">Membership</option>
            <option value="Job">Job</option>
            <option value="Candidate">Candidate</option>
            <option value="Application">Application</option>
            <option value="ResumeDocument">ResumeDocument</option>
            <option value="ScreeningRun">ScreeningRun</option>
          </Select>
        }
        page={page}
        totalPages={query.data?.meta?.totalPages ?? 1}
        onPageChange={setPage}
      />
    </div>
  );
}
