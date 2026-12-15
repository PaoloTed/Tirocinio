FROM cypress/browsers:node-20.18.0-chrome-130.0.6723.69-1-ff-131.0.3-edge-130.0.2849.52-1

ENV CI=true HUSKY=0

RUN rm -f /etc/apt/sources.list.d/google-chrome*.list /etc/apt/sources.list.d/microsoft-edge*.list && \
    apt-get update && apt-get install -y --no-install-recommends python3 && rm -rf /var/lib/apt/lists/* && \
    npm install -g pnpm@8

WORKDIR /app
COPY repositories/nodejs/cypress/verdaccio_verdaccio/repo/ .

ARG T0_COMMIT=717fe79fe064eacf0597edb08e4ad6d862f87744
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    pnpm install --frozen-lockfile && \
    pnpm --filter "./packages/**" build

RUN sed -i 's/String(this.port)/"127.0.0.1:" + String(this.port)/' /app/packages/verdaccio/build/server/registry.js

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia
COPY repositories/nodejs/cypress/verdaccio_verdaccio/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e
VOLUME ["/opt/e2e/results"]

