# Stage 1: Build Next.js standalone app
FROM node:24-alpine AS builder
WORKDIR /app
ARG BE_INTERNAL_URL=http://be:4000
ENV BE_INTERNAL_URL=${BE_INTERNAL_URL}
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
COPY BE/package.json ./BE/
COPY FE/package.json ./FE/
RUN npm ci --workspace=FE

COPY FE ./FE
RUN npm run build --workspace=FE

# Stage 2: Production standalone runtime (non-root)
FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1
ENV BE_INTERNAL_URL=http://be:4000

RUN addgroup -S nextjs && adduser -S nextjs -G nextjs

COPY --from=builder --chown=nextjs:nextjs /app/FE/.next/standalone ./
COPY --from=builder --chown=nextjs:nextjs /app/FE/.next/static ./FE/.next/static

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/ || exit 1

CMD ["node", "FE/server.js"]
