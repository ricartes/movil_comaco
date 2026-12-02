package io.gestionasi.comaco.webview;

import android.app.Activity;
import android.os.SystemClock;
import android.util.Log;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;

import org.apache.cordova.CordovaPlugin;

/**
 * Prevents the whole app from being aborted when Android kills or crashes the
 * WebView render process.
 *
 * On low-memory devices the system frequently kills the sandboxed renderer while
 * another activity (for example the camera) is in the foreground. When no plugin
 * handles {@link #onRenderProcessGone}, Chromium aborts the host process
 * ("Render process's crash wasn't handled by all associated webviews"), which the
 * user sees as "the app keeps stopping". Returning {@code true} and recreating the
 * activity replaces the dead WebView with a fresh one while Android keeps the
 * saved instance state, so pending activity results (camera) are still delivered
 * to Cordova and surfaced to JavaScript through the {@code resume} event.
 */
public class ComacoWebViewRecoveryPlugin extends CordovaPlugin {

    private static final String TAG = "ComacoWebViewRecovery";

    /**
     * Minimum time between two recoveries. Static so it survives activity
     * recreation inside the same process and stops a crash-on-load loop.
     */
    static final long MIN_RECOVERY_INTERVAL_MS = 10_000L;

    private static long lastRecoveryAtMs = 0L;

    @Override
    public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        boolean didCrash = detail != null && detail.didCrash();
        int priority = detail != null ? detail.rendererPriorityAtExit() : -1;
        Log.w(TAG, "WebView render process gone. didCrash=" + didCrash
                + " rendererPriorityAtExit=" + priority);

        final Activity activity = cordova.getActivity();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            // Nothing left to recover, but still report the event as handled so the
            // process is not aborted.
            return true;
        }

        long now = SystemClock.elapsedRealtime();
        if (lastRecoveryAtMs != 0L && now - lastRecoveryAtMs < MIN_RECOVERY_INTERVAL_MS) {
            Log.e(TAG, "Renderer lost again within " + MIN_RECOVERY_INTERVAL_MS
                    + " ms; closing the activity instead of looping.");
            activity.runOnUiThread(activity::finish);
            return true;
        }
        lastRecoveryAtMs = now;

        activity.runOnUiThread(activity::recreate);
        return true;
    }
}
