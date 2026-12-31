package ru.dnevnikuhoda.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.InsertRecordsResponse;
import android.health.connect.datatypes.DataOrigin;
import android.health.connect.datatypes.Device;
import android.health.connect.datatypes.HeartRateRecord;
import android.health.connect.datatypes.Metadata;
import android.health.connect.datatypes.SleepSessionRecord;
import android.health.connect.datatypes.StepsRecord;
import android.os.OutcomeReceiver;
import android.util.Log;
import androidx.annotation.RequiresApi;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;

/** Yesterday: 4321 steps in two parts, pulse 60 to 90, sleep from 23:00 to 06:30. */
@RequiresApi(34)
public class HealthSample extends BroadcastReceiver {

    @Override
    public void onReceive(Context c, Intent intent) {
        ZonedDateTime day = LocalDate.now().minusDays(1).atStartOfDay(ZoneId.systemDefault());
        Metadata m = new Metadata.Builder().setDevice(new Device.Builder().setType(Device.DEVICE_TYPE_WATCH).build()).setDataOrigin(new DataOrigin.Builder().setPackageName(c.getPackageName()).build()).build();
        PendingResult wait = goAsync();
        c.getSystemService(HealthConnectManager.class).insertRecords(List.of(
            new StepsRecord.Builder(m, day.plusHours(9).toInstant(), day.plusHours(10).toInstant(), 4000).build(),
            new StepsRecord.Builder(m, day.plusHours(12).toInstant(), day.plusHours(13).toInstant(), 321).build(),
            new HeartRateRecord.Builder(m, day.plusHours(9).toInstant(), day.plusHours(10).toInstant(), List.of(
                new HeartRateRecord.HeartRateSample(60, day.plusHours(9).toInstant()), new HeartRateRecord.HeartRateSample(90, day.plusHours(9).plusMinutes(30).toInstant()))).build(),
            new SleepSessionRecord.Builder(m, day.minusHours(1).toInstant(), day.plusHours(6).plusMinutes(30).toInstant()).build()
        ), Runnable::run, new OutcomeReceiver<InsertRecordsResponse, HealthConnectException>() {
            @Override
            public void onResult(InsertRecordsResponse r) {
                Log.i("HealthSample", "written " + r.getRecords().size());
                wait.finish();
            }

            @Override
            public void onError(HealthConnectException e) {
                Log.e("HealthSample", "failed", e);
                wait.finish();
            }
        });
    }
}
