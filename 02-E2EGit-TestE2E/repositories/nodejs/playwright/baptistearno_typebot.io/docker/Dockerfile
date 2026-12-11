FROM mcr.microsoft.com/playwright:v1.41.2-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1

RUN apt-get update && \
    DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends postgresql && \
    rm -rf /var/lib/apt/lists/* && \
    service postgresql start && \
    su - postgres -c "psql -c \"ALTER USER postgres WITH PASSWORD 'typebot';\"" && \
    su - postgres -c "psql -c \"CREATE DATABASE typebot OWNER postgres;\"" && \
    service postgresql stop

RUN npm install -g pnpm@8.15.4

WORKDIR /app
COPY repositories/nodejs/playwright/baptistearno_typebot.io/repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    cp .env.example .env && \
    sed -i 's|^DATABASE_URL=.*|DATABASE_URL=postgresql://postgres:typebot@127.0.0.1:5432/typebot|' .env && \
    sed -i 's|^NEXTAUTH_URL=.*|NEXTAUTH_URL=http://localhost:3000|' .env && \
    sed -i 's|^NEXT_PUBLIC_VIEWER_URL=.*|NEXT_PUBLIC_VIEWER_URL=http://localhost:3001|' .env && \
    sed -i 's|^ADMIN_EMAIL=.*|ADMIN_EMAIL=admin@example.com|' .env && \
    (grep -q '^ADMIN_EMAIL=' .env || echo 'ADMIN_EMAIL=admin@example.com' >> .env) && \
    (grep -q '^ENCRYPTION_SECRET=' .env || echo 'ENCRYPTION_SECRET=V3ryS3cr3tK3yForE2ET3st1ngOnly12' >> .env) && \
    cp .env apps/builder/.env && \
    cp .env packages/prisma/.env && \
    pnpm install --frozen-lockfile && \
    NODE_OPTIONS="--max-old-space-size=4096" pnpm turbo run build --filter=builder... && \
    pnpm store prune

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY repositories/nodejs/playwright/baptistearno_typebot.io/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
