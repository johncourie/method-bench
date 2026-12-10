import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  fullyParallel: true,
  reporter: [["list"]],
  // Tests run with every Bench setting unfolded, so a field can be reached by its label alone.
  // The folded view that a newcomer sees has its own tests in e2e/calm.spec.ts.
  use: { baseURL: "http://localhost:5184", viewport: { width: 1280, height: 900 }, storageState: { cookies: [], origins: [{ origin: "http://localhost:5184", localStorage: [{ name: "method-bench-settings", value: "all" }] }] } },
  webServer: { command: "npm run build && npm run preview", url: "http://localhost:5184", reuseExistingServer: true, timeout: 120_000 },
});
