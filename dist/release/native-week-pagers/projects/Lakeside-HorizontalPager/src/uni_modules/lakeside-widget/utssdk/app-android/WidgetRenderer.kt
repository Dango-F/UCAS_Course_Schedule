package com.lakeside.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.SpannableString
import android.text.Spanned
import android.text.StaticLayout
import android.text.TextPaint
import android.text.style.StrikethroughSpan
import android.text.style.RelativeSizeSpan
import android.view.View
import android.widget.RemoteViews
import android.util.SizeF
import kotlin.math.roundToInt

internal class WidgetRenderer(private val context: Context) {
    // Resources merge into the host app; never confuse its Android package with a DCloud AppID.
    fun resource(type: String, name: String): Int = context.resources.getIdentifier(name, type, context.packageName).also {
        require(it != 0) { "Missing widget resource: $type/$name" }
    }
    fun id(name: String): Int = resource("id", name)
    private fun text(view: RemoteViews, name: String, value: String) { view.setTextViewText(id(name), value) }
    private fun styledMeta(value: String): SpannableString {
        val styled = SpannableString(value)
        // Han glyphs occupy more of their em than time digits: optical correction
        // only for location/teacher Han text, without shrinking time or room numbers.
        Regex("[㐀-鿿]+").findAll(value).forEach { match ->
            styled.setSpan(RelativeSizeSpan(.94f), match.range.first, match.range.last + 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
        return styled
    }
    private fun metaText(view: RemoteViews, name: String, value: String) { view.setTextViewText(id(name), styledMeta(value)) }
    private fun visible(view: RemoteViews, name: String, shown: Boolean) { view.setViewVisibility(id(name), if (shown) View.VISIBLE else View.GONE) }
    private fun statusLight(view: RemoteViews, name: String, course: WidgetCourse, now: Long, small: Boolean = false) {
        val state = WidgetText.courseState(course, now)
        val still = state == "active" && try { Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f } catch (_: Exception) { false }
        view.removeAllViews(id(name))
        view.addView(id(name), RemoteViews(context.packageName, resource("layout", "ls_widget_status_" + state + (if (small) "_small" else "") + (if (still) "_static" else ""))))
        view.setContentDescription(id(name), when (state) { "active" -> "正在上课"; "ended" -> "课程已结束"; else -> "待上课" })
    }
    private fun entryIntent(widgetId: Int, target: String, date: String): Intent = Intent(context, WidgetEntryActivity::class.java).apply {
        action = "${context.packageName}.widget.OPEN"
        data = Uri.parse("lakeside-widget://open/$widgetId/$target/$date")
        putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
        putExtra("target", target); putExtra("date", date)
    }
    private fun activity(widgetId: Int, target: String, date: String, mutable: Boolean = false): PendingIntent {
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (mutable && Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else if (mutable) 0 else PendingIntent.FLAG_IMMUTABLE)
        val intent = entryIntent(widgetId, target, date)
        if (mutable) { intent.removeExtra("target"); intent.removeExtra("date") }
        return PendingIntent.getActivity(context, widgetId, intent, flags)
    }
    private fun click(view: RemoteViews, name: String, widgetId: Int, target: String, date: String) {
        view.setOnClickPendingIntent(id(name), activity(widgetId, target, date))
    }
    private fun courseExtras(course: WidgetCourse): Intent = Intent().apply {
        putExtra("target", "calendar"); putExtra("date", course.date)
    }
    private fun dayToggle(view: RemoteViews, widgetId: Int, tomorrow: Boolean) {
        text(view, "ls_widget_day", if (tomorrow) "今日" else "明日")
        view.setContentDescription(id("ls_widget_day"), if (tomorrow) "返回今日课程" else "查看明日课程")
        val offset = if (tomorrow) 0 else 1
        val intent = Intent(context, LargeWidgetProvider::class.java).apply {
            action = "${context.packageName}.widget.DAY"
            data = Uri.parse("lakeside-widget://day/$widgetId/$offset")
            putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
            putExtra("dayOffset", offset)
        }
        view.setOnClickPendingIntent(id("ls_widget_day"), PendingIntent.getBroadcast(context, widgetId, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
    }
    private fun refresh(view: RemoteViews, widgetId: Int, kind: String) {
        val provider = if (kind == "large") LargeWidgetProvider::class.java else SmallWidgetProvider::class.java
        val intent = Intent(context, provider).apply {
            action = "${context.packageName}.widget.REFRESH"
            data = Uri.parse("lakeside-widget://refresh/$widgetId")
        }
        view.setOnClickPendingIntent(id("ls_widget_refresh"), PendingIntent.getBroadcast(context, widgetId, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
    }
    private fun dimension(name: String): Float = context.resources.getDimension(resource("dimen", name))
    private fun smallSpacingCap(): Int = (dimension("ls_widget_small_spacing_cap") / context.resources.displayMetrics.density).roundToInt()
    fun render(widgetId: Int, kind: String, snapshot: WidgetSnapshot?, selection: WidgetSelection, options: WidgetOptions, now: Long, sizeOptions: Bundle? = null): RemoteViews {
        val sizing = sizeOptions ?: AppWidgetManager.getInstance(context).getAppWidgetOptions(widgetId)
        val landscape = context.resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
        val reportedMinHeight = sizing.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT).takeIf { it > 0 }
        val reportedMaxHeight = sizing.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT).takeIf { it > 0 }
        val reportedMinWidth = sizing.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH).takeIf { it > 0 }
        val reportedMaxWidth = sizing.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH).takeIf { it > 0 }
        val defaultHeight = if (kind == "small") SmallWidgetSizing.ONE_ROW_HEIGHT.toInt() else 180
        val heights = listOfNotNull(reportedMinHeight, reportedMaxHeight)
        val widths = listOfNotNull(reportedMinWidth, reportedMaxWidth)
        val minimumHeight = (heights.minOrNull() ?: defaultHeight).toFloat()
        val maximumHeight = (heights.maxOrNull() ?: defaultHeight).toFloat()
        val minimumWidth = (widths.minOrNull() ?: 250).toFloat()
        val maximumWidth = (widths.maxOrNull() ?: 250).toFloat()
        fun renderSize(height: Float, width: Float) = renderAtSize(widgetId, kind, snapshot, selection, options, now, height, width)
        if (kind != "small") return renderSize(if (landscape) minimumHeight else maximumHeight, minimumWidth)
        if (Build.VERSION.SDK_INT >= 31) {
            @Suppress("DEPRECATION")
            val sizes = runCatching { sizing.getParcelableArrayList<android.os.Parcelable>(AppWidgetManager.OPTION_APPWIDGET_SIZES)
                ?.filterIsInstance<SizeF>()?.filter { it.width.isFinite() && it.height.isFinite() && it.width > 0 && it.height > 0 } }.getOrNull().orEmpty()
            val textWidth = sizes.minOfOrNull { it.width } ?: minimumWidth
            val reportedHeight = if (landscape) sizes.minOfOrNull { it.height } ?: minimumHeight
                else sizes.maxOfOrNull { it.height } ?: maximumHeight
            val screenHeight = context.resources.displayMetrics.let { it.heightPixels / it.density }
            val extent = maxOf(screenHeight, maximumHeight, sizes.maxOfOrNull { it.height } ?: 0f)
            val frames = SmallWidgetSizing.responsiveFrames(smallSpacingCap().toFloat(), extent, reportedHeight)
            // The minimum width is only a fit constraint. Measure the course text
            // using the host's width, independently of its height breakpoint.
            return RemoteViews(frames.associate { frame ->
                SizeF(frame.minWidth, frame.minHeight) to renderSize(frame.layoutHeight, textWidth)
            })
        }
        // Android 6–11 exposes only the portrait/landscape bounds.
        return RemoteViews(renderSize(minimumHeight, maximumWidth), renderSize(maximumHeight, minimumWidth))
    }
    private fun renderAtSize(widgetId: Int, kind: String, snapshot: WidgetSnapshot?, selection: WidgetSelection, options: WidgetOptions, now: Long, height: Float, width: Float): RemoteViews {
        val short = height < 140
        var layout = when {
            kind == "large" -> "ls_widget_large"
            height >= smallSpacingCap() -> "ls_widget_small_capped"
            height >= 140 -> "ls_widget_small"
            height >= SmallWidgetSizing.ONE_ROW_HEIGHT -> "ls_widget_small_compact"
            height >= 62 -> "ls_widget_small_medium"
            else -> "ls_widget_small_dense"
        }
        val tomorrow = selection.date != WidgetClock.date(now)
        var smallCourses = emptyList<WidgetCourse>()
        if (kind == "small") {
            val capped = height >= smallSpacingCap()
            val capacity = if (capped) SmallWidgetSizing.candidateLimit(height, smallSpacingCap().toFloat()) else if (short) 2 else 4
            val candidates = WidgetSelector.smallCourses(snapshot, selection, now, capacity)
            val fitted = if (capped) fittingSmallCourses(candidates, selection, options, height, width) else candidates
            val count = SmallWidgetSizing.visibleCount(height, candidates.size, fitted.size)
            smallCourses = candidates.take(count)
            // Long names/date labels may wrap at normal two-row sizes. Reuse
            // the adaptive four-row layout to spend less space on gaps instead
            // of hiding the fourth course. Taller widgets keep fixed spacing.
            if (capped && count > fitted.size) layout = "ls_widget_small"
        }
        val view = RemoteViews(context.packageName, resource("layout", layout))
        // A wrapped four-course frame can fall back to elastic gaps at 180dp.
        // Keep that frame's content height capped while the backdrop stretches,
        // so pre-sending it does not reintroduce expanding gaps during dragging.
        if (kind == "small" && Build.VERSION.SDK_INT >= 31 && layout == "ls_widget_small" && height >= smallSpacingCap()) {
            view.setViewLayoutHeight(id("ls_small_adaptive_content"), smallSpacingCap().toFloat(), android.util.TypedValue.COMPLEX_UNIT_DIP)
        }
        val displayTime = WidgetClock.midnight(selection.date)
        // Keep the ImageView's own XML alpha at 1; only its drawable alpha follows the setting.
        view.setInt(id("ls_widget_backdrop"), "setImageAlpha", options.opacity * 255 / 100)
        text(view, "ls_widget_date", WidgetClock.format(displayTime, if (kind == "large") "yyyy/M/d" else "M/d EEE"))
        view.setContentDescription(id("ls_widget_date"), WidgetClock.format(displayTime, "yyyy年M月d日 EEEE"))
        val semester = snapshot?.semester
        val week = when (selection.stage) {
            "before" -> "${semester?.monday?.replace('-', '/')} 开学"
            "ended" -> "学期已结束"
            "unconfirmed" -> "学期日期待确认"
            else -> if (selection.week > 0) "第${selection.week}周" else "湖畔课表"
        }
        text(view, "ls_widget_subtitle", if (kind == "large") listOfNotNull(if (tomorrow) "明日" else null, semester?.name, week, WidgetClock.format(displayTime, "EEE")).joinToString(" · ") else week)
        val footer = when {
            selection.stage == "before" -> "查看开学安排 ›"
            selection.stage == "ended" -> "查看完整课表 ›"
            selection.stage != "active" -> "打开湖畔课表 ›"
            kind == "small" -> "今日还有${selection.remaining}堂课 ›"
            tomorrow && selection.today.isEmpty() -> "明天没有课程 ›"
            tomorrow -> "明日${selection.today.size}堂课 ›"
            selection.today.isEmpty() -> "查看今日课表 ›"
            selection.remaining == 0 -> "查看今日课表 ›"
            else -> "今日还有${selection.remaining}堂课 ›"
        }
        text(view, "ls_widget_remaining", footer)
        text(view, "ls_widget_refresh", "更新于${WidgetClock.format(now, "HH:mm")} ↻")
        if (kind == "small") {
            text(view, "ls_widget_remaining", when (selection.stage) {
                "active" -> "余${selection.remaining}堂"
                "before" -> "待开学"
                "ended" -> "已结束"
                "unconfirmed" -> "待确认"
                else -> "待同步"
            })
            view.setContentDescription(id("ls_widget_remaining"), footer)
            view.setContentDescription(id("ls_widget_subtitle"), week)
            if (selection.stage == "before") text(view, "ls_widget_subtitle", "待开学")
            view.setContentDescription(id("ls_widget_refresh"), "更新于${WidgetClock.format(now, "HH:mm")}，点击刷新")
        }
        click(view, "ls_widget_root", widgetId, "calendar", selection.date)
        click(view, "ls_widget_remaining", widgetId, "calendar", selection.date)
        refresh(view, widgetId, kind)
        if (kind == "large") {
            dayToggle(view, widgetId, tomorrow)
            renderLarge(view, widgetId, snapshot, selection, options, now)
        } else {
            renderSmall(view, widgetId, snapshot, selection, options, short, now, smallCourses, layout == "ls_widget_small_capped")
        }
        return view
    }
    private fun renderLarge(view: RemoteViews, widgetId: Int, snapshot: WidgetSnapshot?, selection: WidgetSelection, options: WidgetOptions, now: Long) {
        val emptyTarget = when (selection.stage) { "unimported" -> "import"; "unconfirmed" -> "semester"; else -> "calendar" }
        text(view, "ls_widget_empty_title", if (selection.stage == "active" && selection.date != WidgetClock.date(now)) "明天没有课程" else WidgetSelector.emptyMessage(selection.stage, false))
        text(view, "ls_widget_empty_note", when (selection.stage) {
            "before" -> "${snapshot?.semester?.monday?.replace('-', '/')} 开学，点击查看课表"
            "active" -> "留一点时间，给自己。"
            "ended" -> "点击查看完整课表"
            else -> "点击打开湖畔课表"
        })
        click(view, "ls_widget_empty", widgetId, emptyTarget, selection.date)
        view.setEmptyView(id("ls_widget_list"), id("ls_widget_empty"))
        // Each instance gets a distinct identity; extras alone do not distinguish PendingIntents/adapters.
        view.setPendingIntentTemplate(id("ls_widget_list"), activity(widgetId, "calendar", selection.date, true))
        if (Build.VERSION.SDK_INT >= 31) {
            val items = RemoteViews.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(1)
            WidgetSelector.largeCourses(selection.today, now).forEach { course ->
                items.addItem(stableWidgetItemId(course.id), courseRow(course, options, now))
            }
            view.setRemoteAdapter(id("ls_widget_list"), items.build())
        } else {
            val service = Intent(context, WidgetCollectionService::class.java).apply {
                putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
                data = Uri.parse("lakeside-widget://collection/$widgetId")
            }
            @Suppress("DEPRECATION")
            view.setRemoteAdapter(id("ls_widget_list"), service)
        }
    }
    fun courseRow(course: WidgetCourse, options: WidgetOptions, now: Long): RemoteViews {
        val view = RemoteViews(context.packageName, resource("layout", "ls_widget_course"))
        val ended = course.end <= now
        statusLight(view, "ls_course_status", course, now)
        view.setInt(id("ls_course_card"), "setBackgroundResource", resource("drawable", if (ended) "ls_card_ended" else "ls_card_${course.color}"))
        text(view, "ls_course_start_section", course.startSection.toString()); text(view, "ls_course_end_section", course.endSection.toString())
        val showSections = options.sections && course.startSection > 0
        visible(view, "ls_course_start_section", showSections); visible(view, "ls_course_end_section", showSections)
        text(view, "ls_course_start_time", course.startTime); text(view, "ls_course_end_time", course.endTime)
        val name = SpannableString(course.name)
        if (ended) name.setSpan(StrikethroughSpan(), 0, name.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        // New text (without spans) also clears strikethrough when a launcher reuses a row.
        view.setTextViewText(id("ls_course_name"), name)
        metaText(view, "ls_course_meta", listOfNotNull(if (options.location) course.location.ifBlank { "地点待确认" } else null,
            if (options.teachers) course.teacher.ifBlank { "教师待确认" } else null).joinToString(" · "))
        visible(view, "ls_course_meta", options.location || options.teachers)
        val badges = if (course.conflict) "课程冲突" else ""
        text(view, "ls_course_badge", badges); visible(view, "ls_course_badge", badges.isNotEmpty())
        view.setTextColor(id("ls_course_name"), Color.parseColor(if (ended) "#8D929A" else "#203047"))
        listOf("ls_course_start_section", "ls_course_start_time", "ls_course_meta").forEach {
            view.setTextColor(id(it), Color.parseColor(if (ended) "#969BA3" else "#526B85"))
        }
        listOf("ls_course_end_section", "ls_course_end_time", "ls_course_badge").forEach {
            view.setTextColor(id(it), Color.parseColor(if (ended) "#969BA3" else "#637990"))
        }
        // A root fill-in intent is handled by the list's OnItemClickListener.
        // Keep the row root non-clickable/non-focusable so it cannot consume the tap.
        view.setOnClickFillInIntent(id("ls_course_card"), courseExtras(course))
        return view
    }
    private fun renderSmall(view: RemoteViews, widgetId: Int, snapshot: WidgetSnapshot?, selection: WidgetSelection, options: WidgetOptions, short: Boolean, now: Long, courses: List<WidgetCourse>, capped: Boolean) {
        val slots = if (short) 2 else 4
        if (capped) {
            view.removeAllViews(id("ls_small_more_courses"))
            visible(view, "ls_small_more_courses", courses.size > 4)
        }
        val course = courses.firstOrNull()
        for (index in 1 until slots) {
            visible(view, smallSlot("ls_small", index), courses.size > index)
            visible(view, "ls_small_course_gap" + (if (index == 1) "" else smallSlot("", index)), courses.size > index)
        }
        val target = when (selection.stage) { "unimported" -> "import"; "unconfirmed" -> "semester"; else -> "calendar" }
        if (course == null) {
            text(view, "ls_small_label", "湖畔课表")
            visible(view, "ls_small_status", false)
            text(view, "ls_small_name", WidgetSelector.emptyMessage(selection.stage, true))
            text(view, "ls_small_meta", if (selection.stage == "before") "${snapshot?.semester?.monday} 开学" else "点击打开课表")
            visible(view, "ls_small_conflict", false)
            click(view, "ls_small_content", widgetId, target, selection.date)
            return
        }
        courses.forEachIndexed { index, item ->
            if (index < 4) renderSmallCourse(view, widgetId, item, selection, options, index, courses.size, now)
            else {
                val row = RemoteViews(context.packageName, resource("layout", "ls_widget_small_extra_row"))
                renderSmallCourse(row, widgetId, item, selection, options, index, courses.size, now, slotIndex = 0)
                view.addView(id("ls_small_more_courses"), row)
            }
        }
    }
    private fun fittingSmallCourses(courses: List<WidgetCourse>, selection: WidgetSelection, options: WidgetOptions, height: Float, width: Float): List<WidgetCourse> {
        if (courses.isEmpty()) return courses
        fun paint(size: String, bold: Boolean = false) = TextPaint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
            textSize = dimension(size)
            typeface = Typeface.create("sans-serif", if (bold) Typeface.BOLD else Typeface.NORMAL)
        }
        val namePaint = paint("ls_widget_small_name_size", true)
        val metaPaint = paint("ls_widget_small_meta_size")
        val labelPaint = paint("ls_widget_small_label_size")
        val density = context.resources.displayMetrics.density
        val contentWidth = (width * density - dimension("ls_widget_small_text_inset")).coerceAtLeast(1f)
        fun textHeight(value: CharSequence, paint: TextPaint, pixels: Float): Float {
            val builder = StaticLayout.Builder.obtain(value, 0, value.length, paint, pixels.toInt().coerceAtLeast(1)).setIncludePad(false)
            if (Build.VERSION.SDK_INT >= 28) builder.setUseLineSpacingFromFallbacks(true)
            return builder.build().height.toFloat()
        }
        var shown = courses.size
        // Recheck when the count changes: the first conflict badge can then grow.
        repeat(3) {
            val heights = courses.mapIndexed { index, item ->
                val label = smallCourseLabel(item, selection, index, shown)
                val labelWidth = if (label.isEmpty()) 0f else labelPaint.measureText(label) + dimension("ls_widget_small_label_margin")
                val titleHeight = maxOf(dimension("ls_widget_small_title_min"), textHeight(item.name, namePaint, contentWidth - dimension("ls_widget_small_title_inset") - labelWidth))
                val metaHeight = textHeight(styledMeta(WidgetText.smallMeta(item, options)), metaPaint, contentWidth)
                maxOf(dimension("ls_widget_small_row_min"), titleHeight + dimension("ls_widget_small_line_gap") + metaHeight)
            }
            val count = SmallWidgetSizing.fitCount(height * density, heights, dimension("ls_widget_small_chrome"), dimension("ls_widget_small_course_gap"), density).coerceAtLeast(1)
            if (count == shown) return courses.take(count)
            shown = count
        }
        return courses.take(shown)
    }
    private fun smallDay(course: WidgetCourse, selection: WidgetSelection): String = when (course.date) {
        selection.date -> ""
        WidgetClock.date(WidgetClock.midnight(selection.date) + 86400000L) -> "明日 · "
        else -> WidgetClock.format(course.start, "M月d日 EEE") + " · "
    }
    private fun smallBadge(course: WidgetCourse, selection: WidgetSelection, index: Int, shown: Int): String =
        if (index == 0 && selection.current.size > shown) " · 同时另有${selection.current.size - shown}堂" else if (course.conflict) " · 冲突" else ""
    private fun smallCourseLabel(course: WidgetCourse, selection: WidgetSelection, index: Int, shown: Int): String =
        (smallDay(course, selection).removeSuffix(" · ") + smallBadge(course, selection, index, shown)).trim().removePrefix("· ")
    private fun smallSlot(name: String, index: Int): String = name + when (index) {
        0 -> ""; 1 -> "_second"; 2 -> "_third"; 3 -> "_fourth"
        else -> error("Invalid compact course slot: $index")
    }
    private fun renderSmallCourse(view: RemoteViews, widgetId: Int, course: WidgetCourse, selection: WidgetSelection, options: WidgetOptions, index: Int, shown: Int, now: Long, slotIndex: Int = index) {
        fun slot(name: String): String = smallSlot(name, slotIndex)
        val day = smallDay(course, selection)
        val status = if (selection.current.any { it.id == course.id }) "进行中" else "下一节"
        val badge = smallBadge(course, selection, index, shown)
        val label = smallCourseLabel(course, selection, index, shown)
        text(view, slot("ls_small_label"), label)
        visible(view, slot("ls_small_label"), label.isNotEmpty())
        visible(view, slot("ls_small_status"), true)
        statusLight(view, slot("ls_small_status"), course, now, small = true)
        text(view, slot("ls_small_name"), course.name)
        metaText(view, slot("ls_small_meta"), WidgetText.smallMeta(course, options))
        view.setContentDescription(id(slot("ls_small_content")), listOfNotNull(day + status + badge, course.name, "${course.startTime}–${course.endTime}",
            if (options.location) course.location.ifBlank { "地点待确认" } else null,
            if (options.teachers) course.teacher.ifBlank { "教师待确认" } else null).joinToString("，"))
        view.setInt(id(slot("ls_small_accent")), "setBackgroundColor", Color.parseColor(when (course.color) {
            "teal" -> "#78AAA0"; "purple" -> "#A89BC9"; "apricot" -> "#CEA581"; else -> "#7FA8D2"
        }))
        click(view, slot("ls_small_content"), widgetId, "calendar", course.date)
    }
}
