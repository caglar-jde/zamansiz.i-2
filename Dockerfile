# Zamansız — production image (Node 22 + ffmpeg), used by Render (render.yaml).
# npm run build also produces the PWA bundle (vite-plugin-pwa) into /app/dist.
FROM node:22-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# package-lock.json is git-ignored, so a build from GitHub has only package.json;
# the glob copies the lockfile too when it exists (local builds).
COPY package*.json ./
# --legacy-peer-deps: the root esbuild@0.25 devDependency trips vite 8's optional
# esbuild peer range; the local lockfile resolves the same way.
RUN npm install --legacy-peer-deps --no-audit --no-fund

COPY . .
RUN npm run build

ENV NODE_ENV=production
# The host sets PORT (Render: 10000); server.ts reads it.
EXPOSE 10000
CMD ["npx", "tsx", "server.ts"]
