package ru.dnevnikuhoda.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PhonePlugin.class);
        why(getIntent());
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        why(intent);
        super.onNewIntent(intent);
    }

    /** «Why does the diary read this?» in the phone settings opens the screen that explains it. */
    private static void why(Intent intent) {
        if (intent != null && "android.intent.action.VIEW_PERMISSION_USAGE".equals(intent.getAction())) intent.setAction(Intent.ACTION_VIEW).setData(Uri.parse("dnevnik:phone"));
    }
}
