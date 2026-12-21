import { expect, test } from "vitest";
import type { Day } from "./adherence";
import { layout, toGridCells } from "./grid";

const d = (date: string): Day => ({
  date,
  role: "rescue",
  state: "confirmed",
  changed: false,
  puffs: 0,
  atLeast: false,
  dosesTaken: null,
  dosesScheduled: null,
  clockNote: false,
});

test("91 days starting on a Monday make exactly 13 weeks", () => {
  const days: Day[] = [];
  const start = new Date("2026-08-03T00:00:00Z");
  for (let i = 0; i < 91; i++) days.push(d(new Date(start.getTime() + i * 86400000).toISOString().slice(0, 10)));
  const grid = layout(days);
  expect(grid?.weeks).toBe(13);
  expect(grid?.cells.length).toBe(91);
  expect(grid?.cells[0]).toMatchObject({ week: 0, weekday: 0, date: "2026-08-03" });
});

test("a record that starts midweek is padded to the Monday before", () => {
  const grid = layout([d("2026-08-05"), d("2026-08-06")]);
  expect(grid?.cells[0]).toMatchObject({ date: "2026-08-03", day: null });
  expect(grid?.cells[2]).toMatchObject({ date: "2026-08-05" });
  expect(grid?.cells[2]?.day).not.toBeNull();
});

test("no days, no grid", () => {
  expect(layout([])).toBeNull();
});

const day = (date: string, over: Partial<Day>): Day => ({ ...d(date), ...over });

test("a not-known day, with or without an Observation, is '?' with no shade, never zero", () => {
  const days = [day("2026-08-03", { state: "confirmed", puffs: 0 }), day("2026-08-05", { state: "unknown", puffs: null })];
  const out = toGridCells(days, "rescue", new Set());
  const byKey = new Map(out?.cells.map((c) => [c.key, c]));
  expect(byKey.get("2026-08-03")).toMatchObject({ state: "confirmed", mark: "0" }); // a proven zero is a zero
  expect(byKey.get("2026-08-04")).toMatchObject({ state: "not-known", mark: "?", level: 0 }); // no Observation
  expect(byKey.get("2026-08-05")).toMatchObject({ state: "not-known", mark: "?", level: 0 });
  expect(byKey.get("2026-08-04")?.label).toMatch(/not known/);
});

test("provisional marks say 'at least', or '…' when nothing was seen", () => {
  const days = [
    day("2026-08-03", { state: "provisional", puffs: 2, atLeast: true }),
    day("2026-08-04", { state: "provisional", puffs: null }),
  ];
  const out = toGridCells(days, "rescue", new Set());
  expect(out?.cells.map((c) => [c.state, c.mark, c.level])).toEqual([
    ["provisional", "≥2", 0],
    ["provisional", "…", 0],
  ]);
});

test("amended and updated flags, and the updated sentence in the label", () => {
  const days = [day("2026-08-03", { puffs: 3, changed: true }), day("2026-08-04", { puffs: 1 })];
  const out = toGridCells(days, "rescue", new Set(["rescue|2026-08-04", "controller|2026-08-03"]));
  expect(out?.cells[0]).toMatchObject({ amended: true, updated: false });
  expect(out?.cells[1]).toMatchObject({ amended: false, updated: true });
  expect(out?.cells[1]?.label).toContain("Updated since you last looked.");
  expect(out?.cells[0]?.label).not.toContain("Updated");
});

test("places and week labels: Monday first, padding before the first day gets no cell", () => {
  const out = toGridCells([day("2026-08-05", {}), day("2026-08-12", {})], "rescue", new Set());
  expect(out?.cells[0]).toMatchObject({ key: "2026-08-05", row: 2, column: 0 });
  expect(out?.columns).toEqual(["3 Aug", "10 Aug"]);
  expect(out?.cells.every((c) => c.key >= "2026-08-05")).toBe(true);
});

test("only the asked role's days are used", () => {
  const out = toGridCells([day("2026-08-03", { role: "controller", puffs: 5, dosesTaken: 2, dosesScheduled: 2 })], "rescue", new Set());
  expect(out?.cells[0]).toMatchObject({ state: "not-known", mark: "?" });
});
