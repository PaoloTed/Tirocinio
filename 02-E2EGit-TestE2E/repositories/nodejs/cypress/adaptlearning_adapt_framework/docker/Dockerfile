FROM cypress/browsers:node-20.18.0-chrome-130.0.6723.69-1-ff-131.0.3-edge-130.0.2849.52-1

ENV CI=true HUSKY=0

RUN rm -f /etc/apt/sources.list.d/google-chrome*.list /etc/apt/sources.list.d/microsoft-edge*.list && \
    apt-get update && apt-get install -y --no-install-recommends python3 && rm -rf /var/lib/apt/lists/* && \
    npm install -g adapt-cli

WORKDIR /app
COPY repositories/nodejs/cypress/adaptlearning_adapt_framework/repo/ .

ARG T0_COMMIT=94cf5c59746b66cfb022c32ec514bcc9390cad48
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    npm ci --omit=optional && \
    adapt install && \
    printf '\n.visually-hidden-focusable() { position: absolute; width: 1px; height: 1px; overflow: hidden; }\n' >> src/core/less/core/a11y.less && \
    node ./test.js prepare --skipinstall=true

RUN sed -i "s|baseUrl: 'http://localhost:9001/',|baseUrl: 'http://localhost:9001/', fixturesFolder: './build/',|" /app/cypress.config.js && \
    mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia
COPY repositories/nodejs/cypress/adaptlearning_adapt_framework/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e
VOLUME ["/opt/e2e/results"]

