FROM mcr.microsoft.com/playwright:v1.42.1-jammy

ENV CI=true HUSKY=0 PLAYWRIGHT_SKIP_BROWSER_GC=1

RUN corepack enable

WORKDIR /app
COPY repositories/nodejs/playwright/strapi_strapi/repo/ .

ARG T0_COMMIT
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
  git checkout -f "$T0_COMMIT" && \
  yarn install --immutable && \
  NODE_OPTIONS="--max-old-space-size=4096" yarn build

RUN NODE_OPTIONS="--max-old-space-size=4096" node scripts/yalc-publish.js && \
  node -e ' \
  const path = require("path"); \
  const fs = require("fs/promises"); \
  const { generateTestApp } = require("./tests/helpers/test-app"); \
  const { createConfig } = require("./playwright.base.config"); \
  (async () => { \
  const appPath = "/app/test-apps/e2e/test-app-0"; \
  const templateDir = "/app/tests/e2e/app-template"; \
  await generateTestApp({ \
  appPath, \
  database: { client: "sqlite", connection: { filename: "./.tmp/data.db" }, useNullAsDefault: true }, \
  template: templateDir, \
  link: true, \
  }); \
  const envPath = path.join(appPath, ".env"); \
  const envFile = await fs.readFile(envPath, "utf8"); \
  await fs.writeFile(envPath, envFile.replace("PORT=1337", "")); \
  await fs.copyFile(path.join(templateDir, "config", "features.js"), path.join(appPath, "config", "features.js")); \
  const cfg = createConfig({ testDir: "/app/tests/e2e/tests", port: 8000, appDir: appPath }); \
  await fs.writeFile(path.join(appPath, "playwright.config.js"), "module.exports = " + JSON.stringify(cfg, null, 2) + ";\n"); \
  })().catch((err) => { console.error(err); process.exit(1); }); \
  ' && \
  cd /app/test-apps/e2e/test-app-0 && \
  git -c user.name="Strapi CLI" -c user.email="test@strapi.io" init && \
  git -c user.name="Strapi CLI" -c user.email="test@strapi.io" add -A . && \
  git -c user.name="Strapi CLI" -c user.email="test@strapi.io" commit -m "initial commit"

RUN mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY repositories/nodejs/playwright/strapi_strapi/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e

VOLUME ["/opt/e2e/results"]

