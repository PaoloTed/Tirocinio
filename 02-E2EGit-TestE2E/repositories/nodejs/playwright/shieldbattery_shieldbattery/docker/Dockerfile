FROM mcr.microsoft.com/playwright:v1.41.2-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1

RUN apt-get update && apt-get install -y --no-install-recommends build-essential python3 && \
    rm -rf /var/lib/apt/lists/* && \
    npm install -g pnpm@8

WORKDIR /app
COPY repositories/nodejs/playwright/shieldbattery_shieldbattery/repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    pnpm install --frozen-lockfile && \
    pnpm exec playwright install chromium && \
    pnpm store prune

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY repositories/nodejs/playwright/shieldbattery_shieldbattery/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
