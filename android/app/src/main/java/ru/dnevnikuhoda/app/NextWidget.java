package ru.dnevnikuhoda.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import java.security.SecureRandom;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * «Next intake» on the home screen. The diary leaves the intakes of the next days in the private memory of the app;
 * the widget only chooses the one whose time it is, so it stays right while the diary is closed.
 */
public class NextWidget extends AppWidgetProvider {

    private static final String REFRESH = "ru.dnevnikuhoda.app.WIDGET_REFRESH";
    /** As in the diary: half an hour before the time the intake may already be marked. */
    private static final long EARLY = 30 * 60_000L;
    private static final long LATE = 60 * 60_000L;
    private static final Locale RU = new Locale("ru");

    private static SharedPreferences store(Context c) {
        return c.getSharedPreferences("widget", Context.MODE_PRIVATE);
    }

    static void save(Context c, String data) {
        if (data.equals(store(c).getString("data", null))) return;
        store(c).edit().putString("data", data).commit();
        draw(c);
    }

    static int count(Context c) {
        return ids(c).length;
    }

    private static int[] ids(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        return m == null ? new int[0] : m.getAppWidgetIds(new ComponentName(c, NextWidget.class));
    }

    /** Only this app and its widget know the key, so another app cannot mark an intake. */
    private static String key(Context c) {
        String k = store(c).getString("key", null);
        if (k != null) return k;
        byte[] b = new byte[16];
        new SecureRandom().nextBytes(b);
        StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(String.format(Locale.ROOT, "%02x", x));
        store(c).edit().putString("key", s.toString()).commit();
        return s.toString();
    }

    private static String idOf(JSONObject x) {
        return String.valueOf((x.optLong("at") + x.optString("profile")).hashCode() & 0x7fffffff);
    }

    private static JSONObject data(Context c) {
        try {
            return new JSONObject(store(c).getString("data", "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    /** The intake behind a tap, or null. */
    static JSONObject tapped(Context c, String key, String id) {
        if (!key(c).equals(key)) return null;
        JSONArray items = data(c).optJSONArray("items");
        for (int i = 0; items != null && i < items.length(); i++) {
            JSONObject x = items.optJSONObject(i);
            if (x != null && idOf(x).equals(id)) return x;
        }
        return null;
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        draw(c);
    }

    @Override
    public void onReceive(Context c, Intent i) {
        super.onReceive(c, i);
        String a = i.getAction();
        if (REFRESH.equals(a) || Intent.ACTION_TIMEZONE_CHANGED.equals(a) || Intent.ACTION_TIME_CHANGED.equals(a) || Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) draw(c);
    }

    @Override
    public void onDisabled(Context c) {
        c.getSystemService(AlarmManager.class).cancel(refresh(c));
    }

    private static PendingIntent refresh(Context c) {
        return PendingIntent.getBroadcast(c, 1, new Intent(c, NextWidget.class).setAction(REFRESH), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent open(Context c, String url, int code) {
        Intent i = new Intent(Intent.ACTION_VIEW, url == null ? null : Uri.parse(url), c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (url == null) i.setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        return PendingIntent.getActivity(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static long midnight(long now, int days) {
        Calendar d = Calendar.getInstance();
        d.setTimeInMillis(now);
        d.set(Calendar.HOUR_OF_DAY, 0);
        d.set(Calendar.MINUTE, 0);
        d.set(Calendar.SECOND, 0);
        d.set(Calendar.MILLISECOND, 0);
        d.add(Calendar.DATE, days);
        return d.getTimeInMillis();
    }

    private static String when(long at, long now) {
        String time = new SimpleDateFormat("HH:mm", RU).format(new Date(at));
        if (at <= now - LATE) return "Не отмечено, " + time;
        if (at <= now) return "Пора, " + time;
        if (at < midnight(now, 1)) return "Сегодня в " + time;
        if (at < midnight(now, 2)) return "Завтра в " + time;
        return new SimpleDateFormat("d MMMM", RU).format(new Date(at)) + " в " + time;
    }

    static void draw(Context c) {
        int[] ids = ids(c);
        if (ids.length == 0) return;
        long now = System.currentTimeMillis(), today = midnight(now, 0), next = midnight(now, 1);
        JSONObject data = data(c), show = null;
        JSONArray items = data.optJSONArray("items");
        boolean due = false;
        for (int i = 0; items != null && i < items.length(); i++) {
            JSONObject x = items.optJSONObject(i);
            if (x == null) continue;
            long at = x.optLong("at");
            // What was not marked yesterday waits in the history of the diary.
            if (at < today) continue;
            for (long t : new long[] { at - EARLY, at, at + LATE }) if (t > now) next = Math.min(next, t);
            if (at <= now + EARLY) {
                // The latest time that has come; of two people at the same time, the first one.
                if (show == null || at > show.optLong("at")) show = x;
                due = true;
            } else if (show == null) show = x;
        }
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_next);
        if (show == null) {
            boolean old = items != null && items.length() > 0;
            v.setTextViewText(R.id.widget_when, c.getString(R.string.app_name));
            v.setTextViewText(R.id.widget_title, old ? "Откройте дневник, чтобы обновить" : data.optString("empty", "Откройте дневник"));
            v.setViewVisibility(R.id.widget_text, View.GONE);
            v.setViewVisibility(R.id.widget_done, View.GONE);
            v.setOnClickPendingIntent(R.id.widget_root, open(c, null, 10));
        } else {
            String tail = key(c) + "/" + idOf(show), title = show.optString("title");
            v.setTextViewText(R.id.widget_when, when(show.optLong("at"), now));
            v.setTextViewText(R.id.widget_title, title);
            v.setTextViewText(R.id.widget_text, show.optString("text"));
            v.setViewVisibility(R.id.widget_text, View.VISIBLE);
            v.setViewVisibility(R.id.widget_done, due ? View.VISIBLE : View.GONE);
            v.setContentDescription(R.id.widget_done, "Готово: " + title);
            v.setOnClickPendingIntent(R.id.widget_root, open(c, "dnevnik:widget/open/" + tail, 11));
            v.setOnClickPendingIntent(R.id.widget_done, open(c, "dnevnik:widget/done/" + tail, 12));
        }
        AppWidgetManager.getInstance(c).updateAppWidget(ids, v);
        // Does not wake the phone: nobody looks at the widget while it sleeps.
        c.getSystemService(AlarmManager.class).set(AlarmManager.RTC, next + 1000, refresh(c));
    }
}
