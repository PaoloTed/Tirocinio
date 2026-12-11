FROM cypress/browsers:node-18.20.3-chrome-125.0.6422.141-1-ff-126.0.1-edge-125.0.2535.85-1

ENV CI=true HUSKY=0

RUN rm -f /etc/apt/sources.list.d/google-chrome*.list /etc/apt/sources.list.d/microsoft-edge*.list && \
    apt-get update && \
    apt-get install -y --no-install-recommends python3 python-is-python3 build-essential && \
    rm -rf /var/lib/apt/lists/* && \
    corepack enable && corepack prepare pnpm@8.14.3 --activate

WORKDIR /app
COPY repositories/nodejs/cypress/n8n-io_n8n/repo/ .

ARG T0_COMMIT=bead7eb840b3c6c074364c6a44d001ea561fee1f
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    pnpm install --frozen-lockfile && \
    NODE_OPTIONS="--max-old-space-size=6144" pnpm build

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /tmp/n8n-e2e-run
RUN pnpm cypress:install
COPY repositories/nodejs/cypress/n8n-io_n8n/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e
VOLUME ["/opt/e2e/results"]
