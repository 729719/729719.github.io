package com.lichca.employee;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.graphics.BitmapFactory;

public final class ShiftReminderReceiver extends BroadcastReceiver {
    public static final String CHANNEL_ID = "shift-reminders";
    public static final String EXTRA_CODE = "code";
    public static final String EXTRA_DATE = "date";
    public static final String EXTRA_NAMES = "names";
    public static final int NOTIFICATION_ID = 729719;

    @Override public void onReceive(Context context, Intent intent) {
        createChannel(context);
        String code = intent.getStringExtra(EXTRA_CODE);
        String date = intent.getStringExtra(EXTRA_DATE);
        String names = intent.getStringExtra(EXTRA_NAMES);
        String time = startTime(code);
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        Intent open = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pending = PendingIntent.getActivity(context, 1, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String[] nameLines = (names == null || names.trim().isEmpty()) ? new String[]{"Chưa có dữ liệu nhân viên"} : names.split("\\s*,\\s*");
        android.app.Notification.InboxStyle peopleStyle = new android.app.Notification.InboxStyle();
        peopleStyle.setBigContentTitle("Lịch ca · Ca " + time);
        int visibleNames = Math.min(nameLines.length, 7);
        for (int i = 0; i < visibleNames; i++) peopleStyle.addLine("• " + nameLines[i].trim());
        if (nameLines.length > visibleNames) peopleStyle.setSummaryText("+ " + (nameLines.length - visibleNames) + " nhân viên khác");
        android.app.Notification notification = new android.app.Notification.Builder(context, CHANNEL_ID)
                .setSmallIcon(com.lichca.employee.R.drawable.ic_notification)
                .setLargeIcon(BitmapFactory.decodeResource(context.getResources(), com.lichca.employee.R.drawable.ic_launcher))
                .setColor(shiftColor(code))
                .setCategory(android.app.Notification.CATEGORY_EVENT)
                .setContentTitle("Lịch ca · Ca " + time)
                .setContentText("Còn 1 giờ · " + nameLines.length + " nhân viên")
                .setSubText(date)
                .setStyle(peopleStyle)
                .setAutoCancel(true).setContentIntent(pending).build();
        if (Build.VERSION.SDK_INT < 33 || context.checkSelfPermission("android.permission.POST_NOTIFICATIONS") == android.content.pm.PackageManager.PERMISSION_GRANTED) manager.notify(NOTIFICATION_ID, notification);
    }
    static String startTime(String code) { if (code == null || code.length() < 4) return code == null ? "" : code; return code.substring(0,2)+":"+code.substring(2,4); }
    static int shiftColor(String code) {
        if (code != null && code.startsWith("06")) return android.graphics.Color.rgb(50, 145, 96);
        if (code != null && code.startsWith("14")) return android.graphics.Color.rgb(211, 135, 38);
        if (code != null && code.startsWith("22")) return android.graphics.Color.rgb(116, 88, 184);
        return android.graphics.Color.rgb(36, 54, 75);
    }
    static void createChannel(Context context) { if (Build.VERSION.SDK_INT >= 26) { NotificationChannel c = new NotificationChannel(CHANNEL_ID, "Nhắc lịch ca", NotificationManager.IMPORTANCE_HIGH); c.setDescription("Nhắc trước giờ vào ca 1 giờ"); ((NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE)).createNotificationChannel(c); } }
}
