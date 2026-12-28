FROM mcr.microsoft.com/playwright:v1.41.2-jammy

ENV CI=true PLAYWRIGHT_SKIP_BROWSER_GC=1 NODE_OPTIONS=--max-old-space-size=4096

WORKDIR /app
COPY repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    corepack enable || true && \
    (pnpm install --no-frozen-lockfile || yarn install --network-timeout 600000 --ignore-engines || npm install --legacy-peer-deps) && \
    cd dotcom-rendering && \
    (pnpm install --no-frozen-lockfile || yarn install --network-timeout 600000 --ignore-engines || npm install --legacy-peer-deps || true) && \
    npx playwright install chromium || true

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
