FROM mcr.microsoft.com/playwright:v1.17.1-focal

ENV CI=true PLAYWRIGHT_SKIP_BROWSER_GC=1 PLAYWRIGHT_TEST_BASE_URL=http://localhost:3000

WORKDIR /app
COPY repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 yarn install --ignore-engines --network-timeout 600000 && \
    yarn docs:build

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
