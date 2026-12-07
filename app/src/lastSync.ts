// The last time the phone heard from each sensor (spec §5.3, ADR 0012). late-sync puts it on the Device as an extension,
// written in the local offset (its ADR 0013, 0015), so the first ten characters are the local day. Without it the app says "not reported" and never guesses.
import type { Day, Role } from "./adherence";

export const LAST_SYNC_URL = "http://example.org/late-sync/StructureDefinition/last-sync";

export interface DeviceResource {
  resourceType?: string;
  id?: string;
  extension?: { url?: string; valueDateTime?: string }[];
}

export interface LastSync {
  /** An ISO date-time, or null when the Device does not say. */
  at: string | null;
}

export function lastSyncOf(device: DeviceResource | undefined): LastSync {
  const at = device?.extension?.find((e) => e.url === LAST_SYNC_URL)?.valueDateTime;
  return { at: at && !Number.isNaN(Date.parse(at)) ? at : null };
}

/** Matches each role's days to its sensor through the Observations' device reference. */
export function lastSyncByRole(devices: DeviceResource[], days: Day[]): Record<Role, LastSync> {
  const byId = new Map(devices.filter((d) => d.id).map((d) => [d.id as string, d]));
  const result: Record<Role, LastSync> = { controller: { at: null }, rescue: { at: null } };
  for (const role of ["controller", "rescue"] as const) {
    const deviceId = days.find((d) => d.role === role && d.deviceId)?.deviceId;
    result[role] = lastSyncOf(deviceId ? byId.get(deviceId) : undefined);
  }
  return result;
}

function dayDifference(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** One honest sentence. A sync is not a promise that every puff arrived. */
export function sayLastSync(sync: LastSync, recordEnd: string | null): string {
  if (!sync.at) return "Last sync not reported.";
  const date = sync.at.slice(0, 10);
  const before = recordEnd ? dayDifference(date, recordEnd) : null;
  const gap = before === null ? "" : before === 0 ? " (the last day of the record)" : before < 0 ? ` (${-before} day${before === -1 ? "" : "s"} after the record ends)` : ` (${before} day${before === 1 ? "" : "s"} before the record ends)`;
  return `Last sync: ${date}${gap}. A sync does not mean every puff arrived.`;
}
