FROM mcr.microsoft.com/playwright:v1.38.0-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1

RUN npm install -g pnpm@8

WORKDIR /app
COPY repositories/nodejs/playwright/nocodb_nocodb/repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    sed -i '/^use-node-version/d' .npmrc && \
    pnpm bootstrap && \
    cd /app/packages/nc-gui && \
    NODE_OPTIONS="--max-old-space-size=8192" pnpm run build

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY repositories/nodejs/playwright/nocodb_nocodb/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
