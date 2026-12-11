FROM mcr.microsoft.com/playwright:v1.40.1-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1

RUN apt-get update && \
    DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends postgresql && \
    rm -rf /var/lib/apt/lists/* && \
    PG_CONF=$(find /etc/postgresql -name postgresql.conf | head -n 1) && \
    sed -i "s/^#\?port = .*/port = 54320/" "$PG_CONF" && \
    service postgresql start && \
    su - postgres -c "psql -p 54320 -c \"CREATE USER documenso WITH SUPERUSER PASSWORD 'password';\"" && \
    su - postgres -c "psql -p 54320 -c \"CREATE DATABASE documenso OWNER documenso;\"" && \
    service postgresql stop

WORKDIR /app
COPY repositories/nodejs/playwright/documenso_documenso/repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    cp .env.example .env && \
    npm ci && \
    npm run prisma:generate && \
    NODE_OPTIONS="--max-old-space-size=4096" npm run build:web && \
    npm cache clean --force

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY repositories/nodejs/playwright/documenso_documenso/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
