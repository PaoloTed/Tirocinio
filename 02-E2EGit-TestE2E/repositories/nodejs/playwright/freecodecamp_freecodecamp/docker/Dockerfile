FROM mcr.microsoft.com/playwright:v1.41.2-jammy

ENV CI=true PLAYWRIGHT_SKIP_BROWSER_GC=1

RUN corepack enable && corepack prepare pnpm@8 --activate && npm install --global pm2

WORKDIR /app
COPY repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    cp sample.env .env && \
    sed -i 's#^MONGOHQ_URL=.*#MONGOHQ_URL=mongodb://mongo:27017/freecodecamp?directConnection=true#' .env && \
    printf '\nMAILHOG_HOST=mailhog\n' >> .env && \
    pnpm install --frozen-lockfile && \
    pnpm run create:shared && \
    pnpm run build:curriculum && \
    pnpm run build:client && \
    pnpm run build:server

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
