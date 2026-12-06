import { expect, test } from "vitest";
import type { Day } from "./adherence";
import { confirmedThrough, controllerFigure, rescueFigure, sayRescue, sayShare } from "./figures";

function day(date: string, over: Partial<Day>): Day {
  return {
    date,
    role: "rescue",
    state: "confirmed",
    changed: false,
    puffs: 0,
    atLeast: false,
    dosesTaken: null,
    dosesScheduled: null,
    clockNote: false,
    ...over,
  };
}

test("rescue figure counts confirmed days only and says how many", () => {
  const days = [
    day("2026-10-01", { puffs: 2 }),
    day("2026-10-02", { puffs: 0 }),
    day("2026-10-03", { state: "provisional", puffs: 5, atLeast: true }),
    day("2026-10-04", { state: "unknown", puffs: null }),
  ];
  const f = rescueFigure(days);
  expect(f).toMatchObject({ puffs: 2, daysUsed: 1, confirmedDays: 2, totalDays: 4 });
  expect(sayRescue(f)).toContain("based on 2 of 4 days");
});

test("an all-unknown record gives no figure, not zero", () => {
  const days = [day("2026-10-01", { state: "unknown", puffs: null })];
  expect(sayRescue(rescueFigure(days))).toMatch(/No confirmed day/);
  expect(controllerFigure(days).share).toBeNull();
  expect(sayShare(controllerFigure(days))).toMatch(/No confirmed day/);
});

test("controller share uses confirmed days with doses", () => {
  const days = [
    day("2026-10-01", { role: "controller", puffs: 4, dosesTaken: 2, dosesScheduled: 2 }),
    day("2026-10-02", { role: "controller", puffs: 2, dosesTaken: 1, dosesScheduled: 2 }),
    day("2026-10-03", { role: "controller", state: "provisional", puffs: 2, atLeast: true, dosesTaken: 1, dosesScheduled: 2 }),
  ];
  const f = controllerFigure(days);
  expect(f).toMatchObject({ dosesTaken: 3, dosesScheduled: 4, confirmedDays: 2, totalDays: 3 });
  expect(sayShare(f)).toContain("based on 2 of 3 days");
});

test("confirmed through names the last confirmed day and the days after it", () => {
  const days = [
    day("2026-10-01", {}),
    day("2026-10-02", {}),
    day("2026-10-03", { state: "provisional", puffs: null }),
    day("2026-10-04", { state: "unknown", puffs: null }),
  ];
  expect(confirmedThrough(days)).toEqual({ date: "2026-10-02", laterUnconfirmed: 2 });
  expect(confirmedThrough([day("2026-10-01", { state: "unknown", puffs: null })])).toBeNull();
});
