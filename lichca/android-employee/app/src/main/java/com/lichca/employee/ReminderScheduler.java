package com.lichca.employee;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import org.json.JSONArray;

public final class ReminderScheduler {
    private ReminderScheduler() {}

    public static void schedule(Context context, String periodStart, String rawRoster) {
        try {
            JSONArray roster = new JSONArray(rawRoster);
            if (roster.length() == 0) return;
            AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            String[] parts = periodStart.split("-");
            int dayCount = roster.getJSONObject(0).optJSONArray("shifts").length();
            for (int day = 0; day < dayCount; day++) {
                java.util.Map<String, StringBuilder> groups = new java.util.LinkedHashMap<>();
                for (int p = 0; p < roster.length(); p++) {
                    org.json.JSONObject person = roster.getJSONObject(p);
                    String code = person.optJSONArray("shifts").optString(day, "");
                    if (!code.matches("\\d{4}_\\d+")) continue;
                    groups.computeIfAbsent(code, ignored -> new StringBuilder())
                            .append(groups.get(code).length() == 0 ? "" : ", ")
                            .append(person.optString("name", person.optString("eid", "Nhân viên")));
                }
                for (String code : groups.keySet()) {
                    java.util.Calendar when = java.util.Calendar.getInstance();
                    when.set(Integer.parseInt(parts[0]), Integer.parseInt(parts[1]) - 1, Integer.parseInt(parts[2]), Integer.parseInt(code.substring(0, 2)), Integer.parseInt(code.substring(2, 4)), 0);
                    when.add(java.util.Calendar.DATE, day);
                    when.add(java.util.Calendar.HOUR_OF_DAY, -1);
                    if (when.getTimeInMillis() <= System.currentTimeMillis()) continue;
                    String date = String.format(java.util.Locale.US, "%04d-%02d-%02d", when.get(java.util.Calendar.YEAR), when.get(java.util.Calendar.MONTH) + 1, when.get(java.util.Calendar.DAY_OF_MONTH));
                    Intent intent = new Intent(context, ShiftReminderReceiver.class)
                            .putExtra(ShiftReminderReceiver.EXTRA_CODE, code)
                            .putExtra(ShiftReminderReceiver.EXTRA_DATE, date)
                            .putExtra(ShiftReminderReceiver.EXTRA_NAMES, groups.get(code).toString());
                    int requestCode = 5000 + day * 100 + Math.abs(code.hashCode() % 90);
                    PendingIntent pending = PendingIntent.getBroadcast(context, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                    boolean canUseExact = Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms();
                    if (canUseExact && Build.VERSION.SDK_INT >= 23) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when.getTimeInMillis(), pending);
                    else if (Build.VERSION.SDK_INT >= 23) alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when.getTimeInMillis(), pending);
                    else alarms.set(AlarmManager.RTC_WAKEUP, when.getTimeInMillis(), pending);
                }
            }
        } catch (Exception error) {
            android.util.Log.e("LichCaReminder", "Không thể lập lịch nhắc ca", error);
        }
    }
}
