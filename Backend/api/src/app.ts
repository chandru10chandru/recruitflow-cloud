import { clerkMiddleware } from '@clerk/express';
import cors from 'cors';
import express, { type Express } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import {
  clerkAuthVerifier,
  createAuthMiddleware,
  requireOrgContext,
  type AuthVerifier,
} from './middleware/auth.js';
import {
  errorHandlerMiddleware,
  requestIdMiddleware,
  sanitizeNoSqlMiddleware,
} from './middleware/security.js';
import type { MalwareScannerAdapter, StorageAdapter } from '@recruit/storage';
import { createApplicationsRouter } from './routes/applications.js';
import { createAuditRouter } from './routes/audit.js';
import { createCandidatesRouter } from './routes/candidates.js';
import { createDashboardRouter } from './routes/dashboard.js';
import { createHealthRouter } from './routes/health.js';
import { createJobsRouter } from './routes/jobs.js';
import { openApiSpec } from './routes/openapi.js';
import { createOrganizationsRouter } from './routes/organizations.js';
import { createPublicRouter, type PublicResumeHandler } from './routes/public.js';
import {
  createResumeUploadMiddleware,
  createResumesRouter,
  ingestValidatedResume,
} from './routes/resumes.js';
import { createScreeningRouter } from './routes/screening.js';
import type { QueueService } from './queues/queues.js';
import { createApiMalwareScanner, createStorageAdapter } from './services/storageFactory.js';

export interface CreateAppOptions {
  authVerifier?: AuthVerifier;
  checkRedis?: () => Promise<boolean>;
  enableRateLimit?: boolean;
  storage?: StorageAdapter;
  scanner?: MalwareScannerAdapter;
  queueService?: QueueService;
  onDeleteResumeFiles?: (storageKeys: string[]) => Promise<void>;
  publicResumeHandler?: PublicResumeHandler;
  mountExtraRoutes?: (
    v1: express.Router,
    requireAuth: express.RequestHandler,
    requireOrg: express.RequestHandler
  ) => void;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = env.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(requestIdMiddleware);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin ${origin} not allowed by CORS policy`));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));
  app.use(sanitizeNoSqlMiddleware);

  if (env.NODE_ENV !== 'test') {
    app.use(
      pinoHttp({
        logger,
        genReqId: (req) => (req as express.Request).requestId ?? 'unknown',
      })
    );
  }

  if (!options.authVerifier && env.CLERK_SECRET_KEY && !env.CLERK_SECRET_KEY.includes('replace_me')) {
    app.use(clerkMiddleware());
  }

  const rateLimitEnabled = options.enableRateLimit !== false && env.NODE_ENV !== 'test';
  if (rateLimitEnabled) {
    app.use(
      '/api/v1',
      rateLimit({
        windowMs: 60 * 1000,
        limit: 300,
        standardHeaders: true,
        legacyHeaders: false,
      })
    );
  }

  const requireAuth = createAuthMiddleware(options.authVerifier ?? clerkAuthVerifier);
  const storage = options.storage ?? createStorageAdapter();
  const scanner = options.scanner ?? createApiMalwareScanner();
  const deleteResumeFiles =
    options.onDeleteResumeFiles ??
    (async (keys: string[]) => {
      await Promise.all(keys.map((k) => storage.deleteObject(k)));
    });

  const publicResumeHandler: PublicResumeHandler = options.publicResumeHandler ?? {
    uploadMiddleware: createResumeUploadMiddleware(),
    processPublicResume: async ({ file, organizationId, candidateId, applicationId, retainUntil }) => {
      const doc = await ingestValidatedResume({
        file,
        organizationId,
        candidateId,
        applicationId,
        retainUntil,
        triggeredBy: 'public_applicant',
        storage,
        scanner,
        queueService: options.queueService,
      });
      return doc._id.toString();
    },
  };

  const v1 = express.Router();
  v1.use('/health', createHealthRouter(options.checkRedis ?? options.queueService?.checkHealth));
  v1.get('/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });
  v1.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  v1.use('/public', createPublicRouter(rateLimitEnabled, publicResumeHandler));

  v1.use('/organizations', requireAuth, createOrganizationsRouter());
  v1.use('/jobs', requireAuth, requireOrgContext, createJobsRouter());
  v1.use('/candidates', requireAuth, requireOrgContext, createCandidatesRouter(deleteResumeFiles));
  v1.use('/applications', requireAuth, requireOrgContext, createApplicationsRouter());
  v1.use('/dashboard', requireAuth, requireOrgContext, createDashboardRouter());
  v1.use('/audit-logs', requireAuth, requireOrgContext, createAuditRouter());
  v1.use(
    '/',
    requireAuth,
    requireOrgContext,
    createResumesRouter({ storage, scanner, queueService: options.queueService })
  );
  v1.use('/', requireAuth, requireOrgContext, createScreeningRouter(options.queueService));

  if (options.mountExtraRoutes) {
    options.mountExtraRoutes(v1, requireAuth, requireOrgContext);
  }

  app.use('/api/v1', v1);

  app.use((_req, res) => {
    res.status(404).json({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
      },
    });
  });

  app.use(errorHandlerMiddleware);
  return app;
}
