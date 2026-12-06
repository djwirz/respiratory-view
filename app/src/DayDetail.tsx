import { type Day, type Role, describe } from "./adherence";

function notKnown(date: string, role: Role): Day {
  return { date, role, state: "unknown", changed: false, puffs: null, atLeast: false, dosesTaken: null, dosesScheduled: null, clockNote: false };
}

function when(issued: string | undefined): string {
  return issued ? ` Computed ${issued.slice(0, 16).replace("T", " ")}.` : "";
}

export function DayDetail({ date, days, changed }: { date: string | null; days: Day[]; changed: Set<string> }) {
  if (!date) {
    return (
      <p className="detail" aria-live="polite" data-testid="detail">
        Select a day for details.
      </p>
    );
  }
  return (
    <section className="day-detail" aria-live="polite" data-testid="detail" aria-label={`Details for ${date}`}>
      <h3>{date}</h3>
      {(["controller", "rescue"] as const).map((role) => {
        const day = days.find((d) => d.role === role && d.date === date) ?? notKnown(date, role);
        return (
          <p key={role} data-testid={`detail-${role}`}>
            {describe(day)}
            {day.ref ? ` Source: ${day.ref}.` : " No record of this day."}
            {when(day.issued)}
            {changed.has(`${role}|${date}`) ? " Updated since you last looked." : ""}
          </p>
        );
      })}
    </section>
  );
}
