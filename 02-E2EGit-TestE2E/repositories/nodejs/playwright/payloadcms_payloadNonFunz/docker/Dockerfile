FROM mcr.microsoft.com/playwright:v1.40.1-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1

RUN npm install -g pnpm@8

WORKDIR /app
COPY repositories/nodejs/playwright/payloadcms_payload/repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    sed -i 's/0\.20\.14-1f2c838/0.20.14/g' packages/db-postgres/package.json && \
    pnpm install --no-frozen-lockfile && \
    NODE_OPTIONS="--max-old-space-size=4096" pnpm build && \
    pnpm store prune

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY repositories/nodejs/playwright/payloadcms_payload/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
