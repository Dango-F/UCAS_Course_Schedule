package com.lakeside.widget

internal const val DEFAULT_REMINDER_MINUTES = 30

/** One ordinary heads-up and one quiet live notification, independent of launcher widgets. */
internal data class ReminderOptions(val before: Boolean, val live: Boolean, val minutes: Int) {
    init { require(minutes in listOf(5, 10, 15, 30)) }
    val enabled get() = before || live
}

internal val WidgetCourse.reminderLocation get() = location.trim().ifBlank { "地点待确认" }
internal val WidgetCourse.reminderTime get() = "$startTime–$endTime"

internal enum class CourseIndicator { UPCOMING, PROGRESS, CONFLICT }

internal const val LIVE_LEAD = 10 * 60_000L
internal const val CHIP_PHASE = 5_000L
private const val COUNTDOWN_ONLY = 60_000L

internal data class CourseNotice(
    val courses: List<WidgetCourse>, val upcoming: Boolean, val requestLive: Boolean = !upcoming
) {
    val course get() = courses.first()
    val location get() = course.reminderLocation
    // Upcoming lessons are ordered by start. Several may be inside the lead
    // window without overlapping. Active lessons always overlap at 'now'.
    private val overlap get() = courses.size > 1 && (!upcoming || courses.zipWithNext().any { (a, b) -> b.start < a.end })
    val indicator get() = when {
        overlap -> CourseIndicator.CONFLICT
        upcoming -> CourseIndicator.UPCOMING
        else -> CourseIndicator.PROGRESS
    }
    val groupTitle get() = if (overlap) "${courses.size} 堂课冲突" else "${courses.size} 堂课"
    private companion object {
        const val MAX_COLUMNS = 3
        val building = Regex("""^教([一二三四五六七八九十0-9]+)楼(?=[A-Za-z0-9])""")
    }
    val visibleCourses get() = courses.take(MAX_COLUMNS)
    val groupDetails get() = visibleCourses.joinToString("\n") {
        "${it.name}  ${it.reminderLocation}  ${it.reminderTime}"
    }
    val secondaryText: String get() {
        val teacher = WidgetText.teacherSummary(course.teacher)
        return when (teacher) {
            "教师待确认", "待确认", "待定", "暂无", "未安排", "未知", "无", "-", "—" -> when {
                course.startSection == 0 -> "共 ${(course.end - course.start) / 60_000L} 分钟"
                course.startSection == course.endSection -> "第 ${course.startSection} 节"
                else -> "第 ${course.startSection}–${course.endSection} 节"
            }
            else -> teacher
        }
    }
    val until get() = if (upcoming) course.start else course.end
    // Keep the time first and the entire label within seven characters. System UI
    // handles overflow (MagicOS scrolls it) without posting animation frames.
    val endChipText get() = course.endTime.removePrefix("0") + "下课"

    // Do not name one room when several courses are in conflict. Keep the full
    // location in the expanded notification and use only unambiguous short forms here.
    val chipRoom: String? = if (!upcoming || !requestLive || overlap) null else
        course.location.filterNot { it.isWhitespace() }
            .replace(building, "教$1")
            .takeUnless { it in listOf("", "地点待确认", "教室待确认", "待确认", "待定", "暂无", "未知", "-", "—") }

    // A null label lets Android draw its own running chronometer. Use an absolute
    // phase origin so late ticks do not accumulate error or move the last minute.
    fun chipText(now: Long, visibleFrom: Long = until - LIVE_LEAD): String? {
        if (!requestLive) return null
        if (!upcoming) return endChipText
        if (maxOf(now, visibleFrom) >= until - COUNTDOWN_ONLY) return null
        val phase = (now - visibleFrom).coerceAtLeast(0) / CHIP_PHASE
        return if (phase % 2 == 0L) chipRoom else null
    }

    fun nextChipChangeAt(now: Long, visibleFrom: Long = until - LIVE_LEAD): Long {
        val cutoff = until - COUNTDOWN_ONLY
        if (chipRoom == null || maxOf(now, visibleFrom) >= cutoff) return until
        val phase = (now - visibleFrom).coerceAtLeast(0) / CHIP_PHASE
        val next = visibleFrom + (phase + 1) * CHIP_PHASE
        if (next < cutoff) return next
        return if (phase % 2 == 0L) cutoff else until
    }

    // The icon and the camera cutout leave room for only a short status.
    fun status(percent: Int): String = when {
        courses.size > MAX_COLUMNS -> groupTitle
        upcoming -> if (overlap) "即将上课·冲突" else "即将上课"
        overlap -> "课程冲突 · $percent%"
        else -> "正在上课 · $percent%"
    }
    // Stable across edits to the room or title. A rescheduled lesson gets a new identity.
    val key get() = courses.joinToString("|") { "${it.start}/${it.id}" }

    // A continuous meeting includes its short breaks. Always derive progress from wall time.
    fun percent(now: Long): Int {
        val duration = course.end - course.start
        return ((now - course.start).coerceIn(0L, duration) * 100L / duration).toInt()
    }

    // Ceiling division gives the first millisecond at which the displayed percent changes.
    fun nextProgressAt(now: Long, visibleFrom: Long = now): Long {
        val duration = course.end - course.start
        if (now >= course.end) return course.end
        val next = if (duration < 100_000L) {
            // Limit very short events to one update per second, aligned to their start.
            course.start + ((now - course.start) / 1000L + 1) * 1000L
        } else {
            course.start + (duration * (percent(now) + 1) + 99L) / 100L
        }
        return maxOf(next, visibleFrom).coerceAtMost(course.end)
    }
}

internal data class CourseReminderPlan(
    val upcoming: CourseNotice? = null, val current: CourseNotice? = null, val nextAt: Long? = null
) {
    companion object {
        fun at(snapshot: WidgetSnapshot?, options: ReminderOptions, now: Long): CourseReminderPlan {
            if (!options.enabled || snapshot?.semester?.confirmed != true) return CourseReminderPlan()
            val lead = options.minutes * 60_000L
            val upcoming = mutableListOf<WidgetCourse>()
            val current = mutableListOf<WidgetCourse>()
            var next = Long.MAX_VALUE
            for (course in snapshot.courses) {
                if (course.end <= now) continue
                if (now < course.start) {
                    if (options.before) {
                        val due = course.start - lead
                        if (due > now) next = minOf(next, due) else upcoming.add(course)
                    }
                    // At start, retire the pre-class reminder even if live tracking is off.
                    if (options.live || options.before && now >= course.start - lead) next = minOf(next, course.start)
                } else if (options.live) {
                    current.add(course)
                    next = minOf(next, course.end)
                }
            }
            // Only request a chip for an imminent class, and never compete with a class
            // already in progress. A 15/30 minute lead still alerts just once.
            val prep = upcoming.takeIf { it.isNotEmpty() }?.sortedBy { it.start }?.let {
                val imminentAt = it.first().start - LIVE_LEAD
                val canShow = options.live && current.isEmpty()
                if (canShow && now < imminentAt) next = minOf(next, imminentAt)
                CourseNotice(it, upcoming = true, requestLive = canShow && now >= imminentAt)
            }
            // Only the countdown and tracker follow the first class to end.
            val live = current.takeIf { it.isNotEmpty() }?.let { rows ->
                CourseNotice(rows.sortedBy { it.end }, upcoming = false)
            }
            return CourseReminderPlan(prep, live, next.takeUnless { it == Long.MAX_VALUE })
        }
    }
}
