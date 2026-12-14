FROM cypress/browsers:node-18.20.3-chrome-125.0.6422.141-1-ff-126.0.1-edge-125.0.2535.85-1

ENV CI=true HUSKY=0
ENV PATH="/usr/local/go/bin:${PATH}"

RUN rm -f /etc/apt/sources.list.d/google-chrome*.list /etc/apt/sources.list.d/microsoft-edge*.list && \
    apt-get update && \
    apt-get install -y --no-install-recommends python3 python-is-python3 build-essential curl ffmpeg ca-certificates && \
    rm -rf /var/lib/apt/lists/* && \
    curl -sL https://go.dev/dl/go1.19.13.linux-amd64.tar.gz | tar -C /usr/local -xz

WORKDIR /app
COPY repositories/nodejs/cypress/owncast_owncast/repo/ .

ARG T0_COMMIT=b4d361bbd88eceba2eb41bf3e4cdb97bb17e6e98
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    cd /app/web && npm install --legacy-peer-deps && npx next build && npx next export && \
    rm -rf /app/static/web && mv /app/web/out /app/static/web && \
    cd /app && go build -o /app/owncast main.go && \
    cd /app/test/automated/browser && npm install --legacy-peer-deps

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia
COPY repositories/nodejs/cypress/owncast_owncast/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e
VOLUME ["/opt/e2e/results"]

