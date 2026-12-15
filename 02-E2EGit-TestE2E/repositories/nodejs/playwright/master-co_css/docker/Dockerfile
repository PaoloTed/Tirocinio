FROM mcr.microsoft.com/playwright:v1.41.2-jammy

ENV CI=true HUSKY=0

RUN npm install -g pnpm@9

WORKDIR /app
COPY repositories/nodejs/playwright/master-co_css/repo/ .

ARG T0_COMMIT=4157fb2f49e4bbbebb2e8aef4a61f2669f649af7
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    pnpm install --frozen-lockfile --ignore-scripts && \
    pnpm --filter @master/css-runtime... build

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia
COPY repositories/nodejs/playwright/master-co_css/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e
VOLUME ["/opt/e2e/results"]
