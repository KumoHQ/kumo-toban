import { defineConfig } from "@trigger.dev/sdk/v3";
import type { BuildContext, BuildExtension } from "@trigger.dev/core/v3/build";
import { PROJECT } from "./project";

// Keep in sync with the "playwright" version in package.json so the browser
// revision installed into the image matches the one the task code expects.
const PLAYWRIGHT_VERSION = "1.60.0";

/**
 * Installs Chromium (+ headless shell) and its system deps into the deploy
 * image via an explicit Dockerfile layer. We use this instead of the built-in
 * `playwright()` extension because that extension's `playwright install
 * --dry-run | grep "browser: chromium-headless-shell"` step fails the build
 * on Playwright 1.60. This direct install is robust and version-pinned.
 * Affects deploy only, not `dev`.
 */
function installPlaywrightChromium(): BuildExtension {
  return {
    name: "InstallPlaywrightChromium",
    onBuildComplete(context: BuildContext) {
      const instructions = [
        `RUN apt-get update && apt-get install -y --no-install-recommends \
          curl unzip npm libnspr4 libatk1.0-0 libatk-bridge2.0-0 libatspi2.0-0 \
          libasound2 libnss3 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 \
          libgbm1 libxkbcommon0 \
          && apt-get clean && rm -rf /var/lib/apt/lists/*`,
        `RUN npm install -g playwright@${PLAYWRIGHT_VERSION}`,
        `RUN mkdir -p /ms-playwright`,
        `RUN PLAYWRIGHT_BROWSERS_PATH=/ms-playwright playwright install --with-deps chromium`,
      ];

      context.addLayer({
        id: "playwright",
        image: { instructions },
        deploy: {
          env: {
            PLAYWRIGHT_BROWSERS_PATH: "/ms-playwright",
            PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: "1",
            PLAYWRIGHT_SKIP_BROWSER_VALIDATION: "1",
          },
          override: true,
        },
      });
    },
  };
}

export default defineConfig({
  project: PROJECT,
  runtime: "node-24",
  logLevel: "log",
  maxDuration: 300,
  dirs: ["src"],
  retries: {
    enabledInDev: false,
    default: {
      maxAttempts: 1,
    },
  },
  build: {
    external: ["playwright"],
    extensions: [installPlaywrightChromium()],
  },
});
