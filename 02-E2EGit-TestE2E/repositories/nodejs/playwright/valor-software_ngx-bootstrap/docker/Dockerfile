FROM mcr.microsoft.com/playwright:v1.45.0-jammy

ENV CI=true HUSKY=0 NX_DAEMON=false PLAYWRIGHT_SKIP_BROWSER_GC=1

WORKDIR /app
COPY repositories/nodejs/playwright/valor-software_ngx-bootstrap/repo/ .

ARG T0_COMMIT=5b0fc2e5095d8365108d30fc17009d030a29ee64
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    npm ci --legacy-peer-deps && \
    npx playwright install chromium && \
    npx nx build ngx-bootstrap-docs

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY repositories/nodejs/playwright/valor-software_ngx-bootstrap/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e
VOLUME ["/opt/e2e/results"]

