// Lays days out as weeks (columns, Monday first) by weekday (rows).
import { type Day, type Role, describe } from "./adherence";

export interface Cell {
  week: number;
  weekday: number; // 0 = Monday
  date: string;
  day: Day | null; // null: outside what the record covers, or no Observation for this date
}

function weekdayMonFirst(date: string): number {
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
}

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function layout(days: Day[]): { cells: Cell[]; weeks: number; firstDate: string } | null {
  const first = days[0]?.date;
  const last = days[days.length - 1]?.date;
  if (!first || !last) return null;
  const byDate = new Map(days.map((d) => [d.date, d]));
  const startOffset = weekdayMonFirst(first);
  const gridStart = addDays(first, -startOffset);
  const cells: Cell[] = [];
  for (let date = gridStart, i = 0; date <= last; date = addDays(date, 1), i++) {
    cells.push({ week: Math.floor(i / 7), weekday: i % 7, date, day: byDate.get(date) ?? null });
  }
  const lastCell = cells[cells.length - 1];
  return { cells, weeks: (lastCell?.week ?? 0) + 1, firstDate: first };
}

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** 0 to 4: how strongly to shade a confirmed day. Shade is extra; state is shown by border, pattern and mark. */
export function level(day: Day): number {
  if (day.state !== "confirmed" || day.puffs === null) return 0;
  if (day.role === "controller") {
    if (!day.dosesScheduled) return day.puffs > 0 ? 2 : 0;
    return Math.min(4, Math.round((4 * (day.dosesTaken ?? 0)) / day.dosesScheduled));
  }
  if (day.puffs === 0) return 0;
  if (day.puffs <= 2) return 1;
  if (day.puffs <= 5) return 2;
  if (day.puffs <= 9) return 3;
  return 4;
}

export function mark(day: Day): string {
  if (day.state === "unknown") return "?";
  if (day.state === "provisional") return day.puffs === null ? "…" : `≥${day.puffs}`;
  if (day.role === "controller" && day.dosesTaken !== null) return String(day.dosesTaken);
  return `${day.puffs}`;
}

/** A cell as pb-grid takes it (its brief): the grid draws it, the app decides what it says. */
export interface GridCell {
  key: string; // the date
  row: number; // weekday, Monday = 0
  column: number; // week
  state: "confirmed" | "provisional" | "not-known";
  mark: string;
  level: number;
  label: string;
  amended: boolean;
  updated: boolean;
}

/** A date inside the record with no Observation is not known: never an empty or zero cell. */
function unknownDay(date: string, role: Role): Day {
  return { date, role, state: "unknown", changed: false, puffs: null, atLeast: false, dosesTaken: null, dosesScheduled: null, clockNote: false };
}

/** `changed` holds `role|date` keys of days updated since the reader last looked. Cells before the first day are left out. */
export function toGridCells(days: Day[], role: Role, changed: Set<string>): { cells: GridCell[]; columns: string[] } | null {
  const grid = layout(days);
  if (!grid) return null;
  const byDate = new Map(days.filter((d) => d.role === role).map((d) => [d.date, d]));
  const cells: GridCell[] = [];
  const columns: string[] = [];
  for (const c of grid.cells) {
    if (c.weekday === 0) columns.push(weekStart(c.date));
    if (c.date < grid.firstDate) continue;
    const day = byDate.get(c.date) ?? unknownDay(c.date, role);
    const updated = changed.has(`${role}|${c.date}`);
    cells.push({
      key: c.date,
      row: c.weekday,
      column: c.week,
      state: day.state === "unknown" ? "not-known" : day.state,
      mark: mark(day),
      level: level(day),
      label: `${describe(day)}${updated ? " Updated since you last looked." : ""}`,
      amended: day.changed,
      updated,
    });
  }
  return { cells, columns };
}

function weekStart(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}
