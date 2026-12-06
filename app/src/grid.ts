// Lays days out as weeks (columns, Monday first) by weekday (rows).
import type { Day } from "./adherence";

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
