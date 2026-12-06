import FHIR from "fhirclient/browser";
import { useEffect, useMemo, useState } from "react";
import { type AdherenceObservation, CODE_SYSTEM, type Day, describe, toDays } from "./adherence";
import { confirmedThrough, controllerFigure, rescueFigure, sayRescue, sayShare } from "./figures";
import { type HumanName, displayName } from "./patient";
import { Legend, Strip } from "./Strip";

interface PatientView {
  name: string;
  birthDate: string;
  days: Day[];
}

interface Bundle {
  entry?: { resource?: AdherenceObservation }[];
  link?: { relation: string; url: string }[];
}

/** Follow a search's `next` links ourselves: fhirclient's unlimited paging stalls on the second page. */
async function allPages(client: { request: (url: string, opts: object) => Promise<unknown> }, first: string) {
  const found: AdherenceObservation[] = [];
  let url: string | undefined = first;
  for (let page = 0; url && page < 50; page++) {
    const bundle = (await client.request(url, { pageLimit: 1 })) as Bundle;
    for (const e of bundle.entry ?? []) if (e.resource) found.push(e.resource);
    url = bundle.link?.find((l) => l.relation === "next")?.url;
  }
  return found;
}

async function load(): Promise<PatientView> {
  const client = await FHIR.oauth2.ready();
  const patient = (await client.patient.read()) as { name?: HumanName[]; birthDate?: string };
  const url = `Observation?patient=${client.patient.id}&code=${encodeURIComponent(`${CODE_SYSTEM}|`)}&_count=100`;
  const found = await allPages(client, url);
  return {
    name: displayName(patient.name),
    birthDate: patient.birthDate ?? "unknown",
    days: toDays(found.filter((r) => r.resourceType === "Observation")),
  };
}

export function App() {
  const [view, setView] = useState<PatientView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    load()
      .then(setView)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const controller = useMemo(() => view?.days.filter((d) => d.role === "controller") ?? [], [view]);
  const rescue = useMemo(() => view?.days.filter((d) => d.role === "rescue") ?? [], [view]);
  const detail = useMemo(() => {
    if (!view || !selected) return null;
    const [role, date] = selected.split("|");
    const found = view.days.find((d) => d.role === role && d.date === date);
    return found ? describe(found) : `${date}: not known. No record of this day.`;
  }, [view, selected]);

  return (
    <main>
      <h1>Respiratory view</h1>
      {error && (
        <p role="alert">
          This app is opened from a SMART launcher. Start at <code>launch.html</code> with a launch. ({error})
        </p>
      )}
      {!view && !error && <p>Loading…</p>}
      {view && (
        <>
          <p data-testid="patient" className="patient">
            {view.name}, born {view.birthDate}
          </p>
          {view.days.length === 0 ? (
            <p data-testid="no-sensor">No inhaler sensor data for this patient.</p>
          ) : (
            <>
              <Section title="Controller inhaler" figure={sayShare(controllerFigure(controller))} days={controller} role="controller" selected={selected} onSelect={setSelected} />
              <Section title="Rescue inhaler" figure={sayRescue(rescueFigure(rescue))} days={rescue} role="rescue" selected={selected} onSelect={setSelected} />
              <Legend />
              <p aria-live="polite" data-testid="detail" className="detail">
                {detail ?? "Select a day for details."}
              </p>
              <DataTable controller={controller} rescue={rescue} />
            </>
          )}
        </>
      )}
      <p className="notice">
        Synthetic data. Not a medical device and gives no clinical advice.
      </p>
    </main>
  );
}

function Section(props: {
  title: string;
  figure: string;
  days: Day[];
  role: "controller" | "rescue";
  selected: string | null;
  onSelect: (key: string) => void;
}) {
  const through = confirmedThrough(props.days);
  return (
    <section>
      <h2>{props.title}</h2>
      <p data-testid={`${props.role}-figure`}>{props.figure}</p>
      <p className="through" data-testid={`${props.role}-through`}>
        {through
          ? `Last confirmed day: ${through.date}${through.laterUnconfirmed > 0 ? `; ${through.laterUnconfirmed} later days are not confirmed.` : "."}`
          : "No day is confirmed."}
      </p>
      <Strip role={props.role} days={props.days} selected={props.selected} onSelect={props.onSelect} />
    </section>
  );
}

function DataTable({ controller, rescue }: { controller: Day[]; rescue: Day[] }) {
  const rescueByDate = new Map(rescue.map((d) => [d.date, d]));
  const words = (d: Day | undefined): string => {
    if (!d || d.state === "unknown") return "not known";
    if (d.state === "provisional") return d.puffs === null ? "provisional, none seen yet" : `provisional, at least ${d.puffs}`;
    return d.role === "controller" && d.dosesTaken !== null ? `${d.dosesTaken} of ${d.dosesScheduled} doses` : `${d.puffs} puffs`;
  };
  return (
    <details>
      <summary>Show as a table</summary>
      <table>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Controller</th>
            <th scope="col">Rescue</th>
          </tr>
        </thead>
        <tbody>
          {controller.map((c) => (
            <tr key={c.date}>
              <th scope="row">{c.date}</th>
              <td>{words(c)}</td>
              <td>{words(rescueByDate.get(c.date))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
