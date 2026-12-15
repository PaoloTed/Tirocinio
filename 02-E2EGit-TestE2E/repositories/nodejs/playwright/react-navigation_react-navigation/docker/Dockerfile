FROM mcr.microsoft.com/playwright:v1.41.1-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1 COREPACK_ENABLE_DOWNLOAD_PROMPT=0

RUN corepack enable && npm install -g sharp-cli@^2.1.0

WORKDIR /app
COPY repositories/nodejs/playwright/react-navigation_react-navigation/repo/ .

ARG T0_COMMIT=afcfd3587fe77e7eca05ffaf27600b9837d8da99
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    yarn install --immutable && \
    yarn example expo export:web

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY repositories/nodejs/playwright/react-navigation_react-navigation/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e
VOLUME ["/opt/e2e/results"]
