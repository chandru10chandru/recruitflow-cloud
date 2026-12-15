import {
  LocalStorageAdapter,
  S3StorageAdapter,
  createMalwareScanner,
  type MalwareScannerAdapter,
  type StorageAdapter,
} from '@recruit/storage';
import { env } from '../config/env.js';

export function createStorageAdapter(): StorageAdapter {
  if (env.STORAGE_PROVIDER === 's3') {
    return new S3StorageAdapter({
      region: env.AWS_REGION,
      bucket: env.AWS_S3_BUCKET,
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
      endpointUrl: env.AWS_ENDPOINT_URL || undefined,
    });
  }
  return new LocalStorageAdapter(env.LOCAL_STORAGE_DIR);
}

export function createApiMalwareScanner(): MalwareScannerAdapter {
  return createMalwareScanner(env.CLAMAV_HOST, env.CLAMAV_PORT);
}
