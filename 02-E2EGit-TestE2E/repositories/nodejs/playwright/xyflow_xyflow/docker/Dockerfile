FROM mcr.microsoft.com/playwright:v1.45.0-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1 BROWSERSLIST_IGNORE_OLD_DATA=1

RUN npm install -g pnpm@9.2.0

WORKDIR /app
COPY repositories/nodejs/playwright/xyflow_xyflow/repo/ .

ARG T0_COMMIT=2c590b90787aabce42de2b4108174bdf31ad6155
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    pnpm install --frozen-lockfile && \
    pnpm build

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY repositories/nodejs/playwright/xyflow_xyflow/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e
VOLUME ["/opt/e2e/results"]
