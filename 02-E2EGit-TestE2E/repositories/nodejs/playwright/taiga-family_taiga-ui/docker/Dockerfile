FROM mcr.microsoft.com/playwright:v1.42.1-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1

WORKDIR /app
COPY repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}
ENV NX_NO_CLOUD=true NX_DAEMON=false

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    node -e 'const fs=require("fs"); const p=JSON.parse(fs.readFileSync("nx.json","utf8")); delete p.nxCloudAccessToken; fs.writeFileSync("nx.json", JSON.stringify(p, null, 2));' && \
    npm ci --no-audit --no-fund && \
    npm run build:demo

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
