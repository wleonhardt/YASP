import { defineConfig, devices } from "@playwright/test";
import { ARCADE_THEME_IDS } from "./client/src/arcade/themes/registry";

const port = 3101;
const baseURL = `http://127.0.0.1:${port}`;

// The whole suite runs once per theme: every arcade theme plus both Calm themes.
const themes = [...ARCADE_THEME_IDS, "dark", "light"];

export default defineConfig({
  testDir: "./tests/a11y",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL,
    locale: "en-US",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: themes.map((theme) => ({
    name: `chromium-${theme}`,
    // Transport and responsive journeys need one real theme. Axe still covers all ten.
    testIgnore: theme === "neon-grid" ? [] : ["**/room-recovery.spec.ts"],
    use: {
      ...devices["Desktop Chrome"],
      storageState: {
        cookies: [],
        origins: [
          {
            origin: baseURL,
            localStorage: [
              { name: "yasp-theme", value: theme },
              // Answer the Press Start screen in advance. Its own test clears this.
              {
                name: "yasp-arcade-sound",
                value: JSON.stringify({ effects: false, music: false, musicVolume: 0.4 }),
              },
            ],
          },
        ],
      },
    },
  })),
  webServer: {
    command: "npm start",
    url: `${baseURL}/api/health`,
    reuseExistingServer: process.env.PW_REUSE_SERVER === "1",
    timeout: 120_000,
    env: {
      ...process.env,
      PORT: String(port),
    },
  },
});
