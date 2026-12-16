import { useAuth } from '@clerk/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { DataTable, type DataTableColumn } from '../../components/ui/DataTable.js';
import { Dialog, DialogContent } from '../../components/ui/Dialog.js';
import { Input, Label } from '../../components/ui/Input.js';
import { ErrorBanner } from '../../components/ui/States.js';
import { apiRequest } from '../../lib/api.js';
import { formatDate } from '../../lib/utils.js';

interface CandidateRow {
  _id: string;
  fullName: string;
  email: string;
  phone?: string;
  location?: string;
  source: string;
  applicationCount?: number;
  createdAt: string;
}

export function CandidatesListPage() {
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [createOpen, setCreateOpen] = React.useState(false);

  const [fullName, setFullName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [location, setLocation] = React.useState('');

  const query = useQuery({
    queryKey: ['candidates', { search, page }],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: '15' });
      if (search.trim()) params.set('search', search.trim());
      return apiRequest<CandidateRow[]>(`/candidates?${params.toString()}`, { getToken });
    },
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ _id: string }>('/candidates', {
        method: 'POST',
        getToken,
        body: {
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          location: location.trim(),
          source: 'RECRUITER_MANUAL',
          consent: { granted: true, policyVersion: '1.0' },
        },
      }),
    onSuccess: (res) => {
      setCreateOpen(false);
      setFullName('');
      setEmail('');
      setPhone('');
      setLocation('');
      void queryClient.invalidateQueries({ queryKey: ['candidates'] });
      navigate(`/candidates/${res.data._id}`);
    },
  });

  const columns: DataTableColumn<CandidateRow>[] = [
    {
      key: 'fullName',
      header: 'Candidate',
      render: (c) => (
        <div>
          <div className="font-medium text-slate-900">{c.fullName}</div>
          <div className="text-xs text-slate-500">{c.email}</div>
        </div>
      ),
    },
    {
      key: 'location',
      header: 'Location',
      render: (c) => <span className="text-slate-600">{c.location || '—'}</span>,
    },
    {
      key: 'source',
      header: 'Source',
      render: (c) => <Badge tone="slate">{c.source.replace('_', ' ')}</Badge>,
    },
    {
      key: 'applications',
      header: 'Applications',
      render: (c) => <span className="font-medium text-slate-900">{c.applicationCount ?? 0}</span>,
    },
    {
      key: 'createdAt',
      header: 'Added',
      render: (c) => <span className="text-slate-500">{formatDate(c.createdAt)}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Candidates</h1>
          <p className="text-sm text-slate-500">
            Search candidate profiles, application histories, and privacy consent records.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          Add Candidate
        </Button>
      </div>

      {query.isError && (
        <ErrorBanner
          message={query.error instanceof Error ? query.error.message : 'Failed to load candidates'}
          onRetry={() => void query.refetch()}
        />
      )}

      <DataTable
        columns={columns}
        data={query.data?.data ?? []}
        rowKey={(c) => c._id}
        isLoading={query.isLoading}
        searchValue={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Search candidates by name, email, or location..."
        page={page}
        totalPages={query.data?.meta?.totalPages ?? 1}
        onPageChange={setPage}
        onRowClick={(c) => navigate(`/candidates/${c._id}`)}
        emptyTitle="No candidates yet"
        emptyDescription="Add a candidate manually or publish a job for public applications."
      />

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent title="Add Candidate" description="Emails are normalized to prevent duplicates.">
          <div className="space-y-4">
            <div>
              <Label>Full Name</Label>
              <Input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Alex Rivera"
              />
            </div>
            <div>
              <Label>Email</Label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="alex@example.com"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Phone</Label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1 415 555 0100"
                />
              </div>
              <div>
                <Label>Location</Label>
                <Input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="San Francisco, CA"
                />
              </div>
            </div>
            {createMutation.isError && (
              <ErrorBanner
                message={
                  createMutation.error instanceof Error
                    ? createMutation.error.message
                    : 'Failed to create candidate'
                }
              />
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button
                disabled={!fullName.trim() || !email.trim() || createMutation.isPending}
                onClick={() => createMutation.mutate()}
              >
                {createMutation.isPending ? 'Saving...' : 'Create Candidate'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
