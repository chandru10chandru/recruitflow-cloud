# Security & Data Protection

- **Authentication**: Verified Clerk JWT sessions on all private routes via `@clerk/express`. Frontend-supplied `organizationId` or roles are never trusted; active organization membership is resolved strictly from MongoDB `Memberships`.
- **RBAC**: Enforced server-side for `OWNER`, `ADMIN`, `RECRUITER`, and `REVIEWER`.
- **Input & Query Hardening**: Zod schema validation on all request bodies, NoSQL operator sanitization (`$` and `.` key stripping), `helmet` security headers, strict CORS origin allowlist, `2MB` JSON payload limits, and `express-rate-limit` (including stricter limits on public careers endpoints).
- **File Security**: Extension check (`.pdf`/`.docx`), magic-byte header verification, DOCX ZIP archive entry & decompression ceiling checks (zip-bomb & macro prevention), configurable max file size, UUID storage keys, path traversal prevention, and malware scanning (`ClamAVScanner` / `HeuristicMalwareScanner`).
- **Private Storage**: Resumes are never placed in frontend public directories; access requires authorization and returns either authenticated streams or short-lived S3 presigned URLs.
- **Data Privacy & Logging**: Pino redacts tokens, passwords, API keys, and resume text. Candidate consent timestamps, retention deadlines (`retainUntil`), and full erasure (`DELETE /api/v1/candidates/:id`) are built in.
