# Стенд «Бережливого кабинета»: сборка игры + сервер Node 24 (TypeScript исполняется без компиляции).

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.ts vitest.config.ts tsconfig*.json ./
COPY src ./src
COPY content ./content
COPY server ./server
COPY tests ./tests
RUN npm run build:web

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8787 HOST=0.0.0.0 DATA_DIR=/data STATIC_DIR=/app/dist-web
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force \
  && mkdir -p /data && chown node:node /data
COPY server ./server
COPY --from=build /app/dist-web ./dist-web
USER node
VOLUME ["/data"]
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8787/api/health >/dev/null || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.ts"]
