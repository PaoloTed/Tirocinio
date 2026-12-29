FROM mcr.microsoft.com/playwright:v1.37.1-jammy

ENV CI=true PLAYWRIGHT_SKIP_BROWSER_GC=1 NODE_OPTIONS=--max-old-space-size=4096

WORKDIR /app
COPY repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN rm -f /etc/apt/sources.list.d/nodesource.list && \
    apt-get update && apt-get install -y xz-utils && rm -rf /var/lib/apt/lists/* && \
    git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    yarn install --network-timeout 600000 --ignore-engines && \
    (yarn build || true)

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
