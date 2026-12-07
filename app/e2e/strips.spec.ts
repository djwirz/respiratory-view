import { expect, test } from "@playwright/test";
import { launchUrl } from "./launch";

// A patient in fixtures/late-sync-seed-1 with all three states (see its PROVENANCE.md):
// controller 55 confirmed, 1 provisional, 35 unknown; rescue 91 confirmed.
const PATIENT = "714e0bac-10f3-1a43-8fd2-85ac47fb34f7";

test.beforeEach(async ({ page }) => {
  await page.goto(launchUrl(PATIENT));
  await expect(page.getByTestId("controller-figure")).toBeVisible({ timeout: 30_000 });
});

test("the controller strip shows confirmed, provisional and unknown days", async ({ page }) => {
  const strip = page.getByRole("group", { name: "controller inhaler, day by day" });
  await expect(strip.locator('[data-state="confirmed"]')).toHaveCount(55);
  await expect(strip.locator('[data-state="provisional"]')).toHaveCount(1);
  await expect(strip.locator('[data-state="unknown"]')).toHaveCount(35);
});

test("figures say how many days they rest on and leave unknown days out", async ({ page }) => {
  await expect(page.getByTestId("controller-figure")).toContainText("based on 55 of 91 days");
  await expect(page.getByTestId("controller-through")).toContainText("2026-09-26");
});

test("an unknown day is marked, never zero", async ({ page }) => {
  const unknown = page.locator('.strip .cell[data-state="unknown"]').first();
  await expect(unknown).toHaveText("?");
  await expect(unknown).toHaveAttribute("aria-label", /not known.*not zero|not known/i);
  // No unknown cell anywhere says 0.
  for (const text of await page.locator('.strip .cell[data-state="unknown"]').allTextContents()) {
    expect(text).not.toMatch(/\d/);
  }
});

test("state is carried by more than colour: border style differs by state", async ({ page }) => {
  const style = async (state: string) =>
    page
      .locator(`.strip .cell[data-state="${state}"]`)
      .first()
      .evaluate((el) => getComputedStyle(el).borderTopStyle);
  expect(await style("confirmed")).toBe("solid");
  expect(await style("provisional")).toBe("dashed");
  expect(await style("unknown")).toBe("dotted");
});

test("every day can be reached by keyboard and explained", async ({ page }) => {
  const cell = page.locator('.strip .cell[data-state="provisional"]').first();
  await cell.focus();
  await page.keyboard.press("Enter");
  // In the current export this patient's one provisional controller day carries no count yet.
  await expect(page.getByTestId("detail")).toContainText("no puffs seen so far");
  await expect(page.getByTestId("detail")).toContainText("may still change");
});

test("the table fallback lists the same days", async ({ page }) => {
  await page.getByText("Show as a table").click();
  await expect(page.locator("tbody tr")).toHaveCount(91);
  await expect(page.locator("tbody tr", { hasText: "not known" }).first()).toBeVisible();
});

test("not a medical device is on the page", async ({ page }) => {
  await expect(page.getByText("Not a medical device")).toBeVisible();
});

test("screenshot for the docs", async ({ page }) => {
  test.skip(!process.env.SCREENSHOT, "docs screenshot, only with SCREENSHOT=1");
  await page.setViewportSize({ width: 900, height: 1100 });
  await page.screenshot({ path: "../docs/media/strips.png", fullPage: true });
});
