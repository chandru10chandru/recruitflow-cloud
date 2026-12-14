import { Router } from 'express';
import { checkDatabaseHealth } from '@recruit/db';

export function createHealthRouter(checkRedis?: () => Promise<boolean>): Router {
  const router = Router();

  router.get('/live', (_req, res) => {
    res.json({
      success: true,
      data: {
        status: 'ok',
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      },
    });
  });

  router.get('/ready', async (_req, res) => {
    const dbReady = await checkDatabaseHealth();
    const redisReady = checkRedis ? await checkRedis() : true;
    const ready = dbReady && redisReady;

    res.status(ready ? 200 : 503).json({
      success: ready,
      data: {
        status: ready ? 'ready' : 'degraded',
        checks: {
          mongodb: dbReady ? 'up' : 'down',
          redis: redisReady ? 'up' : 'down',
        },
      },
    });
  });

  return router;
}
