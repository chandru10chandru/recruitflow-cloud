FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.34.10 --activate
WORKDIR /app

FROM base AS build
ARG VITE_API_BASE_URL=/api/v1
ARG VITE_CLERK_PUBLISHABLE_KEY=pk_test_placeholder
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
ENV VITE_CLERK_PUBLISHABLE_KEY=${VITE_CLERK_PUBLISHABLE_KEY}

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./
COPY Backend/packages/shared/package.json Backend/packages/shared/
COPY Frontend/package.json Frontend/
RUN pnpm install --frozen-lockfile --filter @recruit/web...

COPY Backend/packages/shared Backend/packages/shared
COPY Frontend Frontend
RUN pnpm --filter @recruit/shared build && pnpm --filter @recruit/web build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
COPY Frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/Frontend/dist /usr/share/nginx/html
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
