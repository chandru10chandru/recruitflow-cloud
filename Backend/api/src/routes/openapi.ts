export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'AI-Powered Resume Screening & Recruitment Cloud API',
    version: '1.0.0',
    description:
      'Multi-tenant REST API for job management, candidate pipelines, private resume processing, deterministic AI screening (Gemini + OpenRouter fallback), and recruitment analytics.',
  },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
  paths: {
    '/health/live': { get: { summary: 'Liveness probe', responses: { '200': { description: 'OK' } } } },
    '/health/ready': { get: { summary: 'Readiness probe', responses: { '200': { description: 'Ready' } } } },
    '/organizations': { post: { summary: 'Create organization (onboarding)', responses: { '201': { description: 'Created' } } } },
    '/organizations/me': { get: { summary: 'Get active user and organization memberships', responses: { '200': { description: 'OK' } } } },
    '/organizations/{id}': { patch: { summary: 'Update organization settings', responses: { '200': { description: 'Updated' } } } },
    '/organizations/{id}/members': {
      get: { summary: 'List organization members', responses: { '200': { description: 'OK' } } },
      post: { summary: 'Add or invite organization member', responses: { '201': { description: 'Added' } } },
    },
    '/jobs': {
      get: { summary: 'List organization jobs', responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create job with 100-point rubric', responses: { '201': { description: 'Created' } } },
    },
    '/jobs/{id}': {
      get: { summary: 'Get job details', responses: { '200': { description: 'OK' } } },
      patch: { summary: 'Update job and increment rubricVersion on published rubric change', responses: { '200': { description: 'Updated' } } },
      delete: { summary: 'Delete job without applications', responses: { '200': { description: 'Deleted' } } },
    },
    '/jobs/{id}/publish': { post: { summary: 'Publish job to careers portal', responses: { '200': { description: 'Published' } } } },
    '/jobs/{id}/pause': { post: { summary: 'Pause job', responses: { '200': { description: 'Paused' } } } },
    '/jobs/{id}/close': { post: { summary: 'Close job', responses: { '200': { description: 'Closed' } } } },
    '/candidates': {
      get: { summary: 'List candidates', responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create candidate', responses: { '201': { description: 'Created' } } },
    },
    '/candidates/{id}': {
      get: { summary: 'Get candidate profile', responses: { '200': { description: 'OK' } } },
      patch: { summary: 'Update candidate', responses: { '200': { description: 'Updated' } } },
      delete: { summary: 'Delete candidate and personal data', responses: { '200': { description: 'Deleted' } } },
    },
    '/applications': {
      get: { summary: 'List applications', responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create application', responses: { '201': { description: 'Created' } } },
    },
    '/applications/{id}': { get: { summary: 'Get application details', responses: { '200': { description: 'OK' } } } },
    '/applications/{id}/status': { patch: { summary: 'Transition application status', responses: { '200': { description: 'Updated' } } } },
    '/applications/{id}/notes': { post: { summary: 'Add application note', responses: { '201': { description: 'Created' } } } },
    '/applications/{id}/assign': { post: { summary: 'Assign recruiter', responses: { '200': { description: 'Assigned' } } } },
    '/applications/{id}/resume': { post: { summary: 'Upload resume (PDF/DOCX)', responses: { '202': { description: 'Accepted for parsing' } } } },
    '/resumes/{id}': { get: { summary: 'Get resume metadata & extracted profile', responses: { '200': { description: 'OK' } } } },
    '/resumes/{id}/download': { get: { summary: 'Download or get signed URL for private resume', responses: { '200': { description: 'OK' } } } },
    '/applications/{id}/screen': { post: { summary: 'Queue AI screening run', responses: { '202': { description: 'Queued' } } } },
    '/screening/{id}': { get: { summary: 'Get screening run status & results', responses: { '200': { description: 'OK' } } } },
    '/applications/{id}/screening-history': { get: { summary: 'List screening history for application', responses: { '200': { description: 'OK' } } } },
    '/dashboard/summary': { get: { summary: 'Organization KPI summary', responses: { '200': { description: 'OK' } } } },
    '/dashboard/application-stats': { get: { summary: 'Application trends and distribution', responses: { '200': { description: 'OK' } } } },
    '/dashboard/job-stats': { get: { summary: 'Job-wise applicant metrics', responses: { '200': { description: 'OK' } } } },
    '/dashboard/recruitment-activity': { get: { summary: 'Recent recruitment events', responses: { '200': { description: 'OK' } } } },
    '/public/jobs': { get: { summary: 'Public published jobs listing', responses: { '200': { description: 'OK' } } } },
    '/public/jobs/{slug}': { get: { summary: 'Public published job details', responses: { '200': { description: 'OK' } } } },
    '/public/jobs/{slug}/applications': { post: { summary: 'Submit public job application with consent & resume', responses: { '201': { description: 'Submitted' } } } },
    '/audit-logs': { get: { summary: 'List organization audit logs (OWNER only)', responses: { '200': { description: 'OK' } } } },
  },
};
