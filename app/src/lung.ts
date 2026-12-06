// Lung-function readings (spec §5.1, ADR 0011). The cohort holds FEV1/FVC only, as a percentage,
// at clinic visits. Readings are shown as points: no line between them, no threshold, no verdict.

export const FEV1_FVC_CODE = { system: "http://loinc.org", code: "19926-5" } as const;

export interface LungReading {
  ref: string;
  date: string; // YYYY-MM-DD
  value: number;
  unit: string;
}

interface LungObservation {
  resourceType?: string;
  id?: string;
  status?: string;
  effectiveDateTime?: string;
  valueQuantity?: { value?: number; unit?: string };
  code?: { coding?: { system?: string; code?: string }[] };
}

export function toReadings(observations: LungObservation[]): LungReading[] {
  const readings: LungReading[] = [];
  for (const o of observations) {
    const isRatio = o.code?.coding?.some((c) => c.system === FEV1_FVC_CODE.system && c.code === FEV1_FVC_CODE.code);
    const value = o.valueQuantity?.value;
    const date = o.effectiveDateTime?.slice(0, 10);
    if (o.resourceType !== "Observation" || !isRatio || typeof value !== "number" || !date || !o.id) continue;
    if (o.status === "entered-in-error" || o.status === "cancelled") continue;
    readings.push({ ref: `Observation/${o.id}`, date, value, unit: o.valueQuantity?.unit ?? "%" });
  }
  return readings.sort((a, b) => a.date.localeCompare(b.date));
}

/** Whole months, counted as 30.4-day spans, so "5 months" never overstates the gap. */
function monthsBetween(from: string, to: string): number {
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  return Math.floor(days / 30.44);
}

export function sayReadingValue(r: LungReading): string {
  return `${r.value.toFixed(1)}${r.unit === "%" ? "%" : ` ${r.unit}`} FEV1/FVC on ${r.date}`;
}

/** Descriptive only: the latest reading, and how long before the adherence record ends it was taken. */
export function sayLatest(readings: LungReading[], adherenceEnd: string | null): string {
  const latest = readings[readings.length - 1];
  if (!latest) return "No lung-function readings in this record.";
  const age = adherenceEnd ? monthsBetween(latest.date, adherenceEnd) : null;
  const when =
    age === null ? "" : age <= 0 ? ", within the adherence period" : `, ${age} month${age === 1 ? "" : "s"} before the adherence record ends`;
  return `${readings.length} reading${readings.length === 1 ? "" : "s"}. Latest: ${sayReadingValue(latest)}${when}.`;
}

/** Position 0..1 of a date between two dates (inclusive of the ends). */
export function fraction(date: string, from: string, to: string): number {
  const f = Date.parse(`${from}T00:00:00Z`);
  const t = Date.parse(`${to}T00:00:00Z`);
  const d = Date.parse(`${date}T00:00:00Z`);
  return t === f ? 0 : Math.min(1, Math.max(0, (d - f) / (t - f)));
}
