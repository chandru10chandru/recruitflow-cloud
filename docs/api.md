# REST API Reference (`/api/v1`)

Interactive OpenAPI documentation is available at `/api/v1/docs` and `/api/v1/openapi.json`.

## Health
- `GET /api/v1/health/live` — Liveness probe
- `GET /api/v1/health/ready` — MongoDB & Redis readiness probe

## Organizations & Team
- `POST /api/v1/organizations` — Create organization during onboarding (assigns `OWNER`)
- `GET /api/v1/organizations/me` — Current user profile, active organization, and memberships
- `PATCH /api/v1/organizations/:id` — Update organization settings (`OWNER`)
- `GET /api/v1/organizations/:id/members` — List organization members
- `POST /api/v1/organizations/:id/members` — Invite or add team member with role
- `PATCH /api/v1/organizations/:id/members/:memberId` — Update member role
- `DELETE /api/v1/organizations/:id/members/:memberId` — Remove member

## Jobs
- `GET /api/v1/jobs`, `POST /api/v1/jobs`, `GET /api/v1/jobs/:id`, `PATCH /api/v1/jobs/:id`, `DELETE /api/v1/jobs/:id`
- `POST /api/v1/jobs/:id/publish`, `POST /api/v1/jobs/:id/pause`, `POST /api/v1/jobs/:id/close`

## Candidates & Applications
- `GET /api/v1/candidates`, `POST /api/v1/candidates`, `GET /api/v1/candidates/:id`, `PATCH /api/v1/candidates/:id`, `DELETE /api/v1/candidates/:id`
- `GET /api/v1/applications`, `POST /api/v1/applications`, `GET /api/v1/applications/:id`
- `PATCH /api/v1/applications/:id/status` — Enforces server-side transition matrix
- `POST /api/v1/applications/:id/notes` — Add review or interview note
- `POST /api/v1/applications/:id/assign` — Assign recruiter

## Resumes & AI Screening
- `POST /api/v1/applications/:id/resume` — Multipart upload (`resume` field, PDF/DOCX), returns `202`
- `GET /api/v1/resumes/:id` — Resume metadata, structured profile & extracted text
- `GET /api/v1/resumes/:id/download` — Authorized private download or signed S3 URL
- `POST /api/v1/applications/:id/screen` — Idempotent screening trigger, returns `202`
- `GET /api/v1/screening/:id` — Detailed screening result
- `GET /api/v1/applications/:id/screening-history` — Historical screening runs

## Dashboard, Audit & Public Careers
- `GET /api/v1/dashboard/summary`, `/application-stats`, `/job-stats`, `/recruitment-activity`
- `GET /api/v1/audit-logs` (`OWNER` only)
- `GET /api/v1/public/jobs`, `GET /api/v1/public/jobs/:slug`, `POST /api/v1/public/jobs/:slug/applications`
