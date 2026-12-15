FROM mcr.microsoft.com/playwright:v1.42.1-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1 DEBIAN_FRONTEND=noninteractive

RUN apt-get update -qq && \
    apt-get install -y -qq --no-install-recommends \
      php-cli php-sqlite3 php-gd php-curl php-xml php-mbstring php-zip php-intl php-gmp php-bcmath \
      unzip make patch wget && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY repositories/nodejs/playwright/pulsejet_memories/repo/ .
COPY repositories/nodejs/playwright/pulsejet_memories/docker/nc-prepara.cjs /opt/e2e/nc-prepara.cjs

ARG T0_COMMIT=49e32fe65489dcaaf2f0f802c416602d1c21e578
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    npm ci --no-audit --no-fund && \
    make patch-external build-js-production && \
    (sh scripts/get-bin-ext.sh || test -x bin-ext/exiftool-amd64-glibc) && \
    node /opt/e2e/nc-prepara.cjs /opt/nextcloud && \
    rm -rf /opt/nextcloud/cache /opt/nextcloud/pristine

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY repositories/nodejs/playwright/pulsejet_memories/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e
VOLUME ["/opt/e2e/results"]

