# The pipeline for a home server: same code as GitHub Actions, built once into an image.
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build -w apps/api && chown -R node:node /app
USER node
WORKDIR /app/apps/api
CMD ["node", "dist/pipeline/run.js"]
