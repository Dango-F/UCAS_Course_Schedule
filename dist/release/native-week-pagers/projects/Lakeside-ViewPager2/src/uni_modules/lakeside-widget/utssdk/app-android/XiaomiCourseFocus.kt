package com.lakeside.widget

import android.app.Notification
import android.content.Context
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import org.json.JSONObject

// Xiaomi's public focus protocol. Ask the OS for this package's permission off the UI thread.
// Other devices and unapproved packages keep the same ordinary Android notification.
internal object XiaomiCourseFocus {
    private const val PICTURE = "miui.focus.pic_lakeside"

    fun allowedVersion(context: Context): Int {
        try {
            val resolver = context.contentResolver
            val version = Settings.System.getInt(resolver, "notification_focus_protocol", 0)
            if (version < 2) return 0
            val check = Bundle().apply { putString("package", context.packageName) }
            val grant = resolver.call(Uri.parse("content://miui.statusbar.notification.public"), "canShowFocus", null, check)
            return if (grant?.getBoolean("canShowFocus", false) == true) version else 0
        } catch (_: Exception) {
            // A missing/blocked provider must not disable Android's own Live Updates.
            return 0
        }
    }

    fun attach(context: Context, notification: Notification, icon: Int, item: CourseNotice, now: Long, version: Int) {
        val course = item.course
        val seconds = (((item.liveChangeAt ?: item.until) - now + 999) / 1000).coerceAtLeast(1)
        val grouped = item.courses.size > 1
        val short = if (grouped) item.groupTitle else if (item.upcoming) "即将上课" else "上课中"
        val time = if (item.upcoming) course.startTime else course.endTime
        val boundary = if (item.upcoming) "$time 上课" else "$time 下课"
        val heading = if (grouped) item.groupTitle else course.name
        val details = if (grouped) item.groupDetails else "${course.reminderPeople} · $boundary"
        val params = JSONObject().put("protocol", 1).put("business", "course")
            .put("updatable", true).put("enableFloat", false).put("islandFirstFloat", false)
            .put("filterWhenNoPermission", false).put("timeout", (seconds + 59) / 60)
            .put("ticker", short).put("tickerPic", PICTURE)
            .put("baseInfo", JSONObject().put("type", 2).put("title", heading.take(64)).put("content", details.take(100)))
        if (version >= 3) {
            val picture = JSONObject().put("type", 1).put("pic", PICTURE)
            val label = if (grouped) item.groupTitle else item.chipRoom ?: course.location.trim().ifBlank { short }
            val title = JSONObject().put("title", label)
            val left = JSONObject().put("type", 1).put("picInfo", picture).put("textInfo", title)
            val big = JSONObject().put("imageTextInfoLeft", left)
            if (item.upcoming) {
                // HyperOS template 6. The OS draws mm:ss from the start timestamp,
                // so a late alarm or another render never restarts the countdown.
                val timer = JSONObject().put("timerType", -3).put("timerWhen", item.until)
                    .put("timerTotal", 0L).put("timerSystemCurrent", now)
                big.put("sameWidthDigitInfo", JSONObject().put("timerInfo", timer))
            } else {
                title.put("content", item.endChipText)
                big.put("picInfo", picture)
            }
            params.put("param_island", JSONObject().put("islandProperty", 1).put("islandTimeout", seconds)
                .put("bigIslandArea", big).put("smallIslandArea", JSONObject().put("picInfo", picture)))
        }
        notification.extras.putBundle("miui.focus.pics", Bundle().apply {
            putParcelable(PICTURE, Icon.createWithResource(context, icon))
        })
        notification.extras.putString("miui.focus.param", JSONObject().put("param_v2", params).toString())
    }
}
