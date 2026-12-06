// Builds a launch URL the way the SMART launcher's own page does: the `launch` value is the
// base64url of a JSON array (patient id second, encounter fourth; "NONE" skips the picker).
export function launchUrl(patientId: string, launcher = "http://localhost:8091"): string {
  const config = [0, patientId, "", "NONE", 0, 0, 0, "", "", "", "", "", "", "", 0, 1, ""];
  const launch = Buffer.from(JSON.stringify(config)).toString("base64url");
  const iss = encodeURIComponent(`${launcher}/v/r4/fhir`);
  return `http://localhost:4000/launch.html?iss=${iss}&launch=${launch}`;
}
