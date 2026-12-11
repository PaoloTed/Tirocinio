FROM mcr.microsoft.com/playwright:v1.36.2-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1

RUN rm -f /etc/apt/sources.list.d/nodesource.list && \
    apt-get update && \
    apt-get install -y --no-install-recommends python3-pip python3-venv && \
    rm -rf /var/lib/apt/lists/* && \
    ln -sf /usr/bin/python3 /usr/bin/python

WORKDIR /app
COPY repositories/nodejs/playwright/jupyterlite_jupyterlite/repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    python3 -m pip install --no-cache-dir -U pip setuptools wheel && \
    python3 -m pip install --no-cache-dir -r requirements-build.txt && \
    doit setup:js && \
    (doit -n4 build:js* || doit build:js*) && \
    doit -n4 build:py* && \
    doit dist && \
    python3 -m pip install --no-cache-dir --find-links dist --no-index jupyterlite_core && \
    cd /app/ui-tests && \
    python3 -m pip install --no-cache-dir -r requirements.txt && \
    jlpm && \
    jlpm build

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY repositories/nodejs/playwright/jupyterlite_jupyterlite/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
