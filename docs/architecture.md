# System Architecture

## Overview

RecruitFlow separates presentation, synchronous API operations, asynchronous heavy processing, and shared domain logic across decoupled packages inside `Backend/` and `Frontend/`:

1. **Web Client (`Frontend`)**: Single-page React application communicating solely over `/api/v1/*` with Clerk bearer JWTs.
2. **Stateless API (`Backend/api`)**: Verifies Clerk tokens, enforces MongoDB-backed multi-tenant organization membership and RBAC, validates inputs via Zod, stores uploaded resumes privately, enqueues background jobs into BullMQ, and serves real-time dashboard analytics.
3. **Background Worker (`Backend/worker`)**: Consumes `resume-parsing` and `ai-screening` queues from Redis, extracts PDF/DOCX text with page tracking, redacts PII, invokes Gemini / OpenRouter via `ScreeningOrchestrator`, verifies evidence excerpts, computes deterministic scores, and writes immutable `ScreeningRun` records.

## Data Flow: Resume Upload to Screening Decision

1. Recruiter or public applicant uploads a `.pdf` or `.docx` file.
2. API verifies extension, magic bytes, archive decompression limits, and malware scan.
3. Validated bytes are stored privately in `LocalStorageAdapter` or `S3StorageAdapter` using a UUID key.
4. `ResumeDocument` is created (`parsingStatus: PENDING`), and `resume-parsing` is enqueued.
5. Worker extracts text & page segments (`EXTRACTED` or `NEEDS_OCR_OR_MANUAL_REVIEW` for scanned files).
6. Recruiter triggers `POST /api/v1/applications/:id/screen`. API checks idempotency (`applicationId + fileHash + rubricVersion + promptVersion`) and enqueues `ai-screening`.
7. Worker redacts PII, queries Gemini (falling back to OpenRouter on failure), validates JSON + source excerpts, computes deterministic weighted score & evidence coverage, and moves application to `SCREENED` or `REVIEW_NEEDED`.
8. Human recruiter reviews the evidence report and explicitly advances the candidate (`SHORTLISTED`, `INTERVIEW`, `OFFER`, `HIRED`, `REJECTED`).
