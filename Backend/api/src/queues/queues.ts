import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { env } from '../config/env.js';

export const QUEUE_NAMES = {
  RESUME_PARSING: 'resume-parsing',
  AI_SCREENING: 'ai-screening',
} as const;

export interface ResumeParsingJobPayload {
  organizationId: string;
  applicationId: string;
  resumeDocumentId: string;
  triggeredBy: string;
}

export interface AiScreeningJobPayload {
  organizationId: string;
  applicationId: string;
  screeningRunId: string;
  triggeredBy: string;
}

export interface QueueService {
  enqueueResumeParsing(payload: ResumeParsingJobPayload): Promise<string>;
  enqueueAiScreening(payload: AiScreeningJobPayload): Promise<string>;
  checkHealth(): Promise<boolean>;
  close(): Promise<void>;
}

export function createBullMqQueueService(redisUrl = env.REDIS_URL): QueueService {
  const connection = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: true,
  });

  const resumeParsingQueue = new Queue<ResumeParsingJobPayload>(QUEUE_NAMES.RESUME_PARSING, {
    connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: { count: 200 },
      removeOnFail: { count: 500 },
    },
  });

  const aiScreeningQueue = new Queue<AiScreeningJobPayload>(QUEUE_NAMES.AI_SCREENING, {
    connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 3000 },
      removeOnComplete: { count: 200 },
      removeOnFail: { count: 500 },
    },
  });

  return {
    async enqueueResumeParsing(payload) {
      const job = await resumeParsingQueue.add('parse-resume', payload, {
        jobId: `parse-${payload.resumeDocumentId}`,
      });
      return job.id ?? payload.resumeDocumentId;
    },
    async enqueueAiScreening(payload) {
      const job = await aiScreeningQueue.add('screen-application', payload, {
        jobId: `screen-${payload.screeningRunId}`,
      });
      return job.id ?? payload.screeningRunId;
    },
    async checkHealth() {
      try {
        if (connection.status === 'wait') {
          await connection.connect();
        }
        const pong = await connection.ping();
        return pong === 'PONG';
      } catch {
        return false;
      }
    },
    async close() {
      await Promise.all([resumeParsingQueue.close(), aiScreeningQueue.close()]);
      connection.disconnect();
    },
  };
}
