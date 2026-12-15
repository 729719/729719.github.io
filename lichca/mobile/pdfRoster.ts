export type RosterPerson = {
  eid: string;
  name: string;
  department: string;
  shifts: string[];
};

export type PositionedTextItem = {
  text: string;
  x: number;
  y: number;
  width: number;
};

export type PdfRosterParseResult = {
  roster: RosterPerson[];
  headerDayNumbers: number[];
  errors: string[];
};

const VALID_SHIFTS = new Set([
  "",
  "0600_9",
  "0830_9",
  "1400_9",
  "2200_9",
  "RDO",
  "PH",
  "AL",
  "AL/TIL",
  "BD",
  "SL",
  "TIL",
  "TIL/AL",
]);

const isValidShiftCode = (value: string) => VALID_SHIFTS.has(value) || /^(?:[01]\d|2[0-3])[0-5]\d_\d+$/.test(value);

const DEPARTMENT_BY_LABEL: Record<string, string> = {
  OFFICE: "OFFICE",
  HVAC: "HVAC",
  ELECTRICIAN: "Electrician",
  PLUMBING: "Plumbing",
  FLS: "FLS",
  KITCHEN: "Kitchen",
  AV: "AV",
  ELV: "ELV",
  BUILDING: "Building",
  OTHER: "Other",
};

const ENGLISH_MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function groupByLine(items: PositionedTextItem[], tolerance = 0.8) {
  const lines: Array<{ y: number; items: PositionedTextItem[] }> = [];
  const sorted = [...items]
    .filter((item) => item.text.trim())
    .sort((a, b) => a.y - b.y || a.x - b.x);

  for (const item of sorted) {
    let line = lines[lines.length - 1];
    if (!line || Math.abs(item.y - line.y) > tolerance) {
      line = { y: item.y, items: [] };
      lines.push(line);
    }
    line.items.push(item);
  }

  return lines;
}

function normalizeLabel(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
}

function hasRosterDaySequence(values: number[]) {
  if (values.length < 28 || values.length > 31 || values[0] !== 21 || values.at(-1) !== 20) return false;
  let rollover = false;
  for (let index = 1; index < values.length; index += 1) {
    const previous = values[index - 1];
    const current = values[index];
    if (!rollover && current === 1 && previous >= 28 && previous <= 31) {
      rollover = true;
      continue;
    }
    if (current !== previous + 1) return false;
  }
  return rollover;
}

function getExpectedCycleDays(periodStart: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(periodStart);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const start = new Date(Date.UTC(year, month - 1, day));
  if (
    start.getUTCFullYear() !== year ||
    start.getUTCMonth() !== month - 1 ||
    start.getUTCDate() !== 21
  ) return null;

  const end = new Date(Date.UTC(year, month, 20));
  const count = Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1;
  return Array.from({ length: count }, (_, index) => new Date(start.getTime() + index * 86_400_000).getUTCDate());
}

export function validatePdfPeriod(periodStart: string, headerDayNumbers: number[]) {
  const expected = getExpectedCycleDays(periodStart);
  if (!expected) return "Ngày bắt đầu kỳ phải là ngày 21.";
  if (expected.length !== headerDayNumbers.length) {
    return `Kỳ đã chọn có ${expected.length} ngày nhưng PDF có ${headerDayNumbers.length} cột ngày.`;
  }
  if (expected.some((day, index) => day !== headerDayNumbers[index])) {
    return "Ngày bắt đầu không khớp với các số ngày trong tiêu đề PDF.";
  }
  return "";
}

export function periodStartFromFilename(filename: string, fallback: string) {
  const isoDate = /(?:^|[^\d])(\d{4})[-_.](\d{1,2})[-_.](\d{1,2})(?:[^\d]|$)/.exec(filename);
  if (isoDate) {
    const candidate = `${isoDate[1]}-${isoDate[2].padStart(2, "0")}-${isoDate[3].padStart(2, "0")}`;
    if (!validatePdfPeriod(candidate, getExpectedCycleDays(candidate) ?? [])) return candidate;
  }

  const fallbackYear = /^(\d{4})-\d{2}-\d{2}$/.exec(fallback)?.[1];
  const namedDate = /(?:from)?\s*(\d{1,2})\s*([a-z]{3,9})\s*to\s*\d{1,2}\s*[a-z]{3,9}\s*,?\s*(\d{2,4})?/i.exec(filename);
  if (namedDate) {
    const day = Number(namedDate[1]);
    const month = ENGLISH_MONTHS[namedDate[2].toLowerCase()];
    const year = namedDate[3]?.length === 4 ? namedDate[3] : fallbackYear;
    if (month && day === 21 && year) return `${year}-${String(month).padStart(2, "0")}-21`;
  }

  return fallback;
}

export function parseRosterPdfItems(items: PositionedTextItem[]): PdfRosterParseResult {
  const lines = groupByLine(items);
  const header = lines
    .map((line) => ({
      line,
      dayItems: line.items
        // The final day column can sit just beyond x=438 on A4 exports.
        // Keep the boundary inside the page so day 20 is not discarded.
        .filter((item) => item.x >= 110 && item.x < 560 && /^\d{1,2}$/.test(item.text.trim()))
        .sort((a, b) => a.x - b.x),
    }))
    .find(({ dayItems }) => hasRosterDaySequence(dayItems.map((item) => Number(item.text.trim()))));

  if (!header) {
    return {
      roster: [],
      headerDayNumbers: [],
      errors: ["Không tìm thấy tiêu đề ngày 21–20 dạng văn bản. Có thể PDF là bản scan hoặc không đúng mẫu."]
    };
  }

  const dayCenters = header.dayItems.map((item) => item.x + item.width / 2);
  const spacing = dayCenters.length > 1 ? dayCenters[1] - dayCenters[0] : 0;
  if (spacing < 5 || spacing > 20 || dayCenters.some((center, index) => index > 0 && center <= dayCenters[index - 1])) {
    return {
      roster: [],
      headerDayNumbers: header.dayItems.map((item) => Number(item.text.trim())),
      errors: ["Các cột ngày trong PDF không đều hoặc không theo thứ tự; không thể gán ca an toàn."]
    };
  }

  const errors: string[] = [];
  const roster: RosterPerson[] = [];
  const seenEids = new Set<string>();
  let currentDepartment = "";

  for (const line of lines) {
    if (line.y <= header.line.y) continue;

    const departmentLabel = line.items
      .map((item) => normalizeLabel(item.text))
      .find((label) => Boolean(DEPARTMENT_BY_LABEL[label]));
    const eidItem = line.items.find((item) => item.x >= 55 && item.x < 85 && /^\d{6,14}$/.test(item.text.trim()));

    if (departmentLabel && !eidItem) {
      currentDepartment = DEPARTMENT_BY_LABEL[departmentLabel];
      continue;
    }
    if (!eidItem) continue;

    const eid = eidItem.text.trim().replace(/\.0$/, "");
    if (seenEids.has(eid)) errors.push(`Mã nhân viên bị lặp ở dòng PDF ${roster.length + 1}.`);
    seenEids.add(eid);

    const nameItems = line.items
      .filter((item) => item.x >= 82 && item.x < dayCenters[0] - 5)
      .sort((a, b) => a.x - b.x);
    const name = nameItems.map((item) => item.text.trim()).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
    if (!name) errors.push(`Thiếu họ tên ở dòng PDF ${roster.length + 1}.`);
    if (!currentDepartment) errors.push(`Không nhận diện được bộ phận ở dòng PDF ${roster.length + 1}.`);

    const cellParts = Array.from({ length: dayCenters.length }, () => [] as Array<{ x: number; text: string }>);
    for (const item of line.items) {
      if (item === eidItem || nameItems.includes(item)) continue;
      const center = item.x + item.width / 2;
      let nearestIndex = -1;
      let nearestDistance = Number.POSITIVE_INFINITY;
      for (let index = 0; index < dayCenters.length; index += 1) {
        const distance = Math.abs(center - dayCenters[index]);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestIndex = index;
        }
      }
      if (nearestIndex >= 0 && nearestDistance <= spacing / 2 + 0.35) {
        cellParts[nearestIndex].push({ x: item.x, text: item.text.trim() });
      }
    }

    const shifts = cellParts.map((parts, index) => {
      const value = parts.sort((a, b) => a.x - b.x).map((part) => part.text).join("").replace(/\s+/g, "").trim();
      if (!value) return "";
      if (!isValidShiftCode(value)) {
        errors.push(`Mã ca không được hỗ trợ ở dòng PDF ${roster.length + 1}, ngày thứ ${index + 1}: ${value}.`);
        return "";
      }
      return value;
    });

    roster.push({ eid, name, department: currentDepartment, shifts });
    if (roster.length > 500) {
      errors.push("PDF có quá 500 dòng nhân viên; đã dừng đọc để tránh nhập nhầm dữ liệu.");
      break;
    }
  }

  if (!roster.length) errors.push("Không tìm thấy dòng nhân viên trong PDF.");
  return {
    roster,
    headerDayNumbers: header.dayItems.map((item) => Number(item.text.trim())),
    errors,
  };
}
