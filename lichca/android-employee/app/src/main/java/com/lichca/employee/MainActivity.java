package com.lichca.employee;

import android.app.Activity;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.JavascriptInterface;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import org.json.JSONArray;

public final class MainActivity extends Activity {
    private static final String START_URL = "https://729719.github.io/lichca/";
    private static final String SITE_HOST = "729719.github.io";
    private static final String SITE_PATH = "/lichca";
    private static final int INK = Color.rgb(23, 23, 23);
    private static final int MUTED = Color.rgb(112, 112, 112);

    private FrameLayout root;
    private WebView webView;
    private ProgressBar progressBar;
    private View startupOverlay;
    private View offlinePanel;
    private long startupStartedAt;
    private boolean startupFinished;
    private static final int NOTIFICATION_PERMISSION = 17;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.WHITE);
        getWindow().setNavigationBarColor(Color.WHITE);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.WHITE);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.WHITE);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        configureWebView(webView);
        webView.addJavascriptInterface(new LichCaBridge(), "AndroidLichCa");
        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        progressBar.setProgressTintList(ColorStateList.valueOf(INK));
        progressBar.setProgressBackgroundTintList(ColorStateList.valueOf(Color.rgb(242, 242, 242)));
        progressBar.setVisibility(View.GONE);
        root.addView(progressBar, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, dp(2), Gravity.TOP));

        startupOverlay = createStartupOverlay();
        root.addView(startupOverlay, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));

        setContentView(root);
        root.postDelayed(this::requestNotificationPermission, 900L);
        startupStartedAt = System.currentTimeMillis();

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isAppUrl(uri)) return false;
                openExternalUrl(uri);
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                if (offlinePanel != null) offlinePanel.setVisibility(View.GONE);
                progressBar.setProgress(0);
                if (startupFinished) progressBar.setVisibility(View.VISIBLE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                progressBar.setProgress(100);
                progressBar.setVisibility(View.GONE);
                CookieManager.getInstance().flush();
                if (offlinePanel != null) offlinePanel.setVisibility(View.GONE);
                dismissStartupOverlay();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showOfflinePanel();
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request,
                                            android.webkit.WebResourceResponse response) {
                if (request.isForMainFrame() && response.getStatusCode() >= 400) showOfflinePanel();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                progressBar.setProgress(newProgress);
                if (startupFinished) {
                    progressBar.setVisibility(newProgress >= 100 ? View.GONE : View.VISIBLE);
                }
            }
        });

        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            webView.loadUrl(START_URL);
        } else {
            // Restored WebView state is still the same live site; keep the splash until it is ready.
            startupStartedAt = System.currentTimeMillis();
        }
    }

    private View createStartupOverlay() {
        FrameLayout overlay = new FrameLayout(this);
        overlay.setBackgroundColor(Color.WHITE);

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setGravity(Gravity.CENTER);

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.ic_launcher);
        logo.setContentDescription("Lịch ca");
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        content.addView(logo, new LinearLayout.LayoutParams(dp(68), dp(68)));

        TextView title = new TextView(this);
        title.setText("Lịch ca");
        title.setTextColor(INK);
        title.setTextSize(22);
        title.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        title.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        titleParams.topMargin = dp(16);
        content.addView(title, titleParams);

        ProgressBar spinner = new ProgressBar(this);
        spinner.setIndeterminate(true);
        spinner.setIndeterminateTintList(ColorStateList.valueOf(Color.rgb(105, 105, 105)));
        LinearLayout.LayoutParams spinnerParams = new LinearLayout.LayoutParams(dp(22), dp(22));
        spinnerParams.topMargin = dp(22);
        content.addView(spinner, spinnerParams);

        overlay.addView(content, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER));
        return overlay;
    }

    private void dismissStartupOverlay() {
        if (startupFinished || startupOverlay == null) return;
        startupFinished = true;
        long elapsed = System.currentTimeMillis() - startupStartedAt;
        long delay = Math.max(0L, 220L - elapsed);
        startupOverlay.postDelayed(() -> {
            if (startupOverlay == null) return;
            startupOverlay.animate()
                    .alpha(0f)
                    .setDuration(220)
                    .withEndAction(() -> {
                        if (startupOverlay != null) {
                            root.removeView(startupOverlay);
                            startupOverlay = null;
                        }
                    })
                    .start();
        }, delay);
    }

    private void configureWebView(WebView view) {
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setTextZoom(100);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.setSafeBrowsingEnabled(true);
        }

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            // The site sends credentialed API requests to its separate Cloudflare Worker origin.
            cookies.setAcceptThirdPartyCookies(view, true);
        }
    }

    private void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, NOTIFICATION_PERMISSION);
        ShiftReminderReceiver.createChannel(this);
    }

    private final class LichCaBridge {
        @JavascriptInterface public void requestNotifications() { runOnUiThread(MainActivity.this::requestNotificationPermission); }
        @JavascriptInterface public void setReminderEnabled(boolean enabled) { getPreferences(MODE_PRIVATE).edit().putBoolean("reminders", enabled).apply(); }
        @JavascriptInterface public void setRosterSchedule(String periodStart, String rawRoster) {
            if (!getPreferences(MODE_PRIVATE).getBoolean("reminders", true)) return;
            try {
                JSONArray roster = new JSONArray(rawRoster);
                AlarmManager alarms = (AlarmManager) getSystemService(ALARM_SERVICE);
                String[] parts = periodStart.split("-");
                int dayCount = roster.length() == 0 ? 0 : roster.getJSONObject(0).optJSONArray("shifts").length();
                for (int day = 0; day < dayCount; day++) {
                    java.util.Map<String, StringBuilder> groups = new java.util.LinkedHashMap<>();
                    for (int p = 0; p < roster.length(); p++) {
                        org.json.JSONObject person = roster.getJSONObject(p);
                        String code = person.optJSONArray("shifts").optString(day, "");
                        if (!code.matches("\\d{4}_\\d+")) continue;
                        groups.computeIfAbsent(code, ignored -> new StringBuilder()).append(groups.get(code).length() == 0 ? "" : ", ").append(person.optString("name", person.optString("eid", "Nhân viên")));
                    }
                    for (String code : groups.keySet()) {
                        java.util.Calendar when = java.util.Calendar.getInstance();
                        when.set(Integer.parseInt(parts[0]), Integer.parseInt(parts[1]) - 1, Integer.parseInt(parts[2]), Integer.parseInt(code.substring(0, 2)), Integer.parseInt(code.substring(2, 4)), 0);
                        when.add(java.util.Calendar.DATE, day); when.add(java.util.Calendar.HOUR_OF_DAY, -1);
                        if (when.getTimeInMillis() <= System.currentTimeMillis()) continue;
                        String date = String.format(java.util.Locale.US, "%04d-%02d-%02d", when.get(java.util.Calendar.YEAR), when.get(java.util.Calendar.MONTH) + 1, when.get(java.util.Calendar.DAY_OF_MONTH));
                        Intent intent = new Intent(MainActivity.this, ShiftReminderReceiver.class).putExtra(ShiftReminderReceiver.EXTRA_CODE, code).putExtra(ShiftReminderReceiver.EXTRA_DATE, date).putExtra(ShiftReminderReceiver.EXTRA_NAMES, groups.get(code).toString());
                        int requestCode = 5000 + day * 100 + Math.abs(code.hashCode() % 90);
                        PendingIntent pending = PendingIntent.getBroadcast(MainActivity.this, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                        boolean canUseExact = Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms();
                        if (canUseExact && Build.VERSION.SDK_INT >= 23) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when.getTimeInMillis(), pending);
                        else if (Build.VERSION.SDK_INT >= 23) alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when.getTimeInMillis(), pending);
                        else alarms.set(AlarmManager.RTC_WAKEUP, when.getTimeInMillis(), pending);
                    }
                }
            } catch (Exception ignored) { }
        }
    }

    private boolean isAppUrl(Uri uri) {
        String scheme = uri.getScheme();
        String path = uri.getPath() == null ? "" : uri.getPath();
        return "https".equalsIgnoreCase(scheme)
                && SITE_HOST.equalsIgnoreCase(uri.getHost())
                && (SITE_PATH.equals(path) || path.startsWith(SITE_PATH + "/"));
    }

    private void openExternalUrl(Uri uri) {
        String scheme = uri.getScheme();
        if (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme)) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException ignored) {
            // No compatible browser is installed; keep the app open.
        }
    }

    private void showOfflinePanel() {
        dismissStartupOverlay();
        runOnUiThread(() -> {
            progressBar.setVisibility(View.GONE);
            if (offlinePanel == null) offlinePanel = createOfflinePanel();
            if (offlinePanel.getParent() == null) {
                root.addView(offlinePanel, new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT));
            }
            offlinePanel.setVisibility(View.VISIBLE);
        });
    }

    private View createOfflinePanel() {
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setGravity(Gravity.CENTER);
        panel.setPadding(dp(30), dp(24), dp(30), dp(24));
        panel.setBackgroundColor(Color.WHITE);

        FrameLayout iconCircle = new FrameLayout(this);
        GradientDrawable circleBackground = new GradientDrawable();
        circleBackground.setShape(GradientDrawable.OVAL);
        circleBackground.setColor(Color.rgb(245, 245, 245));
        iconCircle.setBackground(circleBackground);
        ImageView offlineIcon = new ImageView(this);
        offlineIcon.setImageResource(R.drawable.ic_connection_error);
        offlineIcon.setContentDescription("Không có kết nối Internet");
        iconCircle.addView(offlineIcon, new FrameLayout.LayoutParams(dp(28), dp(28), Gravity.CENTER));
        panel.addView(iconCircle, new LinearLayout.LayoutParams(dp(64), dp(64)));

        TextView title = new TextView(this);
        title.setText("Không thể tải lịch");
        title.setTextColor(INK);
        title.setTextSize(20);
        title.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        title.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        titleParams.topMargin = dp(22);
        panel.addView(title, titleParams);

        TextView message = new TextView(this);
        message.setText("Kiểm tra kết nối Internet rồi thử lại.");
        message.setTextColor(MUTED);
        message.setTextSize(14);
        message.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams messageParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        messageParams.topMargin = dp(8);
        panel.addView(message, messageParams);

        Button retry = new Button(this);
        retry.setText("Thử lại");
        retry.setAllCaps(false);
        retry.setTextSize(15);
        retry.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        retry.setTextColor(Color.WHITE);
        retry.setMinHeight(dp(48));
        retry.setPadding(dp(24), 0, dp(24), 0);
        GradientDrawable buttonBackground = new GradientDrawable();
        buttonBackground.setColor(INK);
        buttonBackground.setCornerRadius(dp(13));
        retry.setBackground(buttonBackground);
        retry.setOnClickListener(v -> {
            offlinePanel.setVisibility(View.GONE);
            webView.reload();
        });
        LinearLayout.LayoutParams buttonParams = new LinearLayout.LayoutParams(dp(156), dp(48));
        buttonParams.topMargin = dp(24);
        panel.addView(retry, buttonParams);
        return panel;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        if (webView != null) webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            root.removeView(webView);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
