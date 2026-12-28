FROM mcr.microsoft.com/playwright:v1.41.2-jammy

ENV CI=true PLAYWRIGHT_SKIP_BROWSER_GC=1 E2E_BROWSER=chromium E2E_PORT=4000

WORKDIR /app
COPY repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    npm ci --legacy-peer-deps && \
    npm run build-playground-prod

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
