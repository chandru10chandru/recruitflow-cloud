import { useAuth } from '@clerk/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EMPLOYMENT_TYPES, type RubricCriterion } from '@recruit/shared';
import { Plus, Trash2 } from 'lucide-react';
import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button.js';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card.js';
import { Input, Label, Select, Textarea } from '../../components/ui/Input.js';
import { ErrorBanner, LoadingSkeleton } from '../../components/ui/States.js';
import { apiRequest } from '../../lib/api.js';

const DEFAULT_RUBRIC: RubricCriterion[] = [
  {
    criterionId: 'core_tech',
    name: 'Core Technical Proficiency',
    description: 'Hands-on depth in primary stack',
    weight: 40,
    required: true,
  },
  {
    criterionId: 'architecture',
    name: 'Backend & API Experience',
    description: 'REST APIs, data modeling, cloud services',
    weight: 35,
    required: true,
  },
  {
    criterionId: 'experience',
    name: 'Relevant Professional Experience',
    description: 'Years and production delivery impact',
    weight: 25,
    required: true,
  },
];

export function JobFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const existingQuery = useQuery({
    queryKey: ['jobs', id],
    enabled: isEdit,
    queryFn: () =>
      apiRequest<{
        title: string;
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
      }>(`/jobs/${id}`, { getToken }).then((r) => r.data),
  });

  const [title, setTitle] = React.useState('');
  const [department, setDepartment] = React.useState('');
  const [location, setLocation] = React.useState('');
  const [employmentType, setEmploymentType] = React.useState<string>('FULL_TIME');
  const [description, setDescription] = React.useState('');
  const [requiredSkillsText, setRequiredSkillsText] = React.useState('');
  const [preferredSkillsText, setPreferredSkillsText] = React.useState('');
  const [requiredExperience, setRequiredExperience] = React.useState('');
  const [qualificationsText, setQualificationsText] = React.useState('');
  const [rubric, setRubric] = React.useState<RubricCriterion[]>(DEFAULT_RUBRIC);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (existingQuery.data) {
      const j = existingQuery.data;
      setTitle(j.title);
      setDepartment(j.department);
      setLocation(j.location);
      setEmploymentType(j.employmentType);
      setDescription(j.description);
      setRequiredSkillsText(j.requiredSkills.join(', '));
      setPreferredSkillsText(j.preferredSkills.join(', '));
      setRequiredExperience(j.requiredExperience);
      setQualificationsText(j.qualifications.join('\n'));
      setRubric(j.screeningRubric);
    }
  }, [existingQuery.data]);

  const totalWeight = rubric.reduce((sum, c) => sum + (Number(c.weight) || 0), 0);

  function addCriterion() {
    setRubric((prev) => [
      ...prev,
      {
        criterionId: `criterion_${Date.now().toString(36)}`,
        name: '',
        description: '',
        weight: Math.max(1, 100 - totalWeight),
        required: true,
      },
    ]);
  }

  function updateCriterion(index: number, patch: Partial<RubricCriterion>) {
    setRubric((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  }

  function removeCriterion(index: number) {
    setRubric((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function saveJob(publishNow = false) {
    setError(null);
    if (totalWeight !== 100) {
      setError(`Screening rubric weights must total exactly 100 (currently ${totalWeight}).`);
      return;
    }

    const payload = {
      title: title.trim(),
      department: department.trim(),
      location: location.trim(),
      employmentType,
      description: description.trim(),
      requiredSkills: requiredSkillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      preferredSkills: preferredSkillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      requiredExperience: requiredExperience.trim(),
      qualifications: qualificationsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      screeningRubric: rubric.map((c) => ({
        ...c,
        criterionId:
          c.criterionId.trim() ||
          c.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .slice(0, 40),
        name: c.name.trim(),
        description: c.description.trim() || c.name.trim(),
        weight: Number(c.weight),
      })),
      ...(!isEdit ? { status: publishNow ? 'PUBLISHED' : 'DRAFT' } : {}),
    };

    setSubmitting(true);
    try {
      const res = await apiRequest<{ _id: string }>(isEdit ? `/jobs/${id}` : '/jobs', {
        method: isEdit ? 'PATCH' : 'POST',
        getToken,
        body: payload,
      });
      await queryClient.invalidateQueries({ queryKey: ['jobs'] });
      navigate(`/jobs/${res.data._id}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save job.');
    } finally {
      setSubmitting(false);
    }
  }

  if (isEdit && existingQuery.isLoading) {
    return <LoadingSkeleton rows={6} />;
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          {isEdit ? 'Edit Job & Rubric' : 'Create Job'}
        </h1>
        <p className="text-sm text-slate-500">
          {isEdit
            ? 'Updating a published job rubric automatically increments its rubric version.'
            : 'Define role details and a structured 100-point AI screening rubric.'}
        </p>
      </div>

      {error && <ErrorBanner message={error} />}

      <Card>
        <CardHeader>
          <CardTitle>Role Specification</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>Job Title</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Full Stack Developer"
                required
              />
            </div>
            <div>
              <Label>Department</Label>
              <Input
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="Engineering"
                required
              />
            </div>
            <div>
              <Label>Location</Label>
              <Input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Remote / Hybrid"
                required
              />
            </div>
            <div>
              <Label>Employment Type</Label>
              <Select
                value={employmentType}
                onChange={(e) => setEmploymentType(e.target.value)}
              >
                {EMPLOYMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.replace('_', ' ')}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <Label>Required Experience</Label>
            <Input
              value={requiredExperience}
              onChange={(e) => setRequiredExperience(e.target.value)}
              placeholder="3+ years building production React & Node.js applications"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>Required Skills (comma-separated)</Label>
              <Input
                value={requiredSkillsText}
                onChange={(e) => setRequiredSkillsText(e.target.value)}
                placeholder="React, TypeScript, Node.js, MongoDB"
              />
            </div>
            <div>
              <Label>Preferred Skills (comma-separated)</Label>
              <Input
                value={preferredSkillsText}
                onChange={(e) => setPreferredSkillsText(e.target.value)}
                placeholder="Redis, BullMQ, Docker, AWS S3"
              />
            </div>
          </div>

          <div>
            <Label>Job Description</Label>
            <Textarea
              rows={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the responsibilities, technical challenges, and impact..."
            />
          </div>

          <div>
            <Label>Qualifications (one per line)</Label>
            <Textarea
              rows={3}
              value={qualificationsText}
              onChange={(e) => setQualificationsText(e.target.value)}
              placeholder="B.S. in Computer Science or equivalent practical experience"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Structured Screening Rubric</CardTitle>
            <CardDescription>
              All criterion weights must total exactly 100 points. Current total:{' '}
              <strong className={totalWeight === 100 ? 'text-emerald-600' : 'text-rose-600'}>
                {totalWeight} / 100
              </strong>
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={addCriterion}>
            <Plus className="h-4 w-4" />
            Add Criterion
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {rubric.map((criterion, idx) => (
            <div
              key={idx}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 items-end"
            >
              <div className="sm:col-span-4">
                <Label>Criterion Name</Label>
                <Input
                  value={criterion.name}
                  onChange={(e) => updateCriterion(idx, { name: e.target.value })}
                  placeholder="React proficiency"
                />
              </div>
              <div className="sm:col-span-5">
                <Label>Evaluation Guidance</Label>
                <Input
                  value={criterion.description}
                  onChange={(e) => updateCriterion(idx, { description: e.target.value })}
                  placeholder="Component architecture, hooks, state"
                />
              </div>
              <div className="sm:col-span-2">
                <Label>Weight</Label>
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={criterion.weight}
                  onChange={(e) => updateCriterion(idx, { weight: Number(e.target.value) })}
                />
              </div>
              <div className="sm:col-span-1 flex justify-end">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={rubric.length <= 1}
                  onClick={() => removeCriterion(idx)}
                  aria-label="Remove criterion"
                >
                  <Trash2 className="h-4 w-4 text-rose-500" />
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="flex items-center justify-end gap-3">
        <Button variant="outline" onClick={() => navigate(-1)}>
          Cancel
        </Button>
        {!isEdit && (
          <Button variant="secondary" disabled={submitting} onClick={() => void saveJob(false)}>
            Save as Draft
          </Button>
        )}
        <Button disabled={submitting} onClick={() => void saveJob(true)}>
          {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create & Publish Job'}
        </Button>
      </div>
    </div>
  );
}
