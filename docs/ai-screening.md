# AI Screening Engine & Deterministic Scoring

## Provider Orchestration

1. **Primary (`GeminiProvider`)**: Uses `@google/genai` `client.interactions.create(...)` with `response_mime_type: 'application/json'` and `response_format` JSON Schema.
2. **Fallback (`OpenRouterProvider`)**: Calls `https://openrouter.ai/api/v1/chat/completions` requesting the identical schema when Gemini times out, hits rate limits, returns malformed output, or is unconfigured.
3. **Retries & Timeouts**: Bounded retries with exponential backoff and jitter prevent infinite loops.

## Fairness, Security & Evidence Grounding

- **PII Redaction**: Names, email addresses, phone numbers, and social links are scrubbed prior to constructing AI prompts.
- **Prompt Injection Defense**: Resume content is wrapped inside `<UNTRUSTED_RESUME_TEXT>` delimiters with explicit system instructions to ignore directives embedded inside resumes.
- **Protected Characteristics**: System instructions forbid evaluating or inferring age, gender, race, religion, disability, marital status, or appearance.
- **Evidence Verification**: Every quoted `evidenceExcerpt` is checked against the extracted source resume text (`verifyEvidenceExcerpt`). Unverified or hallucinated excerpts are downgraded to `UNCLEAR` (`rating: null`, `evidenceVerified: false`).

## Deterministic Backend Scoring

AI models supply criterion ratings (`0..4` or `null` for `NOT_FOUND` / `UNCLEAR`). The backend computes final scores deterministically:

- **Assessed Weight** = sum of rubric weights where `evidenceStatus` is `DEMONSTRATED`, `PARTIAL`, or `CONTRADICTED`.
- **Evidence Coverage** = `(Assessed Weight / Total Rubric Weight) * 100`.
- **Overall Score** = `sum(weight * rating / 4) / Assessed Weight * 100` (or `null` if `Assessed Weight === 0`).
- Runs with `Evidence Coverage < threshold` (default `60%`) are marked `INSUFFICIENT_EVIDENCE`.
- The AI never automatically shortlists, rejects, or hires a candidate.
