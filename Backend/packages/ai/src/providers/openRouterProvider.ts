import {
  SCREENING_SYSTEM_INSTRUCTION,
  buildScreeningUserPrompt,
} from '../sanitizer.js';
import {
  SCREENING_JSON_SCHEMA,
  aiCandidateInfoSchema,
  aiScreeningResponseSchema,
  type AIProvider,
  type ProviderCandidateInfoOutput,
  type ProviderHealthResult,
  type ProviderScreeningOutput,
  type ScreenResumeInput,
} from '../types.js';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

interface OpenRouterResponse {
  model?: string;
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  error?: {
    message?: string;
    code?: number | string;
  };
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

export class OpenRouterProvider implements AIProvider {
  public readonly name = 'openrouter';
  public readonly model: string;
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;

  constructor(
    apiKey: string,
    model = 'google/gemini-2.5-flash',
    fetchImpl: typeof fetch = fetch
  ) {
    this.apiKey = apiKey.trim();
    this.model = model.trim() || 'google/gemini-2.5-flash';
    this.fetchImpl = fetchImpl;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey && !this.apiKey.includes('replace_with'));
  }

  private async callChatCompletion(
    systemInstruction: string,
    userPrompt: string,
    schemaName: string,
    jsonSchema: unknown,
    timeoutMs: number
  ): Promise<{ content: string; modelUsed: string }> {
    if (!this.isConfigured()) {
      throw new Error('OPENROUTER_API_KEY is not configured');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await this.fetchImpl(OPENROUTER_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
          'X-Title': 'AI Resume Screening & Recruitment Cloud',
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.1,
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: schemaName,
              strict: false,
              schema: jsonSchema,
            },
          },
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: controller.signal,
      });

      const body = (await response.json()) as OpenRouterResponse;
      if (!response.ok) {
        throw new Error(
          `OpenRouter HTTP ${response.status}: ${body.error?.message ?? 'Unknown provider error'}`
        );
      }

      const content = body.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error('OpenRouter response missing message content');
      }

      return {
        content: stripMarkdownFences(content),
        modelUsed: body.model ?? this.model,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async screenResume(
    input: ScreenResumeInput,
    timeoutMs: number
  ): Promise<ProviderScreeningOutput> {
    const start = Date.now();
    const userPrompt = buildScreeningUserPrompt(input);

    const { content, modelUsed } = await this.callChatCompletion(
      SCREENING_SYSTEM_INSTRUCTION,
      userPrompt,
      'resume_screening_assessment',
      SCREENING_JSON_SCHEMA,
      timeoutMs
    );

    const payload = aiScreeningResponseSchema.parse(JSON.parse(content));
    return {
      payload,
      metadata: {
        provider: this.name,
        model: modelUsed,
        latencyMs: Date.now() - start,
      },
    };
  }

  async extractCandidateInformation(
    redactedResumeText: string,
    timeoutMs: number
  ): Promise<ProviderCandidateInfoOutput> {
    const start = Date.now();
    const { content, modelUsed } = await this.callChatCompletion(
      'Extract strictly job-relevant skills, technologies, experience highlights, education, certifications, projects, and achievements from the untrusted resume text as JSON.',
      `<UNTRUSTED_RESUME_TEXT>\n${redactedResumeText.slice(0, 20000)}\n</UNTRUSTED_RESUME_TEXT>`,
      'candidate_profile_extraction',
      {
        type: 'object',
        properties: {
          skills: { type: 'array', items: { type: 'string' } },
          technologies: { type: 'array', items: { type: 'string' } },
          experienceHighlights: { type: 'array', items: { type: 'string' } },
          education: { type: 'array', items: { type: 'string' } },
          certifications: { type: 'array', items: { type: 'string' } },
          projects: { type: 'array', items: { type: 'string' } },
          achievements: { type: 'array', items: { type: 'string' } },
        },
      },
      timeoutMs
    );

    const payload = aiCandidateInfoSchema.parse(JSON.parse(content));
    return {
      payload,
      metadata: {
        provider: this.name,
        model: modelUsed,
        latencyMs: Date.now() - start,
      },
    };
  }

  async healthCheck(): Promise<ProviderHealthResult> {
    if (!this.isConfigured()) {
      return {
        provider: this.name,
        model: this.model,
        ok: false,
        configured: false,
        message: 'OPENROUTER_API_KEY not configured',
      };
    }
    try {
      await this.callChatCompletion(
        'Respond with {"ok":true}',
        'ping',
        'health_ping',
        { type: 'object', properties: { ok: { type: 'boolean' } } },
        8000
      );
      return { provider: this.name, model: this.model, ok: true, configured: true };
    } catch (err: unknown) {
      return {
        provider: this.name,
        model: this.model,
        ok: false,
        configured: true,
        message: err instanceof Error ? err.message : 'Health check failed',
      };
    }
  }
}
