import type { Locator, Page } from "@playwright/test";

// The day strips are pb-grid (ADR 0018): a role="grid" in shadow DOM. Roles and attributes reach in; CSS descendants do not.
export const strip = (page: Page, role: "controller" | "rescue" = "controller"): Locator =>
  page.getByRole("grid", { name: `${role} inhaler, day by day` });

/** Day cells of both strips, controller first, optionally of one state (confirmed, provisional, not-known). */
export const cells = (page: Page, state?: string): Locator =>
  page.locator(state ? `[role="gridcell"][data-state="${state}"]` : '[role="gridcell"]');

/** Days marked "updated since you last looked": the grid draws them with a corner dot. */
export const updatedCells = (page: Page): Locator => page.locator('[role="gridcell"]', { has: page.locator(".dot") });
