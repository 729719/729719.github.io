import React, { Component, PropsWithChildren, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, AppState, Easing, FlatList, Image, KeyboardAvoidingView, Modal, Platform, Pressable, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as Notifications from 'expo-notifications';
import * as XLSX from 'xlsx';
import { readRosterPdfFile } from './readPdf';
import { validatePdfPeriod } from './pdfRoster';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

const API = 'https://lichca-api.phaivan6593.workers.dev';
const TOKEN_KEY = 'lichca-manager-token';
const FACE_ID_ENABLED_KEY = 'lichca-face-id-enabled';
const FACE_ID_TOKEN_KEY = 'lichca-face-id-token';
const EMPLOYEE_CODE_KEY = 'lichca-employee-code';
const CODES = ['', '0600_9', '0830_9', '0830_10', '1100_9', '1200_9', '1400_9', '2200_9', 'RDO', 'PH', 'AL', 'AL/TIL', 'BD', 'SL', 'TIL', 'TIL/AL'];
const isSupportedShift = (code: string) => CODES.includes(code) || /^(?:[01]\d|2[0-3])[0-5]\d_\d+$/.test(code);
const SHIFT_GROUPS = [
  { code: '0600_9', title: 'Ca sáng', time: '06:00', color: '#dff2e8' },
  { code: '1400_9', title: 'Ca chiều', time: '14:00', color: '#fff0d8' },
  { code: '2200_9', title: 'Ca tối', time: '22:00', color: '#eee8ff' },
  { code: '0830_9', title: 'Ca hành chính', time: '08:30', color: '#e7efff' },
];
type Employee = { eid: string; name: string; department: string; shifts: string[] };
type Schedule = { periodStart: string; roster: Employee[]; role: 'manager' };
type ImportPreview = { periodStart: string; fileName: string; headerDayNumbers: number[]; roster: Employee[]; errors: string[]; warnings: string[] };
type ApiSchedule = { periodStart?: unknown; roster?: unknown; role?: unknown };

const pad = (n: number) => String(n).padStart(2, '0');
const parsePeriod = (value: string) => {
  const match = /^(\d{4})-(\d{2})-21$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? { year, month } : null;
};
const dateHeaders = (period: string) => {
  const parsed = parsePeriod(period);
  if (!parsed) return [];
  const cursor = new Date(parsed.year, parsed.month - 1, 21);
  const end = new Date(parsed.year, parsed.month, 20);
  const dates: string[] = [];
  while (cursor <= end) {
    dates.push(`${cursor.getFullYear()}-${pad(cursor.getMonth() + 1)}-${pad(cursor.getDate())}`);
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
};
const nextPeriod = (period: string) => {
  const parsed = parsePeriod(period);
  if (!parsed) {
    const now = new Date();
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-21`;
  }
  const next = new Date(parsed.year, parsed.month, 21);
  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-21`;
};
const previousPeriod = (period: string) => {
  const parsed = parsePeriod(period);
  if (!parsed) return '';
  const previous = new Date(parsed.year, parsed.month - 2, 21);
  return `${previous.getFullYear()}-${pad(previous.getMonth() + 1)}-21`;
};
const currentPeriodStart = () => {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  let year = now.getUTCFullYear();
  let month = now.getUTCMonth() + 1;
  if (now.getUTCDate() < 21) {
    month -= 1;
    if (month === 0) { month = 12; year -= 1; }
  }
  return `${year}-${pad(month)}-21`;
};
const prettyPeriod = (period: string) => {
  const parsed = parsePeriod(period);
  if (!parsed) return period || 'Chưa có kỳ';
  const nextMonth = parsed.month === 12 ? 1 : parsed.month + 1;
  const nextYear = parsed.month === 12 ? `/${parsed.year + 1}` : `/${parsed.year}`;
  return `21/${pad(parsed.month)} – 20/${pad(nextMonth)}${nextYear}`;
};
const errorText = (error: unknown, fallback: string) => error instanceof Error && error.message ? error.message : fallback;
const cleanCode = (value: unknown) => String(value ?? '').trim().replace(/\.0$/, '');
const apiErrorText: Record<string, string> = {
  unauthorized: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  invalid_employee_code: 'Mã nhân viên không đúng.',
  invalid_manager_code: 'Mã quản lý không đúng.',
  manager_required: 'Tài khoản không có quyền quản lý.',
  schedule_not_configured: 'Máy chủ chưa cấu hình lịch làm việc.',
  internal_error: 'Máy chủ đang gặp lỗi. Vui lòng thử lại sau.',
  too_many_attempts: 'Bạn đã thử quá nhiều lần. Vui lòng đợi rồi thử lại.',
};

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const req = async (path: string, token?: string, init: RequestInit = {}) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(`${API}${path}`, {
      ...init,
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init.headers },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const serverError = typeof data?.error === 'string' ? data.error : '';
      throw new Error(apiErrorText[serverError] || data?.message || serverError || `Máy chủ trả về lỗi ${response.status}.`);
    }
    return data;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error('Kết nối quá lâu. Hãy kiểm tra mạng rồi thử lại.');
    if (error instanceof TypeError) throw new Error('Không thể kết nối máy chủ. Hãy kiểm tra Wi‑Fi hoặc 4G.');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

const normalizeSchedule = (value: ApiSchedule): Schedule => {
  if (value?.role !== 'manager' || typeof value.periodStart !== 'string' || !parsePeriod(value.periodStart) || !Array.isArray(value.roster)) {
    throw new Error('Dữ liệu lịch từ máy chủ không hợp lệ. Vui lòng đăng nhập lại hoặc liên hệ quản trị viên.');
  }
  const days = dateHeaders(value.periodStart).length;
  const roster = value.roster.map((raw, index) => {
    const person = raw as Partial<Employee> | null;
    if (!person || typeof person.eid !== 'string' || typeof person.name !== 'string') {
      throw new Error(`Dữ liệu nhân viên thứ ${index + 1} không hợp lệ.`);
    }
    const rawShifts = Array.isArray(person.shifts) ? person.shifts : [];
    return {
      eid: person.eid.trim(),
      name: person.name.trim(),
      department: typeof person.department === 'string' ? person.department.trim() : '',
      shifts: Array.from({ length: days }, (_, day) => {
        const code = rawShifts[day];
        return typeof code === 'string' && isSupportedShift(code) ? code : '';
      }),
    };
  });
  const ids = new Set<string>();
  for (const person of roster) {
    if (!person.eid || !person.name || ids.has(person.eid)) throw new Error('Danh sách nhân viên từ máy chủ có mã trùng hoặc thiếu dữ liệu.');
    ids.add(person.eid);
  }
  return { periodStart: value.periodStart, roster, role: 'manager' };
};
const scheduleIosReminders = async (currentSchedule: Schedule) => {
  if (Platform.OS !== 'ios') return;
  const existing = await Notifications.getPermissionsAsync();
  const permission = existing.status === Notifications.PermissionStatus.GRANTED
    ? existing
    : await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: false, allowSound: true } });
  if (permission.status !== Notifications.PermissionStatus.GRANTED) return;

  const now = new Date();
  const reminders: Array<{ at: Date; code: string; names: string[] }> = [];
  for (const [dayIndex, date] of dateHeaders(currentSchedule.periodStart).entries()) {
    const [year, month, day] = date.split('-').map(Number);
    const byCode = new Map<string, string[]>();
    currentSchedule.roster.forEach(person => {
      const code = person.shifts[dayIndex] || '';
      if (!/^\d{4}_\d+$/.test(code)) return;
      const names = byCode.get(code) || [];
      names.push(person.name);
      byCode.set(code, names);
    });
    for (const [code, names] of byCode) {
      const startsAt = new Date(year, month - 1, day, Number(code.slice(0, 2)), Number(code.slice(2, 4)), 0, 0);
      const reminderAt = new Date(startsAt.getTime() - 60 * 60 * 1000);
      if (reminderAt > now) reminders.push({ at: reminderAt, code, names });
    }
  }

  reminders.sort((a, b) => a.at.getTime() - b.at.getTime());
  await Notifications.cancelAllScheduledNotificationsAsync();
  // iOS giới hạn số notification local đang chờ; luôn ưu tiên 64 ca gần nhất.
  for (const reminder of reminders.slice(0, 64)) {
    const time = `${reminder.code.slice(0, 2)}:${reminder.code.slice(2, 4)}`;
    await Notifications.scheduleNotificationAsync({
      identifier: `lichca-${reminder.at.getTime()}-${reminder.code}`,
      content: {
        title: `Lịch ca · Ca ${time}`,
        subtitle: 'Còn 1 giờ đến giờ làm',
        body: `${reminder.names.length} nhân viên: ${reminder.names.join(', ')}`,
        sound: 'default',
        categoryIdentifier: 'shift-reminder',
        data: { periodStart: currentSchedule.periodStart, shiftCode: reminder.code },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: reminder.at },
    });
  }
};

const shiftColor = (code: string) => code === 'AL' || code === 'PH' ? '#e7f3ec' : code === 'RDO' ? '#f1edfb' : code === 'BD' || code === 'TIL' ? '#fff2dc' : code ? '#edf3fa' : '#f5f5f5';
const blankRoster = (roster: Employee[], period: string) => roster.map(person => ({ ...person, shifts: Array(dateHeaders(period).length).fill('') }));

function FadeIn({ children, delay = 0, style }: PropsWithChildren<{ delay?: number; style?: any }>) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(10)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 380, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 380, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
  }, [delay, opacity, translateY]);
  return <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

function AnimatedPressable({ children, onPress, style, disabled = false, accessibilityRole, accessibilityLabel }: PropsWithChildren<{ onPress?: () => void; style?: any; disabled?: boolean; accessibilityRole?: React.ComponentProps<typeof Pressable>['accessibilityRole']; accessibilityLabel?: string }>) {
  const scale = useRef(new Animated.Value(1)).current;
  const animate = (toValue: number) => Animated.spring(scale, { toValue, friction: 7, tension: 180, useNativeDriver: true }).start();
  return <Pressable disabled={disabled} onPress={onPress} onPressIn={() => animate(0.97)} onPressOut={() => animate(1)} accessibilityRole={accessibilityRole} accessibilityLabel={accessibilityLabel}><Animated.View style={[style, { transform: [{ scale }] }, disabled && s.disabled]}>{children}</Animated.View></Pressable>;
}

function ScreenTransition({ direction, children }: PropsWithChildren<{ direction: 'forward' | 'back' }>) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateX = useRef(new Animated.Value(direction === 'forward' ? 24 : -24)).current;
  useEffect(() => {
    opacity.setValue(0);
    translateX.setValue(direction === 'forward' ? 24 : -24);
    const animation = Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 360, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.spring(translateX, { toValue: 0, friction: 9, tension: 80, useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [direction, opacity, translateX]);
  return <Animated.View style={[s.transitionScreen, { opacity, transform: [{ translateX }] }]}>{children}</Animated.View>;
}

function AnimatedCollapsible({ visible, children }: PropsWithChildren<{ visible: boolean }>) {
  const progress = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const [contentHeight, setContentHeight] = useState(0);
  useEffect(() => {
    const animation = Animated.timing(progress, { toValue: visible ? 1 : 0, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    animation.start();
    return () => animation.stop();
  }, [progress, visible]);
  const height = progress.interpolate({ inputRange: [0, 1], outputRange: [0, contentHeight] });
  return <Animated.View pointerEvents={visible ? 'auto' : 'none'} style={{ height, opacity: progress, overflow: 'hidden', position: 'relative' }}><View collapsable={false} onLayout={event => { const nextHeight = event.nativeEvent.layout.height; setContentHeight(current => Math.abs(current - nextHeight) > 1 ? nextHeight : current); }} style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>{children}</View></Animated.View>;
}

function RotatingChevron({ expanded, color = '#777' }: { expanded: boolean; color?: string }) {
  const rotation = useRef(new Animated.Value(expanded ? 1 : 0)).current;
  useEffect(() => {
    const animation = Animated.timing(rotation, { toValue: expanded ? 1 : 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [expanded, rotation]);
  const rotate = rotation.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  return <Animated.View style={{ transform: [{ rotate }] }}><Ionicons name="chevron-down" size={17} color={color} /></Animated.View>;
}

function MagicSparkle({ visible }: { visible: boolean }) {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    progress.stopAnimation();
    progress.setValue(0);
    if (!visible) return;
    const animation = Animated.timing(progress, { toValue: 1, duration: 440, easing: Easing.out(Easing.back(1.4)), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [progress, visible]);
  const opacity = progress.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' });
  const scale = progress.interpolate({ inputRange: [0, 0.65, 1], outputRange: [0.35, 1.2, 1], extrapolate: 'clamp' });
  const rotate = progress.interpolate({ inputRange: [0, 1], outputRange: ['-35deg', '0deg'], extrapolate: 'clamp' });
  return <Animated.View pointerEvents="none" style={{ opacity, transform: [{ scale }, { rotate }], marginRight: 5 }}><Ionicons name="sparkles" size={15} color="#8b6bd6" /></Animated.View>;
}

function AppContent() {
  const insets = useSafeAreaInsets();
  const [token, setToken] = useState('');
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [employeeCode, setEmployeeCode] = useState('');
  const [managerCode, setManagerCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [faceIdReady, setFaceIdReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState('');
  const [edit, setEdit] = useState<Employee | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [pdfReading, setPdfReading] = useState(false);
  const [selectedDate, setSelectedDate] = useState('');
  const [today, setToday] = useState(() => new Date());
  const [toolMenuVisible, setToolMenuVisible] = useState(false);
  const [collapsedShifts, setCollapsedShifts] = useState<Record<string, boolean>>(() => Object.fromEntries(SHIFT_GROUPS.map(({ code }) => [code, true])));
  const [employeeListExpanded, setEmployeeListExpanded] = useState(false);

  const loadSchedule = useCallback(async (savedToken: string, requestedPeriod = '') => {
    const query = requestedPeriod ? `?periodStart=${encodeURIComponent(requestedPeriod)}` : '';
    const data = await req(`/api/schedule${query}`, savedToken) as ApiSchedule;
    const normalized = normalizeSchedule(data);
    setSchedule(normalized);
    setPeriod(normalized.periodStart);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      let saved = '';
      try {
        const savedEmployeeCode = (await SecureStore.getItemAsync(EMPLOYEE_CODE_KEY)) || '';
        const faceIdEnabled = (await SecureStore.getItemAsync(FACE_ID_ENABLED_KEY)) === '1';
        const faceIdToken = (await SecureStore.getItemAsync(FACE_ID_TOKEN_KEY)) || '';
        const faceIdAvailable = faceIdEnabled && !!faceIdToken && await LocalAuthentication.hasHardwareAsync() && await LocalAuthentication.isEnrolledAsync();
        if (mounted) {
          if (savedEmployeeCode) setEmployeeCode(savedEmployeeCode);
          setFaceIdReady(faceIdAvailable);
        }
        saved = (await SecureStore.getItemAsync(TOKEN_KEY)) || '';
        if (saved) {
          if (faceIdAvailable) {
            const auth = await LocalAuthentication.authenticateAsync({ promptMessage: 'Mở Lịch Ca Manager', cancelLabel: 'Hủy' });
            if (!auth.success) {
              if (mounted) { setToken(''); setSchedule(null); }
              return;
            }
          }
          await loadSchedule(saved);
          if (mounted) setToken(saved);
        }
      } catch {
        if (saved) await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => undefined);
        if (mounted) { setToken(''); setSchedule(null); }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [loadSchedule]);

  useEffect(() => {
    const dates = dateHeaders(period);
    if (!dates.length) { setSelectedDate(''); return; }
    const today = new Date();
    const todayKey = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    setSelectedDate(current => dates.includes(current) ? current : dates.includes(todayKey) ? todayKey : dates[0]);
  }, [period]);

  useEffect(() => {
    const updateToday = () => setToday(new Date());
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') updateToday(); });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!token || !schedule || !period) return;
    const syncCurrentPeriod = () => {
      const activePeriod = currentPeriodStart();
      if (activePeriod > period) loadSchedule(token).catch(() => undefined);
    };
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') syncCurrentPeriod(); });
    const timer = setInterval(syncCurrentPeriod, 60_000);
    syncCurrentPeriod();
    return () => { subscription.remove(); clearInterval(timer); };
  }, [loadSchedule, period, schedule, token]);

  useEffect(() => {
    if (!schedule) return;
    if (Platform.OS === 'ios') {
      Notifications.setNotificationCategoryAsync('shift-reminder', [
        { identifier: 'open-schedule', buttonTitle: 'Mở lịch', options: { opensAppToForeground: true } },
      ]).catch(() => undefined);
    }
    scheduleIosReminders(schedule).catch(() => undefined);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') scheduleIosReminders(schedule).catch(() => undefined);
    });
    return () => subscription.remove();
  }, [schedule]);

  const login = async () => {
    if (!employeeCode.trim() || !managerCode) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập mã nhân viên và mã quản lý.');
      return;
    }
    setBusy(true);
    try {
      const data = await req('/api/login', undefined, { method: 'POST', body: JSON.stringify({ employeeCode: employeeCode.trim(), managerCode }) });
      if (typeof data.token !== 'string' || data.role !== 'manager') throw new Error('Tài khoản không có quyền quản lý.');
      if (!data.schedule || typeof data.schedule !== 'object') throw new Error('Máy chủ không trả về lịch làm việc.');
      const normalized = normalizeSchedule({ ...(data.schedule as object), role: data.role });
      await SecureStore.setItemAsync(TOKEN_KEY, data.token);
      await SecureStore.setItemAsync(EMPLOYEE_CODE_KEY, employeeCode.trim());
      if ((await SecureStore.getItemAsync(FACE_ID_ENABLED_KEY)) === '1') {
        await SecureStore.setItemAsync(FACE_ID_TOKEN_KEY, data.token);
      }
      const hasFaceId = await LocalAuthentication.hasHardwareAsync() && await LocalAuthentication.isEnrolledAsync();
      setFaceIdReady(hasFaceId && (await SecureStore.getItemAsync(FACE_ID_ENABLED_KEY)) === '1');
      setToken(data.token);
      setSchedule(normalized);
      setPeriod(normalized.periodStart);
      setEmployeeListExpanded(false);
      setManagerCode('');
    } catch (error) {
      Alert.alert('Không thể đăng nhập', errorText(error, 'Đã xảy ra lỗi. Vui lòng thử lại.'));
    } finally { setBusy(false); }
  };

  const logout = async () => {
    try { await SecureStore.deleteItemAsync(TOKEN_KEY); } finally {
      const savedEmployeeCode = (await SecureStore.getItemAsync(EMPLOYEE_CODE_KEY)) || '';
      const faceIdEnabled = (await SecureStore.getItemAsync(FACE_ID_ENABLED_KEY)) === '1';
      setToken(''); setSchedule(null); setFaceIdReady(faceIdEnabled); setEmployeeCode(savedEmployeeCode); setManagerCode(''); setPreview(null); setEdit(null); setQuery(''); setEmployeeListExpanded(false);
    }
  };

  const enableFaceId = async () => {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = hasHardware && await LocalAuthentication.isEnrolledAsync();
    if (!hasHardware || !isEnrolled) {
      Alert.alert('Face ID chưa sẵn sàng', 'Hãy bật Face ID trong Cài đặt iPhone rồi thử lại.');
      return;
    }
    const saved = await SecureStore.getItemAsync(TOKEN_KEY);
    if (!saved) {
      Alert.alert('Cần đăng nhập trước', 'Hãy đăng nhập bằng mã nhân viên và mã quản lý. Sau đó bấm Bật Face ID.');
      return;
    }
    setBusy(true);
    try {
      const auth = await LocalAuthentication.authenticateAsync({ promptMessage: 'Bật Face ID cho Lịch Ca Manager', cancelLabel: 'Hủy' });
      if (!auth.success) return;
      await SecureStore.setItemAsync(FACE_ID_ENABLED_KEY, '1');
      await SecureStore.setItemAsync(FACE_ID_TOKEN_KEY, saved);
      setFaceIdReady(true);
      Alert.alert('Đã bật Face ID', 'Lần sau bạn có thể mở app bằng Face ID.');
    } catch (error) {
      Alert.alert('Không thể bật Face ID', errorText(error, 'Vui lòng thử lại sau.'));
    } finally { setBusy(false); }
  };

  const loginWithFaceId = async () => {
    if (!faceIdReady) {
      await enableFaceId();
      return;
    }
    setBusy(true);
    try {
      const saved = await SecureStore.getItemAsync(FACE_ID_TOKEN_KEY);
      if (!saved) throw new Error('Chưa có thông tin Face ID đã lưu. Hãy đăng nhập bằng mã rồi bật Face ID trong bánh răng.');
      const auth = await LocalAuthentication.authenticateAsync({ promptMessage: 'Mở Lịch Ca Manager', cancelLabel: 'Hủy' });
      if (!auth.success) return;
      await loadSchedule(saved);
      setToken(saved);
    } catch (error) {
      Alert.alert('Không thể mở bằng Face ID', errorText(error, 'Vui lòng đăng nhập bằng mã quản lý.'));
    } finally { setBusy(false); }
  };

  const openFaceIdSettings = () => {
    Alert.alert('Cài đặt Face ID', faceIdReady ? 'Face ID đang được bật cho app Lịch Ca Manager.' : 'Bật Face ID để lần sau mở app nhanh hơn.', [
      { text: 'Hủy', style: 'cancel' },
      faceIdReady
        ? { text: 'Tắt Face ID', style: 'destructive', onPress: async () => { await SecureStore.deleteItemAsync(FACE_ID_ENABLED_KEY); await SecureStore.deleteItemAsync(FACE_ID_TOKEN_KEY); setFaceIdReady(false); } }
        : { text: 'Bật Face ID', onPress: enableFaceId },
    ]);
  };

  const save = async (roster: Employee[], targetPeriod = period): Promise<boolean> => {
    if (!token || !schedule) return false;
    const dates = dateHeaders(targetPeriod);
    if (!dates.length) { Alert.alert('Kỳ không hợp lệ', 'Ngày bắt đầu kỳ phải có dạng YYYY-MM-21.'); return false; }
    if (roster.length < 1 || roster.length > 500) { Alert.alert('Danh sách không hợp lệ', 'Số nhân viên phải từ 1 đến 500.'); return false; }
    setBusy(true);
    try {
      const ids = new Set<string>();
      for (const person of roster) {
        const eid = person.eid.trim();
        if (!eid || ids.has(eid)) throw new Error(`Mã nhân viên trống hoặc trùng: ${person.eid}`);
        ids.add(eid);
        if (!person.name.trim()) throw new Error(`Thiếu tên nhân viên (${eid}).`);
        if (!person.department.trim()) throw new Error(`Thiếu bộ phận của ${person.name}.`);
        if (person.shifts.length !== dates.length) throw new Error(`${person.name}: số ngày ca không khớp kỳ.`);
        if (person.shifts.some(code => !isSupportedShift(code))) throw new Error(`${person.name}: có mã ca không hợp lệ.`);
      }
      await req('/api/schedule', token, { method: 'PUT', body: JSON.stringify({ periodStart: targetPeriod, roster }) });
      await loadSchedule(token, targetPeriod);
      setEdit(null);
      Alert.alert('Đã lưu', 'Lịch làm việc đã được cập nhật.');
      return true;
    } catch (error) {
      Alert.alert('Không thể lưu', errorText(error, 'Đã xảy ra lỗi khi lưu lịch.'));
      return false;
    } finally { setBusy(false); }
  };

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (schedule?.roster || []).filter(person => !needle || `${person.eid} ${person.name} ${person.department}`.toLowerCase().includes(needle));
  }, [query, schedule]);
  const selectedDayIndex = Math.max(0, dateHeaders(period).indexOf(selectedDate));
  const weekdayNames = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  const todayLabel = `${weekdayNames[today.getDay()]}, ngày ${pad(today.getDate())} tháng ${pad(today.getMonth() + 1)} năm ${today.getFullYear()}`;

  const exportWorkbook = async (roster: Employee[], targetPeriod: string, filename: string) => {
    try {
      const dates = dateHeaders(targetPeriod);
      const rows = [['eid', 'name', 'department', ...dates], ...roster.map(person => [person.eid, person.name, person.department, ...person.shifts])];
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), 'Lich ca');
      const base = FileSystem.cacheDirectory || FileSystem.documentDirectory;
      if (!base) throw new Error('Không tìm thấy thư mục lưu tệp.');
      const path = `${base}${filename}`;
      await FileSystem.writeAsStringAsync(path, XLSX.write(workbook, { type: 'base64', bookType: 'xlsx' }), { encoding: FileSystem.EncodingType.Base64 });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(path, { mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', UTI: 'org.openxmlformats.spreadsheetml.sheet' });
      else Alert.alert('Đã tạo tệp', path);
    } catch (error) { Alert.alert('Lỗi xuất tệp', errorText(error, 'Không thể tạo file Excel.')); }
  };

  const template = async () => {
    if (!schedule) return;
    const targetPeriod = nextPeriod(period);
    await exportWorkbook(blankRoster(schedule.roster, targetPeriod), targetPeriod, `lich-ca-mau-${targetPeriod}.xlsx`);
  };

  const viewNextPeriod = async () => {
    if (!schedule || busy) return;
    const targetPeriod = nextPeriod(period);
    try {
      await loadSchedule(token, targetPeriod);
      return;
    } catch (error) {
      if (!(error instanceof Error) || error.message !== apiErrorText.schedule_not_configured) {
        Alert.alert('Không thể mở kỳ lịch', errorText(error, 'Vui lòng thử lại.'));
        return;
      }
    }
    Alert.alert('Xem lịch tháng tiếp theo', `Tạo kỳ ${prettyPeriod(targetPeriod)} với các ca trống để bắt đầu xếp lịch?`, [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Xem kỳ tiếp theo', onPress: async () => { const ok = await save(blankRoster(schedule.roster, targetPeriod), targetPeriod); if (ok) setPeriod(targetPeriod); } },
    ]);
  };

  const viewPreviousPeriod = async () => {
    if (!schedule || busy) return;
    const targetPeriod = previousPeriod(period);
    if (!targetPeriod) return;
    try {
      await loadSchedule(token, targetPeriod);
    } catch (error) {
      Alert.alert('Không thể mở kỳ trước', errorText(error, 'Vui lòng thử lại.'));
    }
  };

  const importExcel = async (targetPeriod = period) => {
    if (!schedule || busy) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel'], copyToCacheDirectory: true });
      if (result.canceled || !result.assets?.[0]?.uri) return;
      const b64 = await FileSystem.readAsStringAsync(result.assets[0].uri, { encoding: FileSystem.EncodingType.Base64 });
      const workbook = XLSX.read(b64, { type: 'base64', cellDates: false });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!sheet) throw new Error('Tệp Excel không có trang tính.');
      const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
      if (rows.length < 2) throw new Error('Tệp không có dữ liệu nhân viên.');
      const expectedDates = dateHeaders(targetPeriod);
      const workbookDateHeaders = rows[0].slice(3).map(cleanCode);
      const workbookPeriod = workbookDateHeaders.find((header: string) => /^\d{4}-\d{2}-21$/.test(header));
      if (workbookPeriod && workbookPeriod !== targetPeriod) {
        const nextPeriodHint = workbookPeriod === nextPeriod(period)
          ? 'Hãy đóng thông báo và chọn “Nhập Excel kỳ kế tiếp”.'
          : `Hãy chọn công cụ nhập cho kỳ ${prettyPeriod(workbookPeriod)}.`;
        Alert.alert('Tệp Excel thuộc kỳ khác', `Tệp có các cột ngày thuộc kỳ ${prettyPeriod(workbookPeriod)}, nhưng bạn đang chọn nhập kỳ ${prettyPeriod(targetPeriod)}. ${nextPeriodHint}`);
        return;
      }
      const hasIsoDateHeaders = workbookDateHeaders.some((header: string) => /^\d{4}-\d{2}-\d{2}$/.test(header));
      if (hasIsoDateHeaders && (workbookDateHeaders.length !== expectedDates.length || expectedDates.some((date, index) => workbookDateHeaders[index] !== date))) {
        throw new Error(`Các cột ngày trong workbook không khớp kỳ ${prettyPeriod(targetPeriod)}. Hãy dùng đúng file mẫu của kỳ này hoặc kỳ tháng sau.`);
      }
      const errors: string[] = [];
      const warnings: string[] = [];
      if (rows[0].length < expectedDates.length + 3) errors.push(`Bảng cần có 3 cột thông tin và ${expectedDates.length} cột ngày của kỳ ${prettyPeriod(targetPeriod)}.`);
      const seen = new Set<string>();
      const imported: Employee[] = [];
      rows.slice(1).forEach((row, rowIndex) => {
        if (row.every((value: any) => cleanCode(value) === '')) return;
        const line = rowIndex + 2;
        const eid = cleanCode(row[0]);
        const name = cleanCode(row[1]);
        if (!eid) { errors.push(`Dòng ${line}: thiếu eid.`); return; }
        if (!name) { errors.push(`Dòng ${line}: thiếu tên nhân viên.`); return; }
        if (seen.has(eid)) errors.push(`Dòng ${line}: eid ${eid} bị trùng.`);
        seen.add(eid);
        const department = cleanCode(row[2]) || 'Other';
        const shifts = Array.from({ length: expectedDates.length }, (_, index) => cleanCode(row[index + 3]));
        if (shifts.length !== expectedDates.length) errors.push(`Dòng ${line}: số ngày ca không khớp kỳ.`);
        shifts.forEach((code, day) => { if (!isSupportedShift(code)) errors.push(`Dòng ${line}, ${expectedDates[day] || `ngày ${day + 1}`}: mã ca “${code}” không hợp lệ.`); });
        imported.push({ eid, name, department, shifts });
      });
      if (imported.length < 1 || imported.length > 500) errors.push('Danh sách cần từ 1 đến 500 nhân viên.');
      if (!imported.some(person => person.eid === cleanCode(employeeCode))) errors.push('Workbook cần giữ lại dòng mã nhân viên đang đăng nhập để duy trì phiên quản lý.');
      if (imported.length !== schedule.roster.length) warnings.push(`Tệp có ${imported.length} nhân viên; danh sách hiện có ${schedule.roster.length}. Khi xác nhận, lịch kỳ ${prettyPeriod(targetPeriod)} sẽ được thay toàn bộ.`);
      setPreview({ periodStart: targetPeriod, fileName: result.assets[0].name || 'lich-ca.xlsx', headerDayNumbers: expectedDates.map(date => Number(date.slice(-2))), roster: imported, errors, warnings });
    } catch (error) { Alert.alert('Không đọc được Excel', errorText(error, 'Tệp không hợp lệ.')); }
  };

  const importPdf = async (targetPeriod = period) => {
    if (!schedule || busy || pdfReading) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', '.pdf'], copyToCacheDirectory: true });
      if (result.canceled || !result.assets?.[0]?.uri) return;
      setPdfReading(true);
      const asset = result.assets[0];
      const parsed = await readRosterPdfFile(asset.uri, asset.name || 'lich-ca.pdf', targetPeriod);
      const periodError = validatePdfPeriod(parsed.periodStart, parsed.headerDayNumbers);
      const errors = [...parsed.errors];
      if (periodError) errors.push(periodError);
      const existingIds = new Set(schedule.roster.map(person => person.eid));
      const importedIds = new Set(parsed.roster.map(person => person.eid));
      if (!importedIds.has(employeeCode.trim())) errors.push('PDF không có mã nhân viên của quản lý đang đăng nhập; không thể đồng bộ.');
      parsed.roster.forEach((person, index) => {
        person.shifts.forEach((code, day) => {
          if (!isSupportedShift(code)) errors.push(`Dòng PDF ${index + 1}, ngày thứ ${day + 1}: mã ca “${code}” không được app hỗ trợ.`);
        });
      });
      const roster: Employee[] = parsed.roster.map(person => ({ eid: person.eid, name: person.name, department: person.department, shifts: person.shifts }));
      const missing = [...existingIds].filter(eid => !importedIds.has(eid)).length;
      const added = [...importedIds].filter(eid => !existingIds.has(eid)).length;
      const warnings: string[] = [];
      if (missing || added) warnings.push(`PDF khác danh sách hiện tại: ${missing} mã bị thiếu · ${added} mã mới. Khi xác nhận, lịch cũ sẽ được thay toàn bộ.`);
      warnings.push('PDF được đọc trực tiếp trên iPhone; chỉ dữ liệu lịch được gửi khi bạn bấm xác nhận cập nhật.');
      setPreview({ periodStart: parsed.periodStart, fileName: asset.name || 'lich-ca.pdf', headerDayNumbers: parsed.headerDayNumbers, roster, errors, warnings });
    } catch (error) {
      Alert.alert('Không đọc được PDF', errorText(error, 'Tệp PDF không hợp lệ hoặc không đúng mẫu một trang.'));
    } finally { setPdfReading(false); }
  };

  const confirmImport = () => {
    if (!preview || preview.errors.length || busy) return;
    Alert.alert('Xác nhận nhập lịch', `Sẽ thay lịch kỳ ${prettyPeriod(preview.periodStart)} bằng ${preview.roster.length} nhân viên.`, [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Xác nhận cập nhật', style: 'destructive', onPress: async () => { if (await save(preview.roster, preview.periodStart)) setPreview(null); } },
    ]);
  };

  const downloadPreview = async () => {
    if (!preview || preview.errors.length) return;
    await exportWorkbook(preview.roster, preview.periodStart, `lich-ca-${preview.periodStart}.xlsx`);
  };

  const runTool = (action: () => void) => {
    setToolMenuVisible(false);
    action();
  };
  const nextTargetPeriod = nextPeriod(period);
  const canViewPreviousPeriod = period > currentPeriodStart();
  const toolActions = [
    { icon: 'cloud-upload-outline', iconColor: '#2A659A', iconBackground: '#EAF3FB', title: 'Nhập Excel kỳ hiện tại', detail: prettyPeriod(period), disabled: busy, onPress: () => runTool(() => { void importExcel(period); }) },
    { icon: 'calendar-outline', iconColor: '#5271A8', iconBackground: '#EEF1FB', title: 'Nhập Excel kỳ kế tiếp', detail: prettyPeriod(nextTargetPeriod), disabled: busy, onPress: () => runTool(() => { void importExcel(nextTargetPeriod); }) },
    { icon: 'document-text-outline', iconColor: '#8A5DA7', iconBackground: '#F5EEFA', title: 'Nhập PDF kỳ hiện tại', detail: prettyPeriod(period), disabled: busy || pdfReading, onPress: () => runTool(() => { void importPdf(period); }) },
    { icon: 'calendar-outline', iconColor: '#8A5DA7', iconBackground: '#F5EEFA', title: 'Nhập PDF kỳ kế tiếp', detail: prettyPeriod(nextTargetPeriod), disabled: busy || pdfReading, onPress: () => runTool(() => { void importPdf(nextTargetPeriod); }) },
    { icon: 'document-outline', iconColor: '#3F8B72', iconBackground: '#EAF6F1', title: 'Tạo mẫu Excel kỳ mới', detail: prettyPeriod(nextTargetPeriod), disabled: busy, onPress: () => runTool(() => { void template(); }) },
    { icon: 'download-outline', iconColor: '#B17435', iconBackground: '#FCF2E8', title: 'Xuất lịch ra Excel', detail: prettyPeriod(period), disabled: busy, onPress: () => runTool(() => { void exportWorkbook(schedule?.roster || [], period, `lich-ca-${period}.xlsx`); }) },
  ] as const;

  if (loading) return <SafeAreaView style={s.center}><ActivityIndicator color="#111" size="large" /><Text style={s.loadingText}>Đang tải lịch ca…</Text></SafeAreaView>;
  if (!token || !schedule) return <ScreenTransition direction="back"><LoginScreen employeeCode={employeeCode} managerCode={managerCode} busy={busy} faceIdReady={faceIdReady} setEmployeeCode={setEmployeeCode} setManagerCode={setManagerCode} onLogin={login} onFaceId={loginWithFaceId} /></ScreenTransition>;

  const renderPerson = ({ item, index }: { item: Employee; index: number }) => {
    const initials = item.name.trim().split(/\s+/).slice(-1)[0]?.[0]?.toUpperCase() || '?';
    return <FadeIn delay={Math.min(index, 8) * 35}><AnimatedPressable style={s.person} onPress={() => setEdit(item)}><View style={s.avatar}><Text style={s.avatarText}>{initials}</Text></View><View style={s.personMain}><Text style={s.personName}>{item.name}</Text><Text style={s.personMeta}>{item.eid} · {item.department || 'Chưa phân bộ phận'}</Text><View style={s.chips}>{item.shifts.slice(0, 5).map((code, day) => <Text key={`${item.eid}-${day}`} style={[s.chip, { backgroundColor: shiftColor(code) }]}>{code || '—'}</Text>)}{item.shifts.length > 5 && <Text style={s.more}>+{item.shifts.length - 5} ngày</Text>}</View></View><Ionicons name="chevron-forward" size={18} color="#aaa" /></AnimatedPressable></FadeIn>;
  };

  return <ScreenTransition direction="forward"><View style={[s.safe, visualStyles.dashboardSafe]}><StatusBar barStyle="dark-content" /><View style={{ flex: 1, paddingTop: Platform.OS === 'ios' ? insets.top : 0, paddingLeft: insets.left, paddingRight: insets.right }}><ScrollView contentInsetAdjustmentBehavior="never" scrollIndicatorInsets={{ bottom: insets.bottom }} contentContainerStyle={[s.dashboard, visualStyles.dashboardContent, { paddingBottom: Math.max(28, insets.bottom + 20) }]} keyboardShouldPersistTaps="handled">
    <FadeIn><View style={[s.top, visualStyles.top]}><View style={dateMenuStyles.headingBlock}><Text style={s.kicker}>QUẢN TRỊ LỊCH CA</Text><Text style={[s.title, visualStyles.title]}>Nhân sự</Text><Text style={dateMenuStyles.todayText}>Hôm nay · {todayLabel}</Text></View><View style={faceIdStyles.topActions}><AnimatedPressable style={[s.iconBtn, visualStyles.settingsButton]} onPress={openFaceIdSettings} disabled={busy}><Ionicons name="settings-outline" size={20} color="#24364B" /></AnimatedPressable><AnimatedPressable style={[s.iconBtn, visualStyles.logoutButton]} onPress={() => Alert.alert('Đăng xuất', 'Bạn muốn đăng xuất khỏi thiết bị này?', [{ text: 'Hủy', style: 'cancel' }, { text: 'Đăng xuất', style: 'destructive', onPress: logout }])}><Ionicons name="log-out-outline" size={20} color="#24364B" /></AnimatedPressable></View></View></FadeIn>
    <FadeIn key={period} delay={60}><View style={[s.periodCard, visualStyles.periodCard]}><View style={s.periodHead}><View><Text style={[s.cardKicker, visualStyles.periodKicker]}>KỲ LỊCH ĐANG XEM</Text><Text style={[s.periodText, visualStyles.periodText]}>{prettyPeriod(period)}</Text></View></View><View style={visualStyles.periodNavigation}><AnimatedPressable style={[visualStyles.periodNavButton, !canViewPreviousPeriod && visualStyles.periodNavButtonDisabled]} onPress={viewPreviousPeriod} disabled={!canViewPreviousPeriod || busy} accessibilityRole="button" accessibilityLabel={`Kỳ trước ${prettyPeriod(previousPeriod(period))}`}><Ionicons name="chevron-back" size={15} color={canViewPreviousPeriod ? '#222' : '#999'} /><Text style={[visualStyles.periodNavText, !canViewPreviousPeriod && visualStyles.periodNavTextDisabled]}>KỲ TRƯỚC</Text></AnimatedPressable><AnimatedPressable style={[visualStyles.periodNavButton, busy && visualStyles.periodNavButtonDisabled]} onPress={viewNextPeriod} disabled={busy} accessibilityRole="button" accessibilityLabel={`Kỳ sau ${prettyPeriod(nextTargetPeriod)}`}><Ionicons name="chevron-forward" size={15} color="#222" /><Text style={visualStyles.periodNavText}>KỲ SAU</Text></AnimatedPressable></View><Text style={[s.periodHint, visualStyles.periodHint]}>{schedule.roster.length} nhân viên · {dateHeaders(period).length} ngày</Text></View></FadeIn>
    <View style={dateMenuStyles.toolsWrap}>
      <Pressable
        style={({ pressed }) => [dateMenuStyles.toolsToggle, pressed && dateMenuStyles.toolsTogglePressed]}
        onPress={() => setToolMenuVisible(visible => !visible)}
        accessibilityRole="button"
        accessibilityLabel={toolMenuVisible ? 'Ẩn công cụ' : 'Mở công cụ'}
        accessibilityState={{ expanded: toolMenuVisible }}
      >
        <View style={dateMenuStyles.toolsToggleIcon}><Ionicons name="options-outline" size={18} color="#29415D" /></View>
        <View style={dateMenuStyles.toolsToggleCopy}>
          <Text style={dateMenuStyles.toolsToggleTitle}>Công cụ</Text>
          <Text style={dateMenuStyles.toolsToggleHint}>{toolMenuVisible ? 'Chọn thao tác bạn cần' : '6 thao tác quản lý lịch'}</Text>
        </View>
        <View style={dateMenuStyles.toolsToggleEnd}>
          <Text style={dateMenuStyles.toolsToggleAction}>{toolMenuVisible ? 'Ẩn' : 'Mở'}</Text>
          <RotatingChevron expanded={toolMenuVisible} color="#708096" />
        </View>
      </Pressable>
      {toolMenuVisible && <View style={dateMenuStyles.toolsPanel}>
        {toolActions.map((action, index) => <Pressable
          key={action.title}
          style={({ pressed }) => [dateMenuStyles.toolRow, index < toolActions.length - 1 && dateMenuStyles.toolRowDivider, pressed && !action.disabled && dateMenuStyles.toolRowPressed, action.disabled && dateMenuStyles.toolRowDisabled]}
          onPress={action.onPress}
          disabled={action.disabled}
          accessibilityRole="button"
          accessibilityLabel={`${action.title}, kỳ ${action.detail}`}
        >
          <View style={[dateMenuStyles.toolIcon, { backgroundColor: action.iconBackground }]}><Ionicons name={action.icon} size={19} color={action.iconColor} /></View>
          <View style={dateMenuStyles.toolCopy}>
            <Text style={dateMenuStyles.toolTitle} numberOfLines={2}>{action.title}</Text>
            <Text style={dateMenuStyles.toolDetail} numberOfLines={1}>{action.detail}</Text>
          </View>
          <Ionicons name="chevron-forward" size={17} color="#8793A1" />
        </Pressable>)}
      </View>}
    </View>
    <View style={shiftSummaryStyles.section}>
      <View style={shiftSummaryStyles.headingRow}><Text style={shiftSummaryStyles.heading}>CA LÀM TRONG NGÀY</Text><Text style={shiftSummaryStyles.dateLabel}>{selectedDate ? `${selectedDate.slice(8, 10)}/${selectedDate.slice(5, 7)}/${selectedDate.slice(0, 4)}` : ''}</Text></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={shiftSummaryStyles.dateStrip}>
        {dateHeaders(period).map(date => {
          const selected = date === selectedDate;
          return <Pressable key={date} onPress={() => setSelectedDate(date)} style={[shiftSummaryStyles.dateButton, selected && shiftSummaryStyles.dateButtonSelected]}><Text style={[shiftSummaryStyles.dateDay, selected && shiftSummaryStyles.dateTextSelected]}>{date.slice(8, 10)}</Text><Text style={[shiftSummaryStyles.dateMonth, selected && shiftSummaryStyles.dateTextSelected]}>{date.slice(5, 7)}</Text></Pressable>;
        })}
      </ScrollView>
      <View style={shiftSummaryStyles.cards}>
        {SHIFT_GROUPS.map(group => {
          const people = schedule.roster.filter(person => person.shifts[selectedDayIndex] === group.code);
          const collapsed = !!collapsedShifts[group.code];
          return <View key={group.code} style={[shiftSummaryStyles.card, { borderLeftColor: group.color }]}>
            <Pressable onPress={() => setCollapsedShifts(current => ({ ...current, [group.code]: !current[group.code] }))} style={({ pressed }) => [shiftSummaryStyles.cardHeader, pressed && shiftSummaryStyles.cardHeaderPressed]} accessibilityRole="button" accessibilityLabel={`${collapsed ? 'Hiện' : 'Ẩn'} danh sách ${group.title}`} accessibilityState={{ expanded: !collapsed }}><View style={[shiftSummaryStyles.marker, { backgroundColor: group.color }]} /><View style={shiftSummaryStyles.cardTitleWrap}><Text style={shiftSummaryStyles.cardTitle}>{group.title}</Text><Text style={shiftSummaryStyles.cardTime}>{group.time} · {group.code}</Text></View><Text style={shiftSummaryStyles.count}>{people.length} người</Text><MagicSparkle visible={!collapsed} /><RotatingChevron expanded={!collapsed} /></Pressable>
            <AnimatedCollapsible visible={!collapsed}>{people.length ? <View style={shiftSummaryStyles.peopleList}>{people.map((person, index) => <Pressable key={person.eid} onPress={() => setEdit(person)} style={[shiftSummaryStyles.employeeRow, index === people.length - 1 && shiftSummaryStyles.employeeRowLast]}><View style={shiftSummaryStyles.employeeText}><Text numberOfLines={1} style={shiftSummaryStyles.employeeName}>{person.name}</Text><Text numberOfLines={1} style={shiftSummaryStyles.employeeDepartment}>{person.department || person.eid}</Text></View><Ionicons name="chevron-forward" size={16} color="#aaa" /></Pressable>)}</View> : <Text style={shiftSummaryStyles.noPeople}>Chưa có nhân viên trong ca này</Text>}</AnimatedCollapsible>
          </View>;
        })}
      </View>
    </View>
    <Pressable style={[s.listHeader, visualStyles.listHeader]} onPress={() => setEmployeeListExpanded(value => !value)} accessibilityRole="button" accessibilityLabel={employeeListExpanded ? 'Thu gọn danh sách nhân viên' : 'Mở danh sách nhân viên'} accessibilityState={{ expanded: employeeListExpanded }}>
      <Text style={[s.listTitle, visualStyles.listTitle]}>DANH SÁCH NHÂN VIÊN</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={s.muted}>{filtered.length} người</Text><Text style={{ color: '#516176', fontSize: 11, fontWeight: '700' }}>{employeeListExpanded ? 'Thu gọn' : 'Mở danh sách'}</Text><RotatingChevron expanded={employeeListExpanded} color="#708096" /></View>
    </Pressable>
    <AnimatedCollapsible visible={employeeListExpanded}>
      <View>
        <FadeIn delay={140}><View style={[s.search, visualStyles.search]}><Ionicons name="search" size={18} color="#708096"/><TextInput value={query} onChangeText={setQuery} placeholder="Tìm mã, tên hoặc bộ phận" placeholderTextColor="#8995A5" style={s.searchInput}/>{query ? <Pressable onPress={() => setQuery('')}><Ionicons name="close-circle" size={18} color="#999"/></Pressable> : null}</View></FadeIn>
        <FlatList data={filtered} scrollEnabled={false} keyExtractor={item => item.eid} contentContainerStyle={s.list} ListEmptyComponent={<Text style={s.empty}>Không tìm thấy nhân viên.</Text>} renderItem={renderPerson} />
      </View>
    </AnimatedCollapsible>
  </ScrollView></View>
  <EditModal edit={edit} period={period} busy={busy} onClose={() => setEdit(null)} onChange={setEdit} onSave={() => edit && save(schedule.roster.map(person => person.eid === edit.eid ? edit : person))} />
  <PreviewModal preview={preview} onClose={() => setPreview(null)} onDownload={downloadPreview} onConfirm={confirmImport} busy={busy} />
  {busy && <View style={s.busyOverlay}><ActivityIndicator color="white"/><Text style={s.busyText}>Đang xử lý…</Text></View>}
  </View></ScreenTransition>;
}

function LoginScreen({ employeeCode, managerCode, busy, faceIdReady, setEmployeeCode, setManagerCode, onLogin, onFaceId }: { employeeCode: string; managerCode: string; busy: boolean; faceIdReady: boolean; setEmployeeCode: (value: string) => void; setManagerCode: (value: string) => void; onLogin: () => void; onFaceId: () => void }) {
  return <SafeAreaView style={s.safe}><StatusBar barStyle="dark-content"/><KeyboardAvoidingView style={s.loginWrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><FadeIn style={s.brand}><Image source={require('./assets/brand-logo.png')} style={s.logoImage} accessibilityLabel="Lịch Ca Manager"/><Text style={s.kicker}>QUẢN TRỊ LỊCH CA</Text><Text style={s.title}>Lịch ca</Text><Text style={s.sub}>Quản lý lịch làm việc đơn giản và rõ ràng</Text></FadeIn><FadeIn delay={100}><Text style={s.label}>MÃ NHÂN VIÊN</Text><TextInput value={employeeCode} onChangeText={setEmployeeCode} placeholder="Nhập mã nhân viên" placeholderTextColor="#aaa" autoCapitalize="characters" autoCorrect={false} style={s.input}/><Text style={s.label}>MÃ QUẢN LÝ</Text><TextInput value={managerCode} onChangeText={setManagerCode} placeholder="Nhập mã quản lý" placeholderTextColor="#aaa" secureTextEntry autoCorrect={false} style={s.input}/><AnimatedPressable style={s.primary} onPress={onLogin} disabled={busy}>{busy ? <ActivityIndicator color="white"/> : <><Text style={s.primaryText}>Đăng nhập</Text><Ionicons name="arrow-forward" size={18} color="white"/></>}</AnimatedPressable>{faceIdReady && <AnimatedPressable style={s.faceIdButton} onPress={onFaceId} disabled={busy}><Ionicons name="scan-outline" size={21} color="#24364B"/><Text style={s.faceIdText}>Đăng nhập bằng Face ID</Text></AnimatedPressable>}<Text style={s.loginFoot}>{faceIdReady ? 'Bạn có thể quét Face ID hoặc nhập mã quản lý để đăng nhập.' : 'Đăng nhập trước, sau đó mở bánh răng để cài đặt Face ID.'}</Text></FadeIn></KeyboardAvoidingView></SafeAreaView>;
}

function EditModal({ edit, period, busy, onClose, onChange, onSave }: { edit: Employee | null; period: string; busy: boolean; onClose: () => void; onChange: (person: Employee | null) => void; onSave: () => void }) {
  const codes = edit ? Array.from(new Set([...CODES, ...edit.shifts.filter(Boolean)])) : CODES;
  return <Modal visible={!!edit} animationType="slide" onRequestClose={onClose}><ScreenTransition direction="forward"><SafeAreaView style={s.safe}><View style={s.modalTop}><Pressable onPress={onClose}><Text style={s.cancel}>Hủy</Text></Pressable><Text style={s.modalTitle}>Sửa lịch ca</Text><Pressable disabled={busy} onPress={onSave}><Text style={[s.done, busy && s.muted]}>Lưu</Text></Pressable></View>{edit && <><View style={s.employeeBanner}><View style={s.avatarSmall}><Text style={s.avatarText}>{edit.name.trim().split(/\s+/).slice(-1)[0]?.[0]?.toUpperCase() || '?'}</Text></View><View><Text style={s.personName}>{edit.name}</Text><Text style={s.personMeta}>{edit.eid} · {edit.department}</Text></View></View><ScrollView contentContainerStyle={s.dayGrid}>{dateHeaders(period).map((date, day) => <View key={date} style={s.dayRow}><View style={s.dayLabel}><Text style={s.dayNumber}>{date.slice(-2)}</Text><Text style={s.dayMonth}>{date.slice(5, 7)}/{date.slice(0, 4)}</Text></View><View style={s.codeWrap}>{codes.map(code => <AnimatedPressable key={code || 'empty'} disabled={busy} onPress={() => onChange({ ...edit, shifts: edit.shifts.map((value, index) => index === day ? code : value) })} style={[s.codeBtn, { backgroundColor: shiftColor(code) }, edit.shifts[day] === code && s.codeSelected]}><Text style={[s.codeText, edit.shifts[day] === code && s.codeTextSelected]}>{code || 'Trống'}</Text></AnimatedPressable>)}</View></View>)}</ScrollView><AnimatedPressable style={[s.primary, s.saveButton]} onPress={onSave} disabled={busy}><Text style={s.primaryText}>{busy ? 'Đang lưu…' : 'Lưu thay đổi'}</Text></AnimatedPressable></>}</SafeAreaView></ScreenTransition></Modal>;
}

function PreviewModal({ preview, onClose, onDownload, onConfirm, busy }: { preview: ImportPreview | null; onClose: () => void; onDownload: () => void; onConfirm: () => void; busy: boolean }) {
  const blocked = !preview || preview.errors.length > 0;
  return <Modal visible={!!preview} animationType="slide" onRequestClose={onClose}><ScreenTransition direction="forward"><SafeAreaView style={s.safe}><View style={s.modalTop}><Pressable onPress={onClose}><Text style={s.cancel}>Đóng</Text></Pressable><Text style={s.modalTitle}>Kiểm tra tệp</Text><View style={{ width: 36 }}/></View>{preview && <ScrollView contentContainerStyle={s.previewBody} nestedScrollEnabled><View style={[s.reviewIcon, blocked ? s.reviewIconError : s.reviewIconOk]}><Ionicons name={blocked ? 'alert-circle-outline' : 'checkmark-circle-outline'} size={28} color={blocked ? '#ad3636' : '#167847'}/></View><Text style={s.reviewTitle}>{blocked ? 'Cần sửa trước khi nhập' : 'Xem trước toàn bộ lịch'}</Text><Text style={s.reviewSub}>{preview.fileName} · Kỳ {prettyPeriod(preview.periodStart)} · {preview.roster.length} nhân viên · {preview.headerDayNumbers.length} ngày</Text>{preview.errors.map((message, index) => <Text key={`error-${index}`} style={s.errorLine}>• {message}</Text>)}{preview.warnings.map((message, index) => <Text key={`warning-${index}`} style={s.warningLine}>• {message}</Text>)}<Text style={s.pdfAuditNote}>Bảng dưới đây hiển thị toàn bộ {preview.roster.length} thành viên và tất cả {preview.headerDayNumbers.length} ô ca để đối chiếu trước khi đồng bộ.</Text><ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator><View style={s.pdfGrid}><View style={s.pdfGridHeader}><Text style={[s.pdfGridCell, s.pdfGridName]}>Mã / Họ tên</Text>{preview.headerDayNumbers.map((day, index) => <Text key={`head-${index}`} style={s.pdfGridCell}>{day}</Text>)}</View>{preview.roster.map(person => <View key={person.eid} style={s.pdfGridRow}><View style={[s.pdfGridCell, s.pdfGridName]}><Text style={s.pdfGridPerson}>{person.eid}</Text><Text numberOfLines={1} style={s.pdfGridMeta}>{person.name}</Text><Text numberOfLines={1} style={s.pdfGridMeta}>{person.department}</Text></View>{person.shifts.map((code, index) => <Text key={`${person.eid}-${index}`} style={[s.pdfGridCell, s.pdfGridShift, code ? s.pdfGridShiftFilled : undefined]}>{code || '—'}</Text>)}</View>)}</View></ScrollView><AnimatedPressable style={s.secondaryAction} onPress={onDownload} disabled={blocked || busy}><Ionicons name="download-outline" size={17} color="#24364B"/><Text style={s.secondaryActionText}>Tải Excel từ bản nhập</Text></AnimatedPressable><AnimatedPressable style={s.primary} onPress={onConfirm} disabled={blocked || busy}><Text style={s.primaryText}>{busy ? 'Đang cập nhật…' : 'Xác nhận và cập nhật lịch'}</Text></AnimatedPressable></ScrollView>}</SafeAreaView></ScreenTransition></Modal>;
}

const visualStyles = StyleSheet.create({
  dashboardSafe: { backgroundColor: '#F3F6FA' },
  dashboardContent: { paddingBottom: 36 },
  top: { paddingHorizontal: 22, paddingTop: 15, paddingBottom: 15, alignItems: 'center' },
  settingsButton: { backgroundColor: '#EEF3F8', borderWidth: 1, borderColor: '#DDE5EE' },
  title: { color: '#1B2B40', fontSize: 34, letterSpacing: -0.6 },
  logoutButton: { backgroundColor: '#E8EDF4', borderWidth: 1, borderColor: '#DFE5ED' },
  periodCard: { backgroundColor: '#fff', borderRadius: 14, marginHorizontal: 18, padding: 16, borderWidth: 1, borderColor: '#e2e2e2', shadowColor: '#111', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  periodKicker: { color: '#737373' },
  periodText: { color: '#171717', fontSize: 19, marginTop: 5 },
  periodNavigation: { flexDirection: 'row', gap: 8, marginTop: 14 },
  periodNavButton: { flex: 1, minHeight: 38, paddingHorizontal: 8, borderRadius: 8, borderWidth: 1, borderColor: '#dedede', backgroundColor: '#f0f0f0', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  periodNavButtonDisabled: { backgroundColor: '#f8f8f8', borderColor: '#e7e7e7', opacity: 0.78 },
  periodNavText: { color: '#252525', fontSize: 10, fontWeight: '800', letterSpacing: 0.25 },
  periodNavTextDisabled: { color: '#999' },
  periodHint: { color: '#777', fontSize: 11 },
  search: { backgroundColor: '#fff', borderColor: '#E5EAF0', borderRadius: 14, shadowColor: '#13243A', shadowOpacity: 0.035, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  actions: { marginTop: 9 },
  action: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#E6EBF1', borderRadius: 14, minHeight: 54 },
  listHeader: { marginTop: 24 },
  listTitle: { color: '#36475D', fontSize: 11, letterSpacing: 0.9 },
});

const dateMenuStyles = StyleSheet.create({
  headingBlock: { flex: 1, paddingRight: 8 },
  todayText: { color: '#777', fontSize: 12, lineHeight: 18, marginTop: 4 },
  toolsWrap: { marginTop: 10 },
  toolsToggle: { minHeight: 62, marginHorizontal: 18, paddingHorizontal: 13, paddingVertical: 8, borderRadius: 17, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E3E9F0', flexDirection: 'row', alignItems: 'center', gap: 11, shadowColor: '#13243A', shadowOpacity: 0.045, shadowRadius: 9, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  toolsTogglePressed: { backgroundColor: '#F7F9FC' },
  toolsToggleIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: '#EEF3F8', alignItems: 'center', justifyContent: 'center' },
  toolsToggleCopy: { flex: 1, minWidth: 0 },
  toolsToggleTitle: { color: '#24364B', fontSize: 14, fontWeight: '800' },
  toolsToggleHint: { color: '#8390A0', fontSize: 10, marginTop: 3 },
  toolsToggleEnd: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  toolsToggleAction: { color: '#64758A', fontSize: 10, fontWeight: '700' },
  toolsPanel: { alignSelf: 'stretch', marginHorizontal: 18, marginTop: 9, paddingHorizontal: 13, paddingVertical: 4, borderRadius: 17, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E3E9F0', shadowColor: '#13243A', shadowOpacity: 0.035, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  toolRow: { width: '100%', minHeight: 66, flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 11 },
  toolRowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E8EDF3' },
  toolRowPressed: { opacity: 0.68 },
  toolRowDisabled: { opacity: 0.45 },
  toolIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  toolCopy: { flex: 1, minWidth: 0 },
  toolTitle: { color: '#26384D', fontSize: 12, lineHeight: 16, fontWeight: '700' },
  toolDetail: { color: '#8793A1', fontSize: 10, marginTop: 3 },
});

const faceIdStyles = StyleSheet.create({
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  topButton: { height: 40, paddingHorizontal: 10, borderRadius: 14, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 5 },
  topText: { color: '#24364B', fontSize: 10, fontWeight: '800' },
});

const shiftSummaryStyles = StyleSheet.create({
  section: { marginTop: 22 },
  headingRow: { marginHorizontal: 20, marginBottom: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heading: { color: '#52647A', fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  dateLabel: { color: '#687A90', fontSize: 11, fontWeight: '700' },
  dateStrip: { paddingHorizontal: 18, paddingBottom: 13, gap: 7 },
  dateButton: { width: 44, height: 50, borderRadius: 13, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E5EAF0', alignItems: 'center', justifyContent: 'center' },
  dateButtonSelected: { backgroundColor: '#243A57', borderColor: '#243A57' },
  dateDay: { color: '#293B52', fontSize: 14, fontWeight: '800' },
  dateMonth: { color: '#8491A1', fontSize: 9, marginTop: 1 },
  dateTextSelected: { color: '#fff' },
  cards: { paddingHorizontal: 16, gap: 11 },
  card: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#E6EBF1', borderLeftWidth: 4, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 13, shadowColor: '#172A42', shadowOpacity: 0.045, shadowRadius: 9, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  cardHeader: { flexDirection: 'row', alignItems: 'center' },
  cardHeaderPressed: { opacity: 0.78, transform: [{ scale: 0.995 }] },
  marker: { width: 10, height: 34, borderRadius: 5, marginRight: 10 },
  cardTitleWrap: { flex: 1 },
  cardTitle: { color: '#171717', fontSize: 14, fontWeight: '800' },
  cardTime: { color: '#888', fontSize: 10, marginTop: 2 },
  count: { overflow: 'hidden', borderRadius: 12, backgroundColor: '#EEF2F7', color: '#34465D', textAlign: 'center', fontSize: 11, fontWeight: '700', paddingHorizontal: 9, paddingVertical: 6 },
  collapseIcon: { marginLeft: 7 },
  peopleList: { marginTop: 7, marginLeft: 20 },
  employeeRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  employeeRowLast: { borderBottomWidth: 0 },
  employeeText: { flex: 1, paddingRight: 10 },
  employeeName: { color: '#24364B', fontSize: 13, fontWeight: '700' },
  employeeDepartment: { color: '#8290A0', fontSize: 10, marginTop: 3 },
  noPeople: { color: '#999', fontSize: 11, fontStyle: 'italic', marginTop: 12, marginLeft: 20, marginBottom: 2 },
});

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#fff' }, transitionScreen: { flex: 1, backgroundColor: '#fff' }, center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', padding: 28 }, dashboard: { paddingBottom: 28 }, loadingText: { color: '#777', fontSize: 13, marginTop: 12 }, loginWrap: { flex: 1, justifyContent: 'center', paddingHorizontal: 28 }, brand: { marginBottom: 42 }, logoImage: { width: 58, height: 58, borderRadius: 18, marginBottom: 22 }, kicker: { color: '#777', fontSize: 10, fontWeight: '800', letterSpacing: 1.5 }, title: { fontSize: 32, lineHeight: 40, fontWeight: '800', color: '#111', marginTop: 5 }, sub: { color: '#777', fontSize: 14, marginTop: 8 }, label: { color: '#555', fontWeight: '700', fontSize: 10, letterSpacing: 1, marginBottom: 8, marginTop: 14 }, input: { backgroundColor: '#f6f6f6', borderRadius: 13, height: 52, paddingHorizontal: 15, fontSize: 15, color: '#111', borderWidth: 1, borderColor: '#ededed' }, primary: { backgroundColor: '#111', borderRadius: 13, minHeight: 52, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 9, marginTop: 24 }, primaryText: { color: '#fff', fontSize: 15, fontWeight: '700' }, faceIdButton: { minHeight: 50, marginTop: 10, borderRadius: 13, borderWidth: 1, borderColor: '#DDE5EE', backgroundColor: '#F7F9FC', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }, faceIdText: { color: '#24364B', fontSize: 14, fontWeight: '700' }, disabled: { opacity: 0.55 }, loginFoot: { textAlign: 'center', color: '#888', fontSize: 12, lineHeight: 18, marginTop: 22 }, top: { paddingHorizontal: 22, paddingTop: 12, paddingBottom: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, iconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#f4f4f4', alignItems: 'center', justifyContent: 'center' }, periodCard: { backgroundColor: '#111', marginHorizontal: 20, borderRadius: 20, padding: 19, shadowColor: '#111', shadowOpacity: 0.14, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 5 }, periodHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, cardKicker: { color: '#aaa', fontSize: 10, letterSpacing: 1.2, fontWeight: '800' }, periodText: { color: '#fff', fontSize: 22, fontWeight: '800', marginTop: 6 }, periodHint: { color: '#aaa', fontSize: 12, marginTop: 9 }, periodArrow: { width: 38, height: 38, borderRadius: 13, backgroundColor: '#303030', alignItems: 'center', justifyContent: 'center' }, actions: { flexDirection: 'row', marginHorizontal: 14, marginTop: 13, gap: 7 }, action: { flex: 1, minHeight: 48, flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 4, backgroundColor: '#f5f5f5', borderRadius: 12 }, actionText: { color: '#222', fontSize: 10, fontWeight: '700' }, search: { height: 48, flexDirection: 'row', alignItems: 'center', gap: 9, marginHorizontal: 20, marginTop: 16, paddingHorizontal: 13, backgroundColor: '#f6f6f6', borderRadius: 13, borderWidth: 1, borderColor: '#eee' }, searchInput: { flex: 1, height: 48, fontSize: 13, color: '#111' }, listHeader: { marginHorizontal: 22, marginTop: 21, marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, listTitle: { color: '#555', fontSize: 10, letterSpacing: 1, fontWeight: '800' }, muted: { color: '#888', fontSize: 11 }, list: { paddingHorizontal: 20, paddingBottom: 26 }, person: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderColor: '#f0f0f0', gap: 11 }, avatar: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#efefef', alignItems: 'center', justifyContent: 'center' }, avatarSmall: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#efefef', alignItems: 'center', justifyContent: 'center', marginRight: 11 }, avatarText: { color: '#222', fontWeight: '800', fontSize: 16 }, personMain: { flex: 1 }, personName: { color: '#171717', fontWeight: '700', fontSize: 14 }, personMeta: { color: '#888', fontSize: 11, marginTop: 3 }, chips: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 }, chip: { overflow: 'hidden', borderRadius: 5, paddingHorizontal: 5, paddingVertical: 3, fontSize: 9, color: '#444', fontWeight: '700' }, more: { fontSize: 9, color: '#888' }, empty: { textAlign: 'center', color: '#888', marginTop: 45 }, modalTop: { height: 54, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: '#eee' }, cancel: { color: '#777', fontSize: 14 }, done: { color: '#111', fontSize: 14, fontWeight: '800' }, modalTitle: { color: '#111', fontSize: 16, fontWeight: '800' }, employeeBanner: { paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderColor: '#eee', flexDirection: 'row', alignItems: 'center' }, dayGrid: { paddingHorizontal: 18, paddingBottom: 30 }, dayRow: { flexDirection: 'row', paddingVertical: 10, borderBottomWidth: 1, borderColor: '#f0f0f0', gap: 10 }, dayLabel: { width: 50, alignItems: 'center', justifyContent: 'center' }, dayNumber: { fontSize: 18, fontWeight: '800', color: '#111' }, dayMonth: { fontSize: 9, color: '#888', marginTop: 2 }, codeWrap: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 5, alignItems: 'center' }, codeBtn: { borderRadius: 6, minWidth: 47, alignItems: 'center', paddingHorizontal: 6, paddingVertical: 7, borderWidth: 1, borderColor: 'transparent' }, codeSelected: { borderColor: '#111' }, codeText: { fontSize: 9, color: '#555', fontWeight: '600' }, codeTextSelected: { color: '#111', fontWeight: '900' }, saveButton: { marginHorizontal: 20, marginTop: 0, marginBottom: 10 }, previewBody: { padding: 20, paddingBottom: 35 }, reviewIcon: { width: 54, height: 54, borderRadius: 17, alignItems: 'center', justifyContent: 'center' }, reviewIconError: { backgroundColor: '#fff0f0' }, reviewIconOk: { backgroundColor: '#edf9f1' }, reviewTitle: { fontWeight: '800', fontSize: 21, color: '#111', marginTop: 15 }, reviewSub: { fontSize: 13, color: '#777', marginTop: 5, marginBottom: 15 }, errorLine: { color: '#a12c2c', fontSize: 12, lineHeight: 19, marginBottom: 5 }, warningLine: { color: '#815408', backgroundColor: '#fff7e8', padding: 10, borderRadius: 9, fontSize: 12, lineHeight: 18, marginBottom: 10 }, previewPerson: { paddingVertical: 9, borderBottomWidth: 1, borderColor: '#eee' }, pdfAuditNote: { color: '#53657A', backgroundColor: '#EEF4FA', padding: 11, borderRadius: 10, fontSize: 12, lineHeight: 18, marginTop: 12, marginBottom: 12 }, pdfGrid: { borderWidth: 1, borderColor: '#DDE5EE', borderRadius: 8, overflow: 'hidden', backgroundColor: '#fff' }, pdfGridHeader: { flexDirection: 'row', backgroundColor: '#EEF2F7', borderBottomWidth: 1, borderColor: '#DDE5EE' }, pdfGridRow: { flexDirection: 'row', borderBottomWidth: 1, borderColor: '#EEF2F7' }, pdfGridCell: { width: 42, minHeight: 42, paddingHorizontal: 5, paddingVertical: 6, textAlign: 'center', color: '#53657A', fontSize: 10, borderRightWidth: 1, borderColor: '#EEF2F7' }, pdfGridName: { width: 142, textAlign: 'left', justifyContent: 'center' }, pdfGridPerson: { color: '#1B2D45', fontSize: 10, fontWeight: '800' }, pdfGridMeta: { color: '#7B8998', fontSize: 9, marginTop: 2 }, pdfGridShift: { color: '#9AA6B3' }, pdfGridShiftFilled: { color: '#1B2D45', fontWeight: '800', backgroundColor: '#F4F7FA' }, secondaryAction: { minHeight: 48, marginTop: 14, borderRadius: 13, borderWidth: 1, borderColor: '#DDE5EE', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }, secondaryActionText: { color: '#24364B', fontSize: 14, fontWeight: '700' }, busyOverlay: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,.35)', alignItems: 'center', justifyContent: 'center' }, busyText: { color: 'white', marginTop: 9, fontWeight: '700' },
});

type ErrorBoundaryState = { error: Error | null };
class AppErrorBoundary extends Component<PropsWithChildren, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };
  static getDerivedStateFromError(error: Error): ErrorBoundaryState { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return <SafeAreaView style={s.center}><Text style={s.title}>Ứng dụng gặp lỗi</Text><Text style={s.sub}>Dữ liệu hiển thị không hợp lệ. Bạn có thể thử tải lại.</Text><Pressable style={s.primary} onPress={() => this.setState({ error: null })}><Text style={s.primaryText}>Thử lại</Text></Pressable></SafeAreaView>;
  }
}

export default function App() { return <AppErrorBoundary><SafeAreaProvider><AppContent /></SafeAreaProvider></AppErrorBoundary>; }
