export interface HumanName {
  use?: string;
  family?: string;
  given?: string[];
}

/** The patient's official name if there is one, else the first. Falls back to a plain word. */
export function displayName(names: HumanName[] | undefined): string {
  const name = names?.find((n) => n.use === "official") ?? names?.[0];
  if (!name) return "Unnamed patient";
  const full = [...(name.given ?? []), name.family ?? ""].join(" ").trim();
  return full || "Unnamed patient";
}
