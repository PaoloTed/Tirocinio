FROM mcr.microsoft.com/playwright:v1.38.0-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1

WORKDIR /app
COPY repositories/nodejs/playwright/workadventure_workadventure/repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    cd /app/libs/room-api-clients/room-api-client-js && \
    npm ci && \
    mkdir -p src/compiled_proto && \
    npm run ts-proto && \
    cd /app/tests && \
    npm ci && \
    npm cache clean --force

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY repositories/nodejs/playwright/workadventure_workadventure/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
