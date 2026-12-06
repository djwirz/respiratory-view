import { expect, test, type APIRequestContext } from "@playwright/test";
import { launchUrl } from "./launch";

const HAPI = "http://localhost:8082/fhir";

interface Found {
  id: string;
  family: string;
}

// An asthma patient from the cohort, found by condition so the test doesn't hard-code an id.
async function asthmaPatient(request: APIRequestContext): Promise<Found> {
  const found = await request.get(`${HAPI}/Condition?code=195967001&_count=1`);
  const bundle = (await found.json()) as { entry?: { resource: { subject: { reference: string } } }[] };
  const ref = bundle.entry?.[0]?.resource.subject.reference;
  expect(ref, "the cohort is loaded (uv run load-cohort)").toBeTruthy();
  const id = (ref as string).replace("Patient/", "");
  const patient = (await (await request.get(`${HAPI}/Patient/${id}`)).json()) as {
    name: { family: string }[];
  };
  return { id, family: patient.name[0]?.family ?? "" };
}

test("a launch from the launcher opens the app on the chosen patient", async ({ page, request }) => {
  const patient = await asthmaPatient(request);
  await page.goto(launchUrl(patient.id));
  await expect(page.getByTestId("patient")).toContainText(patient.family, { timeout: 30_000 });
});

test("opening the launch page without a launcher explains itself", async ({ page }) => {
  await page.goto("/launch.html");
  await expect(page.locator("#status")).toContainText("SMART launcher");
});

test("the app asks the launcher for read scopes only", async ({ page, request }) => {
  const patient = await asthmaPatient(request);
  const authorize = page.waitForRequest((r) => r.url().includes("/auth/authorize"));
  await page.goto(launchUrl(patient.id));
  const scope = new URL((await authorize).url()).searchParams.get("scope") ?? "";
  expect(scope).not.toBe("");
  for (const s of scope.split(" ")) {
    expect(s === "launch" || /^patient\/[A-Za-z]+\.read$/.test(s), `scope ${s}`).toBe(true);
  }
});
