import type { WidgetTimelineEntry } from 'expo-widgets';

type WidgetEmployee = {
  eid: string;
  name: string;
  department: string;
  shifts: string[];
};

type WidgetSchedule = {
  periodStart: string;
  roster: WidgetEmployee[];
};

export type ShiftWidgetProps = {
  dateLabel: string;
  shiftTitle: string;
  shiftTime: string;
  shiftCode: string;
  coworkers: string[];
  coworkerCount: number;
  status: 'shift' | 'off' | 'unassigned' | 'signed-out';
};

const pad = (value: number) => String(value).padStart(2, '0');

const periodDates = (periodStart: string) => {
  const match = /^(\d{4})-(\d{2})-21$/.exec(periodStart);
  if (!match) return [];
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return [];

  const cursor = new Date(year, month - 1, 21);
  const end = new Date(year, month, 20);
  const dates: string[] = [];
  while (cursor <= end) {
    dates.push(`${cursor.getFullYear()}-${pad(cursor.getMonth() + 1)}-${pad(cursor.getDate())}`);
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
};

const dateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const dateLabel = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
  }).format(new Date(year, month - 1, day));
};

const shiftStart = (code: string) => {
  const match = /^(?:[01]\d|2[0-3])([0-5]\d)_\d+$/.exec(code);
  if (!match) return '';
  return code.slice(0, 4);
};

const shiftTime = (code: string) => {
  const start = shiftStart(code);
  return start ? `${start.slice(0, 2)}:${start.slice(2, 4)}` : '';
};

const shiftTitle = (code: string) => {
  if (code === 'RDO') return 'Ngày nghỉ';
  if (code === 'PH') return 'Ngày lễ';
  if (code === 'AL') return 'Nghỉ phép';
  if (code === 'BD') return 'Sinh nhật';
  if (code === 'TIL') return 'Nghỉ bù';
  if (code === 'TIL/AL') return 'Nghỉ bù / phép';
  if (code === '0600_9') return 'Ca sáng';
  if (code === '0830_9' || code === '0830_10') return 'Ca hành chính';
  if (code === '1400_9') return 'Ca chiều';
  if (code === '2200_9') return 'Ca tối';
  const time = shiftTime(code);
  return time ? `Ca ${time}` : 'Chưa phân ca';
};

const propsForDate = (schedule: WidgetSchedule, employeeCode: string, key: string, dayIndex: number): ShiftWidgetProps => {
  const person = schedule.roster.find((entry) => entry.eid === employeeCode);
  const code = person?.shifts[dayIndex]?.trim() ?? '';
  if (!person || !code) {
    return {
      dateLabel: dateLabel(key),
      shiftTitle: person ? 'Chưa phân ca' : 'Không tìm thấy hồ sơ',
      shiftTime: '',
      shiftCode: '',
      coworkers: [],
      coworkerCount: 0,
      status: 'unassigned',
    };
  }

  const start = shiftStart(code);
  const coworkers = start
    ? schedule.roster
        .filter((entry) => entry.eid !== employeeCode && shiftStart(entry.shifts[dayIndex]?.trim() ?? '') === start)
        .map((entry) => `${entry.name}${entry.department ? ` · ${entry.department}` : ''}`)
    : [];

  return {
    dateLabel: dateLabel(key),
    shiftTitle: shiftTitle(code),
    shiftTime: shiftTime(code),
    shiftCode: code,
    coworkers,
    coworkerCount: coworkers.length,
    status: start ? 'shift' : 'off',
  };
};

export const signedOutWidgetProps: ShiftWidgetProps = {
  dateLabel: '',
  shiftTitle: 'Mở app để xem ca',
  shiftTime: '',
  shiftCode: '',
  coworkers: [],
  coworkerCount: 0,
  status: 'signed-out',
};

export function buildShiftWidgetTimeline(
  schedule: WidgetSchedule,
  employeeCode: string,
  now = new Date(),
): WidgetTimelineEntry<ShiftWidgetProps>[] {
  const dates = periodDates(schedule.periodStart);
  const today = dateKey(now);
  const todayIndex = dates.indexOf(today);
  const person = schedule.roster.find((entry) => entry.eid === employeeCode);

  if (!person || todayIndex < 0) {
    const props: ShiftWidgetProps = {
      ...signedOutWidgetProps,
      dateLabel: dateLabel(today),
      shiftTitle: person ? 'Chưa có lịch hôm nay' : 'Không tìm thấy hồ sơ',
      status: 'unassigned',
    };
    return [{ date: now, props }];
  }

  return dates.slice(todayIndex).map((key, offset) => {
    const [year, month, day] = key.split('-').map(Number);
    const date = offset === 0 ? now : new Date(year, month - 1, day, 0, 1, 0, 0);
    return {
      date,
      props: propsForDate(schedule, employeeCode, key, todayIndex + offset),
    };
  });
}
