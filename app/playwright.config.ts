import { defineConfig } from "@playwright/test";

// Runs against the Compose stack (`docker compose up -d`, then `uv run load-cohort`).
export default defineConfig({
  testDir: "e2e",
  use: { baseURL: "http://localhost:4000" },
  reporter: [["list"]],
});
