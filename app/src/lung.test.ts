import { expect, test } from "vitest";
import { fraction, sayLatest, toReadings } from "./lung";

const obs = (id: string, date: string, value: number, extra = {}) => ({
  resourceType: "Observation",
  id,
  effectiveDateTime: `${date}T10:00:00Z`,
  code: { coding: [{ system: "http://loinc.org", code: "19926-5" }] },
  valueQuantity: { value, unit: "%" },
  ...extra,
});

test("readings are sorted by date and only the FEV1/FVC code counts", () => {
  const readings = toReadings([
    obs("b", "2026-01-09", 65.8),
    obs("a", "2024-02-09", 81.9),
    { ...obs("x", "2025-01-01", 70), code: { coding: [{ system: "http://loinc.org", code: "8867-4" }] } },
    obs("e", "2025-02-02", 60, { status: "entered-in-error" }),
  ]);
  expect(readings.map((r) => r.ref)).toEqual(["Observation/a", "Observation/b"]);
});

test("an observation without a number is not a reading, never a zero", () => {
  expect(toReadings([{ ...obs("n", "2026-01-01", 0), valueQuantity: {} }])).toEqual([]);
});

test("the latest reading is described, with its age and no judgement", () => {
  const text = sayLatest(toReadings([obs("a", "2025-02-14", 73.5), obs("b", "2026-05-22", 74.9)]), "2026-11-01");
  expect(text).toBe("2 readings. Latest: 74.9% FEV1/FVC on 2026-05-22, 5 months before the adherence record ends.");
  expect(text).not.toMatch(/low|high|worse|better|normal|decline|risk/i);
});

test("no readings is said plainly", () => {
  expect(sayLatest([], "2026-11-01")).toBe("No lung-function readings in this record.");
});

test("fraction places a date between two dates and clamps", () => {
  expect(fraction("2026-01-01", "2026-01-01", "2026-01-11")).toBe(0);
  expect(fraction("2026-01-06", "2026-01-01", "2026-01-11")).toBe(0.5);
  expect(fraction("2030-01-01", "2026-01-01", "2026-01-11")).toBe(1);
});
