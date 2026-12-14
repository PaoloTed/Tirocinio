FROM mcr.microsoft.com/playwright:v1.23.4-focal

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1 BROWSERSLIST_IGNORE_OLD_DATA=1


WORKDIR /app
COPY repositories/nodejs/playwright/nhn_tui.calendar/repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    npm ci && \
    npm run storybook:build -w "@toast-ui/calendar"

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY repositories/nodejs/playwright/nhn_tui.calendar/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]
