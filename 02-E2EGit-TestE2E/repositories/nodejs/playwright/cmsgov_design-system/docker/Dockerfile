FROM mcr.microsoft.com/playwright:v1.31.0-focal

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1 NODE_OPTIONS=--max-old-space-size=4096

WORKDIR /app
COPY repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    yarn install --ignore-engines --network-timeout 600000 && \
    yarn build:storybook

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
