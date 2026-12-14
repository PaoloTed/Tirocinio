FROM cypress/browsers:node-18.20.3-chrome-125.0.6422.141-1-ff-126.0.1-edge-125.0.2535.85-1

ENV CI=true HUSKY=0 npm_config_engine_strict=false

RUN rm -f /etc/apt/sources.list.d/google-chrome*.list /etc/apt/sources.list.d/microsoft-edge*.list && \
    apt-get update && \
    apt-get install -y --no-install-recommends python3 python-is-python3 build-essential postgresql postgresql-contrib curl ca-certificates && \
    rm -rf /var/lib/apt/lists/* && \
    service postgresql start && \
    su - postgres -c "psql -c \"ALTER USER postgres WITH PASSWORD 'postgres';\"" && \
    service postgresql stop && \
    npm install -g lerna@8.1.2

WORKDIR /app
COPY repositories/nodejs/cypress/tooljet_tooljet/repo/ .

ARG T0_COMMIT=0f94af0888aabe9d6e13b4bd91234dfa63e75961
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    printf '%s\n' \
      'TOOLJET_HOST=http://localhost:8082' \
      'PORT=8082' \
      'SERVE_CLIENT=true' \
      'LOCKBOX_MASTER_KEY=cd97331a419c09387bef49787f7da8d2a81d30733f0de6bed23ad8356d2068b2' \
      'SECRET_KEY_BASE=7073b9a35a15dd20914ae17e36a693093f25b74b96517a5fec461fc901c51e011cd142c731bee48c5081ec8bac321c1f259ef097ef2a16f25df17a3798c03426' \
      'PG_DB=tooljet_development' \
      'PG_USER=postgres' \
      'PG_HOST=127.0.0.1' \
      'PG_PASS=postgres' \
      'PG_PORT=5432' \
      'ENABLE_TOOLJET_DB=false' \
      'ENABLE_ONBOARDING_QUESTIONS_FOR_ALL_SIGN_UPS=true' \
      'SSO_GIT_OAUTH2_CLIENT_ID=dummy' \
      'SSO_GIT_OAUTH2_CLIENT_SECRET=dummy' \
      'SSO_GIT_OAUTH2_HOST=dummy' \
      'SSO_GOOGLE_OAUTH2_CLIENT_ID=dummy' \
      'ENABLE_PRIVATE_APP_EMBED=true' \
      'ENABLE_MARKETPLACE_FEATURE=true' \
      'ENABLE_MARKETPLACE_DEV_MODE=true' \
      > /app/.env && \
    cp /app/cypress-tests/cypress.env.example /app/cypress-tests/cypress.env.json && \
    sed -i 's/npx lerna/lerna/g' /app/plugins/build-packages.js /app/plugins/clean-packages.js && \
    find /app -maxdepth 2 -name '.npmrc' -exec sed -i '/engine-strict/d' {} + && \
    npm install --legacy-peer-deps && \
    NODE_OPTIONS="--max-old-space-size=6144" npm run build:plugins:prod && \
    NODE_OPTIONS="--max-old-space-size=6144" npm run build:frontend && \
    NODE_OPTIONS="--max-old-space-size=6144" npm run build:server && \
    npm --prefix /app/cypress-tests install --legacy-peer-deps && \
    npm --prefix /app/cypress-tests install --no-save --legacy-peer-deps webpack@5 && \
    npm cache clean --force

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia
COPY repositories/nodejs/cypress/tooljet_tooljet/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e
VOLUME ["/opt/e2e/results"]

