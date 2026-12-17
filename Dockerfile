# SnackOps public demo image — Node server with writable data/ for local JSON store.
# Prefer DeepSeek (api.deepseek.com) in China; set DEEPSEEK_API_KEY at runtime.

FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:20-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_DIST_DIR=.next-build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_DIST_DIR=.next-build
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
# Public demo defaults (override in the host panel). Prefer DeepSeek in China.
ENV DEMO_MODE=true
ENV DEMO_READ_ONLY=true
ENV DEMO_RATE_LIMIT_PER_MIN=8
ENV DEMO_DAILY_QUOTA_PER_IP=40

RUN addgroup -S nodejs && adduser -S nextjs -G nodejs

# Standalone server first, then overlay static assets + mutable JSON/skill data.
COPY --from=builder /app/.next-build/standalone ./
COPY --from=builder /app/.next-build/static ./.next-build/static
COPY --from=builder /app/public ./public
COPY --from=builder /app/data ./data
COPY --from=builder /app/skills ./skills

RUN chown -R nextjs:nodejs /app
USER nextjs

EXPOSE 3000
CMD ["node", "server.js"]
