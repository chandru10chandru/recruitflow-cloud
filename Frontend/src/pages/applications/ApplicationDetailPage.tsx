import { useAuth } from '@clerk/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ALLOWED_APPLICATION_TRANSITIONS, type ApplicationStatus } from '@recruit/shared';
import {
  Download,
  FileText,
  Play,
  RefreshCw,
  Send,
  Sparkles,
  Upload,
} from 'lucide-react';
import * as React from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge, statusBadgeTone } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card.js';
import { Select, Textarea } from '../../components/ui/Input.js';
import { ErrorBanner, LoadingSkeleton } from '../../components/ui/States.js';
import { apiRequest, downloadAuthorizedFile } from '../../lib/api.js';
import { formatDateTime } from '../../lib/utils.js';

interface ApplicationDetailPayload {
  application: {
    _id: string;
    status: ApplicationStatus;
    assignedRecruiterId?: string | null;
    createdAt: string;
    jobId: { _id: string; title: string; department: string; rubricVersion: number };
    candidateId: { _id: string; fullName: string; email: string; phone?: string; location?: string };
    resumeDocumentId?: {
      _id: string;
      originalFilename: string;
      fileType: string;
      fileSize: number;
      parsingStatus: string;
      parsingError?: string;
    } | null;
    notes: Array<{
      _id: string;
      authorName: string;
      authorRole: string;
      content: string;
      category: string;
      createdAt: string;
    }>;
    statusHistory: Array<{
      from: string | null;
      to: string;
      changedBy: string;
      actorType: string;
      reason: string;
      changedAt: string;
    }>;
  };
  resumes: Array<{
    _id: string;
    originalFilename: string;
    fileType: string;
    fileSize: number;
    parsingStatus: string;
    parsingError?: string;
    createdAt: string;
  }>;
  screeningHistory: Array<{
    _id: string;
    status: string;
    provider: string;
    model: string;
    rubricVersion: number;
    overallScore: number | null;
    evidenceCoverage: number;
    errorMessage?: string;
    createdAt: string;
  }>;
}

export function ApplicationDetailPage() {
  const { id } = useParams();
  const { getToken } = useAuth();
  const queryClient = useQueryClient();

  const [noteContent, setNoteContent] = React.useState('');
  const [noteCategory, setNoteCategory] = React.useState('GENERAL');
  const [transitionReason, setTransitionReason] = React.useState('');
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [resumeViewerText, setResumeViewerText] = React.useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ['applications', id],
    queryFn: () =>
      apiRequest<ApplicationDetailPayload>(`/applications/${id}`, { getToken }).then((r) => r.data),
    refetchInterval: (query) => {
      const d = query.state.data;
      const parsingPending =
        d?.application.resumeDocumentId?.parsingStatus === 'PENDING' ||
        d?.application.resumeDocumentId?.parsingStatus === 'PARSING';
      const screeningPending = d?.screeningHistory.some(
        (s) => s.status === 'QUEUED' || s.status === 'RUNNING'
      );
      return parsingPending || screeningPending ? 2500 : false;
    },
  });

  const statusMutation = useMutation({
    mutationFn: (nextStatus: ApplicationStatus) =>
      apiRequest(`/applications/${id}/status`, {
        method: 'PATCH',
        getToken,
        body: { status: nextStatus, reason: transitionReason.trim() || undefined },
      }),
    onSuccess: () => {
      setTransitionReason('');
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ['applications', id] });
    },
    onError: (err: unknown) => {
      setActionError(err instanceof Error ? err.message : 'Status change failed');
    },
  });

  const noteMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/applications/${id}/notes`, {
        method: 'POST',
        getToken,
        body: { content: noteContent.trim(), category: noteCategory },
      }),
    onSuccess: () => {
      setNoteContent('');
      void queryClient.invalidateQueries({ queryKey: ['applications', id] });
    },
  });

  const screenMutation = useMutation({
    mutationFn: (forceReRun: boolean) =>
      apiRequest(`/applications/${id}/screen`, {
        method: 'POST',
        getToken,
        body: { forceReRun },
      }),
    onSuccess: () => {
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ['applications', id] });
    },
    onError: (err: unknown) => {
      setActionError(err instanceof Error ? err.message : 'Failed to start screening');
    },
  });

  async function handleResumeUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    const fd = new FormData();
    fd.append('resume', file);
    try {
      await apiRequest(`/applications/${id}/resume`, {
        method: 'POST',
        getToken,
        body: fd,
        isFormData: true,
      });
      await queryClient.invalidateQueries({ queryKey: ['applications', id] });
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : 'Resume upload failed');
    } finally {
      e.target.value = '';
    }
  }

  async function handlePreviewResumeText(resumeId: string) {
    try {
      const res = await apiRequest<{ extractedText: string }>(`/resumes/${resumeId}`, { getToken });
      setResumeViewerText(res.data.extractedText || 'No selectable text extracted yet.');
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Unable to fetch resume text');
    }
  }

  if (detailQuery.isLoading) return <LoadingSkeleton rows={6} />;
  if (detailQuery.isError || !detailQuery.data) {
    return (
      <ErrorBanner
        message={detailQuery.error instanceof Error ? detailQuery.error.message : 'Application not found'}
        onRetry={() => void detailQuery.refetch()}
      />
    );
  }

  const { application, resumes, screeningHistory } = detailQuery.data;
  const allowedTransitions = ALLOWED_APPLICATION_TRANSITIONS[application.status] ?? [];
  const activeResume = resumes[0] ?? application.resumeDocumentId;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              {application.candidateId.fullName}
            </h1>
            <Badge tone={statusBadgeTone(application.status)}>{application.status}</Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Applied for{' '}
            <Link
              to={`/jobs/${application.jobId._id}`}
              className="font-medium text-indigo-600 hover:underline"
            >
              {application.jobId.title}
            </Link>{' '}
            · {application.candidateId.email}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link to={`/candidates/${application.candidateId._id}`}>
            <Button variant="outline" size="sm">
              Candidate Profile
            </Button>
          </Link>
          <Button
            size="sm"
            disabled={activeResume?.parsingStatus !== 'EXTRACTED' || screenMutation.isPending}
            onClick={() => screenMutation.mutate(false)}
          >
            <Sparkles className="h-4 w-4" />
            {screenMutation.isPending ? 'Queuing...' : 'Run AI Screening'}
          </Button>
          {screeningHistory.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              disabled={activeResume?.parsingStatus !== 'EXTRACTED' || screenMutation.isPending}
              onClick={() => screenMutation.mutate(true)}
            >
              <RefreshCw className="h-4 w-4" />
              Re-run
            </Button>
          )}
        </div>
      </div>

      {(actionError || uploadError) && (
        <ErrorBanner message={(actionError || uploadError)!} />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* Resume Upload & Extraction Card */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Resume Document</CardTitle>
                <CardDescription>
                  Private cloud-stored PDF/DOCX with magic-byte & safety validation
                </CardDescription>
              </div>
              <label className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                Upload PDF / DOCX
                <input
                  type="file"
                  accept=".pdf,.docx"
                  className="hidden"
                  onChange={(e) => void handleResumeUpload(e)}
                />
              </label>
            </CardHeader>
            <CardContent className="space-y-4">
              {activeResume ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <FileText className="h-5 w-5 text-indigo-600" />
                      <div>
                        <div className="text-sm font-medium text-slate-900">
                          {activeResume.originalFilename}
                        </div>
                        <div className="text-xs text-slate-500">
                          {activeResume.fileType.toUpperCase()} ·{' '}
                          {Math.round(activeResume.fileSize / 1024)} KB
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={statusBadgeTone(activeResume.parsingStatus)}>
                        {activeResume.parsingStatus}
                      </Badge>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void handlePreviewResumeText(activeResume._id)}
                      >
                        View Extracted Text
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          void downloadAuthorizedFile(
                            `/resumes/${activeResume._id}/download`,
                            activeResume.originalFilename,
                            getToken
                          )
                        }
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </Button>
                    </div>
                  </div>
                  {activeResume.parsingError && (
                    <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      {activeResume.parsingError}
                    </p>
                  )}
                  {resumeViewerText !== null && (
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5 max-h-72 overflow-y-auto text-xs font-mono text-slate-700 whitespace-pre-wrap">
                      {resumeViewerText}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  No resume uploaded yet. Upload a PDF or DOCX to extract text and enable AI screening.
                </p>
              )}
            </CardContent>
          </Card>

          {/* AI Screening History */}
          <Card>
            <CardHeader>
              <CardTitle>AI Screening Runs</CardTitle>
              <CardDescription>
                Every screening run is preserved chronologically with deterministic backend scoring.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {screeningHistory.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No screening runs recorded yet. Extract a resume and click "Run AI Screening".
                </p>
              ) : (
                <div className="space-y-3">
                  {screeningHistory.map((run) => (
                    <div
                      key={run._id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <Badge tone={statusBadgeTone(run.status)}>{run.status}</Badge>
                          <span className="text-xs text-slate-500">
                            Rubric v{run.rubricVersion} · {run.provider || 'Pending'} {run.model}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {formatDateTime(run.createdAt)}
                        </div>
                        {run.errorMessage && (
                          <div className="text-xs text-rose-600">{run.errorMessage}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <div className="text-sm font-semibold text-slate-900">
                            Score: {run.overallScore !== null ? `${run.overallScore}%` : 'N/A'}
                          </div>
                          <div className="text-xs text-slate-500">
                            Evidence Coverage: {run.evidenceCoverage}%
                          </div>
                        </div>
                        <Link to={`/screening/${run._id}`}>
                          <Button variant="outline" size="sm">
                            <Play className="h-3.5 w-3.5" />
                            Inspect Report
                          </Button>
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Notes & Reviewer Feedback */}
          <Card>
            <CardHeader>
              <CardTitle>Internal Notes & Review Feedback</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3">
                <div className="flex gap-2">
                  <Select
                    value={noteCategory}
                    onChange={(e) => setNoteCategory(e.target.value)}
                    className="w-48"
                  >
                    <option value="GENERAL">General Note</option>
                    <option value="REVIEW_FEEDBACK">Review Feedback</option>
                    <option value="INTERVIEW">Interview Note</option>
                    <option value="DECISION">Decision Rationale</option>
                  </Select>
                </div>
                <Textarea
                  rows={3}
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="Record evaluation thoughts, interview feedback, or hiring rationale..."
                />
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    disabled={!noteContent.trim() || noteMutation.isPending}
                    onClick={() => noteMutation.mutate()}
                  >
                    <Send className="h-3.5 w-3.5" />
                    Add Note
                  </Button>
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {application.notes.map((n) => (
                  <div key={n._id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">{n.authorName}</span>
                        <Badge tone="slate">{n.category}</Badge>
                      </div>
                      <span className="text-slate-400">{formatDateTime(n.createdAt)}</span>
                    </div>
                    <p className="text-sm text-slate-700 whitespace-pre-line">{n.content}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Human Decision Controls & Stage History */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Recruiter Stage Decision</CardTitle>
              <CardDescription>
                AI never auto-shortlists or rejects. Advance stages manually here.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                rows={2}
                value={transitionReason}
                onChange={(e) => setTransitionReason(e.target.value)}
                placeholder="Optional reason for audit log..."
              />
              {allowedTransitions.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Application is in terminal stage <strong>{application.status}</strong>.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2">
                  {allowedTransitions.map((nextSt) => (
                    <Button
                      key={nextSt}
                      variant={
                        nextSt === 'REJECTED' || nextSt === 'WITHDRAWN' ? 'outline' : 'secondary'
                      }
                      size="sm"
                      disabled={statusMutation.isPending}
                      onClick={() => statusMutation.mutate(nextSt)}
                      className="justify-between"
                    >
                      <span>Move to {nextSt}</span>
                      <Badge tone={statusBadgeTone(nextSt)}>{nextSt}</Badge>
                    </Button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Status Timeline</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {application.statusHistory
                .slice()
                .reverse()
                .map((h, i) => (
                  <div key={i} className="border-l-2 border-slate-200 pl-3 py-0.5 text-xs">
                    <div className="font-semibold text-slate-900">
                      {h.from ? `${h.from} → ${h.to}` : h.to}
                    </div>
                    {h.reason && <div className="text-slate-600 mt-0.5">{h.reason}</div>}
                    <div className="text-slate-400 mt-0.5">
                      {h.actorType} · {formatDateTime(h.changedAt)}
                    </div>
                  </div>
                ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
