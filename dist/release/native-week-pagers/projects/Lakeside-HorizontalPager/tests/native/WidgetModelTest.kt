package com.lakeside.widget

import org.json.JSONObject
import java.io.File
import java.util.TimeZone

fun main(args: Array<String>) {
    val raw = File(args[0]).readText()
    val snapshot = WidgetSnapshot.parse(raw)
    fun at(date: String, time: String): Long = WidgetClock.midnight(date) + (time.substring(0, 2).toInt() * 60L + time.substring(3).toInt()) * 60000L
    var checks = 0
    fun test(label: String, block: () -> Unit) { block(); checks++; println("PASS $label") }
    test("Cross-language semester contract and ordering") {
        check(snapshot.courses.size > 20)
        check(snapshot.courses.zipWithNext().all { (a, b) -> a.start <= b.start })
    }
    val tracked = snapshot.courses.first().copy(start = at("2026-10-12", "08:30"), end = at("2026-10-12", "11:10"))
    val evening = tracked.copy(id = "evening", start = at("2026-10-12", "18:30"), end = at("2026-10-12", "21:00"))
    val reminderDay = snapshot.copy(courses = listOf(tracked, evening))
    val both = ReminderOptions(true, true, 10)
    fun reminder(time: String, options: ReminderOptions = both, data: WidgetSnapshot? = reminderDay) =
        CourseReminderPlan.at(data, options, at("2026-10-12", time))
    test("No reminders for disabled, empty or unconfirmed schedules") {
        check(reminder("08:25", ReminderOptions(false, false, 10)) == CourseReminderPlan())
        check(reminder("08:25", data = null) == CourseReminderPlan())
        check(reminder("08:25", data = reminderDay.copy(semester = snapshot.semester!!.copy(confirmed = false))) == CourseReminderPlan())
        check(reminder("08:25", data = snapshot.copy(courses = emptyList())) == CourseReminderPlan())
    }
    test("A long lead alerts once, then requests a live countdown only when imminent") {
        check(DEFAULT_REMINDER_MINUTES == 30)
        val early = both.copy(minutes = DEFAULT_REMINDER_MINUTES)
        val first = reminder("08:00", early)
        check(first.upcoming?.requestLive == false && first.nextAt == at("2026-10-12", "08:20"))
        val soon = reminder("08:20", early)
        check(soon.upcoming?.requestLive == true && soon.upcoming.key == first.upcoming.key)
        check(soon.nextAt == tracked.start)
        check(reminder("08:25", both.copy(live = false)).upcoming?.requestLive == false)
        val prior = tracked.copy(id = "prior", start = tracked.start - 3600000L, end = tracked.start - 60000L)
        val busy = reminder("08:25", data = reminderDay.copy(courses = listOf(prior, tracked)))
        check(busy.current?.requestLive == true && busy.upcoming?.requestLive == false && busy.nextAt == prior.end)
    }
    test("Lead time, class begin, uninterrupted block, long break and final end") {
        check(reminder("08:19").nextAt == at("2026-10-12", "08:20"))
        val prep = reminder("08:20")
        check(prep.upcoming?.until == tracked.start && prep.current == null && prep.nextAt == tracked.start)
        check(reminder("08:30").upcoming == null && reminder("08:30").current?.until == tracked.end)
        check(reminder("09:15").nextAt == at("2026-10-12", "11:00"))
        check(reminder("11:10") == CourseReminderPlan(nextAt = at("2026-10-12", "18:20")))
        check(reminder("18:30").current?.course == evening)
        check(reminder("21:00") == CourseReminderPlan())
    }
    test("The chip shows twice without replacing the course or resetting its progress") {
        check(both.lockDetails && both.liveStartMinutes == 10 && both.liveEndMinutes == 10)
        val options = both.copy(liveEndMinutes = 5)
        val openingEnd = tracked.start + 10 * 60000L
        val closingStart = tracked.end - 5 * 60000L
        fun checkPhase(whenMs: Long, visible: Boolean, next: Long) {
            val plan = CourseReminderPlan.at(reminderDay, options, whenMs)
            val item = plan.current!!
            check(item.requestLive == visible && plan.nextAt == next)
            check(item.until == tracked.end && item.liveChangeAt == next.takeIf { it < tracked.end })
            check((item.chipText(whenMs) != null) == visible)
            check(item.key == CourseNotice(listOf(tracked), false).key)
        }
        checkPhase(tracked.start, true, openingEnd)
        checkPhase(openingEnd - 1, true, openingEnd)
        checkPhase(openingEnd, false, closingStart)
        checkPhase(closingStart - 1, false, closingStart)
        checkPhase(closingStart, true, tracked.end)
        checkPhase(tracked.end - 1, true, tracked.end)
        check(reminder("11:06", options).current!!.percent(at("2026-10-12", "11:06")) == 97)
        check(reminder("11:10", options).current == null)
    }
    test("Dismissing a live reminder hides the gap but permits one separate closing window") {
        val lesson = tracked.copy(end = tracked.start + 45 * 60_000L)
        val day = reminderDay.copy(courses = listOf(lesson))
        fun current(elapsed: Long) = CourseReminderPlan.at(day, both, lesson.start + elapsed).current!!
        val hidden = current(3 * 60_000L).dismissalKey
        val closingAt = 35 * 60_000L
        check(current(9 * 60_000L).dismissalKey == hidden)
        check(current(10 * 60_000L).dismissalKey == hidden)
        check(current(closingAt - 1).dismissalKey == hidden)
        check(current(closingAt - 1).liveChangeAt == lesson.start + closingAt)
        val closing = current(closingAt)
        check(closing.requestLive && closing.dismissalKey != hidden)
        check(closing.percent(lesson.start + closingAt) == 77)
        check(current(45 * 60_000L - 1).dismissalKey == closing.dismissalKey)
        check(reminder("18:30").current!!.dismissalKey != closing.dismissalKey)
    }
    test("Short and touching windows keep the chip continuous; optional windows do not arm unused alarms") {
        for (duration in listOf(5, 19, 20)) {
            val short = tracked.copy(end = tracked.start + duration * 60000L)
            val data = reminderDay.copy(courses = listOf(short))
            val plan = CourseReminderPlan.at(data, both, tracked.start)
            check(plan.current!!.requestLive && plan.nextAt == short.end)
            val last = CourseReminderPlan.at(data, both, short.end - 1).current!!
            check(last.dismissalKey == plan.current.dismissalKey)
        }
        val onlyEnd = both.copy(liveStartMinutes = 0, liveEndMinutes = 5)
        val onlyStart = both.copy(liveEndMinutes = 0)
        check(reminder("08:30", onlyEnd).current?.requestLive == false)
        check(reminder("08:30", onlyEnd).nextAt == tracked.end - 5 * 60000L)
        check(reminder("11:05", onlyEnd).current?.requestLive == true)
        check(reminder("11:05", onlyEnd).current!!.dismissalKey != reminder("08:30", onlyEnd).current!!.dismissalKey)
        check(reminder("08:30", onlyStart).current?.requestLive == true)
        check(reminder("11:06", onlyStart).current?.requestLive == false)
        check(reminder("08:40", onlyStart).nextAt == tracked.end)
        check(reminder("11:05", onlyStart).current!!.dismissalKey == reminder("08:30", onlyStart).current!!.dismissalKey)
        val shade = reminder("08:30", onlyStart.copy(liveStartMinutes = 0))
        check(shade.current?.requestLive == false && shade.nextAt == tracked.end)
        val fullClass = both.copy(liveStartMinutes = LIVE_FULL_CLASS)
        val full = reminder("09:30", fullClass)
        check(full.current?.requestLive == true && full.nextAt == tracked.end)
        check(full.current.dismissalKey == reminder("11:09", fullClass).current!!.dismissalKey)
        check(runCatching { both.copy(liveStartMinutes = -2) }.isFailure)
        check(runCatching { both.copy(liveEndMinutes = -1) }.isFailure)
        check(runCatching { both.copy(liveEndMinutes = 61) }.isFailure)
    }
    test("Independent alert and countdown windows down to one minute") {
        val early = both.copy(minutes = 30, countdownMinutes = 20)
        check(reminder("07:59", early).nextAt == tracked.start - 30 * 60_000L)
        val first = reminder("08:00", early)
        check(!first.upcoming!!.requestLive && first.nextAt == tracked.start - 20 * 60_000L)
        val countdown = reminder("08:10", early).upcoming!!
        check(countdown.requestLive && countdown.countdownStart == tracked.start - 20 * 60_000L)
        check(countdown.key == first.upcoming.key && countdown.dismissalKey != first.upcoming.dismissalKey)
        check(reminder("08:21", early).upcoming!!.dismissalKey == countdown.dismissalKey)
        check(reminder("08:15", early.copy(countdownMinutes = 15)).upcoming!!.requestLive)
        for (n in 1..60) {
            val settings = early.copy(minutes = n, countdownMinutes = 60)
            val alert = tracked.start - n * 60_000L
            check(CourseReminderPlan.at(reminderDay, settings, alert - 1).nextAt == alert)
            val prep = CourseReminderPlan.at(reminderDay, settings, alert).upcoming!!
            check(prep.requestLive && prep.countdownStart == alert)
            if (n == 1) check(prep.chipText(alert) == null)
        }
        val noChip = early.copy(countdownMinutes = 0)
        check(reminder("08:01", noChip).nextAt == tracked.start)
        check(!reminder("08:29", noChip).upcoming!!.requestLive)
        check(reminder("08:30", noChip).current != null)
        check(runCatching { early.copy(minutes = 0) }.isFailure)
        check(runCatching { early.copy(countdownMinutes = -1) }.isFailure)
    }
    test("Consecutive lessons keep the first tracker until the break and hand over without a duplicate alert") {
        val next = evening.copy(start = tracked.end + 5 * 60_000L, end = tracked.end + 50 * 60_000L)
        val day = reminderDay.copy(courses = listOf(tracked, next))
        val options = both.copy(minutes = 30, countdownMinutes = 20)
        val during = reminder("10:45", options, day)
        check(during.current?.course == tracked && during.upcoming?.course == next)
        check(!during.upcoming!!.requestLive && during.nextAt == tracked.end - 10 * 60000L)
        check(during.current!!.requestLive.not())
        val closing = reminder("11:00", options, day)
        check(closing.current!!.requestLive && !closing.upcoming!!.requestLive && closing.nextAt == tracked.end)
        val rest = reminder("11:10", options, day)
        check(rest.current == null && rest.upcoming!!.requestLive && rest.upcoming.key == during.upcoming.key)
        check(rest.nextAt == next.start && reminder("11:15", options, day).current?.course == next)
        val backToBack = day.copy(courses = listOf(tracked, next.copy(start = tracked.end)))
        check(reminder("11:09", options, backToBack).upcoming?.requestLive == false)
        val handover = reminder("11:10", options, backToBack)
        check(handover.upcoming == null && handover.current?.course?.id == next.id)
    }
    test("Pre-class and live reminders show the selected meeting's room or the pending location") {
        val morning = tracked.copy(location = "  教二楼104  ")
        val late = evening.copy(location = " ")
        val data = reminderDay.copy(courses = listOf(morning, late))
        check(reminder("08:25", data = data).upcoming!!.location == "教二楼104")
        check(reminder("09:00", data = data).current!!.location == "教二楼104")
        check(reminder("18:30", data = data).current!!.location == "地点待确认")
        val moved = data.copy(courses = listOf(morning.copy(location = "教一楼207"), late))
        check(reminder("09:00", data = moved).current!!.location == "教一楼207")
    }
    test("Chip alternates every five seconds without drifting or resetting the class clock") {
        val course = tracked.copy(location = " 教二楼 104 ", endTime = "11:10")
        val prep = CourseNotice(listOf(course), upcoming = true, requestLive = true)
        val start = course.start
        for (lead in listOf(5, 10)) {
            val first = start - lead * 60_000L
            for (elapsed in 0 until lead * 60) {
                val now = first + elapsed * 1000
                val room = elapsed < (lead - 1) * 60 && elapsed % 10 < 5
                check(prep.chipText(now) == (if (room) "教二104" else null))
                check(prep.chipText(now) == prep.chipText(now + 999))
                val next = prep.nextChipChangeAt(now)
                check(next in (now + 1)..start)
                if (next < start) {
                    check(next - now <= 5000L && prep.chipText(next) != prep.chipText(now))
                } else check(start - now <= 65000L)
            }
        }
        check(prep.chipText(start - 60_000L) == null)
        check(prep.nextChipChangeAt(start - 60_000L) == start)
        val active = CourseNotice(listOf(course), upcoming = false)
        check(active.chipText(start) == "11:10下课")
        check(active.chipText((start + course.end) / 2) == "11:10下课")
        check(prep.until == start && active.until == course.end && course.location == " 教二楼 104 ")
    }
    test("The collapsed end label stays intact across progress updates and leaves expanded times unchanged") {
        for ((end, label) in listOf("00:05" to "0:05下课", "09:15" to "9:15下课", "16:10" to "16:10下课")) {
            val lesson = tracked.copy(endTime = end)
            val item = CourseNotice(listOf(lesson), upcoming = false)
            check(item.indicator == CourseIndicator.PROGRESS)
            check(item.chipText(lesson.start) == label && item.chipText(lesson.end - 1) == label)
            check(label.length <= 7 && item.course.reminderTime.endsWith(end))
            check(item.copy(requestLive = false).chipText(lesson.start) == null)
        }
    }
    test("The first room phase starts after the banner and never delays the final minute") {
        val prep = CourseNotice(listOf(tracked.copy(location = "教二楼104")), upcoming = true, requestLive = true)
        val first = tracked.start - 90000L
        val visible = first + 5000L
        check(prep.nextChipChangeAt(first, visible) == first + 10000L)
        check(prep.chipText(visible + 4999L, visible) == "教二104")
        check(prep.chipText(visible + 5000L, visible) == null)
        check(prep.chipText(visible + 10000L, visible) == "教二104")
        check(prep.chipText(tracked.start - 60001L, visible) == "教二104")
        check(prep.chipText(tracked.start - 60000L, visible) == null)
        check(prep.nextChipChangeAt(tracked.start - 60001L, visible) == tracked.start - 60000L)
        check(prep.nextChipChangeAt(tracked.start - 60000L, visible) == tracked.start)
        check(prep.chipText(tracked.start - 62000L, tracked.start - 57000L) == null)
    }
    test("Missing rooms, conflicts and non-live alerts never cycle") {
        val now = tracked.start - 300000L
        val a = tracked.copy(location = "教一楼207")
        val pre = CourseNotice(listOf(a), upcoming = true, requestLive = true)
        for (notice in listOf(pre.copy(requestLive = false), pre.copy(courses = listOf(a, a.copy(id = "other", location = "教二104"))),
            pre.copy(courses = listOf(a.copy(location = ""))), pre.copy(courses = listOf(a.copy(location = "地点待确认"))))) {
            check(notice.chipText(now) == null && notice.nextChipChangeAt(now) == tracked.start)
        }
        check(pre.chipText(now) == "教一207")
        check(pre.copy(courses = listOf(a.copy(location = "A-301"))).chipText(now) == "A-301")
    }
    test("Both reminder phases follow the teacher for this particular meeting") {
        val morning = tracked.copy(teacher = "周晓飞、李志红")
        val late = evening.copy(teacher = " 胡玥 ")
        val day = reminderDay.copy(courses = listOf(morning, late))
        check(reminder("08:25", data = day).upcoming!!.secondaryText == "周晓飞等")
        check(reminder("09:00", data = day).current!!.secondaryText == "周晓飞等")
        check(reminder("18:30", data = day).current!!.secondaryText == "胡玥")
    }
    test("Plain notification includes the teacher and never substitutes sections or duration") {
        val meeting = tracked.copy(teacher = "教师待确认", startSection = 12, endSection = 13, location = "教二楼104")
        for (before in listOf(true, false)) {
            val missing = CourseNotice(listOf(meeting), upcoming = before)
            check(missing.secondaryText.isEmpty() && !missing.details.contains("节"))
            val actual = missing.copy(courses = listOf(meeting.copy(teacher = "周晓飞、张老师")))
            check(actual.details == "教二楼104 · 周晓飞等 · ${meeting.reminderTime}")
            check(missing.copy(courses = listOf(meeting.copy(teacher = "", startSection = 0, endSection = 0))).secondaryText.isEmpty())
        }
    }
    test("Only a live capsule uses the compact header, including for temporary activities") {
        val event = tracked.copy(name = "test · 活动", teacher = "", location = "",
            startSection = 0, endSection = 0, startTime = "21:57", endTime = "22:04")
        val plain = CourseNotice(listOf(event), upcoming = true)
        check(plain.status(0, compactHeader = true) == "即将上课")
        check(plain.details == "地点待确认 · 21:57–22:04")
        val live = plain.copy(requestLive = true)
        check(live.status(0) == "即将上课")
        check(live.status(0, compactHeader = true) == "湖畔 · 即将上课")
        check(live.copy(upcoming = false).status(74, compactHeader = true) == "正在上课 · 74%")
        check(live.copy(courses = listOf(event, event.copy(id = "b")))
            .status(0, compactHeader = true) == "即将上课·冲突")
    }
    test("Narrow columns keep the room number and include only complete teacher names") {
        val meeting = tracked.copy(teacher = "周晓飞", location = "教二楼104")
        check(meeting.reminderColumn { true } == "教二楼104 · 周晓飞")
        check(meeting.reminderColumn { it.length <= 9 } == "教二104 周晓飞")
        check(meeting.reminderColumn { ' ' !in it } == "教二104\u200A周晓飞")
        check(meeting.reminderColumn { it.length <= 6 } == "教二楼104")
        check(meeting.reminderColumn { it.length <= 5 } == "教二104")
        check(meeting.copy(location = "", teacher = "").reminderColumn { false } == "地点待确认")
        check(meeting.reminderPeople == "教二楼104 · 周晓飞")
    }
    test("Every class starts at zero and reaches the middle at its own halftime") {
        val otherDay = tracked.copy(id = "other day", date = "2026-10-11",
            start = tracked.start - 86400000L, end = tracked.end - 86400000L)
        val data = reminderDay.copy(courses = listOf(otherDay, tracked, evening))
        val first = reminder("08:30", data = data).current!!
        check(first.percent(tracked.start - 1) == 0 && first.percent(tracked.start) == 0)
        check(first.percent(at("2026-10-12", "09:50")) == 50)
        check(first.percent(tracked.end - 1) == 99 && first.percent(tracked.end) == 100)
        val second = reminder("19:45", data = data).current!!
        check(second.percent(evening.start) == 0)
        check(second.percent(at("2026-10-12", "19:45")) == 50)
        check(second.percent(evening.end + 1L) == 100)
    }
    test("The second lesson from 20:11 to 21:00 crosses 50 percent at 20:35:30") {
        val lesson = evening.copy(start = at("2026-10-12", "20:11"))
        val live = reminder("20:21", data = reminderDay.copy(courses = listOf(tracked, lesson))).current!!
        check(live.percent(lesson.start + 617400L) == 21)
        val midpoint = at("2026-10-12", "20:35") + 30000L
        check(live.nextProgressAt(midpoint - 1) == midpoint && live.percent(midpoint) == 50)
        for (p in 1..100) {
            val boundary = lesson.start + (lesson.end - lesson.start) * p / 100
            check(live.nextProgressAt(boundary - 1) == boundary && live.percent(boundary) == p)
        }
    }
    test("Let the initial progress banner close once without delaying later ticks or the class end") {
        val start = tracked.start
        val visible = start + 6500L
        val live = CourseNotice(listOf(tracked.copy(end = start + 60000L)), upcoming = false)
        check(live.nextProgressAt(start, visible) == visible)
        check(live.percent(visible) == 10 && live.nextProgressAt(visible, visible) == start + 7000L)
        check(live.nextProgressAt(start + 59000L, visible) == start + 60000L)
        val tiny = live.copy(courses = listOf(tracked.copy(end = start + 4000L)))
        check(tiny.nextProgressAt(start, visible) == tiny.until)
        val normal = live.copy(courses = listOf(tracked.copy(end = start + 2700000L)))
        check(normal.nextProgressAt(start, visible) == start + 27000L)
    }
    test("A short custom meeting advances by wall time after a delayed alarm or rescheduling") {
        val custom = tracked.copy(end = tracked.start + 60000L, startSection = 0, endSection = 0)
        val data = reminderDay.copy(courses = listOf(custom))
        val live = CourseReminderPlan.at(data, both, custom.start + 45000L).current!!
        check(live.percent(custom.start + 45000L) == 75)
        check(live.nextProgressAt(custom.start + 29950L) == custom.start + 30000L)
        val edited = data.copy(courses = listOf(custom.copy(end = custom.start + 180000L)))
        val adjusted = CourseReminderPlan.at(edited, both, custom.start + 45000L).current!!
        check(adjusted.percent(custom.start + 45000L) == 25)
        check(adjusted.key == live.key)
        check(CourseReminderPlan.at(edited, both, adjusted.until).current == null)
    }
    test("Independent switches, late delivery, rescheduling and cross-midnight lead") {
        check(reminder("08:25", both.copy(before = false)) == CourseReminderPlan(nextAt = tracked.start))
        check(reminder("08:31", both.copy(live = false)) == CourseReminderPlan(nextAt = at("2026-10-12", "18:20")))
        check(reminder("08:31", data = reminderDay.copy(courses = listOf(evening))).current == null)
        val tomorrow = evening.copy(start = at("2026-10-13", "00:05"), end = at("2026-10-13", "01:05"))
        check(reminder("23:55", data = reminderDay.copy(courses = listOf(tomorrow))).upcoming?.until == tomorrow.start)
        for (n in listOf(5, 10, 15, 30)) check(reminder("06:00", both.copy(minutes = n)).nextAt == tracked.start - n * 60000L)
    }
    test("Grouped notices use a neutral heading and keep every course on its own line") {
        val a = tracked.copy(name = "数值分析", location = " 教二楼104 ", startTime = "08:30", endTime = "11:10", teacher = "周晓飞")
        val b = a.copy(id = "other", name = "机器学习", location = "教一楼201", teacher = "张老师")
        val group = listOf(a, b)
        for (before in listOf(true, false)) {
            val notice = CourseNotice(group, upcoming = before)
            check(notice.groupTitle == "2 堂课冲突")
            check(notice.status(76) == if (before) "即将上课·冲突" else "课程冲突 · 76%")
            check(notice.groupDetails.lines() == listOf("数值分析  教二楼104 · 周晓飞  08:30–11:10", "机器学习  教一楼201 · 张老师  08:30–11:10"))
            check(CourseNotice(group.reversed(), before).groupTitle == notice.groupTitle)
            val third = a.copy(id = "third", name = "算法", location = "", teacher = "")
            val four = CourseNotice(group + third + a.copy(id = "fourth"), before)
            check(four.groupTitle == "4 堂课冲突")
            check(four.status(76) == four.groupTitle)
            check(four.visibleCourses == group + third)
            check(four.groupDetails.lines().last() == "算法  地点待确认  08:30–11:10")
        }
    }
    test("Adjacent lessons inside one reminder window are not conflicts") {
        val first = tracked.copy(end = tracked.start + 300000L)
        val second = first.copy(id = "next", start = first.end, end = first.end + 300000L)
        fun title(next: WidgetCourse) = reminder("08:26", data = reminderDay.copy(courses = listOf(first, next))).upcoming!!.groupTitle
        check(title(second) == "2 堂课")
        check(title(second.copy(start = first.end - 60000L)) == "2 堂课冲突")
    }
    test("Live icons distinguish upcoming, active and conflicting lessons without changing the countdown") {
        val next = tracked.copy(id = "next", start = tracked.start + 300000L)
        val short = tracked.copy(end = next.start)
        val adjacent = reminderDay.copy(courses = listOf(short, next))
        val prep = reminder("08:26", data = adjacent).upcoming!!
        check(prep.courses.size == 2 && prep.indicator == CourseIndicator.UPCOMING && prep.until == short.start)
        val live = reminder("08:30", data = adjacent).current!!
        check(live.indicator == CourseIndicator.PROGRESS && live.until == short.end)
        val conflict = adjacent.copy(courses = listOf(short.copy(end = next.start + 60000L), next))
        check(reminder("08:26", data = conflict).upcoming!!.indicator == CourseIndicator.CONFLICT)
        val bothActive = reminder("08:35", data = conflict).current!!
        check(bothActive.indicator == CourseIndicator.CONFLICT && bothActive.until == next.start + 60000L)
        val remaining = reminder("08:36", data = conflict).current!!
        check(remaining.indicator == CourseIndicator.PROGRESS && remaining.until == next.end)
    }
    test("Conflicting sessions share a notification and advance to the next end") {
        val shorter = tracked.copy(id = "other", end = at("2026-10-12", "09:15"))
        val overlap = reminderDay.copy(courses = listOf(tracked, shorter))
        check(reminder("08:21", data = overlap).upcoming?.courses?.size == 2)
        val first = reminder("09:00", data = overlap)
        check(first.current?.courses?.size == 2 && first.nextAt == shorter.end - 10 * 60000L)
        check(!first.current!!.requestLive && reminder("09:05", data = overlap).current!!.requestLive)
        check(reminder("09:15", data = overlap).current?.requestLive == false)
        check(first.current!!.percent(at("2026-10-12", "09:00")) == 66)
        check(reminder("09:15", data = overlap).current!!.percent(shorter.end) == 28)
        check(reminder("09:15", data = overlap).current?.courses == listOf(tracked))
    }
    test("Current course begins exactly at start, ends exactly at end") {
        val row = snapshot.courses.first { it.date == "2026-09-14" && it.courseId == "math" }
        check(WidgetSelector.select(snapshot, "valid", row.start - 1).current.isEmpty())
        check(WidgetSelector.select(snapshot, "valid", row.start).current.first().id == row.id)
        check(WidgetSelector.select(snapshot, "valid", row.end).current.none { it.id == row.id })
        check(WidgetSelector.select(snapshot, "valid", row.end).remaining == 1)
    }
    test("Appointments carry clock times without teaching sections") {
        val row = snapshot.courses.first()
        val timed = row.copy(id = "timed", startSection = 0, endSection = 0)
        val restored = WidgetSnapshot.parse(snapshot.copy(courses = listOf(timed)).json(row.start).toString())
        check(restored.courses.single() == timed)
    }
    test("All daily courses retained after end; remaining is occurrence count") {
        val state = WidgetSelector.select(snapshot, "valid", at("2026-09-14", "23:00"))
        check(state.today.size == 2 && state.remaining == 0)
        check(state.next != null && state.next.date > state.date)
    }
    test("Large list keeps unfinished classes first and orders overlapping finished classes by end time") {
        val example = snapshot.courses.first()
        val date = "2026-09-14"
        fun course(id: String, start: String, end: String) = example.copy(
            id = id, date = date, start = at(date, start), end = at(date, end), startTime = start, endTime = end
        )
        val long = course("long", "08:30", "11:00")
        val short = course("short", "09:00", "10:00")
        val current = course("current", "10:30", "12:00")
        val upcoming = course("upcoming", "14:00", "16:00")
        val rows = listOf(long, short, current, upcoming)
        val now = long.end
        check(WidgetSelector.largeCourses(rows, short.end) == listOf(long, current, upcoming, short))
        check(WidgetSelector.largeCourses(rows, now) == listOf(current, upcoming, short, long))
        check(WidgetSelector.largeCourses(rows, upcoming.end) == listOf(short, long, current, upcoming))
        val restored = WidgetSnapshot.parse(snapshot.copy(courses = rows).json(now).toString())
        check(WidgetSelector.largeCourses(restored.courses, now) == listOf(current, upcoming, short, long))
    }
    test("Before semester selects first course; after semester is ended") {
        check(WidgetSelector.select(snapshot, "valid", at("2026-08-01", "12:00")).let { it.stage == "before" && it.next?.date == "2026-08-31" })
        check(WidgetSelector.select(snapshot, "valid", at("2027-03-01", "12:00")).let { it.stage == "ended" && it.next == null })
    }
    test("Sunday has no courses, small widget finds next teaching day") {
        check(WidgetSelector.select(snapshot, "valid", at("2026-09-13", "12:00")).let { it.today.isEmpty() && it.next?.date == "2026-09-14" })
    }
    test("Tomorrow preview crosses a teaching-week boundary without marking future courses current") {
        val now = at("2026-09-13", "21:00")
        val tomorrow = WidgetSelector.select(snapshot, "valid", now, 1)
        check(tomorrow.date == "2026-09-14" && tomorrow.week == 3)
        check(tomorrow.today.size == 2 && tomorrow.remaining == 2 && tomorrow.current.isEmpty())
        check(tomorrow.next?.id == tomorrow.today.first().id)
        check(WidgetSelector.select(snapshot, "valid", now).date == "2026-09-13")
    }
    test("Empty tomorrow preview does not fall through to a later teaching day") {
        val now = at("2026-09-12", "20:00")
        val tomorrow = WidgetSelector.select(snapshot, "valid", now, 1)
        check(tomorrow.date == "2026-09-13" && tomorrow.today.isEmpty() && tomorrow.next == null)
        check(WidgetSelector.select(snapshot, "valid", now).next?.date == "2026-09-14")
    }
    test("Wide preview persists within the same day and resets after Shanghai midnight") {
        val now = at("2026-09-13", "23:59")
        check(WidgetDayView.offset("large", "2026-09-13", 1, now) == 1)
        check(WidgetDayView.offset("large", "2026-09-13", 1, at("2026-09-14", "00:00")) == 0)
        check(WidgetDayView.offset("large", "2026-09-13", 0, now) == 0)
        check(WidgetDayView.offset("large", "2026-09-13", 9, now) == 0)
        check(WidgetDayView.offset("large", null, 1, now) == 0)
    }
    test("Tomorrow selection respects semester start/end and confirmation") {
        check(WidgetSelector.select(snapshot, "valid", at("2026-08-30", "21:00"), 1).let {
            it.stage == "active" && it.week == 1 && it.next?.date == "2026-08-31"
        })
        check(WidgetSelector.select(snapshot, "valid", at(snapshot.semester!!.endDate, "21:00"), 1).let {
            it.stage == "ended" && it.today.isEmpty() && it.next == null
        })
        check(WidgetSelector.select(snapshot.copy(semester = snapshot.semester!!.copy(confirmed = false)), "valid", at("2026-09-13", "21:00"), 1).let {
            it.stage == "unconfirmed" && it.next == null
        })
    }
    test("Simultaneous courses retained and start/end boundaries do not overlap") {
        val first = snapshot.courses.first()
        val overlap = snapshot.copy(courses = listOf(first, first.copy(id = "overlap", courseId = "other", conflict = true)))
        check(WidgetSelector.select(overlap, "valid", first.start).current.size == 2)
        check(WidgetSelector.select(overlap, "valid", first.end).current.isEmpty())
    }
    test("Small widget displays one or two upcoming occurrences and skips ended courses") {
        val now = at("2026-09-14", "00:00")
        val selection = WidgetSelector.select(snapshot, "valid", now)
        val rows = WidgetSelector.smallCourses(snapshot, selection, now, 2)
        check(rows.size == 2 && rows == selection.today.take(2))
        check(WidgetSelector.smallCourses(snapshot, selection, now, 1) == rows.take(1))
        val after = rows.first().end
        val following = WidgetSelector.smallCourses(snapshot, WidgetSelector.select(snapshot, "valid", after), after, 2)
        check(following.none { it.id == rows.first().id } && following.all { it.end > after })
    }
    test("Small widget prioritizes simultaneous courses and respects two/four capacities") {
        val first = snapshot.courses.first()
        val rows = listOf(first, first.copy(id = "conflict-2"), first.copy(id = "conflict-3"), first.copy(id = "later", start = first.end + 60000, end = first.end + 120000))
        val data = snapshot.copy(courses = rows)
        val selection = WidgetSelector.select(data, "valid", first.start)
        check(WidgetSelector.smallCourses(data, selection, first.start, 2) == rows.take(2))
        check(WidgetSelector.smallCourses(data, selection, first.start, 4) == rows)
        check(WidgetSelector.smallCourses(data, selection, first.start, 99).size == 4)
        check(WidgetSelector.smallCourses(data, selection, first.start, 1) == rows.take(1))
    }
    test("Compact widget ignores a saved tomorrow mode and fills unused slots from later dates") {
        val first = snapshot.courses.first()
        val now = WidgetClock.midnight(first.date) - 3600000L
        val nextDate = WidgetClock.date(WidgetClock.midnight(first.date) + 86400000L)
        val rows = (0..3).map { first.copy(id = "tomorrow-$it", start = first.start + it * 60000L, end = first.end + it * 60000L) }
        val later = first.copy(id = "following-day", date = nextDate, start = first.start + 86400000L, end = first.end + 86400000L)
        val data = snapshot.copy(courses = rows + later)
        val offset = WidgetDayView.offset("small", WidgetClock.date(now), 1, now)
        val selection = WidgetSelector.select(data, "valid", now, offset)
        check(selection.date == WidgetClock.date(now) && selection.remaining == 0)
        check(WidgetSelector.smallCourses(data, selection, now, 4) == rows)
        val three = data.copy(courses = rows.take(3) + later)
        check(WidgetSelector.smallCourses(three, WidgetSelector.select(three, "valid", now, offset), now, 4) == three.courses)
    }
    test("Four-course normal mode excludes finished courses and avoids duplicates") {
        val first = snapshot.courses.first()
        val now = first.start
        val ended = first.copy(id = "finished", start = now - 120000L, end = now)
        val rows = (0..4).map { first.copy(id = "course-$it", start = now + it * 60000L, end = first.end + it * 60000L) }
        val data = snapshot.copy(courses = listOf(ended) + rows)
        val selection = WidgetSelector.select(data, "valid", now)
        check(WidgetSelector.smallCourses(data, selection, now, 4) == rows.take(4))
        check(WidgetSelector.smallCourses(data, selection, now, 2) == rows.take(2))
    }
    test("Tall compact widget keeps current priority and continues beyond four courses") {
        val first = snapshot.courses.first()
        val now = first.start
        val ended = first.copy(id = "ended", start = now - 60000L, end = now)
        val rows = (0..11).map { first.copy(id = "tall-$it", start = now + it * 60000L, end = first.end + it * 60000L) }
        val data = snapshot.copy(courses = listOf(ended) + rows.take(2) + rows.drop(1))
        val selected = WidgetSelector.select(data, "valid", now)
        check(WidgetSelector.smallCourses(data, selected, now, 7) == rows.take(7))
        check(WidgetSelector.smallCourses(data, selected, now, 99) == rows)
        check(WidgetSelector.smallCourses(data, selected, now, 2) == rows.take(2))
    }
    test("Tall compact widget can continue past tomorrow") {
        val first = snapshot.courses.first()
        val now = WidgetClock.midnight(first.date) - 3600000L
        val tomorrow = (0..6).map { first.copy(id = "tomorrow-extra-$it", start = first.start + it * 60000L, end = first.end + it * 60000L) }
        val later = first.copy(id = "later-day", date = WidgetClock.date(WidgetClock.midnight(first.date) + 86400000L), start = first.start + 86400000L, end = first.end + 86400000L)
        val data = snapshot.copy(courses = tomorrow + later)
        check(WidgetSelector.smallCourses(data, WidgetSelector.select(data, "valid", now), now, 12) == tomorrow + later)
    }
    test("Compact height boundaries grow capacity and shrink back to two or four") {
        fun count(height: Float) = SmallWidgetSizing.candidateLimit(height, 180f)
        check(count(84f) == 2 && count(139f) == 2)
        check(count(140f) == 4 && count(180f) == 4 && count(218f) == 4)
        check(count(269.9f) == 4 && count(270f) == 6 && count(320f) == 6)
        check(count(359.9f) == 6 && count(360f) == 8 && count(480f) == 10)
        check(count(218.6f) == 4)
        check(count(140f) == 4 && count(84f) == 2)
        check(count(Float.NaN) == 2 && count(100000f) == 64)
    }
    test("One-row update pre-sends the two-row and taller layouts before resize callbacks") {
        val frames = SmallWidgetSizing.responsiveFrames(180f, 800f, 86f)
        fun layout(height: Float, width: Float = 320f) = frames.last { it.minWidth <= width && it.minHeight <= height }.layoutHeight
        check(frames.map { it.layoutHeight }.containsAll(listOf(48f, 62f, 78f, 140f, 180f, 270f, 360f)))
        fun displayed(height: Float): Int = SmallWidgetSizing.candidateLimit(layout(height), 180f)
        check(layout(36f) == 48f && layout(60f) == 48f && layout(64f) == 62f && layout(86f) == 78f)
        check(displayed(84f) == 2)
        check(displayed(140f) == 4 && displayed(192.67f) == 4)
        check(displayed(84f) == 2) // shrink without generating another plan
        check(displayed(320f) == 6 && displayed(360f) == 8)
        for (width in listOf(250f, 319.5f, 342f, 360f, 600f)) {
            check(layout(86f, width) == 78f && layout(192.67f, width) == 180f)
        }
        val heights = frames.map { it.minHeight }
        check(heights == heights.sorted().distinct() && heights.size <= 16)
    }
    test("Responsive plan handles missing sizes and stays within Android's 16-frame limit") {
        val fallback = SmallWidgetSizing.responsiveFrames(Float.NaN, Float.NaN, Float.NaN)
        check(fallback.first().layoutHeight == 78f)
        check(fallback.map { it.layoutHeight }.containsAll(listOf(48f, 140f, 180f, 270f, 360f)))
        for ((reported, expected) in listOf(0f to 78f, 53f to 48f, 68f to 62f, 86f to 78f, 155f to 140f, 192.67f to 180f)) {
            check(SmallWidgetSizing.responsiveFrames(180f, 800f, reported).first().layoutHeight == expected)
        }
        val frames = SmallWidgetSizing.responsiveFrames(180f, 3000f, 192.67f)
        val huge = frames.map { it.minHeight }
        check(huge.size == 16 && huge == huge.sorted().distinct())
        check(SmallWidgetSizing.candidateLimit(frames.last().layoutHeight, 180f) == 64)
        check(huge.contains(140f) && huge.contains(180f))
    }
    test("Repeated resize requests drop outdated work but keep the newest widget frame") {
        val older = WidgetResizeRequests.begin(201)
        val newer = WidgetResizeRequests.begin(201)
        check(!WidgetResizeRequests.isLatest(201, older))
        check(WidgetResizeRequests.isLatest(201, newer))
        WidgetResizeRequests.finish(201, older)
        check(WidgetResizeRequests.isLatest(201, newer))
        WidgetResizeRequests.finish(201, newer)
        check(!WidgetResizeRequests.isLatest(201, newer))
    }
    test("Resize coalescing isolates widget instances and cancellation prevents stale submissions") {
        val first = WidgetResizeRequests.begin(202)
        val other = WidgetResizeRequests.begin(203)
        WidgetResizeRequests.begin(202)
        check(!WidgetResizeRequests.isLatest(202, first))
        check(WidgetResizeRequests.isLatest(203, other))
        WidgetResizeRequests.cancel(203)
        check(!WidgetResizeRequests.isLatest(203, other))
        WidgetResizeRequests.cancel(202)
    }
    test("Compact fit count includes fixed gaps and never adds a partially fitting row") {
        val rows = List(12) { 31.545f }
        check(SmallWidgetSizing.fitCount(180f, rows, 32.818f, 7f, 0f) == 4)
        check(SmallWidgetSizing.fitCount(218f, rows, 32.818f, 7f, 0f) == 4)
        check(SmallWidgetSizing.fitCount(219f, rows, 32.818f, 7f, 0f) == 5)
        check(SmallWidgetSizing.fitCount(320f, rows, 32.818f, 7f, 0f) == 7)
    }
    test("Two-row compact keeps four base courses when wrapped titles exceed fixed spacing") {
        val rows = listOf(46f, 46f, 36f, 36f)
        val fitted = SmallWidgetSizing.fitCount(180f, rows, 32.818f, 7f, 0f)
        check(fitted == 3)
        check(SmallWidgetSizing.visibleCount(180f, rows.size, fitted) == 4)
        check(SmallWidgetSizing.visibleCount(200f, 5, 3) == 4)
        check(SmallWidgetSizing.visibleCount(140f, 4, 3) == 4)
        check(SmallWidgetSizing.visibleCount(84f, 2, 1) == 2)
    }
    test("Base capacity never invents courses or adds unfitting extra rows") {
        check(SmallWidgetSizing.visibleCount(180f, 3, 3) == 3)
        check(SmallWidgetSizing.visibleCount(180f, 0, 0) == 0)
        check(SmallWidgetSizing.visibleCount(320f, 7, 6) == 6)
        check(SmallWidgetSizing.visibleCount(320f, 8, 7) == 6)
        check(SmallWidgetSizing.visibleCount(360f, 8, 8) == 8)
        check(SmallWidgetSizing.visibleCount(360f, 7, 8) == 7)
    }
    test("Long names and larger fonts reduce extra rows instead of cropping later courses") {
        val wrapped = listOf(80f) + List(11) { 31.545f }
        check(SmallWidgetSizing.fitCount(320f, wrapped, 32.818f, 7f, 0f) == 6)
        check(SmallWidgetSizing.fitCount(320f, List(12) { 54f }, 32.818f, 7f, 0f) == 4)
        check(SmallWidgetSizing.fitCount(320f, emptyList(), 32.818f, 7f) == 0)
    }
    test("Compact widget handles one or no remaining courses") {
        val now = at("2026-09-13", "21:00")
        val last = snapshot.courses.first { it.start > now }
        val one = snapshot.copy(courses = listOf(last))
        check(WidgetSelector.smallCourses(one, WidgetSelector.select(one, "valid", now), now, 2) == listOf(last))
        val ended = WidgetSelector.select(one, "valid", last.end)
        check(WidgetSelector.smallCourses(one, ended, last.end, 2).isEmpty())
    }
    test("Small widget future lookup crosses dates but respects semester and cache stages") {
        val now = at("2026-09-13", "12:00")
        check(WidgetSelector.smallCourses(snapshot, WidgetSelector.select(snapshot, "valid", now), now, 2).all { it.date == "2026-09-14" })
        val before = at("2026-08-01", "12:00")
        check(WidgetSelector.smallCourses(snapshot, WidgetSelector.select(snapshot, "valid", before), before, 2).size == 2)
        val ended = at("2027-03-01", "12:00")
        check(WidgetSelector.smallCourses(snapshot, WidgetSelector.select(snapshot, "valid", ended), ended, 2).isEmpty())
        check(WidgetSelector.smallCourses(snapshot, WidgetSelector.select(null, "invalid", now), now, 2).isEmpty())
    }
    test("Unconfirmed, missing, corrupt, and unimported never display demo courses") {
        check(WidgetSelector.select(snapshot.copy(semester = snapshot.semester!!.copy(confirmed = false)), "valid", at("2026-09-14", "09:00")).next == null)
        check(WidgetSelector.select(null, "invalid", 0).stage == "invalid")
        check(WidgetSelector.select(null, "missing", 0).stage == "missing")
        check(WidgetSelector.select(WidgetSnapshot("none", null, emptyList()), "valid", 0).stage == "unimported")
    }
    test("Midnight uses fixed Shanghai date even when device timezone changes") {
        val original = TimeZone.getDefault()
        try {
            TimeZone.setDefault(TimeZone.getTimeZone("America/Los_Angeles"))
            val midnight = at("2026-09-14", "00:00")
            check(WidgetClock.date(midnight - 1) == "2026-09-13")
            check(WidgetClock.date(midnight) == "2026-09-14")
            check(WidgetClock.week(snapshot.semester!!.monday, midnight) == 3)
        } finally { TimeZone.setDefault(original) }
    }
    test("Malformed cache rejected before replacing an intact snapshot") {
        val json = JSONObject(raw)
        json.getJSONArray("occurrences").getJSONObject(0).put("end", 0)
        check(runCatching { WidgetSnapshot.parse(json.toString()) }.isFailure)
        check(runCatching { WidgetClock.midnight("2026-02-30") }.isFailure)
        check(runCatching { WidgetSnapshot.parse(JSONObject(raw).put("version", 99).toString()) }.isFailure)
    }
    test("Legacy list frame preserves exactly the header clock and course data") {
        val now = at("2026-09-14", "23:59")
        val selection = WidgetSelector.select(snapshot, "valid", now)
        val daily = snapshot.copy(courses = selection.today)
        val restored = WidgetSnapshot.parse(daily.json(now).toString())
        check(restored.courses == selection.today)
        check(restored.semester == snapshot.semester)
        check(restored.revision == snapshot.revision)
        val tomorrow = WidgetSelector.select(snapshot, "valid", at("2026-09-13", "23:59"), 1)
        val futureFrame = WidgetSnapshot.parse(snapshot.copy(courses = tomorrow.today).json(at("2026-09-13", "23:59")).toString())
        check(futureFrame.courses == tomorrow.today && futureFrame.courses.all { it.date == "2026-09-14" })
    }
    test("Instance defaults, section toggle and opacity clamping") {
        check(WidgetOptions.read("small").let { it.teachers && !it.sections && it.location && it.opacity == 80 })
        check(WidgetOptions.read("large", JSONObject().put("opacity", 2)).opacity == 60)
        check(WidgetOptions.read("small", JSONObject().put("showSections", true).put("opacity", 92)).let { !it.sections && it.opacity == 90 })
    }
    test("Shared opacity migrates a custom setting and visibility patches preserve it") {
        val defaultCard = JSONObject().put("opacity", 80)
        val olderCustomCard = JSONObject().put("opacity", 65).put("showLocation", false)
        val newerCustomCard = JSONObject().put("opacity", 95)
        val shared = WidgetOptions.legacyOpacity(sequenceOf(defaultCard, olderCustomCard, newerCustomCard))
        check(shared == 65)
        check(WidgetOptions.legacyOpacity(sequenceOf(defaultCard, JSONObject())) == 80)

        val wide = WidgetOptions.read("large", olderCustomCard).copy(opacity = shared)
        val compact = WidgetOptions.read("small", newerCustomCard).copy(opacity = shared)
        val changed = compact.withChanges("small", JSONObject().put("opacity", 90))
        val edited = wide.copy(opacity = changed.opacity)
            .withChanges("large", JSONObject().put("showTeachers", false))
        check(edited.opacity == changed.opacity && changed.opacity == 90)
        check(!edited.teachers && !edited.location && edited.sections)
        check(changed.teachers && changed.location && !changed.sections)
    }
    test("Teacher defaults upgrade legacy small options but preserve new explicit hide settings") {
        val legacy = JSONObject().put("showTeachers", false).put("showLocation", false).put("opacity", 65)
        check(WidgetOptions.read("small", legacy, migrateLegacy = true).let { it.teachers && !it.location && it.opacity == 65 })
        val hidden = WidgetOptions.read("small", legacy).json()
        check(!WidgetOptions.read("small", hidden, migrateLegacy = true).teachers)
        check(!WidgetOptions.read("large", legacy, migrateLegacy = true).teachers)
    }
    test("Compact teacher summary handles single, multiple, whitespace and foreign names") {
        check(WidgetText.teacherSummary("周晓飞") == "周晓飞")
        for (separator in listOf("、", "，", ",", ";", "；", "/", "&", "|", "\n", " ")) {
            check(WidgetText.teacherSummary("周晓飞${separator}李志红") == "周晓飞等")
        }
        check(WidgetText.teacherSummary("周晓飞、周晓飞") == "周晓飞")
        check(WidgetText.teacherSummary("John Smith") == "John Smith")
        check(WidgetText.teacherSummary("玛丽·居里") == "玛丽·居里")
        check(WidgetText.teacherSummary(" ") == "教师待确认")
    }
    test("Small metadata joins teacher after location and respects display switches") {
        val course = snapshot.courses.first().copy(startTime = "18:30", endTime = "21:00", location = "教一楼207", teacher = "周晓飞、李志红")
        val options = WidgetOptions.read("small")
        check(WidgetText.smallMeta(course, options) == "18:30–21:00 · 教一楼207 · 周晓飞等")
        check(WidgetText.smallMeta(course, options.copy(teachers = false)) == "18:30–21:00 · 教一楼207")
        check(WidgetText.smallMeta(course, options.copy(location = false)) == "18:30–21:00 · 周晓飞等")
        check(WidgetText.smallMeta(course, options.copy(location = false, teachers = false)) == "18:30–21:00")
    }
    test("Status lights change at exact start/end boundaries and honor the same render clock") {
        val course = snapshot.courses.first()
        check(WidgetText.courseState(course, course.start-1) == "pending")
        check(WidgetText.courseState(course, course.start) == "active")
        check(WidgetText.courseState(course, course.end-1) == "active")
        check(WidgetText.courseState(course, course.end) == "ended")
    }
    test("Refresh follows unique course boundaries and every intervening Shanghai midnight") {
        val original = snapshot.courses.first()
        val morning = original.copy(start = at("2026-09-14", "08:30"), end = at("2026-09-14", "10:10"))
        val following = original.copy(start = morning.end, end = at("2026-09-14", "12:00"))
        val later = original.copy(start = at("2026-09-16", "15:00"), end = at("2026-09-16", "17:00"))
        val schedule = snapshot.copy(courses = listOf(morning, morning, following, later))
        var now = morning.start - 1
        for (expected in listOf(morning.start, morning.end, following.end,
            at("2026-09-15", "00:00"), at("2026-09-16", "00:00"), later.start, later.end)) {
            check(WidgetCourseBoundaries.next(schedule, now) == expected)
            now = expected
        }
        check(WidgetCourseBoundaries.next(schedule, now) == at("2026-09-17", "00:00"))
    }
    test("Midnight refresh advances the date and rearms even with an empty timetable") {
        val midnight = at("2027-01-01", "00:00")
        val empty = snapshot.copy(courses = emptyList())
        check(WidgetCourseBoundaries.next(empty, midnight - 1) == midnight)
        val rollover = WidgetCourseBoundaries.update(empty, midnight, midnight, midnight + 5000)!!
        check(rollover.refreshDue && rollover.nextAt == at("2027-01-02", "00:00"))
        val afternoon = snapshot.courses.first().copy(start = midnight + 13 * 3600000L, end = midnight + 16 * 3600000L)
        val schedule = snapshot.copy(courses = listOf(afternoon))
        val recovery = WidgetCourseBoundaries.update(schedule, midnight, null, midnight + 1000)!!
        check(recovery.refreshDue && recovery.nextAt == afternoon.start)
        check(WidgetCourseBoundaries.update(schedule, recovery.nextAt!!, midnight, midnight + 2000) == null)
    }
    test("Alarm delivery rejects early, superseded, canceled and removed boundaries") {
        val course = snapshot.courses.first()
        val schedule = snapshot.copy(courses = listOf(course))
        check(WidgetCourseBoundaries.isDue(schedule, course.start, course.start, course.start))
        check(WidgetCourseBoundaries.isDue(schedule, course.start, course.start, course.start + 60_000))
        check(!WidgetCourseBoundaries.isDue(schedule, course.start, course.start, course.start - 1))
        check(!WidgetCourseBoundaries.isDue(schedule, course.end, course.start, course.start))
        check(!WidgetCourseBoundaries.isDue(schedule, 0L, course.start, course.start))
        check(!WidgetCourseBoundaries.isDue(schedule.copy(courses = emptyList()), course.start, course.start, course.start))
        check(WidgetCourseBoundaries.next(schedule.copy(semester = requireNotNull(schedule.semester).copy(confirmed = false)), course.start - 1) == null)
        check(WidgetCourseBoundaries.next(null, course.start - 1) == null)
    }
    test("Missing exact access and an exact registration denial arm the same boundary inexactly") {
        for (allowed in listOf(true, false)) {
            val calls = mutableListOf<String>()
            val exact = registerCourseAlarm(allowed, exact = {
                calls.add("exact")
                throw SecurityException("denied")
            }, inexact = { calls.add("inexact") })
            check(!exact)
            check(calls == if (allowed) listOf("exact", "inexact") else listOf("inexact"))
        }
        check(registerCourseAlarm(true, exact = {}, inexact = { error("Unexpected second alarm") }))
    }
    test("Foreground recovery consumes an overdue boundary once and keeps the following alarm") {
        val course = snapshot.courses.first()
        val single = snapshot.copy(courses = listOf(course))
        val initial = WidgetCourseBoundaries.update(single, 0, null, course.start - 1)!!
        check(initial.nextAt == course.start && !initial.refreshDue)
        val recovered = WidgetCourseBoundaries.update(single, initial.nextAt!!, null, course.start + 1)!!
        check(recovered.refreshDue && recovered.nextAt == course.end)
        check(WidgetCourseBoundaries.update(single, recovered.nextAt!!, course.start, course.start + 2) == null)
        val final = WidgetCourseBoundaries.update(single, course.end, course.end, course.end)!!
        check(final.refreshDue && final.nextAt == WidgetClock.nextMidnight(course.end))
    }
    test("A delayed cold delivery catches up after both edges; edits and widget removal invalidate old edges") {
        val course = snapshot.courses.first()
        val single = snapshot.copy(courses = listOf(course))
        val late = WidgetCourseBoundaries.update(single, course.start, course.start, course.end + 1)!!
        check(late.refreshDue && late.nextAt == WidgetClock.nextMidnight(course.end + 1))
        val early = WidgetCourseBoundaries.update(single, course.start, course.start, course.start - 1)!!
        check(!early.refreshDue && early.nextAt == course.start)
        val empty = WidgetCourseBoundaries.update(null, course.start, course.start, course.end + 1)!!
        check(!empty.refreshDue && empty.nextAt == null)
    }
    println("$checks native model/contract scenarios passed")
}
