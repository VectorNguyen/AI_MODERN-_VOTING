# Stage 1: Build TypeScript backend
FROM node:24-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY BE/package.json ./BE/
COPY FE/package.json ./FE/
RUN npm ci --workspace=BE

COPY BE ./BE
RUN npm run build --workspace=BE

# Stage 2: Production runtime (non-root)
FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000
ENV DB_PATH=/app/data/voting.db

RUN addgroup -S appgroup && adduser -S appuser -G appgroup \
  && mkdir -p /app/data && chown -R appuser:appgroup /app

COPY package.json package-lock.json ./
COPY BE/package.json ./BE/
COPY FE/package.json ./FE/
RUN npm ci --omit=dev --workspace=BE && npm cache clean --force

COPY --from=builder /app/BE/dist ./BE/dist
RUN chown -R appuser:appgroup /app

USER appuser
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/health || exit 1

CMD ["node", "BE/dist/server.js"]
