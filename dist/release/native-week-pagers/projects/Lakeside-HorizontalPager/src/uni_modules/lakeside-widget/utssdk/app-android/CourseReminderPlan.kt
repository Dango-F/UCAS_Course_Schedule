package com.lakeside.widget

internal const val DEFAULT_REMINDER_MINUTES = 30
internal const val DEFAULT_COUNTDOWN_MINUTES = 10
internal const val DEFAULT_LIVE_MINUTES = 10
internal const val LIVE_FULL_CLASS = -1
internal const val MAX_REMINDER_MINUTES = 60

/** One ordinary heads-up and one quiet live notification, independent of launcher widgets. */
internal data class ReminderOptions(
    val before: Boolean, val live: Boolean, val minutes: Int,
    val countdownMinutes: Int = DEFAULT_COUNTDOWN_MINUTES,
    val pinBefore: Boolean = true, val lockDetails: Boolean = true,
    val liveStartMinutes: Int = DEFAULT_LIVE_MINUTES, val liveEndMinutes: Int = DEFAULT_LIVE_MINUTES
) {
    init {
        require(minutes in 1..MAX_REMINDER_MINUTES)
        require(countdownMinutes in 0..MAX_REMINDER_MINUTES)
        require(liveStartMinutes in LIVE_FULL_CLASS..MAX_REMINDER_MINUTES)
        require(liveEndMinutes in 0..MAX_REMINDER_MINUTES)
    }
    val countdown get() = minOf(countdownMinutes, minutes)
    val enabled get() = before || live
}

internal val WidgetCourse.reminderLocation get() = location.trim().ifBlank { "地点待确认" }
internal val WidgetCourse.reminderTime get() = "$startTime–$endTime"
internal val WidgetCourse.reminderTeacher get() = WidgetText.teacherSummary(teacher).takeUnless {
    it in listOf("教师待确认", "待确认", "待定", "暂无", "未安排", "未知", "无", "-", "—")
}.orEmpty()
internal val WidgetCourse.reminderPeople get() = listOf(reminderLocation, reminderTeacher)
    .filter { it.isNotBlank() }.joinToString(" · ")

private val teachingBuilding = Regex("""^教([一二三四五六七八九十0-9]+)楼(?=[A-Za-z0-9])""")
private val WidgetCourse.shortRoom get() = location.filterNot { it.isWhitespace() }
    .replace(teachingBuilding, "教$1")

// Preserve the room number in narrow conflict columns. Never leave a dangling
// separator or a single fragment of a teacher's name.
internal fun WidgetCourse.reminderColumn(fits: (String) -> Boolean): String {
    val full = reminderPeople
    if (fits(full)) return full
    val room = shortRoom.ifEmpty { reminderLocation }
    val teacher = reminderTeacher
    if (teacher.isNotEmpty()) {
        val compact = "$room $teacher"
        if (fits(compact)) return compact
        // A three-column ProgressStyle uses a larger font than the countdown.
        // A hair space can retain both fields when the room ends in a number.
        if (room.last().isDigit()) {
            val narrow = "$room\u200A$teacher"
            if (fits(narrow)) return narrow
        }
    }
    return if (fits(reminderLocation)) reminderLocation else room
}

internal enum class CourseIndicator { UPCOMING, PROGRESS, CONFLICT }

internal const val CHIP_PHASE = 5_000L
private const val COUNTDOWN_ONLY = 60_000L

internal data class CourseNotice(
    val courses: List<WidgetCourse>, val upcoming: Boolean, val requestLive: Boolean = !upcoming,
    val countdownMinutes: Int = DEFAULT_COUNTDOWN_MINUTES,
    val liveChangeAt: Long? = null,
    private val inSeparateClosingWindow: Boolean = false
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
    }
    val visibleCourses get() = courses.take(MAX_COLUMNS)
    val groupDetails get() = visibleCourses.joinToString("\n") {
        "${it.name}  ${it.reminderPeople}  ${it.reminderTime}"
    }
    val secondaryText get() = course.reminderTeacher
    val details get() = if (courses.size > 1) groupDetails else "${course.reminderPeople} · ${course.reminderTime}"
    val until get() = if (upcoming) course.start else course.end
    val countdownStart get() = course.start - countdownMinutes * 60_000L
    // Keep the time first and the entire label within seven characters. System UI
    // handles overflow (MagicOS scrolls it) without posting animation frames.
    val endChipText get() = course.endTime.removePrefix("0") + "下课"

    // Do not name one room when several courses are in conflict. Keep the full
    // location in the expanded notification and use only unambiguous short forms here.
    val chipRoom: String? = if (!upcoming || !requestLive || overlap) null else
        course.shortRoom
            .takeUnless { it in listOf("", "地点待确认", "教室待确认", "待确认", "待定", "暂无", "未知", "-", "—") }

    // A null label lets Android draw its own running chronometer. Use an absolute
    // phase origin so late ticks do not accumulate error or move the last minute.
    fun chipText(now: Long, visibleFrom: Long = countdownStart): String? {
        if (!requestLive) return null
        if (!upcoming) return endChipText
        if (maxOf(now, visibleFrom) >= until - COUNTDOWN_ONLY) return null
        val phase = (now - visibleFrom).coerceAtLeast(0) / CHIP_PHASE
        return if (phase % 2 == 0L) chipRoom else null
    }

    fun nextChipChangeAt(now: Long, visibleFrom: Long = countdownStart): Long {
        val cutoff = until - COUNTDOWN_ONLY
        if (chipRoom == null || maxOf(now, visibleFrom) >= cutoff) return until
        val phase = (now - visibleFrom).coerceAtLeast(0) / CHIP_PHASE
        val next = visibleFrom + (phase + 1) * CHIP_PHASE
        if (next < cutoff) return next
        return if (phase % 2 == 0L) cutoff else until
    }

    // The icon and the camera cutout leave room for only a short status.
    fun status(percent: Int, compactHeader: Boolean = false): String = when {
        courses.size > MAX_COLUMNS -> groupTitle
        upcoming && requestLive && compactHeader && courses.size == 1 -> "湖畔 · 即将上课"
        upcoming -> if (overlap) "即将上课·冲突" else "即将上课"
        overlap -> "课程冲突 · $percent%"
        else -> "正在上课 · $percent%"
    }
    // Stable across edits to the room or title. A rescheduled lesson gets a new identity.
    val identities get() = courses.map { "${it.start}/${it.id}" }.toSet()
    val key get() = identities.joinToString("|")
    // A dismissal lasts through the gap. Only a new display window gets a
    // fresh dismissal key, keeping the lesson identity and progress intact.
    val dismissalKey get() = when {
        upcoming && requestLive -> "countdown|$key"
        inSeparateClosingWindow -> "closing|$key"
        else -> key
    }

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
            // already in progress. Keep the next class's ordinary alert independent.
            val prep = upcoming.takeIf { it.isNotEmpty() }?.sortedBy { it.start }?.let {
                val imminentAt = it.first().start - options.countdown * 60_000L
                val canShow = options.live && options.countdown > 0 && current.isEmpty()
                if (canShow && now < imminentAt) next = minOf(next, imminentAt)
                CourseNotice(it, upcoming = true, requestLive = canShow && now >= imminentAt, countdownMinutes = options.countdown)
            }
            val live = current.takeIf { it.isNotEmpty() }?.let { rows ->
                val notice = currentNotice(rows.sortedBy { it.end }, options, now)
                notice.liveChangeAt?.let { next = minOf(next, it) }
                notice
            }
            return CourseReminderPlan(prep, live, next.takeUnless { it == Long.MAX_VALUE })
        }

        private fun currentNotice(rows: List<WidgetCourse>, options: ReminderOptions, now: Long): CourseNotice {
            if (options.liveStartMinutes == LIVE_FULL_CLASS) return CourseNotice(rows, upcoming = false)
            // All rows are active now. Until the first end (or another course
            // starts), their combined windows have at most one gap.
            val firstEnd = rows.first().end
            val openingEnd = rows.maxOf { it.start } + options.liveStartMinutes * 60_000L
            val closingStart = firstEnd - options.liveEndMinutes * 60_000L
            val show = now < openingEnd || now >= closingStart
            val change = when {
                openingEnd >= closingStart || now >= closingStart -> null
                now < openingEnd -> openingEnd
                closingStart < firstEnd -> closingStart
                else -> null
            }
            return CourseNotice(rows, upcoming = false, requestLive = show, liveChangeAt = change,
                inSeparateClosingWindow = openingEnd < closingStart && now >= closingStart)
        }
    }
}
