import { useQuery } from '@tanstack/react-query';
import { Briefcase, MapPin, Search } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router-dom';
import { RecruitFlowMark } from '../../components/layout/AppShell.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { Card, CardContent } from '../../components/ui/Card.js';
import { Input } from '../../components/ui/Input.js';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../../components/ui/States.js';
import { apiRequest } from '../../lib/api.js';

interface PublicJobItem {
  _id: string;
  title: string;
  slug: string;
  department: string;
  location: string;
  employmentType: string;
  requiredExperience: string;
  requiredSkills: string[];
  organization: { name: string; slug: string };
}

export function CareersPage() {
  const [search, setSearch] = React.useState('');

  const query = useQuery({
    queryKey: ['public', 'jobs', search],
    queryFn: () => {
      const params = new URLSearchParams({ limit: '50' });
      if (search.trim()) params.set('search', search.trim());
      return apiRequest<PublicJobItem[]>(`/public/jobs?${params.toString()}`).then((r) => r.data);
    },
  });

  return (
    <div className="min-h-screen bg-slate-50/60">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-sm">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 font-semibold text-slate-900">
            <RecruitFlowMark className="h-6 w-6" />
            <span>RecruitFlow Careers</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link to="/sign-in" className="text-sm font-medium text-slate-600 hover:text-slate-900">
              Recruiter Login
            </Link>
            <Link to="/sign-up">
              <Button size="sm">Hire With RecruitFlow</Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-8">
        <div className="space-y-3">
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">Open Positions</h1>
          <p className="text-slate-500 max-w-2xl">
            Explore published roles across organizations. No candidate account is required to apply.
          </p>
          <div className="relative max-w-md pt-2">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 mt-1 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by job title, department, or location..."
              className="pl-10"
            />
          </div>
        </div>

        {query.isError && (
          <ErrorBanner
            message={query.error instanceof Error ? query.error.message : 'Unable to load open roles'}
            onRetry={() => void query.refetch()}
          />
        )}

        {query.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : !query.data || query.data.length === 0 ? (
          <EmptyState
            title="No published openings found"
            description="Check back soon or ask a recruiter to publish an open role."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {query.data.map((job) => (
              <Link key={job._id} to={`/careers/${job.slug}`}>
                <Card className="hover:border-indigo-300 transition-colors">
                  <CardContent className="pt-5 pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="text-xs font-medium text-indigo-600">
                        {job.organization.name}
                      </div>
                      <h2 className="text-lg font-semibold text-slate-900">{job.title}</h2>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Briefcase className="h-3.5 w-3.5" />
                          {job.department}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" />
                          {job.location}
                        </span>
                        <span>{job.employmentType.replace('_', ' ')}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {job.requiredSkills.slice(0, 5).map((s) => (
                          <Badge key={s} tone="slate">
                            {s}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    <Button variant="outline" size="sm" className="shrink-0">
                      View & Apply
                    </Button>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
