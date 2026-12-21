import { readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { type APIRequestContext, expect, test } from "@playwright/test";
import { cells, strip, updatedCells } from "./grid";
import { launchUrl } from "./launch";

const HAPI = "http://localhost:8082/fhir";
const WITH_LUNG = "7838a42f-5677-d482-c27f-3ea705ad3541"; // 11 FEV1/FVC readings
const NO_LUNG = "714e0bac-10f3-1a43-8fd2-85ac47fb34f7"; // none, and all three day states
const CHANGES = "6fb2a51e-fae8-eea6-d879-27fe6dc70a35"; // the one the late-data test loads an earlier then a later export for

async function open(page: import("@playwright/test").Page, patient: string) {
  await page.goto(launchUrl(patient));
  await expect(page.getByTestId("controller-figure")).toBeVisible({ timeout: 30_000 });
}

test("lung function shows each reading as a point, with no line and no verdict", async ({ page }) => {
  await open(page, WITH_LUNG);
  await expect(page.getByTestId("lung-point")).toHaveCount(11);
  const summary = await page.getByTestId("lung-summary").innerText();
  expect(summary).toContain("11 readings. Latest: 74.9% FEV1/FVC on 2026-05-22");
  expect(summary).not.toMatch(/low|high|worse|better|normal|decline|risk|trend/i);
  await expect(page.getByTestId("adherence-band")).toBeVisible();
  await page.getByTestId("lung-point").last().click();
  await expect(page.getByTestId("lung-detail")).toContainText("Observation/");
});

test("a patient with no readings is told so, not shown an empty chart", async ({ page }) => {
  await open(page, NO_LUNG);
  await expect(page.getByTestId("lung-summary")).toHaveText("No lung-function readings in this record.");
  await expect(page.getByTestId("lung-point")).toHaveCount(0);
});

test("selecting a day explains both inhalers and names the source", async ({ page }) => {
  await open(page, NO_LUNG);
  await cells(page, "not-known").first().click();
  await expect(page.getByTestId("detail-controller")).toContainText("not known");
  await expect(page.getByTestId("detail-rescue")).toContainText("Source: Observation/adh-rescue-");
});

test("one tab stop per strip; arrows move focus without selecting, Enter selects", async ({ page }) => {
  await open(page, NO_LUNG);
  const grid = strip(page);
  await expect(grid.locator('[role="gridcell"][tabindex="0"]')).toHaveCount(1);
  await grid.locator('[role="gridcell"]').first().focus();
  await page.keyboard.press("ArrowRight"); // next week, same weekday
  await expect(grid.locator('[data-key="2026-08-10"]')).toBeFocused();
  await expect(page.getByTestId("detail")).not.toContainText("2026-08-10"); // focus alone does not select
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("detail")).toContainText("2026-08-10");
  await expect(grid.locator('[data-key="2026-08-10"]')).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowDown");
  await expect(grid.locator('[data-key="2026-08-11"]')).toBeFocused();
});

test("both strips pass axe, and at 360 px the page does not scroll sideways", async ({ page }) => {
  await open(page, NO_LUNG);
  for (const width of [900, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(strip(page)).toBeVisible();
    // Both grids; `label` is a property of pb-grid, not an attribute, so select the element.
    await expect(page.locator("pb-grid")).toHaveCount(2);
    const axe = await new AxeBuilder({ page }).include("pb-grid").analyze();
    expect(axe.violations, `at ${width} px`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test("last sync comes from the Device, one date per sensor, with the caveat", async ({ page }) => {
  await open(page, NO_LUNG);
  // Dates are late-sync's last-sync values for this patient's two sensors (fixtures PROVENANCE.md).
  await expect(page.getByTestId("controller-sync")).toHaveText(
    "Last sync: 2026-09-27 (35 days before the record ends). A sync does not mean every puff arrived.",
  );
  await expect(page.getByTestId("rescue-sync")).toHaveText(
    "Last sync: 2026-11-04 (3 days after the record ends). A sync does not mean every puff arrived.",
  );
});

test("the last sync day is the local day: 01:12 UTC on 5 November shows as 4 November", async ({ page }) => {
  await open(page, WITH_LUNG);
  // This sensor's last sync is 2026-11-04T20:12-05:00 (= 2026-11-05T01:12Z); late-sync writes the local offset (its ADR 0015).
  await expect(page.getByTestId("rescue-sync")).toHaveText(/^Last sync: 2026-11-04 \(3 days after the record ends\)/);
  await expect(page.getByTestId("controller-sync")).toHaveText(/^Last sync: 2026-11-02 /);
});

test("a Device with no last-sync extension says so, and the other sensor still shows its date", async ({ page, request }) => {
  const devices = readSet(FIXTURES, NO_LUNG).filter((r) => r.resourceType === "Device");
  const target = devices[0] as Resource; // either sensor will do: the other must still show its date
  const stripped = { ...target, extension: (target.extension ?? []).filter((e) => !e.url.endsWith("/last-sync")) };
  try {
    const put = await request.put(`${HAPI}/Device/${target.id}`, { data: stripped, headers: { "Content-Type": "application/fhir+json" } });
    expect(put.ok()).toBeTruthy();
    await open(page, NO_LUNG);
    const texts = [await page.getByTestId("controller-sync").innerText(), await page.getByTestId("rescue-sync").innerText()];
    expect(texts.filter((t) => t === "Last sync not reported.")).toHaveLength(1);
    expect(texts.filter((t) => t.startsWith("Last sync: 20"))).toHaveLength(1);
  } finally {
    await loadSet(request, FIXTURES); // put the full set back for the other tests
  }
});

for (const scheme of ["light", "dark"] as const) {
  test(`no accessibility violations in ${scheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page, WITH_LUNG);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
}

const FIXTURES = join(process.cwd(), "..", "fixtures", "late-sync-seed-1");

interface Resource {
  resourceType: string;
  id: string;
  status?: string;
  valueQuantity?: { value?: number; comparator?: string };
  component?: { code?: { coding?: { code?: string }[] }; valueInteger?: number; valueQuantity?: { value?: number } }[];
  extension?: { url: string; valueDateTime?: string }[];
}

function readSet(directory: string, patient: string): Resource[] {
  const bundle = JSON.parse(readFileSync(join(directory, `adherence-${patient}.json`), "utf8")) as { entry: { resource: Resource }[] };
  return bundle.entry.map((e) => e.resource);
}

/** What the reader would see for a day: state, count, and doses. The same idea as the app's fingerprint. */
function seen(o: Resource): string {
  const doses = o.component?.find((c) => c.code?.coding?.some((k) => k.code === "doses-taken"));
  return [o.status, o.valueQuantity?.value ?? "-", o.valueQuantity?.comparator ?? "", doses?.valueInteger ?? doses?.valueQuantity?.value ?? "-"].join(":");
}

async function loadSet(request: APIRequestContext, directory: string) {
  for (const patient of [WITH_LUNG, NO_LUNG, CHANGES, "41b93c2f-0d7e-b679-b7a8-98d62e9ece54", "abf523c9-3ff5-61a6-f2c7-d85a8be97a82"]) {
    const res = await request.post(HAPI, {
      data: readFileSync(join(directory, `adherence-${patient}.json`)),
      headers: { "Content-Type": "application/fhir+json" },
    });
    expect(res.ok(), `loading ${directory}`).toBeTruthy();
  }
}

test("late data lands: load an earlier export, then a later one, and the changed days are marked", async ({ page, request }) => {
  const early = join(FIXTURES, "as-of", "2026-09-15");
  const later = join(FIXTURES, "as-of", "2026-10-22");
  // The days that differ between the two exports, worked out from the files themselves.
  const before = new Map(readSet(early, CHANGES).filter((r) => r.resourceType === "Observation").map((r) => [r.id, seen(r)]));
  const changed = readSet(later, CHANGES).filter((r) => r.resourceType === "Observation" && before.has(r.id) && before.get(r.id) !== seen(r));
  expect(changed.length, "the two exports differ for this patient").toBeGreaterThan(10);
  const device = readSet(later, CHANGES).filter((r) => r.resourceType === "Device");
  expect(device.every((d) => d.extension?.some((e) => e.url.endsWith("/last-sync")))).toBeTruthy();
  try {
    await loadSet(request, early);
    await open(page, CHANGES);
    await expect(page.getByTestId("changes")).toHaveText("");
    await loadSet(request, later);
    await page.getByRole("button", { name: "Refresh data" }).click();
    await expect(page.getByTestId("changes")).toHaveText(`${changed.length} days updated since you last looked.`);
    await expect(updatedCells(page)).toHaveCount(changed.length);
    await updatedCells(page).first().click();
    await expect(page.getByTestId("detail")).toContainText("Updated since you last looked.");
    // Last sync now comes from the later export, one date per sensor.
    const dates = device.map((d) => d.extension?.find((e) => e.url.endsWith("/last-sync"))?.valueDateTime?.slice(0, 10) as string);
    for (const date of dates) await expect(page.getByText(new RegExp(`Last sync: ${date} `))).toHaveCount(1);
    await page.getByRole("button", { name: "Refresh data" }).click();
    await expect(page.getByTestId("changes")).toHaveText("No changes since you last looked.");
    await expect(updatedCells(page)).toHaveCount(0);
  } finally {
    await loadSet(request, FIXTURES); // put the full set back for the other tests
  }
});

test("screenshot for the docs", async ({ page }) => {
  test.skip(!process.env.SCREENSHOT, "docs screenshot, only with SCREENSHOT=1");
  await page.setViewportSize({ width: 900, height: 1500 });
  await open(page, WITH_LUNG);
  await cells(page, "provisional").first().click();
  await page.screenshot({ path: "../docs/media/lung-and-detail.png", fullPage: true });
});

test("screenshots of late data landing, for the docs", async ({ page, request }) => {
  test.skip(!process.env.SCREENSHOT, "docs screenshots, only with SCREENSHOT=1");
  await page.setViewportSize({ width: 900, height: 1100 });
  try {
    await loadSet(request, join(FIXTURES, "as-of", "2026-09-15"));
    await open(page, CHANGES);
    await page.screenshot({ path: "../docs/media/late-before.png", clip: { x: 0, y: 0, width: 900, height: 900 } });
    await loadSet(request, join(FIXTURES, "as-of", "2026-10-22"));
    await page.getByRole("button", { name: "Refresh data" }).click();
    await expect(updatedCells(page).first()).toBeVisible();
    await page.screenshot({ path: "../docs/media/late-after.png", clip: { x: 0, y: 0, width: 900, height: 900 } });
  } finally {
    await loadSet(request, FIXTURES);
  }
});
