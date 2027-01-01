package com.lakeside.widget

import android.app.Notification
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.annotation.Keep

/** Shares the live notification ID with the alarm receiver. No second service notification. */
@Keep
class CourseProgressService : Service() {
    private data class Session(val item: CourseNotice, val postedAt: Long, val notification: Notification, val visibleFrom: Long) {
        fun changed(now: Long): Boolean = if (item.upcoming) {
            item.chipText(now, visibleFrom) != item.chipText(postedAt, visibleFrom)
        } else now >= visibleFrom && item.percent(now) != item.percent(postedAt)
    }

    companion object {
        private const val INTERVAL = 20_000L
        private const val HONOR_FIRST_PROGRESS_DELAY = 6_500L
        // The receiver and service share a process. The bridge serializes edits, dismissals and ticks.
        @Volatile private var session: Session? = null
        @Volatile private var running: CourseProgressService? = null
        internal fun tracksRoom() = session?.item?.upcoming == true
        internal fun visibleFrom(item: CourseNotice, now: Long): Long {
            val active = session
            if (active != null && active.item.upcoming == item.upcoming && active.item.key == item.key &&
                now >= active.postedAt) return active.visibleFrom
            // MagicOS displays the expanded banner for about five seconds. A post at
            // that exact boundary restarts its timeout. Count the first room phase
            // from the expected collapse, keeping the banner itself unchanged.
            if (!isHonorDevice) return now
            // On short lessons, early percent updates can keep the initial banner
            // expanded indefinitely. Allow its closing animation to complete once.
            return now + if (item.upcoming) CHIP_PHASE else HONOR_FIRST_PROGRESS_DELAY
        }
        // Only accessed on the bridge executor. A sticky restart is already a service start.
        private var restoring = false

        internal fun track(context: Context, item: CourseNotice, now: Long, notification: Notification) {
            // stopService returns before onDestroy. A new session always needs its own
            // start request, even when the previous service has not finished tearing down.
            val previous = session
            val start = previous?.item?.upcoming != item.upcoming && !restoring
            val firstUpdate = if (notification.extras.getBoolean(CourseNotifications.PROMOTE)) visibleFrom(item, now) else now
            session = Session(item, now, notification, firstUpdate)
            if (!start && (previous?.item?.key != item.key || previous.item.liveChangeAt != item.liveChangeAt))
                running?.reschedule()
            if (!start) return
            try {
                val intent = Intent(context, CourseProgressService::class.java)
                val result = if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent)
                    else context.startService(intent)
                checkNotNull(result)
            } catch (error: Exception) {
                session = null
                CourseNotifications(context).restoreCountdown(item, notification)
                Log.w("LakesideReminder", "Could not start live progress", error)
            }
        }

        @Suppress("DEPRECATION")
        internal fun stop(context: Context, before: Boolean, keepNotification: Boolean = false) {
            // A normal pre-class alert can coexist with another class in progress.
            if (session?.item?.upcoming != before) return
            session = null
            if (keepNotification) running?.stopForeground(false)
            context.stopService(Intent(context, CourseProgressService::class.java))
        }
    }

    private val handler = Handler(Looper.getMainLooper())
    @Volatile private var destroyed = false
    private val update = Runnable {
        LakesideWidgetBridge.executor.execute {
            if (destroyed) return@execute
            val active = session ?: return@execute
            val now = System.currentTimeMillis()
            val item = active.item
            try {
                if (now >= (item.liveChangeAt ?: item.until) || now < active.postedAt ||
                    !item.upcoming && now < item.course.start ||
                    item.upcoming && now < item.countdownStart) {
                    // Also handle a delayed class-end broadcast or a wall-clock jump.
                    CourseReminders.reconcile(applicationContext, force = true)
                } else if (active.changed(now)) {
                    CourseReminders.updateProgress(applicationContext, item, now)
                }
            } catch (error: Exception) {
                Log.w("LakesideReminder", "Could not refresh progress", error)
            } finally {
                handler.post { schedule() }
            }
        }
    }

    private fun reschedule() = handler.post { schedule() }

    private fun schedule() {
        if (destroyed) return
        handler.removeCallbacks(update)
        val active = session ?: return stopSelf()
        val now = System.currentTimeMillis()
        // Align to lesson time instead of counting ticks from whenever the app was opened.
        // Keep the periodic check for clock changes, and back off after an expired boundary.
        val item = active.item
        val delay = when {
            item.upcoming && now < item.until -> minOf(INTERVAL, item.nextChipChangeAt(now, active.visibleFrom) - now)
            now in item.course.start until item.until -> {
                val edge = item.liveChangeAt ?: item.until
                if (now >= edge) INTERVAL
                else minOf(INTERVAL, minOf(item.nextProgressAt(now, active.visibleFrom), edge) - now)
                    .coerceAtLeast(1L)
            }
            else -> INTERVAL
        }
        handler.postDelayed(update, delay)
    }

    override fun onBind(intent: Intent?) = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        running = this
        if (intent == null && session == null) {
            // START_STICKY after process loss. Never replay an expired or dismissed class.
            LakesideWidgetBridge.executor.execute {
                if (destroyed) return@execute
                restoring = true
                try {
                    CourseReminders.reconcile(applicationContext, force = true)
                } finally {
                    restoring = false
                    handler.post { promote(startId) }
                }
            }
        } else {
            promote(startId)
        }
        return START_STICKY
    }

    private fun promote(startId: Int) {
        if (destroyed) return
        val active = session
        if (active == null) {
            stopSelf(startId)
            return
        }
        val id = CourseNotifications.id(active.item.upcoming)
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(id, active.notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            } else {
                startForeground(id, active.notification)
            }
            schedule()
        } catch (error: Exception) {
            Log.w("LakesideReminder", "Keeping the system countdown without live progress", error)
            LakesideWidgetBridge.executor.execute {
                if (active === session) {
                    session = null
                    CourseNotifications(applicationContext).restoreCountdown(active.item, active.notification)
                }
            }
            stopSelf(startId)
        }
    }

    override fun onDestroy() {
        if (running === this) running = null
        destroyed = true
        handler.removeCallbacks(update)
        super.onDestroy()
    }
}
