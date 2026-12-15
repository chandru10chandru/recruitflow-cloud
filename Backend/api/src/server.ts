import { connectDatabase, disconnectDatabase } from '@recruit/db';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { createBullMqQueueService } from './queues/queues.js';

async function bootstrap(): Promise<void> {
  await connectDatabase(env.MONGODB_URI);
  logger.info('Connected to MongoDB');

  const queueService = createBullMqQueueService(env.REDIS_URL);
  const redisOk = await queueService.checkHealth();
  logger.info({ redisOk }, 'Redis queue service initialized');

  const app = createApp({ queueService });
  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT }, 'API server listening');
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutting down API server gracefully');
    server.close(async () => {
      await queueService.close();
      await disconnectDatabase();
      logger.info('API server stopped');
      process.exit(0);
    });
    setTimeout(() => {
      logger.error('Forced API shutdown after timeout');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

bootstrap().catch((err: unknown) => {
  logger.error({ err }, 'Failed to start API server');
  process.exit(1);
});
