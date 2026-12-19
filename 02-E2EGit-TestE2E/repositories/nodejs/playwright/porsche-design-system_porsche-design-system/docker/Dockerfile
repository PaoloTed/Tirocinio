FROM mcr.microsoft.com/playwright:v1.42.1-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1

RUN npm install --global yarn@1.22.22

WORKDIR /app
COPY repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    yarn install --frozen-lockfile --non-interactive

RUN yarn --cwd ./packages/shared build && \
    test -f ./packages/shared/dist/tsconfig.json && \
    yarn --cwd ./packages/utilities build && \
    yarn --cwd ./packages/assets build && \
    yarn --cwd ./packages/component-meta build && \
    yarn build:components-prod && \
    yarn build:components-js-prod

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY docker/config.json /opt/e2e/config.json
COPY docker/playwright.nio.config.ts /app/packages/components-js/tests/e2e/config/playwright.nio.config.ts

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
