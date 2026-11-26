FROM mcr.microsoft.com/playwright:v1.38.1-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1

WORKDIR /app
COPY repositories/nodejs/playwright/tryghost_koenig/repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    yarn install --frozen-lockfile && \
    yarn lerna run build

RUN mkdir -p /opt/e2e/results/commits
COPY repositories/nodejs/playwright/tryghost_koenig/docker/config.json /opt/e2e/config.json
COPY repositories/nodejs/playwright/tryghost_koenig/tryghost_koenig_sha_commit_*.txt /opt/e2e/commits/
COPY scripts/interfaccia/menu.py /opt/e2e/menu.py

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]

