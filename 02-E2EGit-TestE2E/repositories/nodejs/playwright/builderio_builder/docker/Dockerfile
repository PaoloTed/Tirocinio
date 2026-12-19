FROM mcr.microsoft.com/playwright:v1.40.1-jammy

ENV CI=true PLAYWRIGHT_SKIP_BROWSER_GC=1

RUN corepack enable && corepack prepare yarn@3.6.1 --activate

WORKDIR /app
COPY repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    yarn install --immutable && \
    yarn workspace @e2e/tests build

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
