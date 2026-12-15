FROM golang:1.21-bookworm AS gobuild

WORKDIR /src
COPY repositories/nodejs/playwright/flipt-io_flipt/repo/ .

ARG T0_COMMIT=7578c102814de2d47cebb3184fd4456f36107884
ENV CGO_ENABLED=1

RUN git config --global --add safe.directory /src && \
    git checkout -f "$T0_COMMIT" && \
    go build -o /usr/local/bin/flipt ./cmd/flipt

FROM mcr.microsoft.com/playwright:v1.42.1-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1
ENV FLIPT_AUTHENTICATION_METHODS_TOKEN_ENABLED=true

RUN mkdir -p /etc/flipt/config /var/opt/flipt /var/log/flipt
COPY --from=gobuild /usr/local/bin/flipt /usr/local/bin/flipt
COPY --from=gobuild /src/config/ /etc/flipt/config/

WORKDIR /app
COPY repositories/nodejs/playwright/flipt-io_flipt/repo/ .

ARG T0_COMMIT=7578c102814de2d47cebb3184fd4456f36107884
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    cd /app/ui && npm ci --no-audit --no-fund

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY repositories/nodejs/playwright/flipt-io_flipt/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e
VOLUME ["/opt/e2e/results"]

