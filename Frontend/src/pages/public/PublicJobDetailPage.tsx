import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Briefcase, CheckCircle2, MapPin, Upload } from 'lucide-react';
import * as React from 'react';
import { Link, useParams } from 'react-router-dom';
import { RecruitFlowMark } from '../../components/layout/AppShell.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card.js';
import { Input, Label, Textarea } from '../../components/ui/Input.js';
import { ErrorBanner, LoadingSkeleton } from '../../components/ui/States.js';
import { apiRequest } from '../../lib/api.js';

interface PublicJobDetail {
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
  organization: { name: string; slug: string };
}

export function PublicJobDetailPage() {
  const { slug } = useParams();
  const [fullName, setFullName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [location, setLocation] = React.useState('');
  const [linkedinUrl, setLinkedinUrl] = React.useState('');
  const [coverNote, setCoverNote] = React.useState('');
  const [resumeFile, setResumeFile] = React.useState<File | null>(null);
  const [consentGranted, setConsentGranted] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [confirmation, setConfirmation] = React.useState<{
    applicationId: string;
    jobTitle: string;
  } | null>(null);

  const jobQuery = useQuery({
    queryKey: ['public', 'jobs', slug],
    queryFn: () => apiRequest<PublicJobDetail>(`/public/jobs/${slug}`).then((r) => r.data),
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    if (!consentGranted) {
      setSubmitError('Please provide explicit consent to process your application data.');
      return;
    }

    const fd = new FormData();
    fd.append('fullName', fullName.trim());
    fd.append('email', email.trim());
    fd.append('phone', phone.trim());
    fd.append('location', location.trim());
    fd.append('linkedinUrl', linkedinUrl.trim());
    fd.append('coverNote', coverNote.trim());
    fd.append('consentGranted', 'true');
    if (resumeFile) {
      fd.append('resume', resumeFile);
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ applicationId: string; jobTitle: string }>(
        `/public/jobs/${slug}/applications`,
        {
          method: 'POST',
          body: fd,
          isFormData: true,
        }
      );
      setConfirmation(res.data);
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to submit application.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50/60">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-sm">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 font-semibold text-slate-900">
            <RecruitFlowMark className="h-6 w-6" />
            <span>RecruitFlow Careers</span>
          </Link>
          <Link
            to="/careers"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            All Openings
          </Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
        {jobQuery.isLoading ? (
          <LoadingSkeleton rows={6} />
        ) : jobQuery.isError || !jobQuery.data ? (
          <ErrorBanner
            message={
              jobQuery.error instanceof Error
                ? jobQuery.error.message
                : 'This role is no longer available.'
            }
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
            <div className="lg:col-span-3 space-y-6">
              <div>
                <div className="text-sm font-medium text-indigo-600">
                  {jobQuery.data.organization.name}
                </div>
                <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">
                  {jobQuery.data.title}
                </h1>
                <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <Briefcase className="h-4 w-4" />
                    {jobQuery.data.department}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-4 w-4" />
                    {jobQuery.data.location}
                  </span>
                  <Badge tone="slate">{jobQuery.data.employmentType.replace('_', ' ')}</Badge>
                </div>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle>About the Role</CardTitle>
                </CardHeader>
                <CardContent className="space-y-5 text-sm text-slate-700">
                  <p className="whitespace-pre-line leading-relaxed">{jobQuery.data.description}</p>
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                      Experience
                    </h4>
                    <p>{jobQuery.data.requiredExperience}</p>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                      Required Skills
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {jobQuery.data.requiredSkills.map((s) => (
                        <Badge key={s} tone="indigo">
                          {s}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  {jobQuery.data.qualifications.length > 0 && (
                    <div>
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                        Qualifications
                      </h4>
                      <ul className="list-disc pl-5 space-y-1">
                        {jobQuery.data.qualifications.map((q, i) => (
                          <li key={i}>{q}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="lg:col-span-2">
              <Card>
                <CardHeader>
                  <CardTitle>Apply for This Role</CardTitle>
                  <CardDescription>
                    Submit your profile and PDF/DOCX resume directly to the hiring team.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {confirmation ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center space-y-3">
                      <CheckCircle2 className="h-8 w-8 text-emerald-600 mx-auto" />
                      <h3 className="text-base font-semibold text-emerald-950">
                        Application Received
                      </h3>
                      <p className="text-xs text-emerald-800">
                        Thank you for applying to <strong>{confirmation.jobTitle}</strong>. Your
                        reference ID is{' '}
                        <span className="font-mono">{confirmation.applicationId}</span>.
                      </p>
                      <Link to="/careers" className="inline-block pt-1">
                        <Button variant="outline" size="sm">
                          Browse More Roles
                        </Button>
                      </Link>
                    </div>
                  ) : (
                    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                      <div>
                        <Label>Full Name</Label>
                        <Input
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Jordan Taylor"
                        />
                      </div>
                      <div>
                        <Label>Email Address</Label>
                        <Input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="jordan@example.com"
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
                            placeholder="Remote"
                          />
                        </div>
                      </div>
                      <div>
                        <Label>LinkedIn URL (optional)</Label>
                        <Input
                          type="url"
                          value={linkedinUrl}
                          onChange={(e) => setLinkedinUrl(e.target.value)}
                          placeholder="https://linkedin.com/in/..."
                        />
                      </div>
                      <div>
                        <Label>Resume (PDF or DOCX)</Label>
                        <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer">
                          <Upload className="h-4 w-4 text-indigo-600" />
                          <span>{resumeFile ? resumeFile.name : 'Choose PDF or DOCX file'}</span>
                          <input
                            type="file"
                            accept=".pdf,.docx"
                            className="hidden"
                            onChange={(e) => setResumeFile(e.target.files?.[0] ?? null)}
                          />
                        </label>
                      </div>
                      <div>
                        <Label>Cover Note (optional)</Label>
                        <Textarea
                          rows={3}
                          value={coverNote}
                          onChange={(e) => setCoverNote(e.target.value)}
                          placeholder="Briefly share why you are interested in this role..."
                        />
                      </div>

                      <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={consentGranted}
                          onChange={(e) => setConsentGranted(e.target.checked)}
                          className="mt-0.5 rounded border-slate-300 accent-indigo-600"
                        />
                        <span>
                          I explicitly consent to {jobQuery.data.organization.name} storing and
                          evaluating my application and resume for recruitment purposes.
                        </span>
                      </label>

                      {submitError && <ErrorBanner message={submitError} />}

                      <Button type="submit" className="w-full" disabled={submitting}>
                        {submitting ? 'Submitting Application...' : 'Submit Application'}
                      </Button>
                    </form>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
