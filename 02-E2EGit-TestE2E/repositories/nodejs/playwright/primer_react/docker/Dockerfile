FROM mcr.microsoft.com/playwright:v1.47.2-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1

WORKDIR /app
COPY repositories/nodejs/playwright/primer_react/repo/ .

ARG T0_COMMIT=e421f32002ad07582d0221862f7afb6e8afbbc51
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    npm ci && \
    npm run build && \
    npm run build:storybook

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY repositories/nodejs/playwright/primer_react/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e
VOLUME ["/opt/e2e/results"]

