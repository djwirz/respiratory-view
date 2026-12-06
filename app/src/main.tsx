import FHIR from "fhirclient/browser";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { type HumanName, displayName } from "./patient";

interface PatientView {
  name: string;
  birthDate: string;
}

function App() {
  const [patient, setPatient] = useState<PatientView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    FHIR.oauth2
      .ready()
      .then((client) => client.patient.read())
      .then((p) =>
        setPatient({
          name: displayName((p as { name?: HumanName[] }).name),
          birthDate: (p as { birthDate?: string }).birthDate ?? "unknown",
        }),
      )
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  return (
    <main>
      <h1>Respiratory view</h1>
      {error && (
        <p role="alert">
          This app is opened from a SMART launcher. Start at <code>launch.html</code> with a launch. ({error})
        </p>
      )}
      {patient && (
        <p data-testid="patient">
          {patient.name}, born {patient.birthDate}
        </p>
      )}
      {!patient && !error && <p>Loading…</p>}
      <p>
        <small>Synthetic data. Not a medical device and gives no clinical advice.</small>
      </p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
