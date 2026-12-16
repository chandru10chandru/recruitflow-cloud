# RecruitFlow — AI-Powered Resume Screening and Recruitment System Using Cloud

## 1. Project Introduction

**RecruitFlow** is a multi-tenant, cloud-ready recruitment and AI-assisted resume screening platform. It enables hiring organizations to define structured 100-point job rubrics, collect candidate applications via an authenticated recruiter console or a public careers portal, process PDF/DOCX resumes asynchronously via Redis + BullMQ, and generate verified, evidence-grounded screening assessments powered by Google Gemini (primary) and OpenRouter (automatic fallback) with deterministic backend scoring.

## 2. Architecture

The system is structured as a modular `pnpm` monorepo with independently buildable and deployable services:

- **`Frontend`**: React + TypeScript + Vite SPA with Tailwind CSS v4, Radix UI, TanStack Query, React Hook Form, Zod, Recharts, `motion/react`, and Clerk React SDK (`@clerk/react`).
- **`Backend/api`**: Stateless Express + TypeScript REST API (`/api/v1`), Helmet/CORS/Rate-limiting/NoSQL sanitization, Clerk Express token verification, MongoDB persistence, private storage adapter, BullMQ queue producer, and OpenAPI documentation (`/api/v1/docs`).
- **`Backend/worker`**: Independent BullMQ background worker executing `resume-parsing` (PDF/DOCX extraction + page preservation + scanned PDF detection) and `ai-screening` (PII redaction, Gemini Interactions API + OpenRouter fallback, evidence verification, deterministic scoring).
- **`Backend/packages/shared`**: Shared Zod schemas, RBAC permissions (`OWNER`, `ADMIN`, `RECRUITER`, `REVIEWER`), application status state machine, rubric validation, and deterministic scoring math.
- **`Backend/packages/db`**: Shared Mongoose ODM models and pooled MongoDB connection layer across all 9 collections.
- **`Backend/packages/storage`**: File signature/zip-bomb security validator, pluggable malware scanner (`ClamAVScanner` / `HeuristicMalwareScanner`), `LocalStorageAdapter`, and `S3StorageAdapter` (presigned URLs).
- **`Backend/packages/ai`**: `GeminiProvider` (`@google/genai` Interactions API), `OpenRouterProvider`, PII redactor, prompt-injection delimiter wrapper, and `ScreeningOrchestrator`.

See [docs/architecture.md](docs/architecture.md) for the full system architecture.

## 3. Technologies

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Radix UI, React Router v7, TanStack Query, React Hook Form, Zod, Lucide React, Recharts, Motion (`motion/react`), `@clerk/react`.
- **Backend & Worker**: Node.js 22+, Express, TypeScript, Mongoose, BullMQ, ioredis, Pino, Zod, Multer, `@clerk/express`, `pdf-parse`, `mammoth`, `jszip`.
- **AI**: `@google/genai` (Gemini primary) and OpenRouter OpenAI-compatible API (fallback).
- **Cloud & Storage**: MongoDB / MongoDB Atlas, Redis, AWS S3 (or S3-compatible object storage), Docker & Docker Compose, GitHub Actions CI.

## 4. Folder Structure

```
.
├── Backend/
│   ├── api/                 # Express REST API (/api/v1)
│   ├── worker/              # Independent BullMQ worker
│   └── packages/
│       ├── ai/              # Gemini & OpenRouter providers, orchestrator, PII redactor
│       ├── db/              # Mongoose models & connection pooling
│       ├── shared/          # Domain logic, RBAC, transitions, deterministic scoring, schemas
│       └── storage/         # File signature validation, malware scanner, local & S3 adapters
├── Frontend/                # React + Vite frontend
├── docs/                    # Architecture, DB, API, AI screening, security, deployment guides
├── .github/workflows/       # GitHub Actions CI pipeline
├── docker-compose.yml       # Local multi-container stack
└── .env.example             # Root environment template
```

## 5. Prerequisites

- **Node.js** `>= 20.9.0` (Node 22 recommended)
- **pnpm** `>= 10.0.0`
- **MongoDB** 7.0+ (local or MongoDB Atlas)
- **Redis** 7+ (local or managed Redis)
- **Clerk account** (Publishable & Secret keys)
- **Google Gemini API key** and/or **OpenRouter API key**
- Optional: Docker & Docker Compose, AWS S3 bucket, ClamAV daemon

## 6. Installation

```bash
pnpm install
```

## 7. Environment Configuration

Copy the environment templates and fill in real credentials:

```bash
cp .env.example .env
cp Backend/api/.env.example Backend/api/.env
cp Backend/worker/.env.example Backend/worker/.env
cp Frontend/.env.example Frontend/.env
```

Production startup strictly validates required environment variables (`CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, AI keys, and S3 keys when `STORAGE_PROVIDER=s3`).

## 8. Clerk Setup

1. Create an application in the Clerk Dashboard.
2. Enable Email/Password and Google/GitHub OAuth providers as desired.
3. Copy `CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` into `Backend/api/.env`, and `VITE_CLERK_PUBLISHABLE_KEY` into `Frontend/.env`.
4. Add `http://localhost:5173/sso-callback` as an allowed redirect callback URL if using OAuth.

## 9. MongoDB Setup

Start local MongoDB (`mongodb://127.0.0.1:27017/recruit_ai_cloud`) or configure a MongoDB Atlas SRV connection string in `MONGODB_URI`. Indexes are declared directly on all 9 Mongoose models in `packages/db`.

## 10. Gemini Setup

Obtain a key from Google AI Studio and set:

```env
GEMINI_API_KEY=your_key
GEMINI_MODEL=gemini-2.5-flash
```

## 11. OpenRouter Setup

Obtain a key from OpenRouter and set:

```env
OPENROUTER_API_KEY=your_key
OPENROUTER_MODEL=google/gemini-2.5-flash
```

## 12. Redis Setup

Start local Redis (`redis://127.0.0.1:6379`) or configure managed Redis TLS URI in `REDIS_URL`.

## 13. Cloud Storage Configuration

- Development: `STORAGE_PROVIDER=local` and `LOCAL_STORAGE_DIR=./storage` (outside `Frontend`).
- Production: `STORAGE_PROVIDER=s3` with `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_S3_BUCKET`, and optional `AWS_ENDPOINT_URL` for S3-compatible providers (R2, MinIO, DigitalOcean Spaces).

## 14. Development Commands

```bash
pnpm --filter @recruit/shared build
pnpm --filter @recruit/db build
pnpm --filter @recruit/storage build
pnpm --filter @recruit/ai build

pnpm dev:api      # Starts Express API on :4000
pnpm dev:worker   # Starts BullMQ worker
pnpm dev:frontend # Starts Vite frontend on :5173
```

## 15. API Documentation

Interactive OpenAPI / Swagger UI is served at:

- `GET /api/v1/docs`
- `GET /api/v1/openapi.json`

See [docs/api.md](docs/api.md) for endpoint contracts.

## 16. Testing

All automated tests run without paid external AI API calls (providers are mocked at the test boundary while MongoDB, Redis, file processing, and Express API run against real local services):

```bash
pnpm test         # Runs unit, integration, frontend, and E2E tests across all packages/apps
pnpm lint         # ESLint strict TypeScript rules
pnpm typecheck    # Workspace-wide tsc checks
pnpm build        # Production builds across all workspaces
```

## 17. Docker Usage

Build and start the full stack with Docker Compose:

```bash
docker compose up --build
```

Services expose:
- Web (`nginx`): `http://localhost:8080`
- API (`express`): `http://localhost:4000`
- MongoDB: `localhost:27017`
- Redis: `localhost:6379`

## 18. Cloud Deployment

- Deploy `Frontend` to Vercel or static CDN (configure `VITE_API_BASE_URL` and `VITE_CLERK_PUBLISHABLE_KEY`).
- Deploy `Backend/api` and `Backend/worker` as separate container services on Render, Railway, Fly.io, AWS ECS, or Kubernetes.
- Connect MongoDB Atlas, Managed Redis, and private AWS S3.

See [docs/deployment.md](docs/deployment.md).

## 19. Troubleshooting

- **`/api/v1/health/ready` returns 503**: Check MongoDB (`MONGODB_URI`) and Redis (`REDIS_URL`) connectivity.
- **Clerk sign-in shows configuration error**: Ensure `VITE_CLERK_PUBLISHABLE_KEY` is set in `Frontend/.env` and `CLERK_SECRET_KEY` in `Backend/api/.env`.
- **Resume stuck in `PENDING`**: Confirm `Backend/worker` is running and connected to the same Redis and storage directory/bucket as `Backend/api`.
- **AI screening fails**: Verify `GEMINI_API_KEY` or `OPENROUTER_API_KEY` is valid; check worker logs for provider status without exposing private resume content.
