import type { CSSProperties } from "react";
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
  selected: string | null;
  onSelect: (date: string) => void;
}

export function Strip({ role, days, selected, onSelect }: Props) {
  const grid = layout(days);
  if (!grid) return null;
  const roleDays = days.filter((d) => d.role === role);
  const byDate = new Map(roleDays.map((d) => [d.date, d]));
  const cells: Cell[] = grid.cells.map((c) => ({ ...c, day: byDate.get(c.date) ?? null }));
  return (
    <div className="strip" role="group" aria-label={`${role} inhaler, day by day`}>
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
              className={`cell ${day.state}${day.changed ? " changed" : ""}`}
              data-state={day.state}
              data-level={level(day)}
              data-date={c.date}
              style={style}
              aria-label={describe(day)}
              aria-pressed={selected === `${role}|${c.date}`}
              onClick={() => onSelect(`${role}|${c.date}`)}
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
