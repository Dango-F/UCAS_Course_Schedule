package com.lakeside.widget

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.util.Log
import java.util.UUID

internal class CourseNotifications(private val context: Context) {
    private val manager = requireNotNull(context.getSystemService(NotificationManager::class.java))
    private val api get() = Build.VERSION.SDK_INT

    companion object {
        const val LIVE_ID = 71002
        fun channelId(before: Boolean) = if (before) "ls_course_before" else "ls_course_live"
        fun id(before: Boolean) = if (before) 71001 else LIVE_ID
        private const val KEEP_BEFORE = "com.lakeside.widget.keepBefore"
        const val PROMOTE = "android.requestPromotedOngoing"
        // The installed HBuilderX compiler still targets API 35.
        private val shortText by lazy {
            if (Build.VERSION.SDK_INT < 36) null else runCatching {
                Notification.Builder::class.java.getMethod("setShortCriticalText", String::class.java)
            }.getOrNull()
        }
    }

    fun createChannels() {
        if (api < 26) return
        if (manager.getNotificationChannel(channelId(true)) == null) {
            manager.createNotificationChannel(NotificationChannel(channelId(true), "课前提醒", NotificationManager.IMPORTANCE_HIGH))
        }
        if (manager.getNotificationChannel(channelId(false)) == null) {
            manager.createNotificationChannel(NotificationChannel(channelId(false), "实时课程", NotificationManager.IMPORTANCE_DEFAULT).apply {
                setSound(null, null)
                enableVibration(false)
                setShowBadge(false)
            })
        }
    }

    fun allowed() = (api < 33 || context.checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED) &&
        (api < 24 || manager.areNotificationsEnabled())

    fun blocked(before: Boolean) = api >= 26 &&
        manager.getNotificationChannel(channelId(before))?.importance == NotificationManager.IMPORTANCE_NONE

    fun lockBlocked(before: Boolean) = api >= 26 &&
        manager.getNotificationChannel(channelId(before))?.lockscreenVisibility == Notification.VISIBILITY_SECRET

    // Public API 36, also compiled by HBuilderX versions shipping the API 35 stubs.
    fun canPromote(): Boolean? {
        if (api < 36) return false
        return runCatching {
            NotificationManager::class.java.getMethod("canPostPromotedNotifications").invoke(manager) as Boolean
        }.getOrNull()
    }

    // Android 16 has two public eligibility rules. New releases require the
    // promotion request and no colorization. The original 36.0 implementation
    // requires colorization. Only use the alternate form if Android accepts it.
    private fun compatibleLiveStyle(original: Notification): Notification {
        if (api != 36) return original
        return try {
            val check = Notification::class.java.getMethod("hasPromotableCharacteristics")
            if (check.invoke(original) == true) return original
            val legacy = Notification.Builder.recoverBuilder(context, original.clone())
                .setColorized(true).build()
            if (check.invoke(legacy) == true) legacy else original
        } catch (_: Exception) { original }
    }

    private fun openCourse(item: CourseNotice): PendingIntent {
        val intent = Intent(context, WidgetEntryActivity::class.java).apply {
            data = Uri.parse("lakeside-reminder://calendar/${item.course.date}")
            putExtra("date", item.course.date)
            putExtra("target", "calendar")
        }
        return PendingIntent.getActivity(context, id(item.upcoming), intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    private fun hideIntent(before: Boolean, token: String): PendingIntent {
        val intent = Intent(context, CourseReminderReceiver::class.java).apply {
            action = CourseReminders.HIDE
            data = Uri.parse("lakeside-reminder://hide/${id(before)}/$token")
            putExtra("before", before)
            putExtra("token", token)
        }
        return PendingIntent.getBroadcast(context, id(before), intent, PendingIntent.FLAG_IMMUTABLE)
    }

    fun visibleToken(before: Boolean, prefs: SharedPreferences): String? {
        val key = channelId(before)
        val token = prefs.getString(key, null) ?: return null
        return token.takeIf { prefs.getString("$key.hidden", null) != token &&
            prefs.getLong("$key.until", 0) > System.currentTimeMillis() }
    }

    fun dismiss(before: Boolean, token: String, prefs: SharedPreferences) {
        val key = channelId(before)
        if (prefs.getString(key, null) != token) return
        prefs.edit().putString("$key.hidden", token).apply()
        CourseProgressService.stop(context, before)
        manager.cancel(id(before))
    }

    // HBuilderX also builds with API 35 stubs. Only resolve public ProgressStyle APIs on 36+.
    private fun progressStyle(percent: Int, icon: Int): Notification.Style? {
        if (api < 36) return null
        return try {
            val type = Class.forName("android.app.Notification\$ProgressStyle")
            val segment = Class.forName("android.app.Notification\$ProgressStyle\$Segment")
            val style = type.getConstructor().newInstance() as Notification.Style
            val create = segment.getConstructor(Int::class.javaPrimitiveType)
            val color = segment.getMethod("setColor", Int::class.javaPrimitiveType)
            val add = type.getMethod("addProgressSegment", segment)
            // Segment lengths define Android's maximum. Keep their sum at 100, even
            // for the second class of the day. Never send a zero-length segment.
            fun segmentOf(length: Int, tint: Int) {
                if (length > 0) add.invoke(style, color.invoke(create.newInstance(length), tint))
            }
            segmentOf(percent, Color.rgb(71, 168, 130))
            segmentOf(100 - percent, Color.rgb(73, 130, 197))
            type.getMethod("setStyledByProgress", Boolean::class.javaPrimitiveType).invoke(style, false)
            type.getMethod("setProgress", Int::class.javaPrimitiveType).invoke(style, percent)
            val tracker = context.resources.getIdentifier("ls_course_tracker", "drawable", context.packageName)
            type.getMethod("setProgressTrackerIcon", Icon::class.java)
                .invoke(style, Icon.createWithResource(context, tracker.takeIf { it != 0 } ?: icon))
            style
        } catch (error: Exception) {
            Log.w("LakesideReminder", "Using standard progress bar", error)
            null
        }
    }

    @Suppress("DEPRECATION")
    private fun build(item: CourseNotice, now: Long, token: String, options: ReminderOptions,
                      enhanced: Boolean, isUpdate: Boolean): Notification {
        val row = item.course
        val before = item.upcoming
        val requestLive = enhanced && item.requestLive
        val promote = requestLive && api >= 36 && canPromote() != false
        val focusVersion = if (requestLive) XiaomiCourseFocus.allowedVersion(context) else 0
        val pinned = before && options.pinBefore
        val ongoing = !before || promote || focusVersion >= 2 || pinned
        val icon = context.resources.getIdentifier("ls_course_notification", "drawable", context.packageName)
            .takeIf { it != 0 } ?: android.R.drawable.ic_dialog_info
        val grouped = item.courses.size > 1
        val compact = if (promote) CourseNoticeLayout(context, before).format(item) else null
        val title = compact?.title ?: if (grouped) item.groupTitle else row.name
        val details = compact?.body ?: item.details
        val percent = item.percent(now)
        // MagicOS uses only the subtext in a narrow live header. The ordinary
        // template already supplies the full app label and running countdown.
        val status = item.status(percent, compactHeader = magicOsLiveCard && promote)
        val hide = hideIntent(before, token)
        // On MagicOS 11, refreshing a promoted card on the alert channel
        // can leave inert capsule permission buttons. Keep the initial alert
        // audible and send silent countdown updates via the live channel.
        val channel = channelId(before && !(magicOsLiveCard && promote && isUpdate))
        val builder = if (api >= 26) Notification.Builder(context, channel) else Notification.Builder(context)
        builder.setSmallIcon(icon).setColor(Color.rgb(66, 107, 142))
            .setContentTitle(title)
            .setContentText(details).setSubText(status)
            .setCategory(if (before) Notification.CATEGORY_EVENT else Notification.CATEGORY_PROGRESS)
            .setVisibility(if (options.lockDetails) Notification.VISIBILITY_PUBLIC else Notification.VISIBILITY_PRIVATE)
            .setContentIntent(openCourse(item)).setDeleteIntent(hide)
            .setOngoing(ongoing).setOnlyAlertOnce(true)
            .setWhen(item.until).setShowWhen(true)
        if (!options.lockDetails) {
            // Where the lock screen redacts private content, still give the user
            // a useful indication without revealing a name, location or teacher.
            val summary = if (api >= 26) Notification.Builder(context, channel) else Notification.Builder(context)
            builder.setPublicVersion(summary.setSmallIcon(icon)
                .setContentTitle(if (before) "即将上课" else "正在上课")
                .setContentText(if (before) "${row.startTime} 上课" else "${row.endTime} 下课")
                .setVisibility(Notification.VISIBILITY_PUBLIC).setShowWhen(false).build())
        }
        if (before) {
            val expanded = Notification.BigTextStyle().bigText(details)
            if (isHonorDevice) {
                // Keep the same header when MagicOS switches between shade templates.
                expanded.setBigContentTitle(title).setSummaryText(status)
            }
            builder.setStyle(expanded)
        } else {
            val style = if (enhanced) progressStyle(percent, icon) else null
            if (style != null) builder.setStyle(style)
            else builder.setProgress(100, percent, false)
            if (api >= 31) builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
        }
        if (api >= 24) builder.setUsesChronometer(true).setChronometerCountDown(true)
        if (api >= 26) builder.setTimeoutAfter((item.until - now).coerceAtLeast(1L))
        else if (before && !isUpdate) builder.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL)
        // Only the original alert may make sound. A previously cleared alert may
        // now be entering its separate, silent countdown with the same system ID.
        if (api >= 26 && before && isHonorDevice) {
            // An in-place refresh already has ONLY_ALERT_ONCE.
            // Keep group muting for chip changes and silent re-posts after dismissal.
            if (isUpdate && (requestLive || visibleNotice(id(true)) == null)) {
                builder.setGroup(channelId(true)).setGroupAlertBehavior(Notification.GROUP_ALERT_SUMMARY)
            }
        } else if (api >= 26 && (before || api >= 36 && isHonorDevice)) {
            builder.setGroup(channelId(before))
            if (isUpdate) builder.setGroupAlertBehavior(Notification.GROUP_ALERT_SUMMARY)
        }
        if (promote) {
            builder.extras.putBoolean(PROMOTE, true)
            // Only the collapsed chip consumes this field. A fresh builder without it
            // restores the original timer without resetting its absolute target.
            item.chipText(now, CourseProgressService.visibleFrom(item, now))?.let { text ->
                runCatching { shortText?.invoke(builder, text) }
                    .onFailure { Log.w("LakesideReminder", "Keeping the system timer", it) }
            }
            try {
                builder.setSmallIcon(courseStatusIcon(context, icon, item.indicator, percent))
            } catch (error: RuntimeException) {
                Log.w("LakesideReminder", "Keeping the default course icon", error)
            }
        }
        val built = builder.build()
        val notification = if (promote) compatibleLiveStyle(built) else built
        // Android also sets NO_CLEAR on foreground services, independently of the user's choice.
        if (magicOsLiveCard && pinned) notification.extras.putBoolean(KEEP_BEFORE, true)
        if (pinned) notification.flags = notification.flags or Notification.FLAG_NO_CLEAR
        if (focusVersion >= 2) XiaomiCourseFocus.attach(context, notification, icon, item, now, focusVersion)
        return notification
    }

    // A denied foreground-service start must never leave a static room in place
    // of the last-minute timer. Do not bring back an already dismissed notification.
    fun restoreCountdown(item: CourseNotice, posted: Notification) {
        val remaining = item.until - System.currentTimeMillis()
        if (!item.upcoming || remaining <= 0 || api < 36) return
        runCatching {
            if (manager.activeNotifications.none { it.id == id(true) && it.notification.`when` == item.until }) return
            val builder = Notification.Builder.recoverBuilder(context, posted.clone())
            shortText?.invoke(builder, null)
            if (magicOsLiveCard) builder.setChannelId(channelId(false))
            if (isHonorDevice) builder.setGroup(channelId(true)).setGroupAlertBehavior(Notification.GROUP_ALERT_SUMMARY)
            manager.notify(id(true), builder.setTimeoutAfter(remaining).build())
        }.onFailure { Log.w("LakesideReminder", "Could not restore the system timer", it) }
    }

    // Foreground widget refreshes also reconcile reminders. Reposting identical
    // content can recreate the system's live-notification consent panel.
    private fun visibleNotice(id: Int): Notification? = runCatching {
        manager.activeNotifications.firstOrNull { it.id == id && it.tag == null }?.notification
    }.getOrNull()

    private fun sameContent(old: Notification, next: Notification): Boolean =
        old.`when` == next.`when` && old.visibility == next.visibility &&
            old.contentIntent == next.contentIntent && old.deleteIntent == next.deleteIntent &&
            (old.flags xor next.flags) and Notification.FLAG_ONGOING_EVENT == 0 &&
            old.extras.getBoolean(KEEP_BEFORE) == next.extras.getBoolean(KEEP_BEFORE) &&
            old.extras.getBoolean(PROMOTE) == next.extras.getBoolean(PROMOTE) &&
            old.extras.getInt(Notification.EXTRA_PROGRESS) == next.extras.getInt(Notification.EXTRA_PROGRESS) &&
            listOf(Notification.EXTRA_TITLE, Notification.EXTRA_TEXT, Notification.EXTRA_SUB_TEXT,
                Notification.EXTRA_TEMPLATE, "android.shortCriticalText").all {
                old.extras.getCharSequence(it)?.toString() == next.extras.getCharSequence(it)?.toString()
            }

    fun render(before: Boolean, item: CourseNotice?, now: Long, prefs: SharedPreferences, options: ReminderOptions): Boolean {
        val key = channelId(before)
        val id = id(before)
        return try {
            val previous = prefs.getString(key, null)
            if (item == null) {
                if (previous != null) {
                    CourseProgressService.stop(context, before)
                    manager.cancel(id)
                    prefs.edit().remove(key).remove("$key.hidden").remove("$key.until").remove("$key.lessons").apply()
                }
                return true
            }
            val token = UUID.nameUUIDFromBytes(item.dismissalKey.toByteArray()).toString()
            if (prefs.getString("$key.hidden", null) == token) return true
            val known = prefs.getStringSet("$key.lessons", null)
            val isUpdate = previous == token || (previous != null && known != null && known.containsAll(item.identities))
            if (previous != token) {
                if (previous != null && !isUpdate) manager.cancel(id)
                prefs.edit().putString(key, token).putStringSet("$key.lessons", item.identities).remove("$key.hidden").apply()
            }
            val posted = try {
                build(item, now, token, options, enhanced = true, isUpdate = isUpdate).also {
                    val old = if (magicOsLiveCard && previous == token) visibleNotice(id) else null
                    if (old == null || !sameContent(old, it)) manager.notify(id, it)
                }
            } catch (error: Exception) {
                Log.w("LakesideReminder", "Retrying with a standard notification", error)
                build(item, now, token, options, enhanced = false, isUpdate = isUpdate).also { manager.notify(id, it) }
            }
            if (prefs.getLong("$key.until", 0) != item.until) prefs.edit().putLong("$key.until", item.until).apply()
            val rotateRoom = before && item.chipRoom != null && posted.extras.getBoolean(PROMOTE) &&
                shortText != null && (CourseProgressService.tracksRoom() ||
                item.nextChipChangeAt(now, CourseProgressService.visibleFrom(item, now)) < item.until)
            if (!before || rotateRoom) CourseProgressService.track(context, item, now, posted)
            else CourseProgressService.stop(context, before = true, keepNotification = true)
            true
        } catch (error: Exception) {
            CourseProgressService.stop(context, before)
            Log.w("LakesideReminder", "Could not post course notification", error)
            false
        }
    }
}
