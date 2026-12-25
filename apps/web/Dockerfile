# Stage 1: Install dependencies and build Next.js frontend
FROM oven/bun:1-alpine AS builder
WORKDIR /app

ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV NODE_ENV=production

COPY package.json bun.lock bunfig.toml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/contracts/package.json packages/contracts/package.json

RUN bun install --frozen-lockfile

COPY packages/config packages/config
COPY packages/contracts packages/contracts
COPY apps/web apps/web

WORKDIR /app/apps/web
RUN test -n "$NEXT_PUBLIC_API_URL" || (echo "ERROR: NEXT_PUBLIC_API_URL build arg is required in production" && exit 1)
RUN bun run build

# Stage 2: Non-root production runtime
FROM oven/bun:1-alpine AS runner
WORKDIR /app

RUN addgroup -S datagrip && adduser -S datagrip -G datagrip

COPY --from=builder --chown=datagrip:datagrip /app/node_modules ./node_modules
COPY --from=builder --chown=datagrip:datagrip /app/apps/web/.next ./apps/web/.next
COPY --from=builder --chown=datagrip:datagrip /app/apps/web/public ./apps/web/public
COPY --from=builder --chown=datagrip:datagrip /app/apps/web/package.json ./apps/web/package.json
COPY --from=builder --chown=datagrip:datagrip /app/apps/web/next.config.ts ./apps/web/next.config.ts
COPY --from=builder --chown=datagrip:datagrip /app/packages/contracts ./packages/contracts

WORKDIR /app/apps/web
USER datagrip

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000
STOPSIGNAL SIGTERM

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD bun -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/').then(r => { if (!r.ok) process.exit(1); }).catch(() => process.exit(1))"

CMD ["bun", "run", "start", "--", "-p", "3000", "-H", "0.0.0.0"]
