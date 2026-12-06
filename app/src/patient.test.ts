import { expect, test } from "vitest";
import { displayName } from "./patient";

test("prefers the official name", () => {
  expect(
    displayName([
      { use: "nickname", given: ["Bo"] },
      { use: "official", given: ["Ada", "M"], family: "Lovelace" },
    ]),
  ).toBe("Ada M Lovelace");
});

test("falls back when there is no name", () => {
  expect(displayName(undefined)).toBe("Unnamed patient");
  expect(displayName([{}])).toBe("Unnamed patient");
});
