// SMART launch settings (spec §8). Read scopes only (invariant 3); a test enforces it.
export const CLIENT_ID = "respiratory-view";

export const SCOPES = [
  "launch",
  "patient/Patient.read",
  "patient/MedicationRequest.read",
  "patient/Observation.read",
  "patient/Device.read",
] as const;

export function isReadOnlyScopeSet(scopes: readonly string[]): boolean {
  return scopes.every(
    (scope) =>
      scope === "launch" ||
      scope === "openid" ||
      scope === "fhirUser" ||
      /^patient\/[A-Za-z]+\.read$/.test(scope),
  );
}

/** A launch needs the server (`iss`) and the launch token. Without them there is nothing to ask. */
export function launchProblem(search: string): string | null {
  const params = new URLSearchParams(search);
  if (!params.get("iss")) return "This page is opened by a SMART launcher, which passes the server address (iss).";
  if (!params.get("launch")) return "This page is opened by a SMART launcher, which passes a launch token (launch).";
  return null;
}
