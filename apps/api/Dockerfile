# Stage 1: Install dependencies and build the standalone API bundle
FROM oven/bun:1-alpine AS builder
WORKDIR /app

COPY package.json bun.lock bunfig.toml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/contracts/package.json packages/contracts/package.json

RUN bun install --frozen-lockfile --production

COPY packages/config packages/config
COPY packages/contracts packages/contracts
COPY apps/api apps/api

WORKDIR /app/apps/api
RUN bun run build

# Stage 2: Minimal non-root production runtime
FROM oven/bun:1-alpine AS runner
WORKDIR /app

RUN addgroup -S datagrip && adduser -S datagrip -G datagrip

COPY --from=builder --chown=datagrip:datagrip /app/node_modules ./node_modules
COPY --from=builder --chown=datagrip:datagrip /app/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=datagrip:datagrip /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder --chown=datagrip:datagrip /app/packages/contracts/package.json ./packages/contracts/package.json
COPY --from=builder --chown=datagrip:datagrip /app/packages/contracts/src ./packages/contracts/src

WORKDIR /app/apps/api
USER datagrip

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4000
ENV DATAGRIP_DEPLOYMENT_MODE=distributed

EXPOSE 4000
STOPSIGNAL SIGTERM

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD bun -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/health').then(r => { if (!r.ok) process.exit(1); }).catch(() => process.exit(1))"

CMD ["bun", "dist/index.js"]
