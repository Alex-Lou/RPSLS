import { defineConfig } from "@playwright/test";

// Smoke tests de bout en bout sur le build de prod (`vite build` d'abord), sans Tauri.
export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  fullyParallel: true,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://localhost:4173",
    browserName: "chromium",
    locale: "en-US",
    viewport: { width: 412, height: 915 },
  },
  webServer: {
    command: "pnpm exec vite preview --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
  },
});
