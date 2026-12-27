import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  timeout: 45000,
  fullyParallel: false,
  use: {
    channel: process.env.PLAYWRIGHT_CHANNEL || (process.platform === "win32" ? "msedge" : "chromium"),
    baseURL: process.env.SENTINEL_BASE_URL || "http://127.0.0.1:5173",
    viewport: { width: 1440, height: 1000 },
    trace: "retain-on-failure",
  },
  webServer: process.env.SENTINEL_BASE_URL ? undefined : [
    {
      command: "npm run dev",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: true,
      timeout: 30000,
    },
    {
      command: "npx vite --host 127.0.0.1 --port 5174 --strictPort --bypass-lock",
      url: "http://127.0.0.1:5174",
      reuseExistingServer: true,
      timeout: 30000,
      env: {
        ...process.env,
        VITE_SERVICE_MODE: "live",
        VITE_LIVE_API_ENABLED: "true",
      },
    },
  ],
  reporter: "list",
  projects: [
    { name: "app", testIgnore: /login\.spec\.ts/ },
    { name: "login", testMatch: /login\.spec\.ts/, dependencies: ["app"] },
  ],
});
