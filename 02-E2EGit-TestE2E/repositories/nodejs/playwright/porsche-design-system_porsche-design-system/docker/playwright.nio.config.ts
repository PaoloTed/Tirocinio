import config from './playwright.config';

export default {
  ...config,
  webServer: {
    ...config.webServer,
    reuseExistingServer: true,
  },
};
