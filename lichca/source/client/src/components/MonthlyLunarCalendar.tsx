import { useMemo } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { getVietnameseLunarDate } from "@/lib/lunar-date";

type MonthlyLunarCalendarProps = {
  days: Date[];
  shifts: string[];
  selectedDate: string;
  onSelectDate: (date: string) => void;
};

const weekdayLabels = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const shiftLabels: Record<string, string> = {
  "0600_9": "06:00",
  "0830_9": "08:30",
  "0830_10": "08:30/10h",
  "1100_9": "11:00",
  "1200_9": "12:00",
  "1400_9": "14:00",
  "2200_9": "22:00",
  RDO: "Nghỉ",
  PH: "Lễ",
  AL: "Phép",
  BD: "Nghỉ bù",
  TIL: "TIL",
  "TIL/AL": "TIL/AL",
};

const toIso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const shiftClass = (value: string) => `shift-${value.replace(/[^a-zA-Z0-9]/g, "").toLowerCase() || "empty"}`;
const formatShortDate = (date: Date) => `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}`;

export default function MonthlyLunarCalendar({ days, shifts, selectedDate, onSelectDate }: MonthlyLunarCalendarProps) {
  const [selectedYear, selectedMonth] = selectedDate.split("-").map(Number);
  const monthDate = useMemo(() => new Date(selectedYear, selectedMonth - 1, 1, 12), [selectedYear, selectedMonth]);
  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1, 12);
    const mondayOffset = (firstOfMonth.getDay() + 6) % 7;
    const firstCell = new Date(firstOfMonth);
    firstCell.setDate(firstOfMonth.getDate() - mondayOffset);
    const daysInMonth = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0, 12).getDate();
    const cellCount = Math.ceil((mondayOffset + daysInMonth) / 7) * 7;
    return Array.from({ length: cellCount }, (_, index) => {
      const date = new Date(firstCell);
      date.setDate(firstCell.getDate() + index);
      return date;
    });
  }, [monthDate]);
  const shiftIndexByDate = useMemo(() => new Map(days.map((date, index) => [toIso(date), index] as const)), [days]);
  const lunarByDate = useMemo(() => new Map(calendarDays.map(date => {
    const isoDate = toIso(date);
    return [isoDate, getVietnameseLunarDate(isoDate)] as const;
  })), [calendarDays]);
  const today = toIso(new Date());

  const targetMonth = (offset: number) => new Date(monthDate.getFullYear(), monthDate.getMonth() + offset, 1, 12);
  const canNavigate = (offset: number) => {
    const target = targetMonth(offset);
    return days.some(day => day.getFullYear() === target.getFullYear() && day.getMonth() === target.getMonth());
  };
  const changeMonth = (offset: number) => {
    const target = targetMonth(offset);
    const firstDayInPeriod = days.find(day => day.getFullYear() === target.getFullYear() && day.getMonth() === target.getMonth());
    if (firstDayInPeriod) onSelectDate(toIso(firstDayInPeriod));
  };

  const monthName = new Intl.DateTimeFormat("vi-VN", { month: "long" }).format(monthDate);
  const monthTitle = `${monthName.charAt(0).toLocaleUpperCase("vi-VN")}${monthName.slice(1)} / ${monthDate.getFullYear()}`;
  const periodSummary = days.length ? `Kỳ ${formatShortDate(days[0])} – ${formatShortDate(days[days.length - 1])}/${days[days.length - 1].getFullYear()}` : "";

  return <section className="month-calendar-card" aria-label="Lịch tháng dương và âm">
    <div className="month-calendar-head">
      <div className="month-calendar-title">
        <span className="month-calendar-icon"><CalendarDays size={18} /></span>
        <div>
          <span className="month-calendar-kicker">LỊCH DƯƠNG · ÂM</span>
          <h2>{monthTitle}</h2>
          <p>{periodSummary} · Chọn ngày để xem đội hình ca</p>
        </div>
      </div>
      <div className="month-calendar-nav">
        <button type="button" className="month-calendar-prev" aria-label="Kỳ trước" title="Kỳ trước" disabled={!canNavigate(-1)} onClick={() => changeMonth(-1)}><ChevronLeft size={18} /><span>KỲ TRƯỚC</span></button>
        <button type="button" aria-label="Tháng sau" title="Tháng sau" disabled={!canNavigate(1)} onClick={() => changeMonth(1)}><ChevronRight size={18} /></button>
      </div>
    </div>

    <div className="month-weekdays" aria-hidden="true">
      {weekdayLabels.map((label, index) => <span className={index > 4 ? "weekend-label" : ""} key={label}>{label}</span>)}
    </div>
    <div className="month-calendar-grid" key={`${selectedYear}-${selectedMonth}`} aria-label={monthTitle}>
      {calendarDays.map((date, index) => {
        const isoDate = toIso(date);
        const dayIndex = shiftIndexByDate.get(isoDate);
        const inPeriod = dayIndex !== undefined;
        const shift = inPeriod ? shifts[dayIndex] ?? "" : "";
        const lunar = lunarByDate.get(isoDate)!;
        const isSelected = isoDate === selectedDate;
        const isThisMonth = date.getMonth() === monthDate.getMonth();
        const isToday = isoDate === today;
        const isLunarMarker = lunar.day === 1 || lunar.day === 15;
        const lunarLabel = lunar.day === 1 ? `1/${lunar.month}${lunar.leap ? "N" : ""}` : String(lunar.day);
        const shiftLabel = shiftLabels[shift] ?? shift;
        const accessibleDate = date.toLocaleDateString("vi-VN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
        const accessibleLunar = `âm lịch ${lunar.day}/${lunar.month}${lunar.leap ? " nhuận" : ""}`;
        const ariaLabel = `${accessibleDate}, ${accessibleLunar}${shift ? `, ${shiftLabel}` : ""}${inPeriod ? "" : ", ngoài kỳ lịch"}`;
        const className = [
          "month-calendar-day",
          !isThisMonth && "other-month",
          !inPeriod && "outside-period",
          isSelected && "selected",
          isToday && "today",
          isLunarMarker && "lunar-marker",
        ].filter(Boolean).join(" ");

        return <button
          type="button"
          className={className}
          key={isoDate}
          aria-label={ariaLabel}
          aria-pressed={isSelected}
          aria-current={isToday ? "date" : undefined}
          title={ariaLabel}
          style={{ "--cell-order": Math.min(index, 16) } as React.CSSProperties}
          disabled={!inPeriod}
          onClick={() => onSelectDate(isoDate)}
        >
          <span className="month-calendar-solar">{date.getDate()}</span>
          <span className={`month-calendar-lunar ${isLunarMarker ? "month-boundary" : ""}`}>{lunarLabel}</span>
          {shift && <span className={`month-calendar-shift ${shiftClass(shift)}`}>{shiftLabel}</span>}
          {isToday && <span className="month-calendar-today-mark" aria-hidden="true" />}
        </button>;
      })}
    </div>

    <div className="month-calendar-foot">
      <span><i className="calendar-legend-swatch" /> Ca hoặc trạng thái hiển thị trên ngày đã xếp</span>
      <span className="lunar-calendar-credit">Âm lịch: Nhật Nguyệt (nhatnguyet.org) · UTC+7</span>
    </div>
  </section>;
}
