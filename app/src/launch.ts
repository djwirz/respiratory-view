import FHIR from "fhirclient/browser";
import { CLIENT_ID, SCOPES, launchProblem } from "./smart";

const status = document.getElementById("status");
const problem = launchProblem(window.location.search);
if (problem) {
  if (status) status.textContent = problem;
} else {
  FHIR.oauth2
    .authorize({
      clientId: CLIENT_ID,
      scope: SCOPES.join(" "),
      redirectUri: new URL("./", window.location.href).href,
    })
    .catch((error: unknown) => {
      if (status) status.textContent = `Launch failed: ${error instanceof Error ? error.message : String(error)}`;
    });
}
