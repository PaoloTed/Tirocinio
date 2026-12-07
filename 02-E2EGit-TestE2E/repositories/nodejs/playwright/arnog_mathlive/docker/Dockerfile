FROM mcr.microsoft.com/playwright:v1.41.2-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1

WORKDIR /app
COPY repositories/nodejs/playwright/arnog_mathlive/repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    npm ci

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia
COPY repositories/nodejs/playwright/arnog_mathlive/docker/config.json /opt/e2e/config.json
COPY repositories/nodejs/playwright/arnog_mathlive/arnog_mathlive_sha_commit_*.txt /opt/e2e/commits/

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
