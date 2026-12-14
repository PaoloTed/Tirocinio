FROM cypress/browsers:node-18.20.3-chrome-125.0.6422.141-1-ff-126.0.1-edge-125.0.2535.85-1

ENV CI=true HUSKY=0 NODE_OPTIONS=--openssl-legacy-provider

RUN rm -f /etc/apt/sources.list.d/google-chrome*.list /etc/apt/sources.list.d/microsoft-edge*.list && \
    apt-get update && apt-get install -y --no-install-recommends python3 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY repositories/nodejs/cypress/allegro_turnilo/repo/ .

ARG T0_COMMIT=baf83840ca3abff7026cc0333a157cd4fec8a895
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    npm ci --no-audit --no-fund && \
    npm run build

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia
COPY repositories/nodejs/cypress/allegro_turnilo/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e
VOLUME ["/opt/e2e/results"]
