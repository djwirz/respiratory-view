import FHIR from "fhirclient/browser";
import { useState } from "react";
import type { Day } from "./adherence";
import type { LungReading } from "./lung";
import { type Checked, type SummaryResponse, checkClaims, requestSummary } from "./summaryChecks";

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "done"; response: SummaryResponse; checked: Checked };

/** What a ref points at, in words the reader can use, or null if the app does not hold it. */
function sourceLabel(ref: string, days: Day[], readings: LungReading[]): { text: string; date?: string } | null {
  const day = days.find((d) => d.ref === ref);
  if (day) return { text: `${day.role} ${day.date} (${day.state})`, date: day.date };
  const reading = readings.find((r) => r.ref === ref);
  return reading ? { text: `lung reading ${reading.date}` } : null;
}

export function Summary(props: { days: Day[]; readings: LungReading[]; onSelect: (date: string) => void }) {
  const [state, setState] = useState<State>({ kind: "idle" });

  async function summarise() {
    setState({ kind: "loading" });
    let response: SummaryResponse;
    try {
      const client = await FHIR.oauth2.ready();
      const token = client.state.tokenResponse?.access_token;
      response = token
        ? await requestSummary(token)
        : { status: "unavailable", text: "", claims: [], claims_dropped: 0 };
    } catch {
      response = { status: "unavailable", text: "", claims: [], claims_dropped: 0 };
    }
    setState({ kind: "done", response, checked: checkClaims(response, props.days, props.readings) });
  }

  return (
    <section className="summary" aria-labelledby="summary-h" data-testid="summary">
      <h2 id="summary-h">Summary</h2>
      <p className="through">
        Written by an AI model from this patient's record, describing it only. Each figure is checked against the
        record below before it is shown.
      </p>
      <button type="button" onClick={() => void summarise()} disabled={state.kind === "loading"}>
        {state.kind === "done" ? "Summarise again" : "Summarise"}
      </button>
      <div aria-live="polite" data-testid="summary-result">
        {state.kind === "loading" && <p>Summarising…</p>}
        {state.kind === "done" && <Result state={state} {...props} />}
      </div>
    </section>
  );
}

function Result({ state, days, readings, onSelect }: { state: Extract<State, { kind: "done" }> } & {
  days: Day[];
  readings: LungReading[];
  onSelect: (date: string) => void;
}) {
  const { response, checked } = state;
  if (response.status === "unavailable") {
    return <p data-testid="summary-state">The summary is not available right now. The strips above stand on their own.</p>;
  }
  if (response.status === "declined") return <p data-testid="summary-state">The summary service did not accept this session.</p>;
  if (response.status === "failed") return <p data-testid="summary-state">A summary could not be shown. The strips above stand on their own.</p>;
  if (response.status === "not_in_record") return <p data-testid="summary-state">The record holds nothing to summarise.</p>;
  const allChecked = checked.hidden === 0 && checked.shown.length > 0;
  return (
    <div data-testid="summary-state">
      {checked.shown.length > 0 && (
        <ul data-testid="summary-claims">
          {checked.shown.map(({ claim, sentence }) => (
            <li key={`${claim.measure}`}>
              {sentence}{" "}
              <details>
                <summary>{claim.refs.length} source {claim.refs.length === 1 ? "record" : "records"}</summary>
                <ul>
                  {claim.refs.map((ref) => {
                    const source = sourceLabel(ref, days, readings);
                    return (
                      <li key={ref}>
                        {source?.date ? (
                          <button type="button" className="link" onClick={() => onSelect(source.date as string)}>
                            {source.text}
                          </button>
                        ) : (
                          (source?.text ?? ref)
                        )}
                      </li>
                    );
                  })}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      )}
      {checked.hidden > 0 && (
        <p className="through" data-testid="summary-hidden">
          {checked.hidden} {checked.hidden === 1 ? "figure" : "figures"} could not be checked against the record
          and {checked.hidden === 1 ? "is" : "are"} not shown, and the written text is not shown either.
        </p>
      )}
      {allChecked && <p data-testid="summary-text">{response.text}</p>}
    </div>
  );
}
