import 'dotenv/config';
import { z } from 'zod';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    API_BASE_URL: z.string().url().default('http://localhost:4000'),
    FRONTEND_URL: z.string().url().default('http://localhost:5173'),
    CORS_ORIGINS: z.string().default('http://localhost:5173,http://127.0.0.1:5173'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

    MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/recruit_ai_cloud'),

    CLERK_PUBLISHABLE_KEY: z.string().default(''),
    CLERK_SECRET_KEY: z.string().default(''),

    GEMINI_API_KEY: z.string().default(''),
    GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
    OPENROUTER_API_KEY: z.string().default(''),
    OPENROUTER_MODEL: z.string().default('google/gemini-2.5-flash'),
    AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(30000),
    AI_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
    EVIDENCE_COVERAGE_THRESHOLD: z.coerce.number().int().min(10).max(100).default(60),
    SCREENING_PROMPT_VERSION: z.string().default('v1.0.0'),

    REDIS_URL: z.string().min(1).default('redis://127.0.0.1:6379'),

    STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
    LOCAL_STORAGE_DIR: z.string().default('./storage'),
    AWS_REGION: z.string().default('us-east-1'),
    AWS_ACCESS_KEY_ID: z.string().default(''),
    AWS_SECRET_ACCESS_KEY: z.string().default(''),
    AWS_S3_BUCKET: z.string().default(''),
    AWS_ENDPOINT_URL: z.string().default(''),

    MAX_RESUME_SIZE_MB: z.coerce.number().min(1).max(25).default(10),
    RESUME_RETENTION_DAYS: z.coerce.number().int().min(30).max(3650).default(365),

    CLAMAV_HOST: z.string().default(''),
    CLAMAV_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
    TURNSTILE_SECRET_KEY: z.string().default(''),
  })
  .superRefine((val, ctx) => {
    if (val.NODE_ENV === 'production') {
      if (!val.CLERK_SECRET_KEY || val.CLERK_SECRET_KEY.includes('replace_me')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'CLERK_SECRET_KEY must be configured in production',
          path: ['CLERK_SECRET_KEY'],
        });
      }
      if (!val.CLERK_PUBLISHABLE_KEY || val.CLERK_PUBLISHABLE_KEY.includes('replace_me')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'CLERK_PUBLISHABLE_KEY must be configured in production',
          path: ['CLERK_PUBLISHABLE_KEY'],
        });
      }
      if (val.STORAGE_PROVIDER === 's3') {
        if (!val.AWS_S3_BUCKET || !val.AWS_ACCESS_KEY_ID || !val.AWS_SECRET_ACCESS_KEY) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'AWS S3 credentials and bucket are required when STORAGE_PROVIDER=s3',
            path: ['AWS_S3_BUCKET'],
          });
        }
      }
      if (
        (!val.GEMINI_API_KEY || val.GEMINI_API_KEY.includes('replace_with')) &&
        (!val.OPENROUTER_API_KEY || val.OPENROUTER_API_KEY.includes('replace_with'))
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'At least one AI provider key (GEMINI_API_KEY or OPENROUTER_API_KEY) is required in production',
          path: ['GEMINI_API_KEY'],
        });
      }
    }
  });

export type ApiEnv = z.infer<typeof envSchema>;

export function parseApiEnv(raw: NodeJS.ProcessEnv = process.env): ApiEnv {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const formatted = result.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid API environment configuration: ${formatted}`);
  }
  return result.data;
}

export const env = parseApiEnv();
