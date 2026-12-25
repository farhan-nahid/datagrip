FROM oven/bun:1-alpine AS base
WORKDIR /app

# Copy workspace manifests and lockfile for deterministic install
COPY package.json bun.lock bunfig.toml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/contracts/package.json packages/contracts/package.json

RUN bun install --frozen-lockfile --production

# Copy workspace packages and API source
COPY packages/config packages/config
COPY packages/contracts packages/contracts
COPY apps/api apps/api

WORKDIR /app/apps/api
RUN bun run build

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4000
ENV DATAGRIP_DEPLOYMENT_MODE=single-instance

EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD bun -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/health').then(r => { if (!r.ok) process.exit(1); }).catch(() => process.exit(1))"

CMD ["bun", "dist/index.js"]
