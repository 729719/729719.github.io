import { describe, expect, it } from "vitest";
import { getVietnameseLunarDate } from "./lunar-date";

describe("Vietnamese lunar date conversion", () => {
  it("matches dates shown in the supplied December 2026 calendar reference", () => {
    expect(getVietnameseLunarDate("2026-12-07")).toEqual({ day: 29, month: 10, year: 2026, leap: false });
    expect(getVietnameseLunarDate("2026-12-08")).toEqual({ day: 30, month: 10, year: 2026, leap: false });
    expect(getVietnameseLunarDate("2026-12-09")).toEqual({ day: 1, month: 11, year: 2026, leap: false });
    expect(getVietnameseLunarDate("2026-12-25")).toEqual({ day: 17, month: 11, year: 2026, leap: false });
  });

  it("uses Vietnam's lunar year across the Gregorian year boundary", () => {
    expect(getVietnameseLunarDate("2027-01-08")).toEqual({ day: 1, month: 12, year: 2026, leap: false });
    expect(getVietnameseLunarDate("2027-02-06")).toEqual({ day: 1, month: 1, year: 2027, leap: false });
  });

  it("marks a leap lunar month", () => {
    expect(getVietnameseLunarDate("2023-03-22")).toEqual({ day: 1, month: 2, year: 2023, leap: true });
  });
});
