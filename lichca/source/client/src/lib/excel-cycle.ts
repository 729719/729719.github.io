const DAY_MS = 86_400_000;
const EXCEL_EPOCH_UTC = Date.UTC(1899, 11, 30);

type DateParts = { year?: number; month?: number; day: number };

function parseExcelHeader(value: unknown): DateParts | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return { year: value.getFullYear(), month: value.getMonth() + 1, day: value.getDate() };
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    if (!Number.isInteger(value)) return null;
    if (value >= 1 && value <= 31) return { day: value };
    if (value <= 0 || value > 2_958_465) return null;
    const date = new Date(EXCEL_EPOCH_UTC + value * DAY_MS);
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
  }
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return null;

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (iso) return { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) };

  const dayFirst = /^(\d{1,2})[/.\-](\d{1,2})(?:[/.\-](\d{2}|\d{4}))?$/.exec(text);
  if (dayFirst) {
    const shortYear = dayFirst[3] ? Number(dayFirst[3]) : undefined;
    return { day: Number(dayFirst[1]), month: Number(dayFirst[2]), year: shortYear === undefined ? undefined : shortYear < 100 ? 2000 + shortYear : shortYear };
  }

  if (/^\d{1,2}$/.test(text)) return { day: Number(text) };
  if (/^\d{3,7}$/.test(text)) {
    const serial = Number(text);
    if (serial <= 0 || serial > 2_958_465) return null;
    const date = new Date(EXCEL_EPOCH_UTC + serial * DAY_MS);
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
  }
  return null;
}

export function validateExcelCycleHeaders(headers: unknown[], expectedDates: string[]): string {
  const cells = [...headers];
  while (cells.length && (cells[cells.length - 1] === null || cells[cells.length - 1] === undefined || String(cells[cells.length - 1]).trim() === "")) cells.pop();

  if (!expectedDates.length) return "Không xác định được ngày của kỳ lịch cần nhập.";
  if (cells.length !== expectedDates.length) {
    return `Kỳ đang chọn có ${expectedDates.length} ngày nhưng file có ${cells.length} cột ngày. Không nhập để tránh lệch ca.`;
  }

  for (let index = 0; index < expectedDates.length; index += 1) {
    const actual = parseExcelHeader(cells[index]);
    const [year, month, day] = expectedDates[index].split("-").map(Number);
    if (!actual || actual.day !== day || (actual.month !== undefined && actual.month !== month) || (actual.year !== undefined && actual.year !== year)) {
      return `Cột ngày thứ ${index + 1} trong file không khớp ngày ${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}. Không nhập để tránh lệch ca.`;
    }
  }
  return "";
}

export function validateExcelIdentityHeaders(headers: unknown[]): string {
  const normalize = (value: unknown) => String(value ?? "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const aliases = [
    new Set(["eid", "employeeid", "employeecode", "manhanvien"]),
    new Set(["name", "employeename", "hovaten", "tennhanvien"]),
    new Set(["department", "dept", "bophan"]),
  ];
  const labels = ["mã nhân viên (eid)", "họ và tên (name)", "bộ phận (department)"];
  for (let index = 0; index < aliases.length; index += 1) {
    if (!aliases[index].has(normalize(headers[index]))) return `Cột ${index + 1} phải là ${labels[index]} theo đúng thứ tự.`;
  }
  return "";
}
