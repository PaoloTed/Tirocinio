FROM mcr.microsoft.com/playwright:v1.41.2-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential pkg-config libx11-dev libxkbfile-dev libsecret-1-dev && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY repositories/nodejs/playwright/eclipse-theia_theia/repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    yarn --skip-integrity-check --network-timeout 100000 && \
    NODE_OPTIONS="--max-old-space-size=4096" yarn browser build && \
    yarn --cwd examples/playwright clean && \
    yarn --cwd examples/playwright tsc --incremental && \
    yarn cache clean

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY repositories/nodejs/playwright/eclipse-theia_theia/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
