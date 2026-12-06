import { expect, test } from "vitest";
import type { Day } from "./adherence";
import { layout } from "./grid";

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
