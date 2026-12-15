import { describe, expect, it, vi } from 'vitest';
import type { RubricCriterion } from '@recruit/shared';
import {
  OpenRouterProvider,
  ScreeningOrchestrator,
  redactResumePii,
  type AIProvider,
} from '../index.js';

const rubric: RubricCriterion[] = [
  { criterionId: 'react', name: 'React proficiency', description: 'React 18+', weight: 50, required: true },
  { criterionId: 'node', name: 'Node.js proficiency', description: 'Express APIs', weight: 50, required: true },
];

const rawResume = `
Jane Candidate
Email: jane.candidate@example.com | Phone: +1 (415) 555-0199
LinkedIn: https://linkedin.com/in/janecandidate
Experience:
- Built scalable React 18 applications and design systems for 4 years.
- Designed Node.js and Express REST APIs backed by MongoDB.
`;

describe('AI Screening Orchestrator, PII Redaction & Fallback', () => {
  it('redacts candidate PII from resume text before sending to AI providers', () => {
    const redacted = redactResumePii(rawResume, {
      fullName: 'Jane Candidate',
      email: 'jane.candidate@example.com',
      phone: '+1 (415) 555-0199',
    });

    expect(redacted).not.toContain('Jane Candidate');
    expect(redacted).not.toContain('jane.candidate@example.com');
    expect(redacted).not.toContain('555-0199');
    expect(redacted).not.toContain('linkedin.com/in/janecandidate');
    expect(redacted).toContain('Built scalable React 18 applications');
  });

  it('uses primary provider when healthy and computes deterministic score', async () => {
    const screenResume = vi.fn().mockResolvedValue({
      metadata: { provider: 'gemini', model: 'gemini-2.5-flash', latencyMs: 120 },
      payload: {
        criterionResults: [
          {
            criterionId: 'react',
            criterionName: 'React proficiency',
            rating: 4,
            evidenceStatus: 'DEMONSTRATED',
            evidenceExcerpt: 'Built scalable React 18 applications and design systems for 4 years.',
            pageNumber: 1,
            explanation: 'Directly demonstrated 4 years of React 18 work.',
          },
          {
            criterionId: 'node',
            criterionName: 'Node.js proficiency',
            rating: 3,
            evidenceStatus: 'DEMONSTRATED',
            evidenceExcerpt: 'Designed Node.js and Express REST APIs backed by MongoDB.',
            pageNumber: 1,
            explanation: 'Demonstrated Node.js and Express REST API design.',
          },
        ],
        skillAssessment: 'Strong full-stack React and Node.js skills.',
        experienceAssessment: '4 years relevant engineering experience.',
        missingOrUnclearInfo: [],
        summary: 'Strong match for full-stack criteria.',
        limitations: [],
      },
    });

    const primary: AIProvider = {
      name: 'gemini',
      model: 'gemini-2.5-flash',
      isConfigured: () => true,
      screenResume,
      extractCandidateInformation: vi.fn(),
      healthCheck: vi.fn(),
    };
    const fallback: AIProvider = {
      name: 'openrouter',
      model: 'google/gemini-2.5-flash',
      isConfigured: () => true,
      screenResume: vi.fn(),
      extractCandidateInformation: vi.fn(),
      healthCheck: vi.fn(),
    };

    const orchestrator = new ScreeningOrchestrator({
      primaryProvider: primary,
      fallbackProvider: fallback,
      timeoutMs: 5000,
      maxRetries: 1,
      evidenceCoverageThreshold: 60,
    });

    const result = await orchestrator.screen({
      jobTitle: 'Full Stack Developer',
      jobDescription: 'Build web applications with React and Node.js',
      requiredSkills: ['React', 'Node.js'],
      preferredSkills: [],
      requiredExperience: '3+ years',
      qualifications: [],
      rubric,
      rubricVersion: 1,
      promptVersion: 'v1.0.0',
      rawResumeText: rawResume,
      extractedPages: [{ pageNumber: 1, text: rawResume }],
      candidateHints: { fullName: 'Jane Candidate', email: 'jane.candidate@example.com' },
    });

    expect(result.provider).toBe('gemini');
    expect(result.processingMetadata.fallbackUsed).toBe(false);
    expect(result.scoring.evidenceCoverage).toBe(100);
    // (50*(4/4) + 50*(3/4)) / 100 * 100 = 87.5
    expect(result.scoring.overallScore).toBe(87.5);
    expect(result.criterionResults.every((r) => r.evidenceVerified)).toBe(true);
    expect(fallback.screenResume).not.toHaveBeenCalled();
  });

  it('falls back to OpenRouter when Gemini fails and downgrades unverified evidence excerpts', async () => {
    const primary: AIProvider = {
      name: 'gemini',
      model: 'gemini-2.5-flash',
      isConfigured: () => true,
      screenResume: vi.fn().mockRejectedValue(new Error('429 RESOURCE_EXHAUSTED')),
      extractCandidateInformation: vi.fn(),
      healthCheck: vi.fn(),
    };

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        model: 'google/gemini-2.5-flash',
        choices: [
          {
            message: {
              content: JSON.stringify({
                criterionResults: [
                  {
                    criterionId: 'react',
                    criterionName: 'React proficiency',
                    rating: 4,
                    evidenceStatus: 'DEMONSTRATED',
                    evidenceExcerpt: 'Built scalable React 18 applications and design systems for 4 years.',
                    pageNumber: 1,
                    explanation: 'Verified React experience.',
                  },
                  {
                    criterionId: 'node',
                    criterionName: 'Node.js proficiency',
                    rating: 4,
                    evidenceStatus: 'DEMONSTRATED',
                    // Hallucinated quote not present in resume!
                    evidenceExcerpt: 'Architected Rust and GraphQL clusters for NASA.',
                    pageNumber: 1,
                    explanation: 'Hallucinated quote test.',
                  },
                ],
                skillAssessment: 'React verified.',
                experienceAssessment: '4 years.',
                missingOrUnclearInfo: [],
                summary: 'Fallback completed.',
                limitations: [],
              }),
            },
          },
        ],
      }),
    }) as unknown as typeof fetch;

    const fallback = new OpenRouterProvider('sk-or-test-key', 'google/gemini-2.5-flash', mockFetch);

    const orchestrator = new ScreeningOrchestrator({
      primaryProvider: primary,
      fallbackProvider: fallback,
      timeoutMs: 5000,
      maxRetries: 1,
      evidenceCoverageThreshold: 60,
    });

    const result = await orchestrator.screen({
      jobTitle: 'Full Stack Developer',
      jobDescription: 'Build web applications',
      requiredSkills: ['React', 'Node.js'],
      preferredSkills: [],
      requiredExperience: '3+ years',
      qualifications: [],
      rubric,
      rubricVersion: 1,
      promptVersion: 'v1.0.0',
      rawResumeText: rawResume,
      extractedPages: [{ pageNumber: 1, text: rawResume }],
    });

    expect(result.provider).toBe('openrouter');
    expect(result.processingMetadata.fallbackUsed).toBe(true);
    expect(result.processingMetadata.attempts.length).toBe(3); // 2 primary attempts + 1 fallback
    // Hallucinated Node excerpt downgraded to UNCLEAR with rating null -> coverage 50% (< 60%) => INSUFFICIENT_EVIDENCE
    const nodeResult = result.criterionResults.find((r) => r.criterionId === 'node');
    expect(nodeResult?.evidenceStatus).toBe('UNCLEAR');
    expect(nodeResult?.rating).toBeNull();
    expect(nodeResult?.evidenceVerified).toBe(false);
    expect(result.scoring.evidenceCoverage).toBe(50);
    expect(result.scoring.status).toBe('INSUFFICIENT_EVIDENCE');
  });
});
