package com.lakeside.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import androidx.annotation.Keep

@Keep
object LakesideWidgetBridge {
    internal val executor = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    @JvmStatic fun syncSnapshot(context: Context, raw: String, complete: (String) -> Unit) {
        executor.execute {
            val result = try {
                val snapshot = WidgetRepository(context).write(raw)
                CourseReminders.reconcile(context, snapshot)
                val registered = WidgetUpdates.reconcile(context, refresh = true)
                JSONObject().put("ok", true).put("revision", snapshot.revision).put("courseRefreshReady", registered)
            } catch (_: Exception) { JSONObject().put("ok", false).put("revision", "").put("error", "小组件数据未能保存") }
            main.post { complete(result.toString()) }
        }
    }
    @JvmStatic fun getWidgetState(context: Context): String = try {
        WidgetRepository(context).state()
    } catch (_: Exception) {
        JSONObject().put("supported", false).put("pinSupported", false).put("availability", "bridge_error")
            .put("reminderSupport", true)
            .put("nativeVersion", WidgetCapabilities.API_VERSION).put("packageName", context.packageName).put("revision", "")
            .put("cacheState", "error").put("instances", JSONArray()).toString()
    }
    @JvmStatic fun updateWidgetOptions(context: Context, id: Int, raw: String, complete: (String) -> Unit) {
        executor.execute {
            val ok = try { saveOptions(context, id, raw) } catch (_: Exception) { false }
            main.post { complete(JSONObject().put("ok", ok).toString()) }
        }
    }
    private fun saveOptions(context: Context, id: Int, raw: String): Boolean {
        val repo = WidgetRepository(context)
        val kind = repo.instances().firstOrNull { it.first == id }?.second ?: return false
        val opacityChanged = repo.saveOptions(id, kind, raw)
        if (opacityChanged) WidgetUpdates.reconcile(context, refresh = true)
        else WidgetUpdates.refreshOne(context, id, kind)
        return true
    }
    @JvmStatic fun scheduleCourseRefresh(context: Context, complete: (String) -> Unit) {
        executor.execute {
            CourseReminders.reconcile(context)
            // The saved timetable is identical, but the launcher's last frame may be stale.
            val ok = try { WidgetUpdates.reconcile(context, refresh = true) } catch (_: Exception) { false }
            main.post { complete(JSONObject().put("ok", ok).toString()) }
        }
    }
    @JvmStatic fun getCourseReminders(context: Context): String = CourseReminders.status(context)

    @JvmStatic fun setCourseReminders(context: Context, raw: String, complete: (String) -> Unit) {
        executor.execute {
            val result = try { CourseReminders.save(context, raw) } catch (_: Exception) { "{}" }
            main.post { complete(result) }
        }
    }

    @JvmStatic fun openReminderSettings(context: Context, page: String): Boolean =
        CourseReminders.openSettings(context, page)

    @JvmStatic fun openWidgetBackgroundSettings(context: Context): Boolean =
        WidgetBackgroundSettings.current().open(context)

    @JvmStatic fun openCourseRefreshSettings(context: Context): Boolean =
        WidgetCourseAlarm.openPermissionSettings(context)

    private fun pinResult(status: String, reason: String = "") = JSONObject().put("status", status).put("reason", reason).toString()

    @JvmStatic fun requestPinWidget(context: Context, kind: String): String {
        if (kind !in listOf("large", "small")) return pinResult("error", "invalid_kind")
        return try {
            val kinds = WidgetCapabilities.registeredKinds(context)
            if (kind !in kinds) return pinResult("unavailable", WidgetCapabilities.availability(context, kinds).let { if (it == "ready") "providers_missing" else it })
            if (Build.VERSION.SDK_INT < 26 || !WidgetCapabilities.pinSupported(context)) return pinResult("manual", "launcher_unsupported")
            val manager = AppWidgetManager.getInstance(context)
            val provider = if (kind == "large") LargeWidgetProvider::class.java else SmallWidgetProvider::class.java
            val callback = Intent(context, WidgetPinReceiver::class.java).apply {
                action = "${context.packageName}.widget.PINNED"
                data = Uri.parse("lakeside-widget://pin/$kind")
            }
            val accepted = manager.requestPinAppWidget(ComponentName(context, provider), null,
                PendingIntent.getBroadcast(context, if (kind == "large") 1 else 2, callback,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
            if (accepted) pinResult("requested") else pinResult("manual", "launcher_declined")
        } catch (_: IllegalStateException) {
            pinResult("error", "foreground_required")
        } catch (_: Exception) {
            pinResult("error", "launcher_error")
        }
    }
    @JvmStatic fun consumePendingAction(context: Context): String? = synchronized(ACTION_LOCK) {
        val prefs = context.getSharedPreferences("lakeside-widget-action", Context.MODE_PRIVATE)
        val raw = prefs.getString("pending", null)
        if (raw != null && !prefs.edit().remove("pending").commit()) return@synchronized null
        raw
    }
    internal fun saveAction(context: Context, raw: String) = synchronized(ACTION_LOCK) {
        context.getSharedPreferences("lakeside-widget-action", Context.MODE_PRIVATE).edit().putString("pending", raw).commit()
    }
    private val ACTION_LOCK = Any()
}
