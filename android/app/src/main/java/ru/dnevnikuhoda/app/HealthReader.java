package ru.dnevnikuhoda.app;

import android.content.Context;
import android.health.connect.AggregateRecordsGroupedByPeriodResponse;
import android.health.connect.AggregateRecordsRequest;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.LocalTimeRangeFilter;
import android.health.connect.ReadRecordsRequestUsingFilters;
import android.health.connect.ReadRecordsResponse;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.HeartRateRecord;
import android.health.connect.datatypes.SleepSessionRecord;
import android.health.connect.datatypes.StepsRecord;
import android.os.OutcomeReceiver;
import android.util.Log;
import androidx.annotation.RequiresApi;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.Period;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

/** Reads daily steps, daily pulse and nights of sleep from Health Connect, which is a part of Android since version 14. */
@RequiresApi(34)
class HealthReader {

    private final HealthConnectManager manager;
    private final Executor executor = Executors.newSingleThreadExecutor();
    private final JSObject out = new JSObject();
    private int left;
    private String error;
    private Consumer<HealthReader> done;

    HealthReader(Context c) {
        manager = c.getSystemService(HealthConnectManager.class);
    }

    JSObject data() {
        return out;
    }

    /** Set only when nothing at all could be read. */
    String error() {
        return out.length() == 0 ? error : null;
    }

    /** All answers come on one thread, so nothing here needs a lock. */
    void read(int days, Set<String> kinds, Consumer<HealthReader> whenDone) {
        executor.execute(() -> {
            done = whenDone;
            left = kinds.size();
            if (left == 0 || manager == null) {
                whenDone.accept(this);
                return;
            }
            LocalDateTime from = LocalDate.now().minusDays(days - 1L).atStartOfDay(), to = LocalDate.now().plusDays(1).atStartOfDay();
            LocalTimeRangeFilter range = new LocalTimeRangeFilter.Builder().setStartTime(from).setEndTime(to).build();
            if (kinds.contains("steps")) run(() -> steps(range));
            if (kinds.contains("pulse")) run(() -> pulse(range));
            if (kinds.contains("sleep")) run(() -> sleep(days));
        });
    }

    private void run(Runnable r) {
        try {
            r.run();
        } catch (RuntimeException e) {
            fail(e);
        }
    }

    private void fail(Exception e) {
        error = String.valueOf(e.getMessage());
        next();
    }

    private void next() {
        if (--left == 0) done.accept(this);
    }

    private interface Take<T> {
        void take(T v);
    }

    private <T> OutcomeReceiver<T, HealthConnectException> to(Take<T> f) {
        return toMore((T v) -> {
            f.take(v);
            next();
        });
    }

    /** The answer itself says when its kind is finished. */
    private <T> OutcomeReceiver<T, HealthConnectException> toMore(Take<T> f) {
        return new OutcomeReceiver<>() {
            @Override
            public void onResult(T v) {
                try {
                    f.take(v);
                } catch (RuntimeException e) {
                    fail(e);
                }
            }

            @Override
            public void onError(HealthConnectException e) {
                fail(e);
            }
        };
    }

    private void steps(LocalTimeRangeFilter range) {
        AggregateRecordsRequest<Long> q = new AggregateRecordsRequest.Builder<Long>(range).addAggregationType(StepsRecord.STEPS_COUNT_TOTAL).build();
        manager.aggregateGroupByPeriod(q, Period.ofDays(1), executor, toMore((List<AggregateRecordsGroupedByPeriodResponse<Long>> days) -> {
            JSArray list = new JSArray();
            for (AggregateRecordsGroupedByPeriodResponse<Long> d : days) {
                Long n = d.get(StepsRecord.STEPS_COUNT_TOTAL);
                if (n != null && n > 0) list.put(new JSObject().put("date", d.getStartTime().toLocalDate().toString()).put("value", n.longValue()));
            }
            // Android totals only the sources from the list of priorities in its settings. Without one there is no total, so the entries are read.
            if (list.length() == 0) run(() -> stepRecords(range, -1, new HashMap<>(), 0));
            else {
                out.put("steps", list);
                next();
            }
        }));
    }

    /** Day → source → steps. Two sources count the same walk, so the larger one of a day is taken, not the sum. */
    private void stepRecords(LocalTimeRangeFilter range, long token, Map<LocalDate, Map<String, Long>> days, int page) {
        ReadRecordsRequestUsingFilters.Builder<StepsRecord> b = new ReadRecordsRequestUsingFilters.Builder<>(StepsRecord.class).setTimeRangeFilter(range).setPageSize(2000);
        // A page after the first one takes its order from the token.
        if (token >= 0) b.setPageToken(token);
        manager.readRecords(b.build(), executor, toMore((ReadRecordsResponse<StepsRecord> r) -> {
            for (StepsRecord s : r.getRecords()) {
                LocalDate day = s.getStartTime().atZone(ZoneId.systemDefault()).toLocalDate();
                days.computeIfAbsent(day, (k) -> new HashMap<>()).merge(s.getMetadata().getDataOrigin().getPackageName(), s.getCount(), Long::sum);
            }
            if (r.getNextPageToken() >= 0 && page < 20) {
                run(() -> stepRecords(range, r.getNextPageToken(), days, page + 1));
                return;
            }
            JSArray list = new JSArray();
            for (Map.Entry<LocalDate, Map<String, Long>> d : days.entrySet()) list.put(new JSObject().put("date", d.getKey().toString()).put("value", Collections.max(d.getValue().values()).longValue()));
            Log.i("HealthReader", "steps from entries");
            out.put("steps", list);
            next();
        }));
    }

    private void pulse(LocalTimeRangeFilter range) {
        AggregateRecordsRequest<Long> q = new AggregateRecordsRequest.Builder<Long>(range)
            .addAggregationType(HeartRateRecord.BPM_AVG).addAggregationType(HeartRateRecord.BPM_MIN).addAggregationType(HeartRateRecord.BPM_MAX).build();
        manager.aggregateGroupByPeriod(q, Period.ofDays(1), executor, to((List<AggregateRecordsGroupedByPeriodResponse<Long>> days) -> {
            JSArray list = new JSArray();
            for (AggregateRecordsGroupedByPeriodResponse<Long> d : days) {
                Long avg = d.get(HeartRateRecord.BPM_AVG), min = d.get(HeartRateRecord.BPM_MIN), max = d.get(HeartRateRecord.BPM_MAX);
                if (avg != null && min != null && max != null) list.put(new JSObject().put("date", d.getStartTime().toLocalDate().toString()).put("avg", avg.longValue()).put("min", min.longValue()).put("max", max.longValue()));
            }
            out.put("pulse", list);
        }));
    }

    private void sleep(int days) {
        Instant now = Instant.now();
        TimeInstantRangeFilter range = new TimeInstantRangeFilter.Builder().setStartTime(now.minus(days, ChronoUnit.DAYS)).setEndTime(now).build();
        ReadRecordsRequestUsingFilters<SleepSessionRecord> q = new ReadRecordsRequestUsingFilters.Builder<>(SleepSessionRecord.class).setTimeRangeFilter(range).setPageSize(500).build();
        manager.readRecords(q, executor, to((ReadRecordsResponse<SleepSessionRecord> r) -> {
            JSArray list = new JSArray();
            for (SleepSessionRecord s : r.getRecords()) list.put(new JSObject().put("id", s.getMetadata().getId()).put("start", s.getStartTime().toString()).put("end", s.getEndTime().toString()));
            out.put("sleep", list);
        }));
    }
}
