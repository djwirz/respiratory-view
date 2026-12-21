import FHIR from "fhirclient/browser";
import { useCallback, useEffect, useMemo, useState } from "react";
import { type AdherenceObservation, CODE_SYSTEM, type Day, toDays } from "./adherence";
import { changedSince, readPrevious, remember } from "./changes";
import { DayDetail } from "./DayDetail";
import { confirmedThrough, controllerFigure, rescueFigure, sayRescue, sayShare } from "./figures";
import { type DeviceResource, type LastSync, lastSyncByRole, sayLastSync } from "./lastSync";
import { LungTimeline } from "./LungTimeline";
import { FEV1_FVC_CODE, type LungReading, toReadings } from "./lung";
import { type HumanName, displayName } from "./patient";
import { Strip } from "./Strip";
import { Summary } from "./Summary";

interface PatientView {
  id: string;
  name: string;
  birthDate: string;
  days: Day[];
  readings: LungReading[];
  devices: DeviceResource[];
}

interface Bundle {
  entry?: { resource?: { resourceType?: string } }[];
  link?: { relation: string; url: string }[];
}

type Requester = { request: (url: string, opts: object) => Promise<unknown> };

/** Follow a search's `next` links ourselves: fhirclient's unlimited paging stalls on the second page. */
async function allPages(client: Requester, first: string): Promise<{ resourceType?: string }[]> {
  const found: { resourceType?: string }[] = [];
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
  const id = client.patient.id ?? "";
  const patient = (await client.patient.read()) as { name?: HumanName[]; birthDate?: string };
  const q = (code: string) => encodeURIComponent(code);
  const [adherence, lung, devices] = await Promise.all([
    allPages(client, `Observation?patient=${id}&code=${q(`${CODE_SYSTEM}|`)}&_count=100`),
    allPages(client, `Observation?patient=${id}&code=${q(`${FEV1_FVC_CODE.system}|${FEV1_FVC_CODE.code}`)}&_count=100`),
    allPages(client, `Device?patient=${id}&_count=50`),
  ]);
  return {
    id,
    name: displayName(patient.name),
    birthDate: patient.birthDate ?? "unknown",
    days: toDays(adherence as AdherenceObservation[]),
    readings: toReadings(lung),
    devices: devices.filter((d) => d.resourceType === "Device") as DeviceResource[],
  };
}

export function App() {
  const [view, setView] = useState<PatientView | null>(null);
  const [changed, setChanged] = useState<Set<string>>(new Set());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const refresh = useCallback(async (manual: boolean) => {
    try {
      const next = await load();
      const marks = changedSince(readPrevious(next.id), next.days);
      remember(next.id, next.days);
      setView(next);
      setChanged(marks);
      if (marks.size > 0) setNote(`${marks.size} day${marks.size === 1 ? "" : "s"} updated since you last looked.`);
      else setNote(manual ? "No changes since you last looked." : "");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void refresh(false);
  }, [refresh]);

  const controller = useMemo(() => view?.days.filter((d) => d.role === "controller") ?? [], [view]);
  const rescue = useMemo(() => view?.days.filter((d) => d.role === "rescue") ?? [], [view]);
  const syncs = useMemo(() => (view ? lastSyncByRole(view.devices, view.days) : null), [view]);
  const first = view?.days[0]?.date ?? null;
  const last = view?.days[view.days.length - 1]?.date ?? null;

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
            {view.name}, born {view.birthDate}{" "}
            <button type="button" className="refresh" onClick={() => void refresh(true)}>
              Refresh data
            </button>
          </p>
          <p className="through" aria-live="polite" data-testid="changes">
            {note}
          </p>
          <h2>Lung function</h2>
          <LungTimeline readings={view.readings} adherenceStart={first} adherenceEnd={last} />
          {view.days.length === 0 ? (
            <p data-testid="no-sensor">No inhaler sensor data for this patient.</p>
          ) : (
            <>
              <Section title="Controller inhaler" figure={sayShare(controllerFigure(controller))} days={controller} role="controller" selected={selected} changed={changed} onSelect={setSelected} sync={syncs?.controller ?? { at: null }} end={last} />
              <Section title="Rescue inhaler" figure={sayRescue(rescueFigure(rescue))} days={rescue} role="rescue" selected={selected} changed={changed} onSelect={setSelected} sync={syncs?.rescue ?? { at: null }} end={last} />
              <DayDetail date={selected} days={view.days} changed={changed} />
              <Summary days={view.days} readings={view.readings} onSelect={setSelected} />
              <DataTable controller={controller} rescue={rescue} />
            </>
          )}
        </>
      )}
      <p className="notice">Synthetic data. Not a medical device and gives no clinical advice.</p>
    </main>
  );
}

function Section(props: {
  title: string;
  figure: string;
  days: Day[];
  role: "controller" | "rescue";
  selected: string | null;
  changed: Set<string>;
  onSelect: (date: string) => void;
  sync: LastSync;
  end: string | null;
}) {
  const through = confirmedThrough(props.days);
  return (
    <section>
      <h2>{props.title}</h2>
      <p data-testid={`${props.role}-figure`}>{props.figure}</p>
      <p className="through" data-testid={`${props.role}-sync`}>
        {sayLastSync(props.sync, props.end)}
      </p>
      <p className="through" data-testid={`${props.role}-through`}>
        {through
          ? `Last confirmed day: ${through.date}${through.laterUnconfirmed > 0 ? `; ${through.laterUnconfirmed} later days are not confirmed.` : "."}`
          : "No day is confirmed."}
      </p>
      <Strip role={props.role} days={props.days} selected={props.selected} changed={props.changed} onSelect={props.onSelect} showKey={props.role === "rescue"} />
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
