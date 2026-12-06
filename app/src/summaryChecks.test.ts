import { expect, test, vi } from "vitest";
import type { Day } from "./adherence";
import type { LungReading } from "./lung";
import { type SummaryClaim, type SummaryResponse, checkClaims, requestSummary, verifyClaim } from "./summaryChecks";

function day(date: string, role: Day["role"], state: Day["state"], puffs: number | null, extra: Partial<Day> = {}): Day {
  return {
    date, role, state, changed: false, puffs, atLeast: state === "provisional" && puffs !== null,
    dosesTaken: null, dosesScheduled: null, clockNote: false, ref: `Observation/${role}-${date}`, ...extra,
  };
}

const days: Day[] = [
  day("2026-10-01", "rescue", "confirmed", 2),
  day("2026-10-02", "rescue", "confirmed", 0),
  day("2026-10-03", "rescue", "provisional", null),
  day("2026-10-04", "rescue", "unknown", null),
  day("2026-10-01", "controller", "confirmed", 2, { dosesTaken: 2, dosesScheduled: 2 }),
  day("2026-10-02", "controller", "unknown", null),
];
const readings: LungReading[] = [
  { ref: "Observation/l1", date: "2026-05-01", value: 71, unit: "%" },
  { ref: "Observation/l2", date: "2026-09-01", value: 68.5, unit: "%" },
];

function claim(measure: string, value: string, refs: string[], date: string | null = null): SummaryClaim {
  return { measure, value, unit: null, date, refs };
}

test("a count that matches the record and cites days of that role and state is shown", () => {
  const v = verifyClaim(claim("rescue-confirmed-days", "2", ["Observation/rescue-2026-10-01"]), days, readings);
  expect(v).toEqual({ ok: true, sentence: "Rescue inhaler: 2 confirmed days." });
});

test("a count the app can count differently is hidden", () => {
  expect(verifyClaim(claim("rescue-confirmed-days", "3", ["Observation/rescue-2026-10-01"]), days, readings).ok).toBe(false);
});

test("a reference the app does not hold is hidden, not guessed at", () => {
  const v = verifyClaim(claim("rescue-confirmed-days", "2", ["Observation/made-up"]), days, readings);
  expect(v).toMatchObject({ ok: false });
});

test("a reference to a day of the wrong role or state is hidden", () => {
  expect(verifyClaim(claim("rescue-confirmed-days", "2", ["Observation/controller-2026-10-01"]), days, readings).ok).toBe(false);
  expect(verifyClaim(claim("rescue-confirmed-days", "2", ["Observation/rescue-2026-10-04"]), days, readings).ok).toBe(false);
});

test("a claim with no source is hidden", () => {
  expect(verifyClaim(claim("rescue-confirmed-days", "2", []), days, readings)).toEqual({ ok: false, why: "no source cited" });
});

test("rescue puffs and days used come from confirmed days only; an unknown day is in no figure", () => {
  const refs = ["Observation/rescue-2026-10-01"];
  expect(verifyClaim(claim("rescue-puffs-confirmed", "2", refs), days, readings).ok).toBe(true);
  expect(verifyClaim(claim("rescue-days-used-confirmed", "1", refs), days, readings).ok).toBe(true);
  expect(verifyClaim(claim("rescue-days-used-confirmed", "2", refs), days, readings).ok).toBe(false);
});

test("controller doses are summed over confirmed days with both numbers", () => {
  const refs = ["Observation/controller-2026-10-01"];
  expect(verifyClaim(claim("controller-doses-taken-confirmed", "2", refs), days, readings).ok).toBe(true);
  expect(verifyClaim(claim("controller-doses-scheduled-confirmed", "3", refs), days, readings).ok).toBe(false);
});

test("the last confirmed day must be the real one and cite that day", () => {
  const ok = claim("rescue-last-confirmed-day", "2026-10-02", ["Observation/rescue-2026-10-02"], "2026-10-02");
  expect(verifyClaim(ok, days, readings).ok).toBe(true);
  const early = claim("rescue-last-confirmed-day", "2026-10-01", ["Observation/rescue-2026-10-01"], "2026-10-01");
  expect(verifyClaim(early, days, readings).ok).toBe(false);
});

test("the lung figure must be the latest reading, with its value and date", () => {
  const ok = claim("fev1-fvc-latest", "68.5", ["Observation/l2"], "2026-09-01");
  expect(verifyClaim(ok, days, readings).ok).toBe(true);
  expect(verifyClaim(claim("fev1-fvc-latest", "71", ["Observation/l1"], "2026-05-01"), days, readings).ok).toBe(false);
  expect(verifyClaim(claim("fev1-fvc-latest", "68.5", ["Observation/rescue-2026-10-01"], "2026-09-01"), days, readings).ok).toBe(false);
});

test("a figure the app does not know how to check is hidden", () => {
  expect(verifyClaim(claim("rescue-risk-score", "9", ["Observation/rescue-2026-10-01"]), days, readings).ok).toBe(false);
});

test("hidden counts what the app refused and what the service already held back", () => {
  const response: SummaryResponse = {
    status: "answered",
    text: "Two rescue days were confirmed.",
    claims_dropped: 2,
    claims: [
      claim("rescue-confirmed-days", "2", ["Observation/rescue-2026-10-01"]),
      claim("rescue-confirmed-days", "9", ["Observation/rescue-2026-10-01"]),
    ],
  };
  const checked = checkClaims(response, days, readings);
  expect(checked.shown).toHaveLength(1);
  expect(checked.hidden).toBe(3);
});

test("no service, a refused token and a server error all read as not shown, never as a summary", async () => {
  const down = vi.fn().mockRejectedValue(new Error("offline"));
  expect((await requestSummary("t", down)).status).toBe("unavailable");
  const refused = vi.fn().mockResolvedValue({ ok: false, status: 401 });
  expect((await requestSummary("t", refused)).status).toBe("declined");
  const broken = vi.fn().mockResolvedValue({ ok: false, status: 500 });
  expect((await requestSummary("t", broken)).status).toBe("unavailable");
});

test("the token goes in the Authorization header and the body carries no patient", async () => {
  const f = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ status: "not_in_record", text: "", claims: [], claims_dropped: 0 }) });
  await requestSummary("abc", f);
  const [, init] = f.mock.calls[0] as [string, RequestInit];
  expect(init.headers).toEqual({ Authorization: "Bearer abc" });
  expect(init.body).toBeUndefined();
});
