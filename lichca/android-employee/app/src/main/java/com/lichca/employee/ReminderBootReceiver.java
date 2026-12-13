package com.lichca.employee;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public final class ReminderBootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction()) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction()) || Intent.ACTION_TIMEZONE_CHANGED.equals(intent.getAction())) {
            android.content.SharedPreferences prefs = context.getSharedPreferences("reminder_schedule", Context.MODE_PRIVATE);
            if (!prefs.getBoolean("enabled", true)) return;
            String periodStart = prefs.getString("periodStart", "");
            String roster = prefs.getString("roster", "");
            if (!periodStart.isEmpty() && !roster.isEmpty()) ReminderScheduler.schedule(context, periodStart, roster);
        }
    }
}
