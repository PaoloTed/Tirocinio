FROM mcr.microsoft.com/playwright:v1.42.1-jammy

ENV CI=true HUSKY=0 NEXT_TELEMETRY_DISABLED=1

RUN npm install -g pnpm@8.15.5

WORKDIR /app
COPY repositories/nodejs/playwright/mui_material-ui/repo/ .

ARG T0_COMMIT=e1d94d5ce097815bcd738352e69bb43ce03bd266
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    pnpm install --frozen-lockfile

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia
COPY repositories/nodejs/playwright/mui_material-ui/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e
VOLUME ["/opt/e2e/results"]

