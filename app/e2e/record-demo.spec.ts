import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { launchUrl } from "./launch";

// Records docs/media/demo.webm: the real flow on synthetic data, with captions.
// Only runs with RECORD=1, so CI never does. Needs the stack and the cohort (scripts/demo.sh), and
// no model key in the summary container: the summary box must show its honest "unavailable" state.
//   ANTHROPIC_API_KEY= RECORD=1 npx playwright test e2e/record-demo.spec.ts
// (An empty value in the shell beats a key in an untracked .env, which Compose would otherwise read.)

const HAPI = "http://localhost:8082/fhir";
const FIXTURES = join(process.cwd(), "..", "fixtures", "late-sync-seed-1");
const PATIENTS = [
  "7838a42f-5677-d482-c27f-3ea705ad3541", // 11 lung readings
  "714e0bac-10f3-1a43-8fd2-85ac47fb34f7",
  "6fb2a51e-fae8-eea6-d879-27fe6dc70a35", // changes between the two exports
  "41b93c2f-0d7e-b679-b7a8-98d62e9ece54",
  "abf523c9-3ff5-61a6-f2c7-d85a8be97a82",
];
const WITH_LUNG = PATIENTS[0] as string;
const CHANGES = PATIENTS[2] as string;

async function loadSet(page: Page, directory: string) {
  for (const patient of PATIENTS) {
    const res = await page.request.post(HAPI, {
      data: readFileSync(join(directory, `adherence-${patient}.json`)),
      headers: { "Content-Type": "application/fhir+json" },
    });
    expect(res.ok(), `loading ${directory}`).toBeTruthy();
  }
}

// A caption bar drawn over the page, outside the app's own markup, at the foot of the window.
async function caption(page: Page, text: string, ms: number) {
  await page.evaluate((t) => {
    let bar = document.getElementById("demo-caption");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "demo-caption";
      bar.setAttribute("style", "position:fixed;left:0;right:0;bottom:0;z-index:99999;padding:12px 24px;background:#111;color:#fff;font:600 17px system-ui,sans-serif;text-align:center");
      document.body.appendChild(bar);
    }
    bar.textContent = t;
  }, text);
  await page.waitForTimeout(ms);
}

async function open(page: Page, patient: string) {
  await page.goto(launchUrl(patient));
  await expect(page.getByTestId("controller-figure")).toBeVisible({ timeout: 30_000 });
}

test("record the demo", async ({ browser }) => {
  test.skip(!process.env.RECORD, "recording, only with RECORD=1");
  test.setTimeout(240_000);
  const dir = join(process.cwd(), "test-results", "demo-video");
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir, size: { width: 1280, height: 800 } } });
  const page = await context.newPage();
  try {
    await loadSet(page, join(FIXTURES, "as-of", "2026-09-15"));
    await page.goto("http://localhost:8091/");
    await caption(page, "SMART launch: the self-hosted launcher, in front of a local HAPI server. Synthetic patients only.", 3500);

    await open(page, WITH_LUNG);
    await page.evaluate(() => window.scrollTo(0, 0));
    await caption(page, "Launched with a SMART token for one patient. Not a medical device; gives no clinical advice.", 4000);

    await page.getByTestId("controller-figure").scrollIntoViewIfNeeded();
    await caption(page, "Controller and rescue strips. Each figure says how many days it rests on.", 4000);
    await page.locator('.strip .cell[data-state="unknown"]').first().scrollIntoViewIfNeeded();
    await caption(page, "Confirmed, provisional and not-known days differ by shape and pattern, not colour alone.", 4500);
    await page.locator('.strip .cell[data-state="unknown"]').first().click();
    await caption(page, "A day with no sync is 'not known'. It is never shown, or counted, as zero.", 4500);
    await page.locator('.strip .cell[data-state="provisional"]').first().click();
    await caption(page, "Day detail: both inhalers, the state, and the source record it came from.", 4500);

    await page.getByTestId("lung-summary").scrollIntoViewIfNeeded();
    await caption(page, "Lung function: each reading is a point. No line, no verdict.", 4000);
    await page.getByTestId("lung-point").last().click();
    await caption(page, "A reading names its source record.", 3500);

    await page.getByTestId("controller-sync").scrollIntoViewIfNeeded();
    await caption(page, "Last sync, one date per sensor. A sync does not mean every puff arrived.", 4500);

    // Late data lands, on the patient whose record differs between two late-sync exports.
    await open(page, CHANGES);
    await caption(page, "Late data lands. This is the record as late-sync knew it on 2026-09-15.", 4000);
    await loadSet(page, join(FIXTURES, "as-of", "2026-10-22"));
    await caption(page, "Meanwhile a later export (2026-10-22) is loaded into the server...", 3000);
    await page.getByRole("button", { name: "Refresh data" }).click();
    await expect(page.locator(".cell.updated").first()).toBeVisible();
    await page.getByTestId("changes").scrollIntoViewIfNeeded();
    await caption(page, "...and Refresh marks every changed day 'updated'. The last sync moves too.", 5000);
    await page.locator(".cell.updated").first().click();
    await caption(page, "The day's detail says it was updated since you last looked.", 4000);

    // The summary box, with no model key in the service.
    await page.getByRole("button", { name: "Summarise" }).scrollIntoViewIfNeeded();
    await caption(page, "The summary box. This recording was made with no model key, so no model was called.", 3500);
    await page.getByRole("button", { name: "Summarise" }).click();
    await expect(page.getByTestId("summary-state")).toContainText("not available right now");
    await caption(page, "It says so plainly: 'not available right now'. The strips stand alone.", 5000);
  } finally {
    await loadSet(page, FIXTURES); // put the full export back
    const video = page.video();
    await context.close();
    if (video) {
      mkdirSync("../docs/media", { recursive: true });
      copyFileSync(await video.path(), "../docs/media/demo.webm");
    }
  }
});
