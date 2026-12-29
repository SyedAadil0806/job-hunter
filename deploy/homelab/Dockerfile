# Job Hunter on a home server, built once into two images:
#   target "app": API + nightly pipeline (same code as GitHub Actions / Render)
#   target "web": the dashboard (nginx), which also passes /api to the API
# fonts-crosextra-carlito = free Calibri look-alike for the CV PDF.
FROM node:22-bookworm-slim AS app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates fonts-crosextra-carlito \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund
COPY . .
# The dashboard calls the API at /api on its own address, and has no login screen (nginx adds the token).
RUN npm run build -w apps/api \
  && VITE_API_URL=/api VITE_NO_LOGIN=true npm run build -w apps/web \
  && chown -R node:node /app
USER node
WORKDIR /app/apps/api
CMD ["node", "dist/pipeline/run.js"]

FROM nginx:1.27-alpine AS web
COPY --from=app /app/apps/web/dist /usr/share/nginx/html
# nginx fills in ${DASHBOARD_TOKEN} from the environment when it starts.
COPY deploy/homelab/nginx.conf.template /etc/nginx/templates/default.conf.template
