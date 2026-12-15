FROM node:26-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund

# API, worker e setup: Node executa TypeScript diretamente, sem etapa de build.
FROM deps AS app
COPY packages packages
COPY apps/api apps/api
COPY apps/worker apps/worker
USER node

# Repositório completo, inclusive docs: usado só por scripts/gate.sh.
FROM deps AS test
COPY . .

FROM deps AS web-build
COPY packages packages
COPY apps/web apps/web
RUN npm run build -w @catraca/web

FROM nginx:stable-alpine AS web
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=web-build /app/apps/web/dist /usr/share/nginx/html
