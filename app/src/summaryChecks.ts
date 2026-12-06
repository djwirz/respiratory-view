// The summary box's logic (spec §6, ADR 0013). The service says what the model wrote and which
// records it rests on. Nothing is shown unless the app can find those records and the figure
// agrees with what the app itself computes from them (invariant 4). The app trusts neither the
// model nor the service for a number it can count.
import type { Day, Role } from "./adherence";
import { confirmedThrough, controllerFigure, rescueFigure } from "./figures";
import type { LungReading } from "./lung";

/** The summary service, local first (ADR 0008). */
export const SUMMARY_URL = "http://localhost:8092/summary";

export type SummaryStatus = "answered" | "not_in_record" | "declined" | "unavailable" | "failed";

export interface SummaryClaim {
  measure: string;
  value: string;
  unit: string | null;
  date: string | null;
  refs: string[];
}

export interface SummaryResponse {
  status: SummaryStatus;
  reason?: string | null;
  text: string;
  claims: SummaryClaim[];
  claims_dropped: number;
}

export type Verdict = { ok: true; sentence: string } | { ok: false; why: string };

export async function requestSummary(token: string, fetcher: typeof fetch = fetch): Promise<SummaryResponse> {
  const unavailable: SummaryResponse = { status: "unavailable", text: "", claims: [], claims_dropped: 0 };
  try {
    const response = await fetcher(SUMMARY_URL, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    if (response.status === 401 || response.status === 403) return { ...unavailable, status: "declined" };
    if (!response.ok) return unavailable;
    return (await response.json()) as SummaryResponse;
  } catch {
    return unavailable;
  }
}

const COUNT = /^(controller|rescue)-(confirmed|provisional|unknown)-days$/;
const LAST = /^(controller|rescue)-last-confirmed-day$/;

function rolled(days: Day[], role: Role): Day[] {
  return days.filter((d) => d.role === role);
}

function allRefsAre(refs: string[], days: Day[], keep: (d: Day) => boolean): string | null {
  for (const ref of refs) {
    const day = days.find((d) => d.ref === ref);
    if (!day) return `${ref} is not in this patient's record as the app holds it`;
    if (!keep(day)) return `${ref} is not a day of the kind the figure is about`;
  }
  return null;
}

function same(value: string, n: number | null): boolean {
  return n !== null && value.trim() === String(n);
}

/** Check one claim against the records the app already holds. */
export function verifyClaim(claim: SummaryClaim, days: Day[], readings: LungReading[]): Verdict {
  if (claim.refs.length === 0) return { ok: false, why: "no source cited" };
  if (claim.measure === "fev1-fvc-latest") {
    const latest = [...readings].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
    const cited = readings.filter((r) => claim.refs.includes(r.ref));
    if (!latest || cited.length !== claim.refs.length) return { ok: false, why: "a source is not a lung reading the app holds" };
    if (!cited.every((r) => r.ref === latest.ref)) return { ok: false, why: "the source is not the latest reading" };
    if (claim.value.trim() !== String(latest.value) || claim.date !== latest.date) return { ok: false, why: "the figure differs from the record" };
    return { ok: true, sentence: `Latest FEV1/FVC reading: ${latest.value}${latest.unit} on ${latest.date}.` };
  }
  const count = COUNT.exec(claim.measure);
  if (count) {
    const [, role, state] = count as unknown as [string, Role, Day["state"]];
    const mine = rolled(days, role);
    const problem = allRefsAre(claim.refs, mine, (d) => d.state === state);
    if (problem) return { ok: false, why: problem };
    const n = mine.filter((d) => d.state === state).length;
    if (!same(claim.value, n)) return { ok: false, why: "the count differs from the record" };
    return { ok: true, sentence: `${cap(role)} inhaler: ${n} ${state} ${n === 1 ? "day" : "days"}.` };
  }
  const last = LAST.exec(claim.measure);
  if (last) {
    const role = last[1] as Role;
    const mine = rolled(days, role);
    const through = confirmedThrough(mine);
    const problem = allRefsAre(claim.refs, mine, (d) => d.state === "confirmed" && d.date === through?.date);
    if (problem || !through) return { ok: false, why: problem ?? "no confirmed day" };
    if (claim.value.trim() !== through.date) return { ok: false, why: "the date differs from the record" };
    return { ok: true, sentence: `${cap(role)} inhaler: last confirmed day ${through.date}.` };
  }
  if (claim.measure === "rescue-puffs-confirmed" || claim.measure === "rescue-days-used-confirmed") {
    const mine = rolled(days, "rescue");
    const problem = allRefsAre(claim.refs, mine, (d) => d.state === "confirmed");
    if (problem) return { ok: false, why: problem };
    const f = rescueFigure(mine);
    if (claim.measure === "rescue-puffs-confirmed") {
      if (!same(claim.value, f.puffs)) return { ok: false, why: "the total differs from the record" };
      return { ok: true, sentence: `Rescue inhaler: ${f.puffs} puffs on confirmed days (${f.confirmedDays} of ${f.totalDays} days).` };
    }
    if (!same(claim.value, f.daysUsed)) return { ok: false, why: "the count differs from the record" };
    return { ok: true, sentence: `Rescue inhaler: used on ${f.daysUsed} of ${f.confirmedDays} confirmed days.` };
  }
  if (claim.measure === "controller-doses-taken-confirmed" || claim.measure === "controller-doses-scheduled-confirmed") {
    const mine = rolled(days, "controller");
    const problem = allRefsAre(claim.refs, mine, (d) => d.state === "confirmed");
    if (problem) return { ok: false, why: problem };
    const f = controllerFigure(mine);
    const taken = claim.measure === "controller-doses-taken-confirmed";
    const n = taken ? f.dosesTaken : f.dosesScheduled;
    if (!same(claim.value, n)) return { ok: false, why: "the total differs from the record" };
    return { ok: true, sentence: `Controller inhaler: ${n} doses ${taken ? "taken" : "scheduled"} on ${f.confirmedDays} confirmed days.` };
  }
  return { ok: false, why: "not a figure the app knows how to check" };
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export interface Checked {
  shown: { claim: SummaryClaim; sentence: string }[];
  /** Claims the service sent that the app could not confirm, plus those the service already held back. */
  hidden: number;
}

export function checkClaims(response: SummaryResponse, days: Day[], readings: LungReading[]): Checked {
  const shown: Checked["shown"] = [];
  let hidden = response.claims_dropped;
  for (const claim of response.claims) {
    const verdict = verifyClaim(claim, days, readings);
    if (verdict.ok) shown.push({ claim, sentence: verdict.sentence });
    else hidden += 1;
  }
  return { shown, hidden };
}
