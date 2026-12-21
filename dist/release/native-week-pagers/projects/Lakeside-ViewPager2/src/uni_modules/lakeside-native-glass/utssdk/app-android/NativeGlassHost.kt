package cn.lakeside.nativeglass

import android.app.Activity
import android.content.res.ColorStateList
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Outline
import android.graphics.Shader
import android.graphics.Paint
import android.graphics.Rect
import android.os.Build
import android.util.Log
import android.view.MotionEvent
import android.view.View
import android.view.ViewOutlineProvider
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.SeekBar
import android.widget.LinearLayout
import android.widget.TextView
import com.example.liquidglass.GlassMaterial
import com.example.liquidglass.LiquidGlassTabBar
import com.example.liquidglass.LiquidGlassView
import org.json.JSONObject
import kotlin.math.roundToInt

object NativeGlassHost {
    private var active: Navigation? = null
    private var pending: String? = null
    private val tokenPattern = Regex("glass-[a-z0-9]+")

    @JvmStatic
    fun isSupported(): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU

    @JvmStatic
    fun update(activity: Activity, state: String) {
        if (!isSupported()) return
        val data = runCatching { JSONObject(state) }.getOrNull() ?: return
        val token = data.optString("token")
        if (!tokenPattern.matches(token)) return
        activity.runOnUiThread {
            if (data.optBoolean("dispose")) {
                active?.takeIf { it.token == token }?.close()
                if (pending == token) pending = null
                return@runOnUiThread
            }
            if (activity.isFinishing || activity.isDestroyed) return@runOnUiThread
            active?.takeIf { it.token == token }?.let { current ->
                runCatching { current.apply(data) }.onFailure { current.fail(it) }
                return@runOnUiThread
            }
            if (pending == token) return@runOnUiThread
            pending = token
            // The active renderjs document identifies itself. Packaged and debug WebViews can use different URL schemes.
            val marker = "window.__lakesideNativeGlass?.token===${JSONObject.quote(token)}"
            val decor = activity.window.decorView
            webViews(decor).filter { it.isAttachedToWindow && it.isShown }.forEach { web ->
                web.evaluateJavascript(marker) { result ->
                    if (result != "true" || pending != token || !web.isAttachedToWindow) return@evaluateJavascript
                    pending = null
                    active?.close()
                    try {
                        val navigation = Navigation(activity, web, token, data)
                        active = navigation
                        navigation.apply(data)
                        navigation.call("attached()")
                    } catch (error: Exception) {
                        active?.close()
                        Log.w("LakesideNativeGlass", "Could not mount native navigation", error)
                        notify(web, token, "failed()")
                    } catch (error: LinkageError) {
                        active?.close()
                        Log.w("LakesideNativeGlass", "Could not load the native glass renderer", error)
                        notify(web, token, "failed()")
                    }
                }
            }
            decor.postDelayed({ if (pending == token) pending = null }, 700)
        }
    }

    private fun webViews(view: View): Sequence<WebView> = sequence {
        if (view is WebView) yield(view)
        else if (view is ViewGroup) {
            for (i in 0 until view.childCount) yieldAll(webViews(view.getChildAt(i)))
        }
    }

    private fun notify(web: WebView, token: String, event: String) {
        web.evaluateJavascript("if(window.__lakesideNativeGlass?.token===${JSONObject.quote(token)})window.__lakesideNativeGlass.$event", null)
    }

    /** Keep the overlay beside the bounded WebView branch, where the native pagers also draw. */
    private fun contentBranch(web: WebView): View {
        var branch: View = web
        while (branch.parent is ViewGroup) {
            val parent = branch.parent as ViewGroup
            if (parent is FrameLayout && !parent.javaClass.name.contains("PullToRefresh")) return branch
            branch = parent
        }
        error("The app WebView has no frame for native glass")
    }

    private class Navigation(activity: Activity, private val web: WebView, val token: String, data: JSONObject) {
        private val branch = contentBranch(web)
        private val parent = branch.parent as FrameLayout
        private val controls = mutableMapOf<String, SeekBar>()
        private val webPosition = IntArray(2)
        private val hostPosition = IntArray(2)
        private var oldLayer: Int? = null
        private var applying = false
        private var webIndex = -1
        private var shown = false
        private var visibilityEpoch = -1
        private var announcedEpoch = -1
        private var drawFailed = false
        private var transparent = false
        private var quiet = false
        private val visibleBounds = Rect()
        private val rim = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = activity.resources.displayMetrics.density
        }
        private val bevel = Paint(rim).apply {
            strokeWidth = 2f * activity.resources.displayMetrics.density
        }
        // Travels with the upstream droplet, including its stretch and drag transforms.
        private val selectionOutline = object : View(activity) {
            private val density = resources.displayMetrics.density
            private val edge = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                style = Paint.Style.STROKE
                strokeWidth = density
                color = 0x39566578
                setShadowLayer(1.6f * density, 0f, density, 0x48414c5d)
            }

            override fun onDraw(canvas: Canvas) {
                val inset = 2.5f * density
                val radius = (height / 2f - inset).coerceAtLeast(0f)
                canvas.drawRoundRect(inset, inset, width - inset, height - inset, radius, radius, edge)
            }
        }
        private val bar = object : LiquidGlassTabBar(activity) {
            override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
                super.onSizeChanged(w, h, oldw, oldh)
                if (w <= 0 || h <= 0) return
                // Project the whole capsule onto the CSS 145-degree gradient axis.
                val dx = 0.57357645f
                val dy = 0.81915206f
                val half = (w * dx + h * dy) / 2f
                rim.shader = LinearGradient(w / 2f - dx * half, h / 2f - dy * half,
                    w / 2f + dx * half, h / 2f + dy * half,
                    intArrayOf(0xF2FFFFFF.toInt(), 0x65FFFFFF, 0x298391A3, 0xABFFFFFF.toInt(), 0x40FFFFFF),
                    floatArrayOf(.02f, .28f, .48f, .72f, 1f), Shader.TileMode.CLAMP)
                bevel.shader = LinearGradient(0f, 0f, 0f, h.toFloat(),
                    intArrayOf(0xB8FFFFFF.toInt(), Color.TRANSPARENT, 0x2033445B),
                    floatArrayOf(0f, .5f, 1f), Shader.TileMode.CLAMP)
                invalidateOutline()
            }

            fun useLightPageContrast() = onAppearanceChanged(true)

            // The library reapplies translucent inactive tints on both events.
            override fun onAppearanceChanged(isOverLight: Boolean) {
                super.onAppearanceChanged(isOverLight)
                tintInactiveTabs()
            }

            fun tintInactiveTabs() {
                val row = getChildAt(0) as? LinearLayout ?: return
                for (index in 0 until row.childCount) {
                    if (index == selectedIndex) continue
                    val tab = row.getChildAt(index) as? LinearLayout ?: continue
                    for (child in 0 until tab.childCount) {
                        when (val view = tab.getChildAt(child)) {
                            is ImageView -> view.imageTintList = ColorStateList.valueOf(Color.BLACK)
                            is TextView -> view.setTextColor(Color.BLACK)
                        }
                    }
                }
            }

            override fun draw(canvas: Canvas) {
                if (drawFailed) return
                try {
                    super.draw(canvas)
                } catch (error: RuntimeException) {
                    reportDrawFailure(error)
                } catch (error: LinkageError) {
                    reportDrawFailure(error)
                }
            }

            override fun onDraw(canvas: Canvas) {
                if (!transparent) super.onDraw(canvas)
                val epoch = visibilityEpoch
                if (shown && epoch != announcedEpoch && canvas.isHardwareAccelerated &&
                    width > 1 && height > 1 && isShown && getGlobalVisibleRect(visibleBounds)) {
                    announcedEpoch = epoch
                    // Acknowledge only a frame actually drawn by this native bar.
                    post {
                        if (active === this@Navigation && !drawFailed && shown && epoch == visibilityEpoch) {
                            call("presented($epoch)")
                        }
                    }
                }
            }

            override fun dispatchDraw(canvas: Canvas) {
                super.dispatchDraw(canvas)
                val inner = bevel.strokeWidth / 2f
                val innerRadius = (height / 2f - inner).coerceAtLeast(0f)
                canvas.drawRoundRect(inner, inner, width - inner, height - inner, innerRadius, innerRadius, bevel)
                val inset = rim.strokeWidth / 2f
                val radius = (height / 2f - inset).coerceAtLeast(0f)
                canvas.drawRoundRect(inset, inset, width - inset, height - inset, radius, radius, rim)
            }

            override fun dispatchTouchEvent(event: MotionEvent): Boolean {
                // Tabs already have their listeners when the visual fade starts.
                if (!shown) return false
                if (event.actionMasked == MotionEvent.ACTION_DOWN) call("pressed(true)")
                val handled = super.dispatchTouchEvent(event)
                if (event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL) {
                    call("pressed(false)")
                }
                return handled
            }
        }
        private val detach = object : View.OnAttachStateChangeListener {
            override fun onViewAttachedToWindow(view: View) = Unit
            override fun onViewDetachedFromWindow(view: View) { close() }
        }

        init {
            check(web.isHardwareAccelerated)
            val items = data.getJSONArray("items")
            bar.setTabs(List(items.length()) { i ->
                val item = items.getJSONObject(i)
                LiquidGlassTabBar.TabItem(item.getString("label"), NavigationIcon(item.getString("icon")))
            })
            bar.outlineProvider = object : ViewOutlineProvider() {
                override fun getOutline(view: View, outline: Outline) {
                    outline.setRoundRect(0, 0, view.width, view.height, view.height / 2f)
                    outline.alpha = .38f
                }
            }
            bar.elevation = 6f * activity.resources.displayMetrics.density
            bar.outlineAmbientShadowColor = Color.rgb(36, 50, 74)
            bar.outlineSpotShadowColor = Color.rgb(24, 44, 64)
            bar.material = GlassMaterial.REGULAR
            bar.useShaderPipeline = true
            bar.enableBackdropBlur = true
            bar.saturation = 150f
            bar.enableChromaticDispersion = true
            bar.enableEdgeHighlight = true
            bar.enableAdaptiveTint = false
            bar.selectedTintColor = Color.rgb(29, 79, 159)
            bar.useLightPageContrast()
            bar.backdropSource = parent
            // The droplet retains the upstream lens, drag, stretch and settle behavior.
            (bar.getChildAt(1) as? LiquidGlassView)?.apply {
                enableChromaticDispersion = true
                enableEdgeHighlight = true
                enableAdaptiveTint = false
                setNavigationMaterial(0x0D000000, 0f, 0f)
                saturation = 100f
                addView(selectionOutline, FrameLayout.LayoutParams(-1, -1))
            }
            (bar.getChildAt(0) as? LinearLayout)?.let { row ->
                row.layoutParams = row.layoutParams.apply { height = FrameLayout.LayoutParams.MATCH_PARENT }
                for (i in 0 until row.childCount) {
                    row.getChildAt(i).apply {
                        layoutParams = layoutParams.apply { height = LinearLayout.LayoutParams.MATCH_PARENT }
                        setPadding(paddingLeft, 0, paddingRight, 0)
                        contentDescription = items.getJSONObject(i).getString("aria")
                        isFocusable = true
                        setOnClickListener { bar.selectedIndex = i }
                    }
                }
            }
            bar.onTabSelected = { index ->
                bar.tintInactiveTabs()
                if (!applying && shown) call("selected($index)")
            }
            bar.visibility = View.INVISIBLE
            parent.addView(bar, FrameLayout.LayoutParams(1, 1))
            web.addOnAttachStateChangeListener(detach)
        }

        fun call(event: String) = notify(web, token, event)

        fun apply(data: JSONObject) {
            val scale = data.getDouble("scale")
            require(scale.isFinite() && scale in 0.25..12.0)
            web.getLocationOnScreen(webPosition)
            parent.getLocationOnScreen(hostPosition)
            val width = (data.getDouble("width") * scale).roundToInt().coerceIn(1, web.width.coerceAtLeast(1))
            val height = (data.getDouble("height") * scale).roundToInt().coerceIn(1, web.height.coerceAtLeast(1))
            bar.x = (webPosition[0] - hostPosition[0] + data.getDouble("left") * scale).toFloat()
            bar.y = (webPosition[1] - hostPosition[1] + data.getDouble("top") * scale).toFloat()
            val params = bar.layoutParams
            if (params.width != width || params.height != height) {
                params.width = width
                params.height = height
                bar.layoutParams = params
            }
            val next = data.getInt("activeIndex")
            if (next != webIndex) {
                webIndex = next
                applying = true
                try { if (bar.selectedIndex != next) bar.selectedIndex = next }
                finally { applying = false }
            }
            val blur = data.getInt("blur").coerceIn(0, 100)
            val tint = data.getInt("tint").coerceIn(0, 100)
            transparent = blur == 0 && tint == 0
            quiet = data.optBoolean("reducedMotion")
            bar.enableBackdropBlur = blur > 0
            bar.blurAmount = blur / 100f
            bar.setGlassTint(Color.WHITE, tint / 100f)
            val droplet = bar.getChildAt(1) as? LiquidGlassView
            droplet?.setGlassTint(Color.rgb(227, 227, 227), tint / 100f)
            updateControls(data, scale)
            val launchFade = data.optBoolean("launchFade")
            val visible = data.optBoolean("visible")
            visibilityEpoch = data.optInt("epoch", 0)
            if (transparent) restoreLayer()
            else if (oldLayer == null) {
                oldLayer = branch.layerType
                branch.setLayerType(View.LAYER_TYPE_HARDWARE, null)
                bar.prepareNavigationLens()
                droplet?.prepareNavigationLens()
            }
            // The lens draws the same live hardware backdrop from its first visible frame.
            val returning = data.optBoolean("returning")
            if (visible && !shown && (launchFade || returning) && !quiet) {
                bar.alpha = 0f
                bar.animate().alpha(1f).setDuration(if (launchFade) 220L else data.optLong("returnDuration", 250L)).start()
            } else if (!visible || (!launchFade && !returning)) {
                bar.animate().cancel()
                bar.alpha = 1f
            }
            setShown(visible)
        }

        private fun updateControls(data: JSONObject, scale: Double) {
            val positions = data.optJSONArray("controls")
            if (positions == null || positions.length() == 0) {
                if (controls.isNotEmpty()) {
                    controls.values.forEach { parent.removeView(it) }
                    controls.clear()
                }
                return
            }
            val visibleKeys = mutableSetOf<String>()
            for (i in 0 until positions.length()) {
                val rect = positions.getJSONObject(i)
                val key = rect.getString("key")
                if (key != "blur" && key != "tint") continue
                visibleKeys.add(key)
                val slider = controls.getOrPut(key) {
                    SeekBar(web.context).apply {
                        max = 100
                        progress = data.getInt(key)
                        contentDescription = if (key == "blur") "模糊量" else "染色强度"
                        setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                            private var tracking = false
                            override fun onStartTrackingTouch(sb: SeekBar) { tracking = true }
                            override fun onProgressChanged(sb: SeekBar, value: Int, fromUser: Boolean) {
                                if (fromUser) call("control('$key',$value,${!tracking})")
                            }
                            override fun onStopTrackingTouch(sb: SeekBar) {
                                tracking = false
                                call("control('$key',${sb.progress},true)")
                            }
                        })
                        this@Navigation.parent.addView(this, FrameLayout.LayoutParams(1, 1))
                    }
                }
                val value = data.getInt(key)
                if (!slider.isPressed && slider.progress != value) slider.progress = value
                val width = (rect.getDouble("width") * scale).roundToInt().coerceAtLeast(1)
                val height = (rect.getDouble("height") * scale).roundToInt().coerceAtLeast(1)
                val lp = slider.layoutParams
                if (lp.width != width || lp.height != height) {
                    lp.width = width
                    lp.height = height
                    slider.layoutParams = lp
                }
                slider.x = (webPosition[0] - hostPosition[0] + rect.getDouble("left") * scale).toFloat()
                slider.y = (webPosition[1] - hostPosition[1] + rect.getDouble("top") * scale).toFloat()
                slider.clipBounds = Rect(0, (rect.getDouble("clipTop") * scale).roundToInt(), width,
                    (rect.getDouble("clipBottom") * scale).roundToInt())
            }
            for (key in controls.keys - visibleKeys) parent.removeView(controls.remove(key))
        }

        private fun setShown(visible: Boolean) {
            shown = visible
            val useLens = visible && !transparent
            bar.enableSensorHighlight = useLens && !quiet
            val droplet = bar.getChildAt(1) as? LiquidGlassView
            droplet?.enableSensorHighlight = bar.enableSensorHighlight
            droplet?.setWillNotDraw(!useLens)
            selectionOutline.visibility = if (useLens) View.GONE else View.VISIBLE
            bar.enableDynamicBackground = useLens
            bar.visibility = if (visible) View.VISIBLE else View.INVISIBLE
            if (visible) bar.invalidate()
        }

        private fun restoreLayer() {
            oldLayer?.let { branch.setLayerType(it, null) }
            oldLayer = null
        }

        private fun reportDrawFailure(error: Throwable) {
            if (drawFailed) return
            drawFailed = true
            bar.post { if (active === this) fail(error) }
        }

        fun fail(error: Throwable) {
            Log.w("LakesideNativeGlass", "Native navigation did not render", error)
            close()
            call("failed()")
        }

        fun close() {
            if (active === this) active = null
            web.removeOnAttachStateChangeListener(detach)
            bar.enableDynamicBackground = false
            bar.enableSensorHighlight = false
            bar.backdropSource = null
            controls.values.forEach { parent.removeView(it) }
            controls.clear()
            parent.removeView(bar)
            restoreLayer()
        }
    }
}
