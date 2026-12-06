import { expect, test } from "vitest";
import type { Day } from "./adherence";
import { changedSince, snapshotOf } from "./changes";

const day = (date: string, over: Partial<Day>): Day => ({
  date,
  role: "rescue",
  state: "unknown",
  changed: false,
  puffs: null,
  atLeast: false,
  dosesTaken: null,
  dosesScheduled: null,
  clockNote: false,
  ...over,
});

test("the first look marks nothing", () => {
  expect(changedSince(null, [day("2026-10-01", {})]).size).toBe(0);
});

test("a day that moved from unknown to provisional to confirmed is marked each time", () => {
  const first = [day("2026-10-01", {})];
  const second = [day("2026-10-01", { state: "provisional", puffs: 2, atLeast: true })];
  expect([...changedSince(snapshotOf(first), second)]).toEqual(["rescue|2026-10-01"]);
  const third = [day("2026-10-01", { state: "confirmed", puffs: 3 })];
  expect([...changedSince(snapshotOf(second), third)]).toEqual(["rescue|2026-10-01"]);
});

test("an unchanged day is not marked", () => {
  const days = [day("2026-10-01", { state: "confirmed", puffs: 0 })];
  expect(changedSince(snapshotOf(days), days).size).toBe(0);
});
