import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { type AdherenceObservation, CODE_SYSTEM, describe as describeDay, toDay, toDays } from "./adherence";

function obs(over: Partial<AdherenceObservation> & { status: string }): AdherenceObservation {
  return {
    resourceType: "Observation",
    id: "o",
    code: { coding: [{ system: CODE_SYSTEM, code: "rescue-puffs" }] },
    effectivePeriod: { start: "2026-10-05T00:00:00-04:00" },
    ...over,
  };
}

test("final with a number is confirmed, and zero is allowed", () => {
  expect(toDay(obs({ status: "final", valueQuantity: { value: 0 } }))).toMatchObject({
    state: "confirmed",
    puffs: 0,
    atLeast: false,
  });
});

test("final without a number is never drawn as zero", () => {
  expect(toDay(obs({ status: "final" }))).toMatchObject({ state: "unknown", puffs: null });
});

test("preliminary is provisional, and any number is 'at least'", () => {
  expect(toDay(obs({ status: "preliminary", valueQuantity: { value: 3, comparator: ">=" } }))).toMatchObject({
    state: "provisional",
    puffs: 3,
    atLeast: true,
  });
  expect(toDay(obs({ status: "preliminary", valueQuantity: { value: 2 } }))?.atLeast).toBe(true);
  expect(toDay(obs({ status: "preliminary" }))).toMatchObject({ state: "provisional", puffs: null });
});

test("registered is unknown and carries no number", () => {
  expect(toDay(obs({ status: "registered", valueQuantity: { value: 0 } }))).toMatchObject({
    state: "unknown",
    puffs: null,
  });
});

test("amended is confirmed with a changed mark", () => {
  expect(toDay(obs({ status: "amended", valueQuantity: { value: 1 } }))).toMatchObject({
    state: "confirmed",
    changed: true,
  });
});

test("the local day comes from the period start, not from UTC", () => {
  const d = toDay(obs({ status: "final", valueQuantity: { value: 1 }, effectivePeriod: { start: "2026-11-01T00:00:00-04:00" } }));
  expect(d?.date).toBe("2026-11-01");
});

test("controller doses come from the components", () => {
  const d = toDay(
    obs({
      status: "final",
      code: { coding: [{ system: CODE_SYSTEM, code: "controller-puffs" }] },
      valueQuantity: { value: 4 },
      component: [
        { code: { coding: [{ code: "doses-taken" }] }, valueInteger: 2 },
        { code: { coding: [{ code: "doses-scheduled" }] }, valueInteger: 2 },
      ],
    }),
  );
  expect(d).toMatchObject({ role: "controller", dosesTaken: 2, dosesScheduled: 2 });
});

test("an unknown day's words never include a count", () => {
  const d = toDay(obs({ status: "registered" }));
  expect(describeDay(d!)).toMatch(/not known/);
  expect(describeDay(d!)).not.toMatch(/\b0\b|zero/);
});

test("a provisional day touched by a clock jump says why", () => {
  const d = toDay(obs({ status: "preliminary", note: [{ text: "Not confirmed: the sensor's clock jumped during or around this day, so the count cannot be proven complete." }] }));
  expect(d?.clockNote).toBe(true);
  expect(describeDay(d!)).toMatch(/clock jumped.*cannot be proven complete/);
});

test("observations that are not late-sync's are ignored", () => {
  expect(toDay(obs({ status: "final", code: { coding: [{ system: "http://loinc.org", code: "8867-4" }] } }))).toBeNull();
});

// Contract: the pinned late-sync export (fixtures/late-sync-seed-1/PROVENANCE.md).
test("a confirmed controller day with no doses taken says 0 of N, and is not unknown", () => {
  const day = toDay({
    ...obs({ status: "final", valueQuantity: { value: 0 } }),
    code: { coding: [{ system: CODE_SYSTEM, code: "controller-puffs" }] },
    component: [
      { code: { coding: [{ system: CODE_SYSTEM, code: "doses-taken" }] }, valueInteger: 0 },
      { code: { coding: [{ system: CODE_SYSTEM, code: "doses-scheduled" }] }, valueInteger: 2 },
    ],
  } as AdherenceObservation);
  expect(day).toMatchObject({ state: "confirmed", dosesTaken: 0, dosesScheduled: 2 });
  expect(describeDay(day!)).toContain("0 of 2 doses taken");
});

const dir = join(import.meta.dirname, "../../fixtures/late-sync-seed-1");
const bundles = readdirSync(dir)
  .filter((f) => f.startsWith("adherence-") && f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as { entry: { resource: { resourceType: string } }[] });

test("every Observation in the export maps to exactly one day, and zeros only on confirmed days", () => {
  expect(bundles.length).toBe(5);
  for (const bundle of bundles) {
    const observations = bundle.entry
      .map((e) => e.resource)
      .filter((r) => r.resourceType === "Observation") as unknown as AdherenceObservation[];
    expect(observations.length).toBe(182);
    const days = toDays(observations);
    expect(days.length).toBe(182);
    for (const day of days) {
      if (day.state !== "confirmed") expect(day.puffs).not.toBe(0); // only a proven day may say zero
      if (day.state === "unknown") expect(day.puffs).toBeNull();
    }
  }
});

test("the export holds all three states", () => {
  const states = new Set<string>();
  for (const bundle of bundles)
    for (const e of bundle.entry)
      if (e.resource.resourceType === "Observation") {
        const day = toDay(e.resource as unknown as AdherenceObservation);
        if (day) states.add(day.state);
      }
  expect([...states].sort()).toEqual(["confirmed", "provisional", "unknown"]);
});
