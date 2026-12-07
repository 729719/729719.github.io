import { describe, expect, it } from "vitest";
import { isManagerCodeConfigured, matchesManagerCode, MIN_MANAGER_CODE_LENGTH } from "./manager-auth";

describe("manager access code", () => {
  const strongCode = "abcdefghijklmnopqrstuvwxyzabcdef";

  it("requires a configured code with at least 24 characters", () => {
    expect(MIN_MANAGER_CODE_LENGTH).toBe(24);
    expect(isManagerCodeConfigured(undefined)).toBe(false);
    expect(isManagerCodeConfigured("short-code")).toBe(false);
    expect(isManagerCodeConfigured(strongCode)).toBe(true);
  });

  it("matches only the exact manager code", () => {
    expect(matchesManagerCode(strongCode, strongCode)).toBe(true);
    expect(matchesManagerCode("wrong-code", strongCode)).toBe(false);
    expect(matchesManagerCode(strongCode, undefined)).toBe(false);
    expect(matchesManagerCode("", strongCode)).toBe(false);
  });
});
