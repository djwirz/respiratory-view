import { expect, test } from "vitest";
import { SCOPES, isReadOnlyScopeSet, launchProblem } from "./smart";

test("the app asks for read scopes only", () => {
  expect(isReadOnlyScopeSet(SCOPES)).toBe(true);
  expect(SCOPES.some((s) => s.includes("*") || s.includes("write") || s.includes("user/"))).toBe(false);
});

test("the scope check rejects writes and wildcards", () => {
  expect(isReadOnlyScopeSet(["launch", "patient/Observation.write"])).toBe(false);
  expect(isReadOnlyScopeSet(["launch", "patient/*.*"])).toBe(false);
  expect(isReadOnlyScopeSet(["user/Patient.read"])).toBe(false);
});

test("a launch without iss or launch is explained, not attempted", () => {
  expect(launchProblem("")).toMatch(/iss/);
  expect(launchProblem("?iss=http://x")).toMatch(/launch token/);
  expect(launchProblem("?iss=http://x&launch=abc")).toBeNull();
});
