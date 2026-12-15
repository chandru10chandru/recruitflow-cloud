import { Redis } from 'ioredis';
import { connectDatabase, disconnectDatabase } from '@recruit/db';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { createWorkerStorageAdapter } from './services/storageFactory.js';
import { startAiScreeningWorker } from './workers/aiScreeningWorker.js';
import { startResumeParsingWorker } from './workers/resumeParsingWorker.js';

async function bootstrap(): Promise<void> {
  await connectDatabase(env.MONGODB_URI);
  logger.info('Worker connected to MongoDB');

  const redis = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
  });

  const storage = createWorkerStorageAdapter();
  const resumeWorker = startResumeParsingWorker(redis, storage, env.WORKER_CONCURRENCY);
  const screeningWorker = startAiScreeningWorker(redis, env.WORKER_CONCURRENCY);

  logger.info(
    { concurrency: env.WORKER_CONCURRENCY, storageProvider: storage.provider },
    'BullMQ workers started (resume-parsing, ai-screening)'
  );

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutting down worker gracefully');
    await Promise.all([resumeWorker.close(), screeningWorker.close()]);
    redis.disconnect();
    await disconnectDatabase();
    logger.info('Worker shutdown complete');
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

bootstrap().catch((err: unknown) => {
  logger.error({ err }, 'Failed to start worker process');
  process.exit(1);
});
