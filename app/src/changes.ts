// "Updated since you last looked" (spec §7, ADR 0012): compares this load with the previous load
// in the same browser session. Nothing is kept beyond the session.
import type { Day } from "./adherence";

export function keyOf(day: Day): string {
  return `${day.role}|${day.date}`;
}

/** What a reader would notice changing: the state, a number, or the changed mark. */
export function fingerprint(day: Day): string {
  return [day.state, day.puffs ?? "-", day.atLeast ? "ge" : "eq", day.dosesTaken ?? "-", day.changed ? "amended" : ""].join(":");
}

export function snapshotOf(days: Day[]): Record<string, string> {
  return Object.fromEntries(days.map((d) => [keyOf(d), fingerprint(d)]));
}

/** Keys of days whose fingerprint differs from the previous snapshot. No previous snapshot: none. */
export function changedSince(previous: Record<string, string> | null, days: Day[]): Set<string> {
  const changed = new Set<string>();
  if (!previous) return changed;
  for (const day of days) {
    const before = previous[keyOf(day)];
    if (before !== undefined && before !== fingerprint(day)) changed.add(keyOf(day));
  }
  return changed;
}

const storageKey = (patientId: string) => `respiratory-view:last-looked:${patientId}`;

export function readPrevious(patientId: string): Record<string, string> | null {
  try {
    const raw = sessionStorage.getItem(storageKey(patientId));
    return raw ? (JSON.parse(raw) as Record<string, string>) : null;
  } catch {
    return null; // storage can be unavailable: then nothing is marked
  }
}

export function remember(patientId: string, days: Day[]): void {
  try {
    sessionStorage.setItem(storageKey(patientId), JSON.stringify(snapshotOf(days)));
  } catch {
    // ignore: the view works without it
  }
}
