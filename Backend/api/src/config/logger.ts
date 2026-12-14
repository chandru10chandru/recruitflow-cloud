import pino from 'pino';
import { env } from './env.js';

export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      '*.password',
      '*.token',
      '*.apiKey',
      '*.extractedText',
      '*.resumeText',
      '*.rawPrompt',
    ],
    remove: true,
  },
  base: {
    service: 'recruit-api',
    env: env.NODE_ENV,
  },
});
