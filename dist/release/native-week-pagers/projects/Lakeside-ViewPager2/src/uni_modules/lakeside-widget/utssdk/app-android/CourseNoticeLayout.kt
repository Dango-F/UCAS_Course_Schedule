package com.lakeside.widget

import android.content.Context
import android.graphics.Rect
import android.graphics.Typeface
import android.os.Build
import android.text.TextPaint
import android.text.TextUtils
import android.util.TypedValue
import kotlin.math.abs
import kotlin.math.roundToInt

/** Standard notifications expose text fields, not custom views inside a live capsule. */
internal data class CourseNoticeText(val title: String, val body: String)

internal val isHonorDevice: Boolean
    get() = Build.BRAND.equals("HONOR", true) || Build.MANUFACTURER.equals("HONOR", true)

internal class CourseNoticeLayout(context: Context, upcoming: Boolean) {
    private val metrics = context.resources.displayMetrics
    private val honor = isHonorDevice
    // The shade and the expanded island share the same fields. Size for the
    // narrower shade and keep the same right edge on both rows.
    private val width = minOf(metrics.widthPixels.toFloat(), 360f * metrics.density) -
        (if (honor) 76f else 94f) * metrics.density

    private fun paint(sp: Float, face: Typeface) = TextPaint().apply {
        textSize = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, sp, metrics).roundToInt().toFloat()
        typeface = face
    }

    // MagicOS uses a smaller body for the pre-class BigTextStyle than for ProgressStyle.
    private val heading = paint(16f, if (honor) Typeface.create("sans-serif-medium", Typeface.NORMAL) else Typeface.DEFAULT_BOLD)
    private val body = paint(if (honor && upcoming) 13f else 14f, Typeface.DEFAULT)

    fun format(item: CourseNotice): CourseNoticeText? {
        if (item.courses.size == 1) {
            val title = heading.line(listOf(item.course.name, item.course.reminderTime), shorten = true) ?: return null
            val details = if (item.secondaryText.isBlank()) item.location
                else body.line(listOf(item.location, item.secondaryText), shorten = true) ?: item.course.reminderPeople
            return CourseNoticeText(title, details)
        }

        // A capsule only has one title and two body lines. Keep each course in
        // the same column across all three lines, even when the times differ.
        val rows = item.visibleCourses
        val names = heading.line(rows.map { it.name }, shorten = true) ?: return null
        val rooms = body.line(rows.map { it.reminderPeople }, shorten = true) ?: return null
        val times = body.line(rows.map { it.reminderTime }) ?: return null
        return CourseNoticeText(names, "$rooms\n$times")
    }

    private fun TextPaint.line(values: List<String>, shorten: Boolean = false): String? {
        val em = measureText("\u2003")
        val available = width - em * (values.size - 1)
        if (em <= 0f || available <= 0f) return null
        val cells = values.mapIndexed { index, raw ->
            val value = raw.replace('\n', ' ').replace('\r', ' ').trim()
            if (!shorten) value else {
                // Let either of two names borrow unused space from the shorter one.
                val limit = if (values.size == 2) {
                    available - minOf(available / 2, measureText(values[1 - index]))
                } else available / values.size
                TextUtils.ellipsize(value, this, limit, TextUtils.TruncateAt.END).toString()
            }
        }
        if (cells.any { it.isEmpty() }) return null
        val result = StringBuilder(cells.first())
        var cursor = measureText(cells.first())
        for (i in 1..cells.lastIndex) {
            val cell = cells[i]
            val advance = measureText(cell)
            // Align the visible edge, accounting for side bearings of digits such as 1.
            val bounds = Rect()
            getTextBounds(cell, 0, cell.length, bounds)
            val edge = if (bounds.isEmpty) advance else bounds.right.toFloat()
            val start = if (i == cells.lastIndex) width - edge else (width - advance) / 2
            val gap = start - cursor
            if (gap < em * 0.9f) return null
            val spaces = spacing(gap, em)
            result.append(spaces).append(cell)
            cursor += measureText(spaces) + advance
        }
        return result.toString().takeIf { measureText(it) <= width + 2f * metrics.density }
    }

    // Measure the actual spaces in this font. Quarter-em advances are not
    // necessarily a quarter of an em after the system rounds them to pixels.
    private fun TextPaint.spacing(gap: Float, em: Float): String {
        val quarter = measureText("\u2005")
        val fine = if (honor) measureText("\u200a") else 0f
        var best = ""
        var error = Float.MAX_VALUE
        for (q in 0..4) {
            val remaining = gap - q * quarter
            if (remaining < 0) break
            val count = (remaining / em).toInt().coerceAtMost(48)
            val rest = remaining - count * em
            val hairs = if (fine > 0f) (rest / fine).roundToInt().coerceAtMost(10) else 0
            val delta = abs(rest - hairs * fine)
            if (delta < error) {
                best = "\u2003".repeat(count) + "\u2005".repeat(q) + "\u200a".repeat(hairs)
                if (delta < 0.5f) break
                error = delta
            }
        }
        return best
    }
}
