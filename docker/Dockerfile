# syntax=docker/dockerfile:1
# Two images: `web` is the app, `setup` puts Kumo's functions and settings into Convex.

# The same one as in docker-compose.yml.
ARG CONVEX_VERSION=7f7680a6a81a74fca2a277d773a11dc7614ccd8e

FROM node:24-slim AS base
COPY --from=oven/bun:1.2.19 /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
# The lockfile covers every package, so bun wants to see all of them.
COPY --parents apps/*/package.json packages/*/package.json ./

FROM base AS web-build
RUN bun install --frozen-lockfile --filter web
COPY . .
# "backend" is in docker-compose.yml. The image works at any address.
ENV DOCKER_BUILD=1 NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_CONVEX_URL=http://backend:3210 NEXT_PUBLIC_CONVEX_SITE_URL=http://backend:3211 NEXT_PUBLIC_CONVEX_SAME_ORIGIN=1
# Webpack and a small heap, because Next's own bundler needs over 4 GB and Docker Desktop often has less.
RUN cd apps/web && NODE_OPTIONS=--max-old-space-size=1024 node ../../node_modules/next/dist/bin/next build --webpack

FROM node:24-slim AS web
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=web-build /app/apps/web/.next/standalone ./
COPY --from=web-build /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=web-build /app/apps/web/public ./apps/web/public
USER node
CMD ["node", "apps/web/server.js"]

FROM base AS backend-deps
# Without peers, because those bring Next, Expo and React Native, which Convex never sees.
RUN bun install --frozen-lockfile --filter @kumo-toban/backend --omit=peer

# Convex's own image, because it has the tool that makes its admin key.
FROM ghcr.io/convex/convex-backend:${CONVEX_VERSION} AS setup
WORKDIR /app/packages/backend
COPY --from=backend-deps /app /app
COPY packages/backend ./
COPY docker/auth.config.ts convex/auth.config.ts
COPY docker/setup.sh /setup.sh
ENTRYPOINT ["sh", "/setup.sh"]
