# Cloud Deployment Guide

## Recommended Production Topology

- **Frontend (`Frontend`)**: Deploy static bundle (`pnpm --filter @recruit/web build`) to Vercel or Cloudflare Pages, or run the `Frontend/Dockerfile` container. Set `VITE_API_BASE_URL` and `VITE_CLERK_PUBLISHABLE_KEY`.
- **Backend API (`Backend/api`)**: Deploy `Backend/api/Dockerfile` (non-root Node 22 Alpine container) to Render, Railway, Fly.io, AWS ECS, or Kubernetes. Configure liveness (`/api/v1/health/live`) and readiness (`/api/v1/health/ready`) probes.
- **Background Worker (`Backend/worker`)**: Deploy `Backend/worker/Dockerfile` as a separate worker service connected to the same `MONGODB_URI`, `REDIS_URL`, and `AWS_S3_BUCKET` so it scales independently from HTTP API traffic.
- **Database**: MongoDB Atlas with TLS and automated backups.
- **Queue**: Managed Redis (Upstash, Redis Cloud, or AWS ElastiCache) with TLS (`rediss://`).
- **Object Storage**: Private AWS S3 bucket (`STORAGE_PROVIDER=s3`) with bucket public access blocked and AES256 encryption enabled.

## Kubernetes Readiness

All services are stateless, externalize files to S3 and jobs to Redis/BullMQ, expose HTTP health/readiness probes, and handle `SIGTERM`/`SIGINT` gracefully for zero-downtime rolling restarts.
