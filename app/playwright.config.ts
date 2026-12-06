import { defineConfig } from "@playwright/test";

// Runs against the Compose stack (`docker compose up -d`, then `uv run load-cohort`).
export default defineConfig({
  testDir: "e2e",
  workers: 1, // one test at a time: some tests change a patient's data in HAPI and put it back
  use: { baseURL: "http://localhost:4000" },
  reporter: [["list"]],
});
