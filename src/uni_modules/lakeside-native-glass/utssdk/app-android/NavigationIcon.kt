package cn.lakeside.nativeglass

import android.content.res.ColorStateList
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.drawable.Drawable

internal class NavigationIcon(private val name: String) : Drawable() {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 1.8f
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
        color = Color.BLACK
    }

    override fun draw(canvas: Canvas) {
        val save = canvas.save()
        canvas.translate(bounds.left.toFloat(), bounds.top.toFloat())
        canvas.scale(bounds.width() / 24f, bounds.height() / 24f)
        when (name) {
            "grid" -> {
                canvas.drawRoundRect(4f, 4f, 20f, 20f, 3f, 3f, paint)
                canvas.drawLine(4f, 10f, 20f, 10f, paint)
                canvas.drawLine(10f, 10f, 10f, 20f, paint)
            }
            "clock" -> {
                canvas.drawCircle(12f, 12f, 8f, paint)
                canvas.drawLine(12f, 7f, 12f, 12f, paint)
                canvas.drawLine(12f, 12f, 15f, 14f, paint)
            }
            "settings" -> {
                canvas.drawLine(4f, 7f, 6f, 7f, paint)
                canvas.drawLine(12f, 7f, 20f, 7f, paint)
                canvas.drawCircle(9f, 7f, 3f, paint)
                canvas.drawLine(4f, 17f, 12f, 17f, paint)
                canvas.drawLine(18f, 17f, 20f, 17f, paint)
                canvas.drawCircle(15f, 17f, 3f, paint)
            }
            else -> {
                canvas.drawLine(4f, 12f, 10f, 6f, paint)
                canvas.drawLine(10f, 6f, 14f, 10f, paint)
                canvas.drawLine(14f, 10f, 17f, 7f, paint)
                canvas.drawLine(17f, 7f, 21f, 11f, paint)
                canvas.drawLine(4f, 17f, 20f, 17f, paint)
            }
        }
        canvas.restoreToCount(save)
    }

    override fun getIntrinsicWidth() = 24
    override fun getIntrinsicHeight() = 24
    override fun setTintList(tint: ColorStateList?) {
        paint.color = tint?.defaultColor ?: Color.BLACK
        invalidateSelf()
    }
    override fun setAlpha(alpha: Int) { paint.alpha = alpha; invalidateSelf() }
    override fun setColorFilter(filter: ColorFilter?) { paint.colorFilter = filter; invalidateSelf() }
    @Suppress("DEPRECATION")
    override fun getOpacity() = PixelFormat.TRANSLUCENT
}
