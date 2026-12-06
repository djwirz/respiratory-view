// Figures use confirmed days only and always say how many days they rest on (invariant 1).
import type { Day } from "./adherence";

export interface Coverage {
  confirmedDays: number;
  totalDays: number;
}

export interface ControllerFigure extends Coverage {
  dosesTaken: number;
  dosesScheduled: number;
  /** Taken over scheduled across the days counted, or null when no day can say. */
  share: number | null;
}

export interface RescueFigure extends Coverage {
  puffs: number;
  daysUsed: number;
}

function confirmed(days: Day[]): Day[] {
  return days.filter((d) => d.state === "confirmed" && d.puffs !== null);
}

export function controllerFigure(days: Day[]): ControllerFigure {
  const usable = confirmed(days).filter((d) => d.dosesTaken !== null && d.dosesScheduled !== null);
  const dosesTaken = usable.reduce((n, d) => n + (d.dosesTaken ?? 0), 0);
  const dosesScheduled = usable.reduce((n, d) => n + (d.dosesScheduled ?? 0), 0);
  return {
    confirmedDays: usable.length,
    totalDays: days.length,
    dosesTaken,
    dosesScheduled,
    share: dosesScheduled > 0 ? dosesTaken / dosesScheduled : null,
  };
}

export function rescueFigure(days: Day[]): RescueFigure {
  const usable = confirmed(days);
  return {
    confirmedDays: usable.length,
    totalDays: days.length,
    puffs: usable.reduce((n, d) => n + (d.puffs ?? 0), 0),
    daysUsed: usable.filter((d) => (d.puffs ?? 0) > 0).length,
  };
}

/** The most recent confirmed day, and how many later days are not confirmed. */
export function confirmedThrough(days: Day[]): { date: string; laterUnconfirmed: number } | null {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const lastConfirmed = [...sorted].reverse().find((d) => d.state === "confirmed");
  if (!lastConfirmed) return null;
  return {
    date: lastConfirmed.date,
    laterUnconfirmed: sorted.filter((d) => d.date > lastConfirmed.date).length,
  };
}

export function sayShare(f: ControllerFigure): string {
  if (f.share === null) return "No confirmed day can say how many doses were taken.";
  return `${f.dosesTaken} of ${f.dosesScheduled} scheduled doses taken (${Math.round(f.share * 100)}%), based on ${f.confirmedDays} of ${f.totalDays} days.`;
}

export function sayRescue(f: RescueFigure): string {
  if (f.confirmedDays === 0) return "No confirmed day can say how often the rescue inhaler was used.";
  return `${f.puffs} rescue puffs on ${f.daysUsed} days, based on ${f.confirmedDays} of ${f.totalDays} days.`;
}
