import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDownToLine, BookOpen, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Cloud, FileSpreadsheet, Heart, KeyRound, LoaderCircle, LogOut, Moon, Search, Sun, Upload, Users } from "lucide-react";
import MonthlyLunarCalendar from "@/components/MonthlyLunarCalendar";
import PdfRosterPreview from "@/components/PdfRosterPreview";
import "./site-link-dock.css";
import { apiUrl } from "@/lib/api-base";
import { avatarInitial, displayName } from "@/lib/roster-name";
import { readRosterPdfFile } from "@/lib/read-roster-pdf";
import { validatePdfPeriod } from "@/lib/roster-pdf";
import { validateExcelCycleHeaders, validateExcelIdentityHeaders } from "@/lib/excel-cycle";

function SiteLinkDock() {
  if (typeof document === "undefined") return null;
  return createPortal(
    <nav className="site-link-dock" aria-label="Liên kết nhanh">
      <a className="site-link-dock-link" href="/english/">
        <BookOpen size={15} aria-hidden="true" />
        <span>Học tiếng Anh</span>
      </a>
      <a className="site-link-dock-link site-link-dock-donate" href="/donate/">
        <Heart size={15} aria-hidden="true" />
        <span>Donate</span>
      </a>
    </nav>,
    document.body,
  );
}

type Person = { eid: string; name: string; department: string; shifts: string[] };
type UserRole = "employee" | "manager";
type ScheduleState = { periodStart: string; roster: Person[]; role?: UserRole };
type AndroidLichCaBridge = { requestNotifications?: () => void; setRosterSchedule?: (periodStart: string, rosterJson: string) => void; setReminderEnabled?: (enabled: boolean) => void };
type PdfImportPreview = { fileName: string; roster: Person[]; periodStart: string; headerDayNumbers: number[]; errors: string[] };
const seedPeriod = "2026-11-21";
const shifts = ["", "0600_9", "0830_9", "0830_10", "1100_9", "1200_9", "1400_9", "2200_9", "RDO", "PH", "AL", "BD", "TIL", "TIL/AL"];
const isSupportedShift = (code: string) => shifts.includes(code) || ["AL/TIL", "SL"].includes(code) || /^(?:[01]\d|2[0-3])[0-5]\d_\d+$/.test(code);
const primaryShifts = ["0600_9", "1400_9", "2200_9", "0830_9"];
const dailyShiftCards = [
  { code: "0600_9", title: "Ca sáng", time: "06:00–15:00" },
  { code: "1400_9", title: "Ca chiều", time: "14:00–23:00" },
  { code: "2200_9", title: "Ca tối", time: "22:00–07:00" },
  { code: "0830_9", title: "Ca hành chính", time: "08:30–17:30" },
];
const shiftStart: Record<string, [number, number]> = { "0600_9": [6, 0], "0830_9": [8, 30], "0830_10": [8, 30], "1100_9": [11, 0], "1200_9": [12, 0], "1400_9": [14, 0], "2200_9": [22, 0] };
const shiftName: Record<string, string> = { "0600_9": "Ca sáng · 06:00–15:00", "0830_9": "Ca hành chính · 08:30–17:30", "0830_10": "Ca ngày · 08:30–18:30", "1100_9": "Ca trưa · 11:00–20:00", "1200_9": "Ca trưa · 12:00–21:00", "1400_9": "Ca chiều · 14:00–23:00", "2200_9": "Ca tối · 22:00–07:00", RDO: "Nghỉ tuần", PH: "Ngày lễ", AL: "Phép năm", BD: "Nghỉ bù", TIL: "Nghỉ TIL", "TIL/AL": "TIL / phép năm", "": "Chưa xếp ca" };
const shortName: Record<string, string> = { "0600_9": "06:00", "0830_9": "08:30", "0830_10": "08:30/10h", "1100_9": "11:00", "1200_9": "12:00", "1400_9": "14:00", "2200_9": "22:00", RDO: "Nghỉ", PH: "Lễ", AL: "Phép", BD: "Nghỉ bù", TIL: "TIL", "TIL/AL": "TIL/AL", "": "—" };
const deptNames: Record<string, string> = { OFFICE: "Văn phòng", HVAC: "HVAC", Electrician: "Điện", Plumbing: "Cấp thoát nước", FLS: "PCCC", Kitchen: "Bếp", AV: "AV", ELV: "ELV", Building: "Tòa nhà", Other: "Khác" };
const deptName = (v: string) => deptNames[v] ?? v;
const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dayList = (start: string) => { const d = new Date(`${start}T12:00:00`); const end = new Date(d); end.setMonth(d.getMonth() + 1); end.setDate(20); const count = Math.round((end.getTime() - d.getTime()) / 86400000) + 1; return Array.from({ length: count }, (_, i) => { const x = new Date(d); x.setDate(d.getDate() + i); return x; }); };
const nextPeriodStart = (start: string) => { const d = new Date(`${start}T12:00:00`); d.setMonth(d.getMonth() + 1); return toIso(new Date(d.getFullYear(), d.getMonth(), 21, 12)); };
const previousPeriodStart = (start: string) => { const d = new Date(`${start}T12:00:00`); return toIso(new Date(d.getFullYear(), d.getMonth() - 1, 21, 12)); };
const fmtDay = (d: Date) => new Intl.DateTimeFormat("vi-VN", { weekday: "short" }).format(d).replace("Th ", "T");
const fmtDate = (d: Date) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
const periodLabel = (days: Date[]) => `${fmtDate(days[0])} – ${fmtDate(days[days.length - 1])}/${days[days.length - 1].getFullYear()}`;
const cleanCode = (value: unknown) => String(value ?? "").trim().replace(/\.0$/, "");
const shiftClass = (v: string) => `shift-${v.replace(/[^a-zA-Z0-9]/g, "").toLowerCase() || "empty"}`;
const welcomeNoticeKey = (eid: string) => `ca-welcome-notice-v2:${eid}`;
const guestWelcomeNoticeKey = "ca-welcome-notice-v2:guest";
const hasSeenWelcomeNotice = (eid: string) => Boolean(eid && localStorage.getItem(welcomeNoticeKey(eid)));
const androidBridge = () => (window as Window & { AndroidLichCa?: AndroidLichCaBridge }).AndroidLichCa;

export default function Home() {
  const [roster, setRoster] = useState<Person[]>([]);
  const [periodStart, setPeriodStart] = useState(seedPeriod);
  const [viewingNextPeriod, setViewingNextPeriod] = useState(false);
  const currentPeriodStartRef = useRef(seedPeriod);
  const [readyRoster, setReadyRoster] = useState(false);
  const initialToken = useRef(sessionStorage.getItem("ca-session-token") ?? "");
  const [sessionToken, setSessionToken] = useState(initialToken.current);
  const [authLoading, setAuthLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(() => sessionStorage.getItem("ca-lam-eid") ?? "");
  const [role, setRole] = useState<UserRole>("employee");
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem("ca-theme") === "dark");
  const [loginCode, setLoginCode] = useState("");
  const [managerCode, setManagerCode] = useState("");
  const [managerMode, setManagerMode] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [showWelcomeNotice, setShowWelcomeNotice] = useState(() => !localStorage.getItem(guestWelcomeNoticeKey));
  const [loadingPhase, setLoadingPhase] = useState<"visible" | "exiting" | "hidden">("visible");
  const [postLoginIntro, setPostLoginIntro] = useState(false);
  const [view, setView] = useState<"schedule" | "manage">("schedule");
  const [selectedDate, setSelectedDate] = useState(() => toIso(new Date()));
  const [expandedDailyShifts, setExpandedDailyShifts] = useState<Record<string, boolean>>({});
  const [department, setDepartment] = useState("Tất cả bộ phận");
  const [shiftFilter, setShiftFilter] = useState("Tất cả ca chính");
  const [rosterListExpanded, setRosterListExpanded] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("Đang tải lịch…");
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [editVersion, setEditVersion] = useState(0);
  const editRevision = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const pdfFileRef = useRef<HTMLInputElement>(null);
  const [pdfPreview, setPdfPreview] = useState<PdfImportPreview | null>(null);
  const [pdfError, setPdfError] = useState("");
  const [pdfReading, setPdfReading] = useState(false);
  const appShellRef = useRef<HTMLDivElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const days = useMemo(() => dayList(periodStart), [periodStart]);
  const employee = useMemo(() => roster.find(p => p.eid === signedIn), [roster, signedIn]);
  const dateIndex = Math.max(0, days.findIndex(d => toIso(d) === selectedDate));
  const activeDate = days[dateIndex] ?? days[0];
  const departments = useMemo(() => [...new Set(roster.map(p => p.department))], [roster]);
  const finishAuthLoading = () => setAuthLoading(false);
  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? "dark" : "light";
    localStorage.setItem("ca-theme", darkMode ? "dark" : "light");
  }, [darkMode]);
  const toggleTheme = () => setDarkMode(value => !value);
  const playSound = (kind: "tap" | "shift") => {
    if (localStorage.getItem("ca-sound") === "off") return;
    const AudioContextConstructor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextConstructor) return;
    const context = audioContextRef.current ?? new AudioContextConstructor();
    audioContextRef.current = context;
    if (context.state === "suspended") void context.resume();
    const now = context.currentTime;
    const tones = kind === "shift" ? [{ frequency: 520, delay: 0, duration: 0.055 }, { frequency: 780, delay: 0.045, duration: 0.075 }] : [{ frequency: 660, delay: 0, duration: 0.045 }];
    tones.forEach(({ frequency, delay, duration }) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = kind === "shift" ? "sine" : "triangle";
      oscillator.frequency.setValueAtTime(frequency, now + delay);
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(kind === "shift" ? 0.045 : 0.028, now + delay + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(now + delay);
      oscillator.stop(now + delay + duration + 0.01);
    });
  };


  useEffect(() => { if (!viewingNextPeriod) currentPeriodStartRef.current = periodStart; }, [periodStart, viewingNextPeriod]);
  useEffect(() => {
    let frame = 0;
    const updateScrollProgress = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        setScrollProgress(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
      });
    };
    updateScrollProgress();
    window.addEventListener("scroll", updateScrollProgress, { passive: true });
    window.addEventListener("resize", updateScrollProgress);
    return () => {
      window.removeEventListener("scroll", updateScrollProgress);
      window.removeEventListener("resize", updateScrollProgress);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const handleButtonSound = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target.closest("button") : null;
      if (target && !target.hasAttribute("data-silent")) playSound("tap");
    };
    document.addEventListener("click", handleButtonSound, true);
    return () => document.removeEventListener("click", handleButtonSound, true);
  }, []);

  useEffect(() => {
    const updateCursorWash = (event: PointerEvent) => {
      document.documentElement.style.setProperty("--cursor-x", `${event.clientX}px`);
      document.documentElement.style.setProperty("--cursor-y", `${event.clientY}px`);
    };
    window.addEventListener("pointermove", updateCursorWash, { passive: true });
    return () => window.removeEventListener("pointermove", updateCursorWash);
  }, []);


  useEffect(() => {
    if (!signedIn || !window.matchMedia("(max-width: 760px)").matches) {
      appShellRef.current?.classList.remove("chrome-hidden");
      return;
    }

    let previousY = Math.max(0, window.scrollY);
    let hidden = false;
    let accumulatedDelta = 0;
    let lastDirection = 0;
    let frame = 0;
    const hideAfter = 24;
    const revealAfter = 18;

    const handleScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const currentY = Math.max(0, window.scrollY);
        const delta = currentY - previousY;
        previousY = currentY;
        if (Math.abs(delta) < 1) return;

        const direction = delta > 0 ? 1 : -1;
        if (direction !== lastDirection) {
          lastDirection = direction;
          accumulatedDelta = 0;
        }
        accumulatedDelta += delta;

        const atPageBottom = currentY + window.innerHeight >= document.documentElement.scrollHeight - 16;
        if (currentY < 96 || atPageBottom) {
          if (hidden) {
            hidden = false;
            appShellRef.current?.classList.remove("chrome-hidden");
          }
          accumulatedDelta = 0;
          return;
        }

        if (!hidden && direction > 0 && accumulatedDelta >= hideAfter) {
          hidden = true;
          accumulatedDelta = 0;
          appShellRef.current?.classList.add("chrome-hidden");
        } else if (hidden && direction < 0 && accumulatedDelta <= -revealAfter) {
          hidden = false;
          accumulatedDelta = 0;
          appShellRef.current?.classList.remove("chrome-hidden");
        }
      });
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (frame) window.cancelAnimationFrame(frame);
      appShellRef.current?.classList.remove("chrome-hidden");
    };
  }, [signedIn]);

  useEffect(() => {
    const token = initialToken.current;
    if (!token) {
      setAuthLoading(false);
      return;
    }
    let active = true;
    fetch(apiUrl("/api/schedule"), { headers: { Authorization: `Bearer ${token}` } }).then(async r => { if (!r.ok) throw new Error("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."); return r.json(); }).then((data: ScheduleState) => {
      if (!active) return;
      setRoster(data.roster); setPeriodStart(data.periodStart || seedPeriod); setViewingNextPeriod(false); setRole(data.role === "manager" ? "manager" : "employee"); setRosterListExpanded(false); setDirty(false); editRevision.current = 0; setEditVersion(0); setReadyRoster(true); setStatus("Đã đồng bộ"); setShowWelcomeNotice(!hasSeenWelcomeNotice(signedIn)); finishAuthLoading();
    }).catch(() => {
      if (!active) return;
      sessionStorage.removeItem("ca-session-token"); sessionStorage.removeItem("ca-lam-eid"); setSessionToken(""); setSignedIn(""); setRole("employee"); setLoginError("Phiên đăng nhập đã hết hạn. Vui lòng nhập lại mã nhân viên."); finishAuthLoading();
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!sessionToken || !readyRoster) return;
    let active = true;
    const refreshSchedule = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const query = viewingNextPeriod ? `?periodStart=${encodeURIComponent(periodStart)}` : "";
        const response = await fetch(apiUrl(`/api/schedule${query}`), { headers: { Authorization: `Bearer ${sessionToken}` } });
        if (!response.ok) return;
        const data = await response.json() as ScheduleState;
        if (!active) return;
        if (dirty) {
          setStatus("Có cập nhật lịch mới · hoàn tất thay đổi hiện tại để đồng bộ");
          return;
        }
        setRoster(data.roster);
        setPeriodStart(data.periodStart || (viewingNextPeriod ? periodStart : seedPeriod));
        setStatus("Đã tự động đồng bộ");
      } catch {
        // Giữ dữ liệu đang xem nếu một lần polling bị gián đoạn.
      }
    };
    const onVisibilityChange = () => { if (document.visibilityState === "visible") void refreshSchedule(); };
    document.addEventListener("visibilitychange", onVisibilityChange);
    const timer = window.setInterval(() => { void refreshSchedule(); }, 60_000);
    void refreshSchedule();
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.clearInterval(timer);
    };
  }, [dirty, periodStart, readyRoster, sessionToken, viewingNextPeriod]);

  useEffect(() => {
    if (authLoading) {
      setLoadingPhase("visible");
      return;
    }
    setLoadingPhase("exiting");
    const timer = window.setTimeout(() => setLoadingPhase("hidden"), 180);
    return () => window.clearTimeout(timer);
  }, [authLoading]);

  useEffect(() => {
    if (!postLoginIntro) return;
    const timer = window.setTimeout(() => setPostLoginIntro(false), 280);
    return () => window.clearTimeout(timer);
  }, [postLoginIntro]);

  useEffect(() => {
    if (!employee || !readyRoster) return;
    androidBridge()?.setRosterSchedule?.(periodStart, JSON.stringify(roster));
  }, [employee, periodStart, readyRoster]);

  useEffect(() => {
    if (!readyRoster || !sessionToken || role !== "manager" || !dirty || !roster.length) return;
    const saveVersion = editVersion;
    setIsSaving(true);
    const timer = window.setTimeout(() => {
      const data = { periodStart, roster };
      fetch(apiUrl("/api/schedule"), { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionToken}` }, body: JSON.stringify(data) })
        .then(r => { if (!r.ok) throw new Error("not saved"); setStatus("Đã lưu và đồng bộ"); if (editRevision.current === saveVersion) setDirty(false); })
        .catch(() => setStatus("Chưa đồng bộ · giữ thay đổi trên màn hình này"))
        .finally(() => setIsSaving(false));
    }, 500);
    return () => window.clearTimeout(timer);
  }, [readyRoster, sessionToken, role, dirty, editVersion, periodStart, roster]);

  useEffect(() => { if (!days.some(d => toIso(d) === selectedDate) && days.length) setSelectedDate(toIso(days[0])); }, [days, selectedDate]);
  useEffect(() => { if (role !== "manager" && view === "manage") setView("schedule"); }, [role, view]);
  useEffect(() => { if (signedIn && readyRoster && !roster.some(p => p.eid === signedIn)) { setSignedIn(""); setSessionToken(""); setRole("employee"); setReadyRoster(false); sessionStorage.removeItem("ca-session-token"); sessionStorage.removeItem("ca-lam-eid"); } }, [roster, signedIn, readyRoster]);

  const markDirty = () => { editRevision.current += 1; setEditVersion(editRevision.current); setDirty(true); };
  const changePeriod = (value: string) => { const start = new Date(`${value}T12:00:00`); if (!value || Number.isNaN(start.getTime()) || start.getDate() !== 21) { window.alert("Ngày bắt đầu kỳ phải là ngày 21."); return; } const nextDays = dayList(value); if (!window.confirm(`Chuyển sang kỳ ${periodLabel(nextDays)}? Số ngày thay đổi từ ${days.length} thành ${nextDays.length}; các ô thừa sẽ được cắt hoặc để trống.`)) return; setPeriodStart(value); setRoster(current => current.map(p => ({ ...p, shifts: Array.from({ length: nextDays.length }, (_, i) => p.shifts[i] || "") }))); setSelectedDate(value); markDirty(); };
  const updateShift = (eid: string, index: number, value: string) => { setRoster(current => current.map(p => p.eid === eid ? { ...p, shifts: p.shifts.map((s, i) => i === index ? value : s) } : p)); playSound("shift"); markDirty(); };
  const matching = useMemo(() => roster.filter(p => (department === "Tất cả bộ phận" || p.department === department) && (shiftFilter === "Tất cả ca chính" || p.shifts[dateIndex] === shiftFilter) && (!search || `${displayName(p.name)} ${p.eid}`.toLowerCase().includes(search.toLowerCase()))), [roster, department, shiftFilter, dateIndex, search]);
  const onDutyMatching = useMemo(() => matching.filter(p => /^\d{4}_\d+$/.test(p.shifts[dateIndex] || "")), [matching, dateIndex]);
  const onDuty = useMemo(() => roster.filter(p => /^\d{4}_\d+$/.test(p.shifts[dateIndex] || "")), [roster, dateIndex]);
  const dailyShiftPeople = useMemo(() => {
    const result: Record<string, Person[]> = Object.fromEntries(dailyShiftCards.map(shift => [shift.code, []]));
    roster.forEach(person => {
      const code = person.shifts[dateIndex] ?? "";
      if (result[code]) result[code].push(person);
    });
    return result;
  }, [roster, dateIndex]);
  const userShift = employee?.shifts[dateIndex] ?? "";
  const countOf = (code: string) => dailyShiftPeople[code]?.length ?? 0;

  const login = async (e: React.FormEvent) => {
    e.preventDefault(); if (loginLoading) return; setLoginError(""); setLoginLoading(true);
    try {
      const response = await fetch(apiUrl("/api/login"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ employeeCode: cleanCode(loginCode), managerCode: managerMode ? managerCode : "" }) });
      const result = await response.json();
      if (!response.ok) {
        const message = result.error === "invalid_employee_code" ? "Mã nhân viên không có trong kỳ lịch đang mở." : result.error === "invalid_manager_code" ? "Mã quản trị không đúng." : result.error === "manager_code_not_configured" ? "Quyền quản lý chưa được cấu hình. Vui lòng liên hệ quản trị viên." : "Chưa thể đăng nhập. Vui lòng thử lại.";
        throw new Error(message);
      }
      const data = result.schedule as ScheduleState;
      sessionStorage.setItem("ca-session-token", result.token); sessionStorage.setItem("ca-lam-eid", cleanCode(loginCode));
      const employeeId = cleanCode(loginCode);
      setSessionToken(result.token); setSignedIn(employeeId); setRole(result.role === "manager" ? "manager" : "employee"); setManagerCode(""); setDirty(false); editRevision.current = 0; setEditVersion(0); setRoster(data.roster); setPeriodStart(data.periodStart || seedPeriod); setViewingNextPeriod(false); setReadyRoster(true); setShowWelcomeNotice(!hasSeenWelcomeNotice(employeeId)); setStatus("Đã đồng bộ lịch"); setPostLoginIntro(true);
    } catch (error) { setLoginError(error instanceof Error ? error.message : "Không thể kết nối máy chủ."); }
    finally { setLoginLoading(false); }
  };
  const flipCard = () => {
    if (loginLoading) return;
    setManagerMode(value => !value);
    setManagerCode("");
    setLoginError("");
  };
  const logout = () => { sessionStorage.removeItem("ca-session-token"); sessionStorage.removeItem("ca-lam-eid"); setSessionToken(""); setSignedIn(""); setRole("employee"); setManagerCode(""); setManagerMode(false); setDirty(false); setRoster([]); setReadyRoster(false); setViewingNextPeriod(false); setView("schedule"); setRosterListExpanded(false); setPostLoginIntro(false); };
  const viewNextPeriod = async () => {
    if (!sessionToken || dirty) {
      if (dirty) window.alert("Hãy chờ lịch hiện tại đồng bộ xong trước khi mở kỳ tiếp theo.");
      return;
    }
    const targetPeriod = nextPeriodStart(periodStart);
    try {
      const response = await fetch(apiUrl(`/api/schedule?periodStart=${encodeURIComponent(targetPeriod)}`), { headers: { Authorization: `Bearer ${sessionToken}` } });
      if (response.ok) {
        const data = await response.json() as ScheduleState;
        setRoster(data.roster);
        setPeriodStart(data.periodStart || targetPeriod);
        setSelectedDate(data.periodStart || targetPeriod);
        setViewingNextPeriod(true);
        setStatus("Đã mở kỳ tiếp theo");
        return;
      }
      if (response.status !== 503) throw new Error("Không thể tải kỳ tiếp theo.");
      if (role !== "manager") {
        setStatus("Kỳ sau chưa có lịch");
        window.alert("Kỳ sau chưa có lịch. Vui lòng liên hệ quản lý để xếp lịch.");
        return;
      }
      if (!window.confirm(`Chưa có dữ liệu kỳ ${periodLabel(dayList(targetPeriod))}. Tạo kỳ trống để bắt đầu xếp lịch?`)) return;
      const responseBody = await fetch(apiUrl("/api/schedule"), { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionToken}` }, body: JSON.stringify({ periodStart: targetPeriod, roster: roster.map(person => ({ ...person, shifts: Array(dayList(targetPeriod).length).fill("") })) }) });
      if (!responseBody.ok) throw new Error("Không thể tạo kỳ tiếp theo.");
      const created = await responseBody.json().catch(() => ({})) as ScheduleState;
      setRoster(created.roster || roster.map(person => ({ ...person, shifts: Array(dayList(targetPeriod).length).fill("") })));
      setPeriodStart(targetPeriod);
      setSelectedDate(targetPeriod);
      setViewingNextPeriod(true);
      setStatus("Đã tạo kỳ tiếp theo");
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Không thể mở kỳ tiếp theo.");
    }
  };

  const viewPreviousPeriod = async () => {
    if (!sessionToken || dirty || !viewingNextPeriod) return;
    const targetPeriod = previousPeriodStart(periodStart);
    const isCurrentPeriod = targetPeriod === currentPeriodStartRef.current;
    const query = isCurrentPeriod ? "" : `?periodStart=${encodeURIComponent(targetPeriod)}`;
    try {
      const response = await fetch(apiUrl(`/api/schedule${query}`), { headers: { Authorization: `Bearer ${sessionToken}` } });
      if (!response.ok) throw new Error("Không thể tải kỳ trước.");
      const data = await response.json() as ScheduleState;
      setRoster(data.roster);
      setPeriodStart(data.periodStart || targetPeriod);
      setSelectedDate(data.periodStart || targetPeriod);
      setViewingNextPeriod(!isCurrentPeriod);
      setStatus(isCurrentPeriod ? "Đã trở về kỳ hiện tại" : "Đã mở kỳ trước");
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Không thể mở kỳ trước.");
    }
  };

  const writeWorkbook = async (targetRoster: Person[], targetPeriodStart: string) => {
    const XLSX = await import("xlsx");
    const targetDays = dayList(targetPeriodStart);
    const header = ["Mã nhân viên", "Họ và tên", "Bộ phận", ...targetDays.map(toIso)];
    const rows = targetRoster.map(p => [p.eid, displayName(p.name), deptName(p.department), ...targetDays.map((_, i) => p.shifts[i] || "")]);
    const ws = XLSX.utils.aoa_to_sheet([header, ...rows]); ws["!cols"] = [{ wch: 17 }, { wch: 27 }, { wch: 21 }, ...targetDays.map(() => ({ wch: 13 }))];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "LichCa"); XLSX.writeFile(wb, `Lich-ca-${targetPeriodStart}.xlsx`);
  };
  const downloadWorkbook = async () => {
    await writeWorkbook(roster, periodStart); setStatus("Đã tải workbook Excel");
  };
  const downloadPdfWorkbook = async () => {
    if (!pdfPreview) return;
    const periodError = validatePdfPeriod(pdfPreview.periodStart, pdfPreview.headerDayNumbers);
    if (pdfPreview.errors.length || periodError) { setPdfError(periodError || pdfPreview.errors[0]); return; }
    await writeWorkbook(pdfPreview.roster, pdfPreview.periodStart); setStatus("Đã tải Excel chuyển từ PDF");
  };
  const importPdf = async (file?: File) => {
    if (!file) return;
    setPdfError(""); setPdfPreview(null); setPdfReading(true);
    try {
      const parsed = await readRosterPdfFile(file, periodStart);
      setPdfPreview({ fileName: file.name, roster: parsed.roster, periodStart: parsed.periodStart, headerDayNumbers: parsed.headerDayNumbers, errors: parsed.errors });
    } catch (error) {
      setPdfError(error instanceof Error ? error.message : "Không đọc được PDF lịch.");
    } finally {
      setPdfReading(false); if (pdfFileRef.current) pdfFileRef.current.value = "";
    }
  };
  const confirmPdfSync = () => {
    if (!pdfPreview) return;
    const periodError = validatePdfPeriod(pdfPreview.periodStart, pdfPreview.headerDayNumbers);
    if (pdfPreview.errors.length || periodError) { setPdfError(periodError || pdfPreview.errors[0]); return; }
    if (!pdfPreview.roster.some(person => person.eid === signedIn)) { setPdfError("PDF không có mã nhân viên của quản lý đang đăng nhập; không thể đồng bộ."); return; }
    const importedIds = new Set(pdfPreview.roster.map(person => person.eid));
    const currentIds = new Set(roster.map(person => person.eid));
    const missingCount = roster.filter(person => !importedIds.has(person.eid)).length;
    const addedCount = pdfPreview.roster.filter(person => !currentIds.has(person.eid)).length;
    const nextDays = dayList(pdfPreview.periodStart);
    const message = `Thay lịch hiện tại bằng ${pdfPreview.roster.length} nhân viên từ PDF cho kỳ ${periodLabel(nextDays)}?\n\n${missingCount} mã hiện tại không có trong PDF · ${addedCount} mã mới. Lịch sẽ được gửi lên máy chủ.`;
    if (!window.confirm(message)) return;
    setPeriodStart(pdfPreview.periodStart); setRoster(pdfPreview.roster); setSelectedDate(pdfPreview.periodStart); setView("manage");
    setPdfPreview(null); setPdfError(""); setStatus("Đã xác nhận PDF · đang đồng bộ"); markDirty();
  };
  const importWorkbook = async (file?: File) => {
    if (!file) return;
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" }); const ws = wb.Sheets[wb.SheetNames[0]];
      if (!ws) throw new Error("Workbook không có trang tính đầu tiên.");
      const data = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "" });
      if (data.length < 2) throw new Error("Workbook không có dữ liệu nhân viên.");
      const expectedDates = days.map(toIso);
      const identityError = validateExcelIdentityHeaders(data[0].slice(0, 3));
      if (identityError) throw new Error(identityError);
      const dateError = validateExcelCycleHeaders(data[0].slice(3), expectedDates);
      if (dateError) throw new Error(dateError);
      const imported: Person[] = [];
      const seenIds = new Set<string>();
      data.slice(1).forEach((row, rowIndex) => {
        if (row.every(value => cleanCode(value) === "")) return;
        const line = rowIndex + 2;
        const eid = cleanCode(row[0]);
        const name = cleanCode(row[1]);
        if (!eid) throw new Error(`Dòng ${line}: thiếu mã nhân viên.`);
        if (!name) throw new Error(`Dòng ${line}: thiếu họ tên.`);
        if (seenIds.has(eid)) throw new Error(`Dòng ${line}: mã nhân viên ${eid} bị lặp.`);
        seenIds.add(eid);
        const extraValues = row.slice(3 + expectedDates.length).filter(value => cleanCode(value) !== "");
        if (extraValues.length) throw new Error(`Dòng ${line}: có dữ liệu ca thừa ngoài ${expectedDates.length} cột ngày.`);
        const rawShifts = expectedDates.map((_, index) => cleanCode(row[index + 3]));
        for (let index = 0; index < rawShifts.length; index += 1) {
          if (!isSupportedShift(rawShifts[index])) throw new Error(`Dòng ${line}, ngày ${expectedDates[index]}: mã ca “${rawShifts[index]}” không hợp lệ; không thể tự đổi thành ca trống.`);
        }
        const dep = cleanCode(row[2]); const canonical = Object.entries(deptNames).find(([, label]) => label.toLowerCase() === dep.toLowerCase())?.[0] ?? dep;
        imported.push({ eid, name, department: canonical || "Other", shifts: rawShifts });
      });
      if (!imported.length) throw new Error("Không tìm thấy dòng nhân viên hợp lệ.");
      if (!imported.some(p => p.eid === signedIn)) throw new Error("Workbook cần giữ lại dòng mã nhân viên đang đăng nhập để duy trì phiên quản lý.");
      if (!window.confirm(`Thay lịch hiện tại bằng ${imported.length} nhân viên trong workbook?`)) return;
      setRoster(imported); setView("manage"); setStatus(`Đã nhập ${imported.length} nhân viên · đang đồng bộ`); markDirty();
    } catch (err) { window.alert(err instanceof Error ? err.message : "Không đọc được workbook Excel."); }
    finally { if (fileRef.current) fileRef.current.value = ""; }
  };

  const dismissWelcomeNotice = () => { localStorage.setItem(signedIn ? welcomeNoticeKey(signedIn) : guestWelcomeNoticeKey, "1"); setShowWelcomeNotice(false); };
  const welcomeNotice = showWelcomeNotice ? <div className="welcome-notice-layer" role="dialog" aria-modal="true" aria-labelledby="welcome-notice-title"><section className="welcome-notice-card"><button type="button" className="welcome-notice-close" aria-label="Đóng thông báo" title="Đóng thông báo" onClick={dismissWelcomeNotice}>×</button><div className="welcome-notice-icon"><CalendarDays size={22} /></div><p className="welcome-notice-kicker">LỜI NHẮN NHỎ</p><h2 id="welcome-notice-title">Chào anh em!</h2><p className="welcome-notice-lead">Vào xem lịch ca thôi!</p><p>Web nhỏ này chỉ để mọi người tiện xem lịch ca mỗi ngày. Chúc anh em vào ca đúng giờ, làm việc vui vẻ và tan ca an toàn nhé!</p><button type="button" className="primary-button welcome-notice-button" onClick={dismissWelcomeNotice}>Đã đọc, vào xem lịch</button></section></div> : null;

  if (loadingPhase !== "hidden") return <main className={`auth-loading ${loadingPhase === "exiting" ? "auth-loading-exit" : ""}`} aria-busy="true"><section className="auth-loading-card" role="status" aria-live="polite"><div className="brand-mark"><CalendarDays size={22} /></div><p>Lịch ca</p><LoaderCircle className="loading-spinner" size={18} aria-hidden="true" /></section></main>;
  if (!employee) return <main className="login-shell"><div className="scroll-progress-track" aria-hidden="true"><span style={{ transform: `scaleX(${scrollProgress})` }} /></div>
    <button type="button" className="theme-toggle-button theme-toggle-login" onClick={toggleTheme} aria-label={darkMode ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"} title={darkMode ? "Giao diện sáng" : "Giao diện tối"}>{darkMode ? <Sun size={17} /> : <Moon size={17} />}<span>{darkMode ? "Sáng" : "Tối"}</span></button>
    <section id="authCard" className={`login-card ${managerMode ? "flip-to-manager" : "flip-to-employee"}`} aria-labelledby="login-title">
      <div className="login-brand-row"><div className="brand-mark" aria-hidden="true"><CalendarDays size={22} strokeWidth={2.2} /></div></div>
      <h1 id="login-title">Lịch ca</h1>
      <p className="login-copy">Đăng nhập để xem lịch làm việc của bạn.</p>
      <form onSubmit={login}>
        <label htmlFor="employee-code">Mã nhân viên</label>
        <div className="input-wrap"><Users size={18} /><input id="employee-code" required disabled={loginLoading} value={loginCode} onChange={e => setLoginCode(e.target.value)} inputMode="numeric" autoComplete="username" placeholder="Nhập mã nhân viên" /></div>
        {managerMode && <><label className="manager-code-label" htmlFor="manager-code">Mã quản trị</label><div className="input-wrap"><KeyRound size={18} /><input id="manager-code" type="password" required disabled={loginLoading} value={managerCode} onChange={e => setManagerCode(e.target.value)} autoComplete="current-password" placeholder="Nhập mã quản trị" /></div></>}
        {loginError && <p className="form-error" role="alert">{loginError}</p>}
        <button className="primary-button full-button" type="submit" disabled={loginLoading} aria-busy={loginLoading}>{loginLoading ? <><LoaderCircle className="loading-spinner" size={16} />Đang xác thực…</> : managerMode ? "Đăng nhập quản lý" : "Đăng nhập"}</button>
      </form>
      <button type="button" className="manager-mode-toggle" aria-pressed={managerMode} disabled={loginLoading} onClick={flipCard}><KeyRound size={14} />{managerMode ? "Quay lại đăng nhập nhân viên" : "Đăng nhập quản lý"}</button>
      <div className="login-period"><span className="status-dot" aria-hidden="true" /><span>Kỳ hiện tại</span><b>{periodLabel(days)}</b></div>
    </section>
    <SiteLinkDock />
  </main>;
  return <><div ref={appShellRef} className="app-shell"><div className="scroll-progress-track" aria-hidden="true"><span style={{ transform: `scaleX(${scrollProgress})` }} /></div>
    <header className="topbar"><div className="top-brand"><div className="brand-mark small"><CalendarDays size={19} /></div><div><strong>Ca làm</strong><span>ĐIỀU PHỐI LỊCH NHÂN SỰ</span></div></div><div className="top-actions"><button type="button" className="theme-toggle-button" onClick={toggleTheme} aria-label={darkMode ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"} title={darkMode ? "Giao diện sáng" : "Giao diện tối"}>{darkMode ? <Sun size={16} /> : <Moon size={16} />}</button><span className={`sync-indicator ${isSaving ? "saving" : ""}`}><span className="status-dot" />{status}</span><div className="user-badge"><span className="avatar">{avatarInitial(employee.name)}</span><div><b>{displayName(employee.name)}</b><small>{employee.eid} · {role === "manager" ? "QUẢN LÝ" : "NHÂN VIÊN"}</small></div></div><button className="icon-button" aria-label="Đăng xuất" title="Đăng xuất" onClick={logout}><LogOut size={17} /></button></div></header>
    <div className="main-layout">
        <aside className="side-nav"><p className="nav-label">KHÔNG GIAN LÀM VIỆC</p><button className={`nav-item ${view === "schedule" ? "active" : ""}`} onClick={() => setView("schedule")}><CalendarDays size={18} />Lịch tháng</button>{role === "manager" && <button className={`nav-item ${view === "manage" ? "active" : ""}`} onClick={() => setView("manage")}><FileSpreadsheet size={18} />Quản lý & Excel<span className="nav-count">{roster.length}</span></button>}<div className="nav-footer"><div className="period-mini"><span>KỲ LỊCH HIỆN TẠI</span><b>{periodLabel(days)}</b><small>{days.length} ngày · 21 → 20</small></div><div className="private-note"><Cloud size={15} /> Dữ liệu được lưu tự động</div></div></aside>
      <main className="content">
        <div className={`view-panel view-panel-${view}`} key={view}>
        <div className="page-heading period-page-heading"><div><div className="breadcrumbs">BẢNG ĐIỀU PHỐI <span>/</span> {view === "schedule" ? "LỊCH CA" : "QUẢN LÝ LỊCH"}</div><h1>{view === "schedule" ? "Lịch ca làm việc" : "Quản lý lịch ca"}</h1><p>{view === "schedule" ? "Chọn một ngày để xem ca của bạn và đồng đội." : "Chỉnh từng ô ca, hoặc nhập/xuất lịch bằng Excel."}</p></div><div className="period-selector"><span className="calendar-icon"><CalendarDays size={16} /></span><div className="period-selector-copy"><small>KỲ LỊCH</small><b>{periodLabel(days)}</b></div><ChevronDown size={16} /><div className="period-nav-group" aria-label="Điều hướng kỳ lịch"><button type="button" className="period-nav-button" onClick={() => void viewPreviousPeriod()} disabled={dirty || !viewingNextPeriod} title="Mở kỳ trước" aria-label={`Mở kỳ trước ${periodLabel(dayList(previousPeriodStart(periodStart)))}`}><ChevronLeft size={14} /><span>KỲ TRƯỚC</span></button><button type="button" className="period-nav-button" onClick={() => void viewNextPeriod()} disabled={dirty || (role !== "manager" && viewingNextPeriod)} title="Mở kỳ sau" aria-label={`Mở kỳ sau ${periodLabel(dayList(nextPeriodStart(periodStart)))}`}><ChevronRight size={14} /><span>KỲ SAU</span></button></div></div></div>
        {view === "schedule" || role !== "manager" ? <>
          <MonthlyLunarCalendar days={days} shifts={employee.shifts} selectedDate={selectedDate} onSelectDate={setSelectedDate} />
          <div className="selected-day-row"><div><span className="selected-date-dot" />{activeDate.toLocaleDateString("vi-VN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div><span className="today-tag">KỲ {periodLabel(days)}</span></div>
          <section className="summary-grid"><div className="summary-card personal"><div className="summary-label">CA CỦA BẠN · {fmtDate(activeDate)}</div><div className="personal-row"><div><h2>{shortName[userShift] ?? userShift}</h2><p>{shiftName[userShift] ?? "Chưa xếp ca"}</p></div><span className={`shift-badge ${shiftClass(userShift)}`}>{userShift ? (/^\d{4}_\d+$/.test(userShift) ? "ĐI LÀM" : userShift === "RDO" ? "NGHỈ" : "TRẠNG THÁI") : "CHƯA XẾP"}</span></div><div className="personal-footer">{displayName(employee.name)}<span>{deptName(employee.department)}</span></div></div><div className="summary-card team"><div className="summary-label">NHÂN SỰ TRONG NGÀY</div><div className="stat-number">{onDuty.length}<small> người đi ca</small></div><div className="team-bars"><span><i className="bar-day" />{countOf("0830_9")} ca ngày</span><span><i className="bar-shift" />{countOf("0600_9") + countOf("1400_9")} ca kíp</span><span><i className="bar-night" />{countOf("2200_9")} ca đêm</span></div></div></section>
          <section className="daily-shift-section" aria-labelledby="daily-shifts-title"><div className="daily-shift-heading"><div><h2 id="daily-shifts-title">Bốn ca trong ngày</h2><p>Chạm vào từng ca để bung toàn bộ danh sách nhân viên</p></div><span>{fmtDate(activeDate)}</span></div><div className="daily-shift-grid">{dailyShiftCards.map(shift => { const people = dailyShiftPeople[shift.code] ?? []; const expanded = !!expandedDailyShifts[shift.code]; const panelId = `daily-shift-${shift.code}`; return <article className={`daily-shift-card ${expanded ? "is-open" : ""}`} key={shift.code}><button className="daily-shift-toggle" type="button" aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpandedDailyShifts(current => ({ ...current, [shift.code]: !current[shift.code] }))}><span className={`daily-shift-marker ${shiftClass(shift.code)}`} /><span className="daily-shift-main"><span className="daily-shift-title"><b>{shift.title}</b><small>{shift.time} · {shift.code}</small></span><span className="daily-shift-count">{people.length} người</span></span><ChevronDown className="daily-shift-chevron" size={17} aria-hidden="true" /></button><div className="daily-shift-content" id={panelId} aria-hidden={!expanded}><div className="daily-shift-content-inner">{people.length ? people.map(person => <div className={`daily-shift-person ${person.eid === employee.eid ? "is-self" : ""}`} key={person.eid}><span className="person-avatar">{avatarInitial(person.name)}</span><span className="daily-shift-person-info"><b>{displayName(person.name)}{person.eid === employee.eid && <em>BẠN</em>}</b><small>{person.eid} · {deptName(person.department)}</small></span></div>) : <p className="daily-shift-empty">Chưa có nhân viên trong ca này.</p>}</div></div></article>; })}</div></section>
          <section className="roster-card" aria-labelledby="roster-list-heading"><div className="section-head roster-section-head"><div><h2 id="roster-list-heading">Ai đang làm ngày này?</h2><p>Danh sách người đi ca theo bộ phận</p></div><button type="button" className="roster-collapse-toggle" aria-expanded={rosterListExpanded} aria-controls="employee-roster-list" aria-label={rosterListExpanded ? "Thu gọn danh sách nhân viên" : "Mở danh sách nhân viên"} onClick={() => setRosterListExpanded(value => !value)}><span>{rosterListExpanded ? "Thu gọn" : "Mở danh sách"} · {onDutyMatching.length} người</span><ChevronDown size={16} aria-hidden="true" /></button></div><div id="employee-roster-list" className={`roster-list-panel ${rosterListExpanded ? "is-open" : ""}`} aria-hidden={!rosterListExpanded} inert={!rosterListExpanded}><div className="roster-list-panel-inner"><div className="filter-group roster-filters"><label className="search-field"><Search size={16} /><input placeholder="Tìm nhân viên…" value={search} onChange={e => setSearch(e.target.value)} /></label><select value={department} onChange={e => setDepartment(e.target.value)}><option>Tất cả bộ phận</option>{departments.map(d => <option key={d} value={d}>{deptName(d)}</option>)}</select><select value={shiftFilter} onChange={e => setShiftFilter(e.target.value)}><option>Tất cả ca chính</option>{primaryShifts.map(s => <option key={s} value={s}>{shiftName[s]}</option>)}</select></div><div className="shift-legend">{primaryShifts.map(s => <span key={s}><i className={shiftClass(s)} />{shiftName[s]}</span>)}</div><div className="people-list">{onDutyMatching.map(p => <div className={`person-row ${p.eid === employee.eid ? "is-self" : ""}`} key={p.eid}><span className="person-avatar">{avatarInitial(p.name)}</span><div className="person-name"><b>{displayName(p.name)}{p.eid === employee.eid && <em>BẠN</em>}</b><small>{p.eid} · {deptName(p.department)}</small></div><span className={`person-shift ${shiftClass(p.shifts[dateIndex])}`}>{shortName[p.shifts[dateIndex]]}</span><span className="person-time">{shiftName[p.shifts[dateIndex]]}</span></div>)}{onDutyMatching.length === 0 && <div className="empty-state"><CalendarDays size={24} /><b>Không tìm thấy nhân viên phù hợp</b><span>Thử bỏ bộ lọc hoặc chọn ngày khác.</span></div>}</div><div className="roster-footer">Hiển thị người đi làm · nghỉ/phép không nằm trong danh sách này <span>{onDutyMatching.length} kết quả</span></div></div></div></section>
        </> : <>
          <section className="excel-toolbar"><div className="excel-intro"><div className="excel-symbol"><FileSpreadsheet size={21} /></div><div><b>Workbook lịch ca</b><span>{roster.length} nhân viên · {days.length} ngày · lưu tự động lên máy chủ</span></div></div><div className="excel-actions"><input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={e => void importWorkbook(e.target.files?.[0])} /><button className="secondary-button" onClick={() => fileRef.current?.click()}><Upload size={16} />Nhập Excel</button><input ref={pdfFileRef} type="file" accept=".pdf,application/pdf" hidden onChange={e => void importPdf(e.target.files?.[0])} /><button className="secondary-button" type="button" disabled={pdfReading} onClick={() => pdfFileRef.current?.click()}>{pdfReading ? <LoaderCircle className="loading-spinner" size={16} /> : <FileSpreadsheet size={16} />}{pdfReading ? "Đang đọc PDF…" : "PDF → Excel"}</button><button className="primary-button" onClick={downloadWorkbook}><ArrowDownToLine size={16} />Xuất Excel</button></div></section>
          <div className="excel-help"><span className="info-dot">i</span><span>PDF mẫu một trang có text layer được đọc trực tiếp trong trình duyệt, không tải lên máy chủ. Bạn xem toàn bộ bảng trước; chỉ bấm xác nhận mới thay lịch trên máy chủ. PDF scan/ảnh chưa hỗ trợ.</span><button onClick={downloadWorkbook}>Tải mẫu Excel</button></div>
          <div className="source-warning"><b>Rà soát dữ liệu nguồn trước khi vận hành</b><span>Tổng ca 08:30 ở phần tổng hợp cuối PDF mẫu từng lệch so với workbook ở 26/30 ngày. Phần tổng hợp này được bỏ qua; hãy rà soát các ô ca trong bảng xem trước và đối chiếu tổng trước khi xác nhận.</span></div>
          {pdfError && !pdfPreview && <div className="pdf-error pdf-error-standalone" role="alert">{pdfError}</div>}
          {pdfReading && <div className="pdf-processing"><LoaderCircle className="loading-spinner" size={17} /> Đang đọc nội dung PDF trên thiết bị…</div>}
          {pdfPreview ? <PdfRosterPreview fileName={pdfPreview.fileName} roster={pdfPreview.roster} currentRoster={roster} signedInEid={signedIn} periodStart={pdfPreview.periodStart} headerDayNumbers={pdfPreview.headerDayNumbers} errors={pdfPreview.errors} onPeriodStartChange={value => setPdfPreview(current => current ? { ...current, periodStart: value } : current)} onCancel={() => { setPdfPreview(null); setPdfError(""); }} onDownload={() => void downloadPdfWorkbook()} onConfirmSync={confirmPdfSync} /> : <>
          <div className="manage-controls"><label className="search-field"><Search size={16} /><input placeholder="Tìm tên hoặc mã nhân viên…" value={search} onChange={e => setSearch(e.target.value)} /></label><select value={department} onChange={e => setDepartment(e.target.value)}><option>Tất cả bộ phận</option>{departments.map(d => <option key={d} value={d}>{deptName(d)}</option>)}</select><label className="period-edit">Bắt đầu kỳ<input aria-label="Ngày bắt đầu kỳ" type="date" value={periodStart} onChange={e => changePeriod(e.target.value)} /></label><span className="edit-hint"><Check size={15} /> Chỉnh ô ca trực tiếp · tự lưu</span></div>
          <section className="sheet-wrap"><table className="schedule-sheet"><thead><tr><th className="sticky-col sticky-one">Mã NV</th><th className="sticky-col sticky-two">Họ và tên</th><th className="sticky-col sticky-three">Bộ phận</th>{days.map((d, i) => <th key={toIso(d)} className={d.getDay() === 0 || d.getDay() === 6 ? "weekend-head" : ""}><span>{fmtDay(d)}</span><b>{d.getDate()}</b>{i === 0 || d.getDate() === 1 ? <small>{d.toLocaleDateString("vi-VN", { month: "short" })}</small> : null}</th>)}</tr></thead><tbody>{roster.filter(p => (department === "Tất cả bộ phận" || p.department === department) && (!search || `${displayName(p.name)} ${p.eid}`.toLowerCase().includes(search.toLowerCase()))).map(p => <tr key={p.eid}><td className="sticky-col sticky-one code-cell">{p.eid}</td><td className="sticky-col sticky-two name-cell">{displayName(p.name)}</td><td className="sticky-col sticky-three dept-cell">{deptName(p.department)}</td>{days.map((d, i) => <td key={toIso(d)} className={d.getDay() === 0 || d.getDay() === 6 ? "weekend-cell" : ""}><select aria-label={`${displayName(p.name)} ${fmtDate(d)}`} className={`sheet-select ${shiftClass(p.shifts[i] || "")}`} value={p.shifts[i] || ""} onChange={e => updateShift(p.eid, i, e.target.value)}>{shifts.map(s => <option key={s || "empty"} value={s}>{shortName[s] ?? s}</option>)}</select></td>)}</tr>)}</tbody></table></section><div className="sheet-foot"><span>{roster.length} nhân viên · cuộn ngang để xem đủ kỳ</span><span>{isSaving ? "Đang lưu…" : status}</span></div>
          </>}
        </>}
        </div>
        <footer className="page-footer"><span>CA LÀM <b>·</b> Chu kỳ 21 → 20</span><span><span className="footer-status" />{status}</span></footer>
        <SiteLinkDock />
      </main>
    </div>
  </div>{postLoginIntro ? <div className="post-login-intro" role="status" aria-label="Đang mở Lịch ca"><div className="lichca-intro-brand"><div className="lichca-intro-badge"><CalendarDays size={30} strokeWidth={1.8} /></div><p className="lichca-intro-title">Lịch ca</p></div></div> : null}{welcomeNotice}</>;
}
