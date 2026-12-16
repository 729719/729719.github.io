import { describe, expect, it } from "vitest";
import {
  parseRosterPdfItems,
  periodStartFromFilename,
  validatePdfPeriod,
  type PositionedTextItem,
} from "./roster-pdf";

const dayNumbers = [21, 22, 23, 24, 25, 26, 27, 28, 29, 30, ...Array.from({ length: 20 }, (_, index) => index + 1)];
const centers = Array.from({ length: dayNumbers.length }, (_, index) => 121.83 + index * 10.32);

function cycleDayNumbers(periodStart: string) {
  const [year, month, day] = periodStart.split("-").map(Number);
  const cursor = new Date(Date.UTC(year, month - 1, day));
  const end = new Date(Date.UTC(year, month, 20));
  const result: number[] = [];
  while (cursor <= end) {
    result.push(cursor.getUTCDate());
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}

function item(text: string, x: number, y: number, width = Math.max(1, text.length * 0.8)): PositionedTextItem {
  return { text, x, y, width };
}

function shift(text: string, index: number, y: number) {
  const width = Math.max(2, text.length * 0.8);
  return item(text, centers[index] - width / 2, y, width);
}

function sampleItems(secondShift = "0600_9") {
  const items: PositionedTextItem[] = dayNumbers.map((day, index) => item(String(day), 120.5 + index * 10.32, 62.4, String(day).length * 1.35));
  items.push(item("OFFICE", 262.5, 70.2));
  items.push(item("10000001", 70.3, 74), item("Nhân viên A", 87.1, 74), shift("RDO", 0, 74), shift("PH", 2, 74));
  items.push(item("HVAC", 87.5, 81));
  items.push(item("10000002", 70.3, 85), item("Nhân viên B", 87.1, 85), shift(secondShift, 1, 85));
  return items;
}

describe("parseRosterPdfItems", () => {
  it("uses PDF x-coordinates so empty cells do not shift later shifts", () => {
    const result = parseRosterPdfItems(sampleItems());
    expect(result.errors).toEqual([]);
    expect(result.headerDayNumbers).toEqual(dayNumbers);
    expect(result.roster).toHaveLength(2);
    expect(result.roster[0].department).toBe("OFFICE");
    expect(result.roster[0].shifts.slice(0, 4)).toEqual(["RDO", "", "PH", ""]);
    expect(result.roster[1].department).toBe("HVAC");
    expect(result.roster[1].shifts.slice(0, 3)).toEqual(["", "0600_9", ""]);
  });

  it("keeps the final day column when an A4 export places it beyond x=438", () => {
    const items = sampleItems();
    const finalDay = items.find((entry) => entry.text === "20" && entry.y === 62.4);
    if (!finalDay) throw new Error("Test fixture is missing day 20");
    finalDay.x = 438.1;
    const result = parseRosterPdfItems(items);
    expect(result.errors).toEqual([]);
    expect(result.headerDayNumbers).toEqual(dayNumbers);
  });

  it("blocks an unknown code instead of silently importing it", () => {
    const result = parseRosterPdfItems(sampleItems("VAC"));
    expect(result.roster[1].shifts[1]).toBe("");
    expect(result.errors.some((error) => error.includes("không được hỗ trợ"))).toBe(true);
  });

  it("reports repeated employee IDs", () => {
    const repeated = [...sampleItems(), item("10000001", 70.3, 90), item("Nhân viên C", 87.1, 90)];
    const result = parseRosterPdfItems(repeated);
    expect(result.errors.some((error) => error.includes("bị lặp"))).toBe(true);
  });

  it("recognizes the Other department label", () => {
    const withOther = [...sampleItems(), item("OTHER", 262.5, 92), item("10000003", 70.3, 96), item("Nhân viên C", 87.1, 96)];
    const result = parseRosterPdfItems(withOther);
    expect(result.errors).toEqual([]);
    expect(result.roster[2].department).toBe("Other");
  });
});

describe("PDF roster period helpers", () => {
  it("detects a cycle from an English date range in the filename", () => {
    expect(periodStartFromFilename("12.RosterP2from21Novto20Dec,2026.pdf", "2026-10-21")).toBe("2026-11-21");
    expect(periodStartFromFilename("Lich-ca-2026-11-21.xlsx", "2026-10-21")).toBe("2026-11-21");
    expect(periodStartFromFilename("11.RosterP2from21Octto20Nov,206(1).pdf", "2026-11-21")).toBe("2026-10-21");
  });

  it("validates cycle lengths including short February cycles", () => {
    expect(validatePdfPeriod("2026-11-21", dayNumbers)).toBe("");
    expect(validatePdfPeriod("2026-12-21", [21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, ...Array.from({ length: 20 }, (_, index) => index + 1)])).toBe("");
    expect(validatePdfPeriod("2027-02-21", [21, 22, 23, 24, 25, 26, 27, 28, ...Array.from({ length: 20 }, (_, index) => index + 1)] )).toBe("");
    expect(validatePdfPeriod("2028-02-21", cycleDayNumbers("2028-02-21"))).toBe("");
    expect(validatePdfPeriod("2026-04-21", cycleDayNumbers("2026-04-21"))).toBe("");
    expect(validatePdfPeriod("2026-11-20", dayNumbers)).toContain("ngày 21");
  });

  it("rejects a missing, extra, or reordered PDF day column", () => {
    const leapCycle = cycleDayNumbers("2028-02-21");
    expect(leapCycle).toHaveLength(29);
    expect(validatePdfPeriod("2028-02-21", leapCycle.slice(0, -1))).toContain("29 ngày");
    expect(validatePdfPeriod("2028-02-21", [...leapCycle, 21])).toContain("29 ngày");
    const reordered = [...leapCycle];
    [reordered[2], reordered[3]] = [reordered[3], reordered[2]];
    expect(validatePdfPeriod("2028-02-21", reordered)).toContain("không khớp");
  });
});
