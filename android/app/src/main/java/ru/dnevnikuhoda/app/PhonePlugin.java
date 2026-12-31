package ru.dnevnikuhoda.app;

import android.app.Activity;
import android.app.NotificationManager;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.os.ext.SdkExtensions;
import android.provider.Settings;
import android.util.Base64;
import android.view.WindowManager;
import androidx.activity.result.ActivityResult;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.LinkedHashSet;
import java.util.Set;
import org.json.JSONObject;

/** The system "save as" window and the phone settings of this app. */
@CapacitorPlugin(name = "Phone", permissions = {
    @Permission(alias = "steps", strings = { "android.permission.health.READ_STEPS" }),
    @Permission(alias = "sleep", strings = { "android.permission.health.READ_SLEEP" }),
    @Permission(alias = "pulse", strings = { "android.permission.health.READ_HEART_RATE" })
})
public class PhonePlugin extends Plugin {

    private File draft() {
        return new File(getContext().getCacheDir(), "export.tmp");
    }

    /**
     * Collects the file piece by piece before the system window opens. Android keeps the arguments of a
     * waiting call in the saved state of the screen and closes the app when they are larger than about 1 MB.
     */
    @PluginMethod
    public void appendFile(PluginCall call) {
        try (OutputStream out = new FileOutputStream(draft(), !call.getBoolean("first", false))) {
            out.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
            call.resolve();
        } catch (Exception e) {
            call.reject("Не удалось подготовить файл. Освободите место в телефоне.");
        }
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(call.getString("type", "application/octet-stream"));
        intent.putExtra(Intent.EXTRA_TITLE, call.getString("name", "file"));
        startActivityForResult(call, intent, "saved");
    }

    @ActivityCallback
    private void saved(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getResultCode() == Activity.RESULT_OK && result.getData() != null ? result.getData().getData() : null;
        if (uri == null) {
            draft().delete();
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        // Writing to a cloud folder may take a while.
        new Thread(() -> {
            try (InputStream in = new FileInputStream(draft()); OutputStream out = getContext().getContentResolver().openOutputStream(uri, "w")) {
                if (out == null) throw new IllegalStateException();
                byte[] part = new byte[65536];
                for (int n; (n = in.read(part)) > 0;) out.write(part, 0, n);
                call.resolve(new JSObject().put("saved", true));
            } catch (Exception e) {
                call.reject("Не удалось сохранить файл. Выберите другую папку.");
            } finally {
                draft().delete();
            }
        }).start();
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        String pkg = getContext().getPackageName();
        Intent intent;
        if ("notifications".equals(call.getString("screen")) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg);
        } else {
            intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", pkg, null));
        }
        getActivity().startActivity(intent);
        call.resolve();
    }

    /** With the lock on, the list of open apps must not show the records. */
    @PluginMethod
    public void setPrivate(PluginCall call) {
        boolean on = call.getBoolean("on", false);
        getActivity().runOnUiThread(() -> {
            // Newer phones can hide only the preview, so the person still may take a screenshot.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) getActivity().setRecentsScreenshotEnabled(!on);
            else if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            call.resolve();
        });
    }

    /** Before Android 11 the phone's own code cannot be combined with a strong fingerprint, so the weak class is used. */
    private static final int UNLOCK = BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL;

    @PluginMethod
    public void canBiometrics(PluginCall call) {
        call.resolve(new JSObject().put("ok", BiometricManager.from(getContext()).canAuthenticate(UNLOCK) == BiometricManager.BIOMETRIC_SUCCESS));
    }

    @PluginMethod
    public void biometrics(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            BiometricPrompt prompt = new BiometricPrompt(getActivity(), ContextCompat.getMainExecutor(getContext()), new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    call.resolve(new JSObject().put("ok", true));
                }

                @Override
                public void onAuthenticationError(int code, CharSequence text) {
                    call.resolve(new JSObject().put("ok", false));
                }
            });
            prompt.authenticate(new BiometricPrompt.PromptInfo.Builder().setTitle("Дневник ухода").setSubtitle("Подтвердите, что это вы").setAllowedAuthenticators(UNLOCK).build());
        });
    }

    /** Battery saving for this app and the "do not disturb" mode: both can hold a reminder back. */
    @PluginMethod
    public void obstacles(PluginCall call) {
        PowerManager power = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        NotificationManager notes = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        int filter = notes.getCurrentInterruptionFilter();
        call.resolve(new JSObject()
            .put("battery", !power.isIgnoringBatteryOptimizations(getContext().getPackageName()))
            .put("quiet", filter != NotificationManager.INTERRUPTION_FILTER_ALL && filter != NotificationManager.INTERRUPTION_FILTER_UNKNOWN));
    }

    /** The next intakes for the home screen. */
    @PluginMethod
    public void setWidget(PluginCall call) {
        NextWidget.save(getContext(), call.getString("data", "{}"));
        call.resolve();
    }

    private AppWidgetManager widgets() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ? AppWidgetManager.getInstance(getContext()) : null;
    }

    @PluginMethod
    public void widgetState(PluginCall call) {
        AppWidgetManager m = widgets();
        call.resolve(new JSObject().put("count", NextWidget.count(getContext())).put("canPin", Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && m != null && m.isRequestPinAppWidgetSupported()));
    }

    @PluginMethod
    public void pinWidget(PluginCall call) {
        AppWidgetManager m = widgets();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && m != null && m.requestPinAppWidget(new ComponentName(getContext(), NextWidget.class), null, null)) call.resolve();
        else call.reject("Телефон не дал добавить виджет отсюда. Добавьте его с главного экрана.");
    }

    @PluginMethod
    public void widgetTap(PluginCall call) {
        JSONObject x = NextWidget.tapped(getContext(), call.getString("key", ""), call.getString("id", ""));
        if (x == null) {
            call.reject("Виджет устарел.");
            return;
        }
        JSObject r = new JSObject();
        r.put("profile", x.optString("profile"));
        r.put("tasks", x.optJSONArray("tasks"));
        call.resolve(r);
    }

    private static final String[] HEALTH = { "steps", "sleep", "pulse" };

    private Set<String> granted() {
        Set<String> out = new LinkedHashSet<>();
        if (Build.VERSION.SDK_INT < 34) return out;
        String[] names = { "READ_STEPS", "READ_SLEEP", "READ_HEART_RATE" };
        for (int i = 0; i < names.length; i++) if (ContextCompat.checkSelfPermission(getContext(), "android.permission.health." + names[i]) == PackageManager.PERMISSION_GRANTED) out.add(HEALTH[i]);
        return out;
    }

    @PluginMethod
    public void healthState(PluginCall call) {
        boolean supported = Build.VERSION.SDK_INT >= 34;
        // Since this update of the system the phone counts the steps by itself.
        boolean counts = supported && SdkExtensions.getExtensionVersion(34) >= 20;
        call.resolve(new JSObject().put("supported", supported).put("counts", counts).put("granted", new JSArray(granted())));
    }

    @PluginMethod
    public void healthAsk(PluginCall call) {
        if (Build.VERSION.SDK_INT < 34 || granted().size() == HEALTH.length) answered(call);
        else requestPermissionForAliases(HEALTH, call, "answered");
    }

    @PermissionCallback
    private void answered(PluginCall call) {
        call.resolve(new JSObject().put("granted", new JSArray(granted())));
    }

    @PluginMethod
    public void healthRead(PluginCall call) {
        if (Build.VERSION.SDK_INT < 34) {
            call.resolve(new JSObject());
            return;
        }
        new HealthReader(getContext()).read(Math.max(1, Math.min(30, call.getInt("days", 14))), granted(), (r) -> {
            if (r.error() != null) call.reject("Телефон не отдал данные. Попробуйте позже.", r.error());
            else call.resolve(r.data());
        });
    }

    @PluginMethod
    public void healthSettings(PluginCall call) {
        Intent mine = new Intent("android.health.connect.action.MANAGE_HEALTH_PERMISSIONS").putExtra(Intent.EXTRA_PACKAGE_NAME, getContext().getPackageName());
        for (Intent i : new Intent[] { mine, new Intent("android.health.connect.action.HEALTH_HOME_SETTINGS") }) {
            try {
                getActivity().startActivity(i);
                call.resolve();
                return;
            } catch (RuntimeException e) {
                // The next screen is tried.
            }
        }
        call.reject("Не удалось открыть Health Connect. Найдите его в настройках телефона.");
    }
}
