FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.34.10 --activate
WORKDIR /app

FROM base AS deps
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./
COPY Backend/packages/shared/package.json Backend/packages/shared/
COPY Backend/packages/db/package.json Backend/packages/db/
COPY Backend/packages/storage/package.json Backend/packages/storage/
COPY Backend/packages/ai/package.json Backend/packages/ai/
COPY Backend/api/package.json Backend/api/
RUN pnpm install --frozen-lockfile --filter @recruit/api...

FROM deps AS build
COPY Backend/packages Backend/packages
COPY Backend/api Backend/api
RUN pnpm --filter @recruit/api... build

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
COPY --from=build /app/Backend/api/package.json Backend/api/
COPY --from=build /app/Backend/api/dist Backend/api/dist

RUN pnpm install --prod --frozen-lockfile --filter @recruit/api... && mkdir -p /app/storage && chown -R appuser:appgroup /app

USER appuser
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/v1/health/live || exit 1

CMD ["node", "Backend/api/dist/server.js"]
