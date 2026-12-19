FROM mcr.microsoft.com/playwright:v1.39.0-jammy

ENV CI=true COMMUNICATION_REACT_FLAVOR=beta PLAYWRIGHT_SKIP_BROWSER_GC=1

WORKDIR /app
COPY repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    node common/scripts/install-run-rush.js install && \
    node common/scripts/install-run-rush.js build --to @internal/react-composites && \
    npm run build:e2e --prefix packages/react-composites

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
