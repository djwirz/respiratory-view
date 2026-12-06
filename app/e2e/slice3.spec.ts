import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { launchUrl } from "./launch";

const HAPI = "http://localhost:8082/fhir";
const WITH_LUNG = "7838a42f-5677-d482-c27f-3ea705ad3541"; // 11 FEV1/FVC readings
const NO_LUNG = "714e0bac-10f3-1a43-8fd2-85ac47fb34f7"; // none, and all three day states
const CHANGES = "6fb2a51e-fae8-eea6-d879-27fe6dc70a35"; // the one the update test edits, then restores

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
  await page.locator('.strip .cell[data-state="unknown"]').first().click();
  await expect(page.getByTestId("detail-controller")).toContainText("not known");
  await expect(page.getByTestId("detail-rescue")).toContainText("Source: Observation/adh-rescue-");
});

test("arrow keys move through the grid and there is one tab stop per strip", async ({ page }) => {
  await open(page, NO_LUNG);
  const strip = page.getByRole("group", { name: "controller inhaler, day by day" });
  await expect(strip.locator('.cell[tabindex="0"]')).toHaveCount(1);
  const first = strip.locator(".cell").first();
  await first.focus();
  await page.keyboard.press("ArrowRight"); // next week, same weekday
  const date = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.date);
  expect(date).toBe("2026-08-10");
  await expect(page.getByTestId("detail")).toContainText("2026-08-10");
  await page.keyboard.press("ArrowDown");
  expect(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.date)).toBe("2026-08-11");
});

test("last sync is 'not reported' until late-sync exports it, never a guess", async ({ page }) => {
  await open(page, NO_LUNG);
  await expect(page.getByTestId("controller-sync")).toHaveText("Last sync not reported.");
  await expect(page.getByTestId("rescue-sync")).toHaveText("Last sync not reported.");
});

for (const scheme of ["light", "dark"] as const) {
  test(`no accessibility violations in ${scheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page, WITH_LUNG);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
}

interface Resource {
  resourceType: string;
  id: string;
  status?: string;
  valueQuantity?: unknown;
  dataAbsentReason?: unknown;
  extension?: unknown[];
  device?: { reference: string };
  code?: { coding: { code: string }[] };
}

test("late data landing is marked when the page is refreshed, and a last sync is shown when reported", async ({ page, request }) => {
  const get = async (query: string) =>
    ((await (await request.get(`${HAPI}/${query}`)).json()) as { entry?: { resource: Resource }[] }).entry?.map((e) => e.resource) ?? [];
  const put = async (r: Resource) => {
    const res = await request.put(`${HAPI}/${r.resourceType}/${r.id}`, { data: r, headers: { "Content-Type": "application/fhir+json" } });
    expect(res.ok()).toBeTruthy();
  };
  const provisional = (await get(`Observation?patient=${CHANGES}&status=preliminary&_count=5`))[0];
  const unknown = (await get(`Observation?patient=${CHANGES}&status=registered&_count=5`))[0];
  const device = (await get(`Device?patient=${CHANGES}`)).find((d) => d.id);
  expect(provisional && unknown && device, "the snapshot patient has the states this test changes").toBeTruthy();
  const originals = [provisional, unknown, device] as Resource[];
  const originalCopies = structuredClone(originals);
  try {
    await open(page, CHANGES);
    await expect(page.getByTestId("changes")).toHaveText("");
    // Hand-made, test-only change of the same data: a provisional day becomes confirmed, an unknown day provisional.
    const nowConfirmed = { ...originals[0], status: "final", valueQuantity: { value: 4, unit: "puffs", system: "http://unitsofmeasure.org", code: "{puff}" } } as Resource;
    const nowProvisional = {
      ...originals[1],
      status: "preliminary",
      dataAbsentReason: undefined,
      valueQuantity: { value: 1, comparator: ">=", unit: "puffs", system: "http://unitsofmeasure.org", code: "{puff}" },
    } as Resource;
    const withSync = { ...originals[2], extension: [{ url: "http://example.org/late-sync/StructureDefinition/last-sync", valueDateTime: "2026-10-28T14:00:00-04:00" }] } as Resource;
    await put(nowConfirmed);
    await put(nowProvisional);
    await put(withSync);
    await page.getByRole("button", { name: "Refresh data" }).click();
    await expect(page.getByTestId("changes")).toHaveText("2 days updated since you last looked.");
    await expect(page.locator(".cell.updated")).toHaveCount(2);
    await page.locator(".cell.updated").first().click();
    await expect(page.getByTestId("detail")).toContainText("Updated since you last looked.");
    await page.getByRole("button", { name: "Refresh data" }).click();
    await expect(page.getByTestId("changes")).toHaveText("No changes since you last looked.");
    await expect(page.locator(".cell.updated")).toHaveCount(0);
    // Last sync appears for the role whose Device now reports it, with the caveat.
    await expect(page.getByText(/Last sync: 2026-10-28 \(\d+ days? before the record ends\)\. A sync does not mean every puff arrived\./)).toHaveCount(1);
  } finally {
    for (const r of originalCopies) await put(r);
  }
});

test("screenshot for the docs", async ({ page }) => {
  test.skip(!process.env.SCREENSHOT, "docs screenshot, only with SCREENSHOT=1");
  await page.setViewportSize({ width: 900, height: 1500 });
  await open(page, WITH_LUNG);
  await page.locator('.strip .cell[data-state="provisional"]').first().click();
  await page.screenshot({ path: "../docs/media/lung-and-detail.png", fullPage: true });
});
