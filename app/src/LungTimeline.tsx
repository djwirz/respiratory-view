import { useState } from "react";
import { type LungReading, fraction, sayLatest, sayReadingValue } from "./lung";

interface Props {
  readings: LungReading[];
  adherenceStart: string | null;
  adherenceEnd: string | null;
}

/** Points only (ADR 0011): no line between readings, no threshold, no verdict. */
export function LungTimeline({ readings, adherenceStart, adherenceEnd }: Props) {
  const [picked, setPicked] = useState<LungReading | null>(null);
  if (readings.length === 0) {
    return <p data-testid="lung-summary">{sayLatest([], adherenceEnd)}</p>;
  }
  const first = readings[0]?.date ?? adherenceStart ?? "";
  const axisStart = `${(adherenceStart && adherenceStart < first ? adherenceStart : first).slice(0, 4)}-01-01`;
  const axisEnd = adherenceEnd && adherenceEnd > (readings[readings.length - 1]?.date ?? "") ? adherenceEnd : (readings[readings.length - 1]?.date ?? axisStart);
  const startYear = Number(axisStart.slice(0, 4));
  const endYear = Number(axisEnd.slice(0, 4));
  const years = Array.from({ length: endYear - startYear + 1 }, (_, i) => startYear + i);
  const pct = (date: string) => `${fraction(date, axisStart, axisEnd) * 100}%`;
  return (
    <div>
      <p data-testid="lung-summary">{sayLatest(readings, adherenceEnd)}</p>
      <div className="lung" role="group" aria-label="FEV1/FVC readings over time">
        <div className="lung-y" aria-hidden="true">
          <span style={{ bottom: "100%" }}>100%</span>
          <span style={{ bottom: "50%" }}>50%</span>
          <span style={{ bottom: "0%" }}>0%</span>
        </div>
        <div className="lung-plot">
          {adherenceStart && adherenceEnd && (
            <div
              className="lung-band"
              data-testid="adherence-band"
              style={{ left: pct(adherenceStart), width: `calc(${pct(adherenceEnd)} - ${pct(adherenceStart)})` }}
              title="The period the inhaler data covers"
            />
          )}
          {readings.map((r) => (
            <button
              key={r.ref}
              type="button"
              className="lung-point"
              data-testid="lung-point"
              style={{ left: pct(r.date), bottom: `${Math.min(100, Math.max(0, r.value))}%` }}
              aria-label={sayReadingValue(r)}
              aria-pressed={picked?.ref === r.ref}
              onClick={() => setPicked(r)}
            />
          ))}
          <div className="lung-x" aria-hidden="true">
            {years.map((y) => (
              <span key={y} style={{ left: pct(`${y}-01-01`) }}>
                {y}
              </span>
            ))}
          </div>
        </div>
      </div>
      <p className="detail" aria-live="polite" data-testid="lung-detail">
        {picked ? `${sayReadingValue(picked)} (${picked.ref}).` : "Select a reading for its date and value. The shaded band is the period the inhaler data covers."}
      </p>
    </div>
  );
}
