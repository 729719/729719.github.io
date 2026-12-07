import { AlertTriangle, ArrowDownToLine, CheckCircle2, FileSpreadsheet, ShieldCheck, X } from "lucide-react";
import { validatePdfPeriod, type RosterPerson } from "@/lib/roster-pdf";

type Props = {
  fileName: string;
  roster: RosterPerson[];
  currentRoster: RosterPerson[];
  signedInEid: string;
  periodStart: string;
  headerDayNumbers: number[];
  errors: string[];
  onPeriodStartChange: (value: string) => void;
  onCancel: () => void;
  onDownload: () => void;
  onConfirmSync: () => void;
};

const departmentNames: Record<string, string> = {
  OFFICE: "Văn phòng",
  HVAC: "HVAC",
  Electrician: "Điện",
  Plumbing: "Cấp thoát nước",
  FLS: "PCCC",
  Kitchen: "Bếp",
  AV: "AV",
  ELV: "ELV",
  Building: "Tòa nhà",
  Other: "Khác",
};

const shiftLabel: Record<string, string> = {
  "0600_9": "06:00",
  "0830_9": "08:30",
  "0830_10": "08:30/10h",
  "1100_9": "11:00",
  "1200_9": "12:00",
  "1400_9": "14:00",
  "2200_9": "22:00",
  RDO: "RDO",
  PH: "PH",
  AL: "AL",
  BD: "BD",
  TIL: "TIL",
  "TIL/AL": "TIL/AL",
  "": "—",
};

const shiftClass = (value: string) => `shift-${value.replace(/[^a-zA-Z0-9]/g, "").toLowerCase() || "empty"}`;

function daysFromStart(periodStart: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(periodStart);
  if (!match || match[3] !== "21") return [];
  const year = Number(match[1]);
  const month = Number(match[2]);
  const validStart = new Date(Date.UTC(year, month - 1, 21));
  if (validStart.getUTCFullYear() !== year || validStart.getUTCMonth() !== month - 1) return [];
  const start = new Date(`${periodStart}T12:00:00`);
  const nextMonth = new Date(start);
  nextMonth.setMonth(start.getMonth() + 1);
  nextMonth.setDate(20);
  const length = Math.round((nextMonth.getTime() - start.getTime()) / 86_400_000) + 1;
  return Array.from({ length }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date;
  });
}

function formatDate(date: Date) {
  return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function formatPeriod(days: Date[]) {
  if (!days.length) return "Chưa xác định";
  return `${formatDate(days[0])}–${formatDate(days[days.length - 1])}/${days[days.length - 1].getFullYear()}`;
}

export default function PdfRosterPreview({
  fileName,
  roster,
  currentRoster,
  signedInEid,
  periodStart,
  headerDayNumbers,
  errors,
  onPeriodStartChange,
  onCancel,
  onDownload,
  onConfirmSync,
}: Props) {
  const days = daysFromStart(periodStart);
  const periodError = validatePdfPeriod(periodStart, headerDayNumbers);
  const importedIds = new Set(roster.map((person) => person.eid));
  const currentIds = new Set(currentRoster.map((person) => person.eid));
  const missingCount = currentRoster.filter((person) => !importedIds.has(person.eid)).length;
  const addedCount = roster.filter((person) => !currentIds.has(person.eid)).length;
  const managerIncluded = importedIds.has(signedInEid);
  const blocked = errors.length > 0 || Boolean(periodError) || !managerIncluded || days.length !== headerDayNumbers.length;

  return (
    <section className="pdf-review-card" aria-labelledby="pdf-review-title">
      <div className="pdf-review-heading">
        <div>
          <div className="pdf-review-kicker"><FileSpreadsheet size={15} /> PDF · XEM TRƯỚC DỮ LIỆU</div>
          <h2 id="pdf-review-title">Kiểm tra lịch trước khi đồng bộ</h2>
          <p className="pdf-file-name" title={fileName}>{fileName}</p>
        </div>
        <button type="button" className="pdf-close-button" aria-label="Đóng bản xem trước" onClick={onCancel}><X size={17} /></button>
      </div>

      <div className="pdf-privacy-note"><ShieldCheck size={16} /><span>PDF được đọc ngay trong trình duyệt này, không tải lên máy chủ. Chỉ dữ liệu lịch được gửi khi bạn bấm xác nhận đồng bộ.</span></div>

      <div className="pdf-review-summary">
        <div><b>{roster.length}</b><span>nhân viên</span></div>
        <div><b>{headerDayNumbers.length}</b><span>cột ngày</span></div>
        <div><b>{roster.length * headerDayNumbers.length}</b><span>ô lịch được rà soát</span></div>
        <div><b>{formatPeriod(days)}</b><span>kỳ dự kiến</span></div>
      </div>

      <div className="pdf-review-controls">
        <label className="period-edit">Bắt đầu kỳ (ngày 21)<input aria-label="Ngày bắt đầu kỳ PDF" type="date" value={periodStart} onChange={(event) => onPeriodStartChange(event.target.value)} /></label>
        <span className="pdf-employee-diff">So với lịch hiện tại: {missingCount} thiếu · {addedCount} mới</span>
      </div>

      {periodError && <div className="pdf-error" role="alert"><AlertTriangle size={16} /><span>{periodError}</span></div>}
      {errors.length > 0 && <div className="pdf-error" role="alert"><AlertTriangle size={16} /><div><b>Chưa thể đồng bộ; cần sửa mẫu hoặc kiểm tra file:</b><ul>{errors.map((error, index) => <li key={`${index}-${error}`}>{error}</li>)}</ul></div></div>}
      {!managerIncluded && <div className="pdf-error" role="alert"><AlertTriangle size={16} /><span>PDF không có mã nhân viên của quản lý đang đăng nhập; hệ thống sẽ từ chối đồng bộ.</span></div>}
      {(missingCount > 0 || addedCount > 0) && <div className="pdf-warning"><AlertTriangle size={16} /><span>Số lượng/mã nhân viên khác lịch hiện tại. Hãy kiểm tra bảng bên dưới; khi tiếp tục, lịch cũ sẽ được thay toàn bộ.</span></div>}

      <div className="pdf-review-actions">
        <span>{blocked ? "Có lỗi cần xử lý trước khi tiếp tục." : <><CheckCircle2 size={15} /> Dữ liệu hợp lệ để tải hoặc đồng bộ sau khi rà soát.</>}</span>
        <div>
          <button type="button" className="secondary-button" onClick={onCancel}>Hủy</button>
          <button type="button" className="secondary-button" onClick={onDownload} disabled={blocked}><ArrowDownToLine size={15} />Tải Excel</button>
          <button type="button" className="primary-button" onClick={onConfirmSync} disabled={blocked}>Xác nhận đồng bộ</button>
        </div>
      </div>

      <div className="pdf-preview-caption">Bảng xem trước gồm toàn bộ nhân viên và từng ca. Tổng hợp/chú giải nằm ngoài các cột ngày không được nhập.</div>
      <div className="sheet-wrap pdf-preview-table">
        <table className="schedule-sheet">
          <thead><tr>
            <th className="sticky-col sticky-one">Mã NV</th>
            <th className="sticky-col sticky-two">Họ và tên</th>
            <th className="sticky-col sticky-three">Bộ phận</th>
            {days.map((date) => <th key={date.toISOString()}><span>{date.toLocaleDateString("vi-VN", { weekday: "short" }).replace("Th ", "T")}</span><b>{date.getDate()}</b>{date.getDate() === 1 || date.getDate() === 21 ? <small>{date.toLocaleDateString("vi-VN", { month: "short" })}</small> : null}</th>)}
          </tr></thead>
          <tbody>{roster.map((person) => <tr key={person.eid}>
            <td className="sticky-col sticky-one code-cell">{person.eid}</td>
            <td className="sticky-col sticky-two name-cell">{person.name}</td>
            <td className="sticky-col sticky-three dept-cell">{departmentNames[person.department] ?? person.department}</td>
            {days.map((date, index) => {
              const code = person.shifts[index] || "";
              return <td key={`${person.eid}-${date.toISOString()}`}><span className={`sheet-select ${shiftClass(code)}`}>{shiftLabel[code] ?? code}</span></td>;
            })}
          </tr>)}</tbody>
        </table>
      </div>
    </section>
  );
}
