package com.lakeside.widget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.drawable.Icon

/** The compact system chip has one small icon and one text/clock slot. */
internal fun courseStatusIcon(context: Context, logo: Int, indicator: CourseIndicator, percent: Int): Icon {
    // Android tints small icons. Use alpha for contrast on both light and dark surfaces.
    val bitmap = Bitmap.createBitmap(120, 120, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE
        style = Paint.Style.STROKE
        strokeWidth = 9f
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }
    when (indicator) {
        CourseIndicator.UPCOMING -> {
            val bell = Path().apply {
                moveTo(60f, 14f)
                cubicTo(16f, 14f, 34f, 60f, 13f, 80f)
                quadTo(60f, 93f, 107f, 80f)
                cubicTo(86f, 60f, 104f, 14f, 60f, 14f)
                close()
            }
            canvas.drawPath(bell, stroke)
            canvas.drawLine(60f, 7f, 60f, 14f, stroke)
            canvas.drawArc(47f, 81f, 73f, 110f, 24f, 132f, false, stroke)
        }
        CourseIndicator.CONFLICT -> {
            val triangle = Path().apply {
                moveTo(60f, 9f)
                lineTo(114f, 103f)
                lineTo(6f, 103f)
                close()
            }
            canvas.drawPath(triangle, stroke)
            canvas.drawLine(60f, 44f, 60f, 67f, stroke)
            canvas.drawPoint(60f, 84f, stroke)
        }
        CourseIndicator.PROGRESS -> {
            stroke.alpha = 72
            canvas.drawCircle(60f, 60f, 53f, stroke)
            stroke.alpha = 255
            canvas.drawArc(7f, 7f, 113f, 113f, -90f, 3.6f * percent, false, stroke)
            requireNotNull(context.getDrawable(logo)).apply {
                setBounds(20, 19, 100, 99)
                draw(canvas)
            }
        }
    }
    return Icon.createWithBitmap(bitmap)
}
