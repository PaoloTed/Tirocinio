FROM mcr.microsoft.com/playwright:v1.40.1-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1

RUN apt-get update && \
    apt-get install -y --no-install-recommends build-essential python3 pkg-config libsecret-1-dev && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY repositories/nodejs/playwright/opensumi_core/repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    yarn install --immutable && \
    NODE_OPTIONS="--max-old-space-size=6144" yarn run init && \
    (timeout 120 yarn run download-extension || true) && \
    yarn run rebuild:node && \
    yarn --cwd tools/playwright tsc --build ../../configs/ts/references/tsconfig.playwright.json && \
    yarn cache clean

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY repositories/nodejs/playwright/opensumi_core/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
