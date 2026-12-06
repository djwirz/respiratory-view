// Turns late-sync's FHIR Observations into days the app can draw (spec §5.2; late-sync ADR 0011).
// The rule that matters (invariant 1): a number is only ever shown for a day that has one, and
// an unknown day never carries a number, zero or otherwise.

export type Role = "controller" | "rescue";
export type DayState = "confirmed" | "provisional" | "unknown";

export const CODE_SYSTEM = "http://example.org/late-sync/CodeSystem/inhaler-use";
const ROLE_BY_CODE: Record<string, Role> = {
  "controller-puffs": "controller",
  "rescue-puffs": "rescue",
};

export interface Day {
  date: string; // the patient's local day, YYYY-MM-DD
  role: Role;
  state: DayState;
  /** A confirmed day that was confirmed and later changed. */
  changed: boolean;
  /** Puffs: exact when confirmed, "at least" when provisional, null when no number may be given. */
  puffs: number | null;
  atLeast: boolean;
  dosesTaken: number | null;
  dosesScheduled: number | null;
  clockNote: boolean;
  /** The Observation this day came from, and the sensor's Device id, for the detail panel. */
  ref?: string;
  deviceId?: string;
  issued?: string;
}

interface Coding {
  system?: string;
  code?: string;
}
interface Quantity {
  value?: number;
  comparator?: string;
}
interface Component {
  code?: { coding?: Coding[] };
  valueInteger?: number;
}
export interface AdherenceObservation {
  resourceType: "Observation";
  id?: string;
  status: string;
  code?: { coding?: Coding[] };
  effectivePeriod?: { start?: string };
  valueQuantity?: Quantity;
  component?: Component[];
  note?: { text?: string }[];
  device?: { reference?: string };
  issued?: string;
}

export function roleOf(obs: AdherenceObservation): Role | null {
  const coding = obs.code?.coding?.find((c) => c.system === CODE_SYSTEM);
  return coding?.code ? (ROLE_BY_CODE[coding.code] ?? null) : null;
}

function component(obs: AdherenceObservation, code: string): number | null {
  const found = obs.component?.find((c) => c.code?.coding?.some((k) => k.code === code));
  return found?.valueInteger ?? null;
}

/** The local day is the date part of the period's start, which carries the patient's offset. */
export function localDate(obs: AdherenceObservation): string | null {
  const start = obs.effectivePeriod?.start;
  return start && /^\d{4}-\d{2}-\d{2}/.test(start) ? start.slice(0, 10) : null;
}

export function toDay(obs: AdherenceObservation): Day | null {
  const role = roleOf(obs);
  const date = localDate(obs);
  if (!role || !date) return null;
  const value = obs.valueQuantity?.value;
  const hasNumber = typeof value === "number";
  const clockNote = obs.note?.some((n) => /clock/i.test(n.text ?? "")) ?? false;
  const deviceId = obs.device?.reference?.replace(/^Device\//, "");
  const base = {
    date,
    role,
    changed: false,
    dosesTaken: null,
    dosesScheduled: null,
    clockNote,
    ref: obs.id ? `Observation/${obs.id}` : undefined,
    deviceId,
    issued: obs.issued,
  };
  const unknown: Day = { ...base, state: "unknown", puffs: null, atLeast: false };

  switch (obs.status) {
    case "final":
    case "amended":
      // A confirmed day without a number is not trusted: it is drawn unknown, never as zero.
      if (!hasNumber) return unknown;
      return {
        ...base,
        state: "confirmed",
        changed: obs.status === "amended",
        puffs: value,
        atLeast: false,
        dosesTaken: component(obs, "doses-taken"),
        dosesScheduled: component(obs, "doses-scheduled"),
      };
    case "preliminary":
      // Never exact: a provisional number is always "at least", whatever the comparator says.
      return { ...base, state: "provisional", puffs: hasNumber ? value : null, atLeast: hasNumber };
    default:
      return unknown;
  }
}

/** One Day per patient, role and date. If a date repeats, the later Observation id wins. */
export function toDays(observations: AdherenceObservation[]): Day[] {
  const byKey = new Map<string, Day>();
  for (const obs of [...observations].sort((a, b) => (a.id ?? "").localeCompare(b.id ?? ""))) {
    const day = toDay(obs);
    if (day) byKey.set(`${day.role}|${day.date}`, day);
  }
  return [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function describe(day: Day): string {
  const label = new Date(`${day.date}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const what = day.role === "controller" ? "controller" : "rescue";
  const clock = day.clockNote ? " The sensor clock jumped around this day, so it cannot be proven complete." : "";
  if (day.state === "unknown") return `${label}: ${what} not known. Nothing proves what happened this day.${clock}`;
  if (day.state === "provisional") {
    const count = day.puffs === null ? "no puffs seen so far" : `at least ${day.puffs} puffs`;
    return `${label}: ${what} provisional, ${count}. Not proven complete; it may still change.${clock}`;
  }
  const doses =
    day.role === "controller" && day.dosesTaken !== null && day.dosesScheduled !== null
      ? `${day.dosesTaken} of ${day.dosesScheduled} doses taken, `
      : "";
  return `${label}: ${what} confirmed, ${doses}${day.puffs} puffs.${day.changed ? " Changed after it was confirmed." : ""}${clock}`;
}
