import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { launchUrl } from "./launch";

const HAPI = "http://localhost:8082/fhir";
const PATIENT = "714e0bac-10f3-1a43-8fd2-85ac47fb34f7";
const SERVICE = "http://localhost:8092/summary";

async function open(page: import("@playwright/test").Page) {
  await page.goto(launchUrl(PATIENT));
  await expect(page.getByTestId("controller-figure")).toBeVisible({ timeout: 30_000 });
}

async function rescueRef(page: import("@playwright/test").Page): Promise<string> {
  const code = encodeURIComponent("http://example.org/late-sync/CodeSystem/inhaler-use|rescue-puffs");
  const bundle = await (await page.request.get(`${HAPI}/Observation?patient=${PATIENT}&code=${code}&_count=1`)).json();
  return `Observation/${bundle.entry[0].resource.id}`;
}

test("with no model key the real service says unavailable and the strips stand alone", async ({ page }) => {
  await open(page);
  const reply = page.waitForResponse((r) => r.url() === SERVICE && r.request().method() === "POST");
  await page.getByRole("button", { name: "Summarise" }).click();
  const response = await reply; // got through the launcher's token check and the CORS rules
  expect(response.status()).toBe(200);
  expect((await response.json()).status).toBe("unavailable");
  await expect(page.getByTestId("summary-state")).toContainText("not available right now");
  await expect(page.getByTestId("controller-figure")).toBeVisible();
});

test("a summary shows only figures the app can find and count itself", async ({ page }) => {
  await open(page);
  const ref = await rescueRef(page);
  let seen: { auth: string | undefined; body: string | null } | null = null;
  await page.route(SERVICE, async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "POST" } });
    seen = { auth: request.headers().authorization, body: request.postData() };
    const claim = (measure: string, value: string, refs: string[]) => ({ measure, value, unit: "days", date: null, refs });
    await route.fulfill({
      status: 200,
      headers: { "access-control-allow-origin": "*" },
      json: {
        status: "answered",
        text: "Rescue use was confirmed on 91 days.",
        claims_dropped: 0,
        claims: [
          claim("rescue-confirmed-days", "91", [ref]), // true
          claim("rescue-confirmed-days", "90", [ref]), // wrong number
          claim("rescue-unknown-days", "0", ["Observation/made-up"]), // not in the record
        ],
      },
    });
  });
  await page.getByRole("button", { name: "Summarise" }).click();
  await expect(page.getByTestId("summary-claims").locator("> li")).toHaveCount(1);
  await expect(page.getByTestId("summary-claims")).toContainText("Rescue inhaler: 91 confirmed days.");
  await expect(page.getByTestId("summary-hidden")).toContainText("2 figures could not be checked");
  await expect(page.getByTestId("summary-text")).toHaveCount(0); // text is held back when any figure failed
  expect(seen).toEqual({ auth: expect.stringMatching(/^Bearer .+/), body: null }); // token only, no patient sent
});

test("when every figure checks out the written text is shown too, and a source opens its day", async ({ page }) => {
  await open(page);
  const ref = await rescueRef(page);
  await page.route(SERVICE, async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "POST" } });
    await route.fulfill({
      status: 200,
      headers: { "access-control-allow-origin": "*" },
      json: { status: "answered", text: "Rescue use was confirmed on 91 days.", claims_dropped: 0, claims: [{ measure: "rescue-confirmed-days", value: "91", unit: "days", date: null, refs: [ref] }] },
    });
  });
  await page.getByRole("button", { name: "Summarise" }).click();
  await expect(page.getByTestId("summary-text")).toHaveText("Rescue use was confirmed on 91 days.");
  await page.getByText("1 source record").click();
  const axe = await new AxeBuilder({ page }).include('[data-testid="summary"]').analyze();
  expect(axe.violations).toEqual([]);
  await page.getByRole("button", { name: /^rescue 20/ }).click();
  await expect(page.getByTestId("detail-rescue")).toContainText(`Source: ${ref}`);
});
