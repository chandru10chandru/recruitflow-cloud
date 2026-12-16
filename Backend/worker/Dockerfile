FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.34.10 --activate
WORKDIR /app

FROM base AS deps
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./
COPY Backend/packages/shared/package.json Backend/packages/shared/
COPY Backend/packages/db/package.json Backend/packages/db/
COPY Backend/packages/storage/package.json Backend/packages/storage/
COPY Backend/packages/ai/package.json Backend/packages/ai/
COPY Backend/worker/package.json Backend/worker/
RUN pnpm install --frozen-lockfile --filter @recruit/worker...

FROM deps AS build
COPY Backend/packages Backend/packages
COPY Backend/worker Backend/worker
RUN pnpm --filter @recruit/worker... build

FROM node:22-alpine AS runtime
RUN corepack enable && corepack prepare pnpm@10.34.10 --activate
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/pnpm-workspace.yaml /app/package.json /app/pnpm-lock.yaml ./
COPY --from=build /app/Backend/packages/shared/package.json Backend/packages/shared/
COPY --from=build /app/Backend/packages/shared/dist Backend/packages/shared/dist
COPY --from=build /app/Backend/packages/db/package.json Backend/packages/db/
COPY --from=build /app/Backend/packages/db/dist Backend/packages/db/dist
COPY --from=build /app/Backend/packages/storage/package.json Backend/packages/storage/
COPY --from=build /app/Backend/packages/storage/dist Backend/packages/storage/dist
COPY --from=build /app/Backend/packages/ai/package.json Backend/packages/ai/
COPY --from=build /app/Backend/packages/ai/dist Backend/packages/ai/dist
COPY --from=build /app/Backend/worker/package.json Backend/worker/
COPY --from=build /app/Backend/worker/dist Backend/worker/dist

RUN pnpm install --prod --frozen-lockfile --filter @recruit/worker... && mkdir -p /app/storage && chown -R appuser:appgroup /app

USER appuser
CMD ["node", "Backend/worker/dist/index.js"]
