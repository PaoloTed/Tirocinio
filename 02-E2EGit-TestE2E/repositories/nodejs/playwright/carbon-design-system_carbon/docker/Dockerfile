FROM mcr.microsoft.com/playwright:v1.46.1-jammy

ENV CI=true HUSKY=0 YARN_ENABLE_HARDENED_MODE=0 PLAYWRIGHT_SKIP_BROWSER_GC=1

WORKDIR /app
COPY repositories/nodejs/playwright/carbon-design-system_carbon/repo/ .

ARG T0_COMMIT=203c3b9f38f95cdb2e262699b28aa1f0adb6271c
ENV T0_COMMIT=${T0_COMMIT}

RUN git config --global --add safe.directory /app && \
    git checkout -f "$T0_COMMIT" && \
    yarn install --immutable --immutable-cache && \
    yarn lerna run build --scope=@carbon/react --include-dependencies && \
    yarn workspace @carbon/react storybook:build

RUN npm install -g serve && \
    sed -i 's|testMatch:.*|testMatch: /\\/(Accordion\|AspectRatio\|Breadcrumb\|Button\|Checkbox\|CodeSnippet\|ComboBox\|ComposedModal\|ContainedList\|ContentSwitcher\|CopyButton\|Dropdown\|ErrorBoundary\|FileUploader\|FlexGrid\|Link\|Loading)-test\\.e2e\\.js$/,|' /app/playwright.config.js && \
    mkdir -p /opt/e2e/results/commits /opt/e2e/results/order /opt/e2e/interfaccia /opt/e2e/commits
COPY repositories/nodejs/playwright/carbon-design-system_carbon/docker/config.json /opt/e2e/config.json

WORKDIR /opt/e2e
VOLUME ["/opt/e2e/results"]

