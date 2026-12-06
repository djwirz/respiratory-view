import { type CSSProperties, type KeyboardEvent, useRef } from "react";
import { type Day, type Role, describe } from "./adherence";
import { type Cell, layout } from "./grid";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** 0 to 4: how strongly to shade a confirmed day. Shade is extra; state is shown by pattern and mark. */
function level(day: Day): number {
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

function mark(day: Day): string {
  if (day.state === "unknown") return "?";
  if (day.state === "provisional") return day.puffs === null ? "…" : `≥${day.puffs}`;
  if (day.role === "controller" && day.dosesTaken !== null) return String(day.dosesTaken);
  return `${day.puffs}`;
}

interface Props {
  role: Role;
  days: Day[];
  selected: string | null; // a date
  changed: Set<string>;
  onSelect: (date: string) => void;
}

function shift(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function Strip({ role, days, selected, changed, onSelect }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const grid = layout(days);
  if (!grid) return null;
  const roleDays = days.filter((d) => d.role === role);
  const byDate = new Map(roleDays.map((d) => [d.date, d]));
  const cells: Cell[] = grid.cells.map((c) => ({ ...c, day: byDate.get(c.date) ?? null }));
  const lastDate = grid.cells[grid.cells.length - 1]?.date ?? grid.firstDate;
  // One tab stop for the grid; arrows move within it (columns are weeks, rows are weekdays).
  const tabStop = selected && selected >= grid.firstDate && selected <= lastDate ? selected : grid.firstDate;

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const current = (e.target as HTMLElement).dataset.date;
    if (!current) return;
    const step: Record<string, number> = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };
    let next: string | null = null;
    if (e.key in step) next = shift(current, step[e.key] as number);
    else if (e.key === "Home") next = grid?.firstDate ?? null;
    else if (e.key === "End") next = lastDate;
    if (!next || next < (grid?.firstDate ?? "") || next > lastDate) return;
    e.preventDefault();
    container.current?.querySelector<HTMLButtonElement>(`[data-date="${next}"]`)?.focus();
    onSelect(next);
  }
  return (
    <div className="strip" role="group" aria-label={`${role} inhaler, day by day`} ref={container} onKeyDown={onKeyDown}>
      <div className="weekdays" aria-hidden="true">
        {WEEKDAYS.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className="weeks" style={{ "--weeks": grid.weeks } as CSSProperties}>
        {cells.map((c) => {
          const style = { gridColumn: c.week + 1, gridRow: c.weekday + 1 };
          if (c.date < grid.firstDate) return <span key={c.date} style={style} aria-hidden="true" />;
          // A date inside the record with no Observation is not known: never an empty or zero cell.
          const day: Day =
            c.day ??
            ({
              date: c.date,
              role,
              state: "unknown",
              changed: false,
              puffs: null,
              atLeast: false,
              dosesTaken: null,
              dosesScheduled: null,
              clockNote: false,
            } satisfies Day);
          return (
            <button
              key={c.date}
              type="button"
              className={`cell ${day.state}${day.changed ? " changed" : ""}${changed.has(`${role}|${c.date}`) ? " updated" : ""}`}
              data-state={day.state}
              data-level={level(day)}
              data-date={c.date}
              style={style}
              aria-label={`${describe(day)}${changed.has(`${role}|${c.date}`) ? " Updated since you last looked." : ""}`}
              aria-pressed={selected === c.date}
              tabIndex={c.date === tabStop ? 0 : -1}
              onClick={() => onSelect(c.date)}
            >
              {mark(day)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Legend() {
  return (
    <ul className="legend" aria-label="What the day marks mean">
      <li>
        <span className="cell confirmed" data-level="3" aria-hidden="true">
          2
        </span>
        Confirmed: a proven count, zero included
      </li>
      <li>
        <span className="cell provisional" aria-hidden="true">
          ≥2
        </span>
        Provisional: at least this many; may still change
      </li>
      <li>
        <span className="cell unknown" aria-hidden="true">
          ?
        </span>
        Not known: nothing proves this day. It is not zero
      </li>
    </ul>
  );
}
