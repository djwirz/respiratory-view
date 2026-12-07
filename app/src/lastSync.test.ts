import { expect, test } from "vitest";
import type { Day } from "./adherence";
import { LAST_SYNC_URL, lastSyncByRole, lastSyncOf, sayLastSync } from "./lastSync";

const day = (role: "controller" | "rescue", deviceId: string): Day => ({
  date: "2026-10-01",
  role,
  state: "confirmed",
  changed: false,
  puffs: 1,
  atLeast: false,
  dosesTaken: null,
  dosesScheduled: null,
  clockNote: false,
  deviceId,
});

test("reads the last sync from the Device extension", () => {
  const device = { id: "d1", extension: [{ url: LAST_SYNC_URL, valueDateTime: "2026-10-28T14:00:00-04:00" }] };
  expect(lastSyncOf(device).at).toBe("2026-10-28T14:00:00-04:00");
});

test("a Device that does not say gives 'not reported', not a guess", () => {
  expect(lastSyncOf({ id: "d1" }).at).toBeNull();
  expect(lastSyncOf({ extension: [{ url: LAST_SYNC_URL, valueDateTime: "soon" }] }).at).toBeNull();
  expect(sayLastSync({ at: null }, "2026-11-01")).toBe("Last sync not reported.");
});

test("each role finds its own sensor through the Observations' device reference", () => {
  const devices = [
    { id: "c", extension: [{ url: LAST_SYNC_URL, valueDateTime: "2026-10-28T10:00:00Z" }] },
    { id: "r" },
  ];
  const result = lastSyncByRole(devices, [day("controller", "c"), day("rescue", "r")]);
  expect(result.controller.at).toBe("2026-10-28T10:00:00Z");
  expect(result.rescue.at).toBeNull();
});

test("the sentence gives the gap and the caveat", () => {
  expect(sayLastSync({ at: "2026-10-28T10:00:00Z" }, "2026-11-01")).toBe(
    "Last sync: 2026-10-28 (4 days before the record ends). A sync does not mean every puff arrived.",
  );
});

test("a sync on or after the last day of the record is said as it is", () => {
  expect(sayLastSync({ at: "2026-11-01T10:00:00Z" }, "2026-11-01")).toContain("(the last day of the record)");
  expect(sayLastSync({ at: "2026-11-04T21:02:00+00:00" }, "2026-11-01")).toContain("(3 days after the record ends)");
});

test("the day is the local day late-sync wrote, not the UTC day (late-sync ADR 0015)", () => {
  // 01:12 UTC on the 5th is 20:12 on the 4th in New York; the Device carries the local offset.
  expect(sayLastSync({ at: "2026-11-04T20:12:00-05:00" }, "2026-11-01")).toContain("Last sync: 2026-11-04 (3 days after");
});
