# Database Design (MongoDB & Mongoose)

All tenant-owned collections include `organizationId` and compound indexes enforcing tenant isolation and uniqueness.

## Collections

1. **Users (`users`)**: `clerkUserId` (unique), `email` (lowercase), `name`, `avatar`.
2. **Organizations (`organizations`)**: `name`, `slug` (unique), `ownerId`, `settings` (`evidenceCoverageThreshold`, `resumeRetentionDays`, `requireExplicitConsent`).
3. **Memberships (`memberships`)**: `organizationId`, `clerkUserId`, `invitedEmail`, `role` (`OWNER` | `ADMIN` | `RECRUITER` | `REVIEWER`), `status` (`ACTIVE` | `INVITED` | `SUSPENDED`). Partial unique indexes on `(organizationId, clerkUserId)` and `(organizationId, invitedEmail)`.
4. **Jobs (`jobs`)**: `organizationId`, `title`, `slug`, `department`, `location`, `employmentType`, `description`, `requiredSkills`, `preferredSkills`, `requiredExperience`, `qualifications`, `screeningRubric` (sum = 100), `status`, `rubricVersion`, `createdBy`, `publishedAt`. Unique `(organizationId, slug)`.
5. **Candidates (`candidates`)**: `organizationId`, `fullName`, `email` (normalized lowercase), `phone`, `location`, `linkedinUrl`, `portfolioUrl`, `source`, `consent`, `retainUntil`. Unique `(organizationId, email)`.
6. **Applications (`applications`)**: `organizationId`, `jobId`, `candidateId`, `resumeDocumentId`, `latestScreeningRunId`, `status`, `assignedRecruiterId`, `notes`, `statusHistory`. Unique `(organizationId, jobId, candidateId)` prevents duplicate applications to the same job.
7. **ResumeDocuments (`resumedocuments`)**: `organizationId`, `candidateId`, `applicationId`, `originalFilename`, `generatedStorageKey` (unique), `storageProvider`, `fileType`, `fileSize`, `fileHash`, `extractedText`, `extractedPages`, `structuredProfile`, `parsingStatus`, `safetyCheckStatus`, `retainUntil`. List queries explicitly project `-extractedText -extractedPages`.
8. **ScreeningRuns (`screeningruns`)**: `organizationId`, `jobId`, `candidateId`, `applicationId`, `resumeDocumentId`, `rubricVersion`, `promptVersion`, `idempotencyKey`, `provider`, `model`, `status`, `criterionResults`, `overallScore`, `evidenceCoverage`, `assessedWeight`, `totalRubricWeight`, `summary`, `limitations`, `processingMetadata`. Every re-run creates a new immutable record.
9. **AuditLogs (`auditlogs`)**: `organizationId`, `userId`, `action`, `entityType`, `entityId`, `oldValue`, `newValue`, `metadata`, `timestamp`.
