FROM mcr.microsoft.com/playwright:v1.35.0-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1

WORKDIR /app
COPY repositories/nodejs/playwright/fabricjs_fabric.js/repo/ .

ARG T0_COMMIT=2953be4cb35dca41bedce9115673be1ced561d32
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    npm ci && \
    npm run build

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY repositories/nodejs/playwright/fabricjs_fabric.js/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e
VOLUME ["/opt/e2e/results"]

