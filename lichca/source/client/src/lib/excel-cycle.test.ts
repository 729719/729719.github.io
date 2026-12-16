import { describe, expect, it } from "vitest";
import { validateExcelCycleHeaders, validateExcelIdentityHeaders } from "./excel-cycle";

function cycleDates(periodStart: string) {
  const [year, month, day] = periodStart.split("-").map(Number);
  const cursor = new Date(Date.UTC(year, month - 1, day));
  const end = new Date(Date.UTC(year, month, 20));
  const result: string[] = [];
  while (cursor <= end) {
    result.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}

const cycles = [
  ["2027-02-21", 28],
  ["2028-02-21", 29],
  ["2026-11-21", 30],
  ["2026-12-21", 31],
] as const;

describe("Excel cycle date headers", () => {
  it.each(cycles)("accepts cycle starting %s with %i days", (period, count) => {
    const dates = cycleDates(period);
    expect(dates).toHaveLength(count);
    expect(validateExcelCycleHeaders(dates, dates)).toBe("");
  });

  it("accepts legacy day/month labels and day-number-only headers in exact positions", () => {
    const dates = cycleDates("2028-02-21");
    expect(validateExcelCycleHeaders(dates.map(date => `${date.slice(8, 10)}/${date.slice(5, 7)}`), dates)).toBe("");
    expect(validateExcelCycleHeaders(dates.map(date => Number(date.slice(8, 10))), dates)).toBe("");
  });

  it("rejects missing, excess, reordered, mismatched-month and wrong-year date columns", () => {
    const dates = cycleDates("2028-02-21");
    expect(validateExcelCycleHeaders(dates.slice(0, -1), dates)).toContain("29 ngày");
    expect(validateExcelCycleHeaders([...dates, "2028-03-21"], dates)).toContain("29 ngày");
    const reordered = [...dates];
    [reordered[2], reordered[3]] = [reordered[3], reordered[2]];
    expect(validateExcelCycleHeaders(reordered, dates)).toContain("không khớp");
    const wrongMonth = [...dates];
    wrongMonth[8] = "2028-03-29";
    expect(validateExcelCycleHeaders(wrongMonth, dates)).toContain("không khớp");
    const wrongYear = [...dates];
    wrongYear[0] = "2027-02-21";
    expect(validateExcelCycleHeaders(wrongYear, dates)).toContain("không khớp");
  });

  it("accepts Excel serial dates for full date cells", () => {
    const dates = cycleDates("2026-12-21");
    const serials = dates.map(date => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000));
    expect(validateExcelCycleHeaders(serials, dates)).toBe("");
  });

  it("accepts the Vietnamese and English identity headings only in the required order", () => {
    expect(validateExcelIdentityHeaders(["Mã nhân viên", "Họ và tên", "Bộ phận"])).toBe("");
    expect(validateExcelIdentityHeaders(["eid", "name", "department"])).toBe("");
    expect(validateExcelIdentityHeaders(["name", "eid", "department"])).toContain("Cột 1");
  });
});
