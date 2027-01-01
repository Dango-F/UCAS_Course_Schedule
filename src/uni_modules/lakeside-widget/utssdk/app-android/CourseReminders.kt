package com.lakeside.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import androidx.annotation.Keep
import org.json.JSONObject

/** All writes and alarm deliveries run on LakesideWidgetBridge.executor. */
internal object CourseReminders {
    private const val PREFS = "lakeside-course-reminders"
    private const val NEXT = "next"
    private const val FAILED = "failed"
    private const val EXACT = "exact"
    const val HIDE = "com.lakeside.widget.HIDE_COURSE_NOTICE"
    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun options(context: Context) = prefs(context).let {
        ReminderOptions(it.getBoolean("before", false), it.getBoolean("live", false),
            it.getInt("minutes", DEFAULT_REMINDER_MINUTES), it.getInt("countdownMinutes", DEFAULT_COUNTDOWN_MINUTES),
            it.getBoolean("pinBefore", true), it.getBoolean("lockDetails", true),
            it.getInt("liveStartMinutes", DEFAULT_LIVE_MINUTES), it.getInt("liveEndMinutes", DEFAULT_LIVE_MINUTES))
    }

    fun status(context: Context): String {
        val saved = prefs(context)
        val options = options(context)
        val notifications = CourseNotifications(context)
        val next = saved.getLong(NEXT, 0)
        val api = Build.VERSION.SDK_INT
        return JSONObject().put("before", options.before).put("live", options.live).put("minutes", options.minutes)
            .put("countdownMinutes", options.countdown).put("pinBefore", options.pinBefore)
            .put("lockDetails", options.lockDetails)
            .put("liveStartMinutes", options.liveStartMinutes).put("liveEndMinutes", options.liveEndMinutes)
            .put("beforeToken", notifications.visibleToken(true, saved))
            .put("liveToken", notifications.visibleToken(false, saved))
            .put("brand", Build.BRAND).put("manufacturer", Build.MANUFACTURER)
            .put("focusAvailable", saved.getBoolean("focusAvailable", false))
            .put("beforeLockBlocked", notifications.lockBlocked(true))
            .put("liveLockBlocked", notifications.lockBlocked(false))
            .put("allowed", notifications.allowed())
            .put("canRequest", api >= 33 && context.applicationInfo.targetSdkVersion >= 33)
            .put("beforeBlocked", notifications.blocked(true)).put("liveBlocked", notifications.blocked(false))
            .put("android", api).put("honor", isHonorDevice).put("promotion", notifications.canPromote())
            .put("needsExact", WidgetCourseAlarm.needsPermission(context) || next > 0 && !saved.getBoolean(EXACT, true))
            .put("next", if (next > 0) WidgetClock.format(next, "M月d日 HH:mm") else "")
            .put("failed", saved.getBoolean(FAILED, false))
            .put("background", WidgetBackgroundSettings.current().reminderGuide(context)).toString()
    }

    fun save(context: Context, raw: String): String {
        val json = JSONObject(raw)
        if (json.has("dismissToken")) {
            CourseNotifications(context).dismiss(json.getBoolean("before"), json.getString("dismissToken"), prefs(context))
            return status(context)
        }
        val previous = options(context)
        val selected = ReminderOptions(json.getBoolean("before"), json.getBoolean("live"), json.getInt("minutes"),
            json.optInt("countdownMinutes", previous.countdownMinutes), json.optBoolean("pinBefore", previous.pinBefore),
            json.optBoolean("lockDetails", previous.lockDetails),
            json.optInt("liveStartMinutes", previous.liveStartMinutes), json.optInt("liveEndMinutes", previous.liveEndMinutes))
        check(prefs(context).edit().putBoolean("before", selected.before).putBoolean("live", selected.live)
            .putInt("minutes", selected.minutes).putInt("countdownMinutes", selected.countdown)
            .putInt("liveStartMinutes", selected.liveStartMinutes).putInt("liveEndMinutes", selected.liveEndMinutes)
            .putBoolean("pinBefore", selected.pinBefore).putBoolean("lockDetails", selected.lockDetails).commit())
        reconcile(context, force = true)
        return status(context)
    }

    fun openSettings(context: Context, page: String): Boolean {
        val pkg = context.packageName
        val intents = mutableListOf<Intent>()
        if (Build.VERSION.SDK_INT >= 36 && page == "promotion") {
            intents.add(Intent("android.settings.APP_NOTIFICATION_PROMOTION_SETTINGS").putExtra(Settings.EXTRA_APP_PACKAGE, pkg))
        }
        if (Build.VERSION.SDK_INT >= 26) {
            if (page == "before" || page == "live") {
                intents.add(Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, pkg)
                    .putExtra(Settings.EXTRA_CHANNEL_ID, CourseNotifications.channelId(page == "before")))
            }
            intents.add(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg))
        }
        intents.add(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", pkg, null)))
        for (intent in intents) {
            try {
                context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                return true
            } catch (_: Exception) { /* Some launchers have no per-app promotion settings. */ }
        }
        return false
    }

    private fun arm(context: Context, at: Long?) {
        val saved = prefs(context)
        val alarms = requireNotNull(context.getSystemService(AlarmManager::class.java))
        // Stable, distinct from the widget alarm. A delayed delivery only recomputes from disk.
        val intent = Intent(context, CourseReminderReceiver::class.java).setAction("${context.packageName}.course.REMINDER")
        val flags = PendingIntent.FLAG_IMMUTABLE or if (at == null) PendingIntent.FLAG_NO_CREATE else PendingIntent.FLAG_UPDATE_CURRENT
        val operation = PendingIntent.getBroadcast(context, 0, intent, flags)
        if (at == null) {
            if (operation != null) alarms.cancel(operation)
            saved.edit().remove(NEXT).remove(EXACT).apply()
            return
        }
        requireNotNull(operation)
        val exact = registerCourseAlarm(!WidgetCourseAlarm.needsPermission(context),
            exact = { alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, operation) },
            inexact = { alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, operation) })
        saved.edit().putLong(NEXT, at).putBoolean(EXACT, exact).apply()
    }

    fun reconcile(context: Context, snapshot: WidgetSnapshot? = null, force: Boolean = false) {
        val settings = options(context)
        if (!settings.enabled && !force) return
        val saved = prefs(context)
        try {
            val notifications = CourseNotifications(context)
            if (settings.enabled) notifications.createChannels()
            val allowed = settings.enabled && notifications.allowed()
            // Check the vendor provider on the bridge executor, never in the settings UI.
            val focus = allowed && settings.live && XiaomiCourseFocus.allowedVersion(context) >= 2
            val canShowChip = focus || notifications.canPromote() != false
            saved.edit().putBoolean("focusAvailable", focus).apply()
            val effective = settings.copy(
                before = allowed && settings.before && !notifications.blocked(true),
                live = allowed && settings.live && !notifications.blocked(false),
                countdownMinutes = if (canShowChip) settings.countdown else 0,
                liveStartMinutes = if (canShowChip) settings.liveStartMinutes else 0,
                liveEndMinutes = if (canShowChip) settings.liveEndMinutes else 0)
            val source = if (effective.enabled) snapshot ?: WidgetRepository(context).read().first else null
            val now = System.currentTimeMillis()
            val plan = CourseReminderPlan.at(source, effective, now)
            // Schedule independently of notification delivery: a malformed OEM template must
            // never prevent the next class or an end boundary from being processed.
            val armed = runCatching { arm(context, plan.nextAt) }.onFailure {
                saved.edit().remove(NEXT).apply()
                Log.w("LakesideReminder", "Could not schedule course reminder", it)
            }.isSuccess
            val before = notifications.render(true, plan.upcoming, now, saved, settings)
            val live = notifications.render(false, plan.current, now, saved, settings)
            saved.edit().putBoolean(FAILED, !armed || !before || !live).apply()
        } catch (error: Exception) {
            saved.edit().putBoolean(FAILED, true).apply()
            Log.w("LakesideReminder", "Failed to update course notifications", error)
        }
    }

    // A chip or progress tick must not move the next course alarm or replay a reminder.
    fun updateProgress(context: Context, item: CourseNotice, now: Long) {
        val notifications = CourseNotifications(context)
        val settings = options(context)
        if (!settings.live || !notifications.allowed() || notifications.blocked(false) ||
            item.upcoming && (!settings.before || notifications.blocked(true) || notifications.canPromote() == false)) {
            reconcile(context, force = true)
            return
        }
        notifications.render(item.upcoming, item, now, prefs(context), settings)
    }

    fun hide(context: Context, intent: Intent) {
        val before = intent.getBooleanExtra("before", false)
        val token = intent.getStringExtra("token") ?: return
        CourseNotifications(context).dismiss(before, token, prefs(context))
    }
}

@Keep
class CourseReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pending = goAsync()
        val app = context.applicationContext
        LakesideWidgetBridge.executor.execute {
            try {
                if (intent.action == CourseReminders.HIDE) CourseReminders.hide(app, intent)
                else CourseReminders.reconcile(app)
            } finally { pending.finish() }
        }
    }
}
