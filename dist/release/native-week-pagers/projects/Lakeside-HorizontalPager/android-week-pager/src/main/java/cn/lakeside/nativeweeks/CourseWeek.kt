package cn.lakeside.nativeweeks

import android.view.animation.PathInterpolator
import android.graphics.Region
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp

private val cardEasing = PathInterpolator(.23f,.55f,.28f,1f)
private val surfaceEasing = PathInterpolator(0f,0f,.58f,1f)

@Composable
fun CourseWeek(scene: WeekScene, week: Int, active: Boolean, events: WeekLayer.Events) {
    val pages = remember(week) { arrayOfNulls<WeekScene>(2) }
    pages[if (scene.grid) 0 else 1] = scene
    val gridScroll = rememberScrollState()
    val listScroll = rememberScrollState()
    val target = if (scene.grid) 0f else 1f
    var progress by remember(week) { mutableFloatStateOf(target) }
    BoxWithConstraints(Modifier.fillMaxSize().background(Color.White)) {
        val unit = maxWidth / scene.width
        val scale = with(LocalDensity.current) { unit.toPx() }
        val viewport = with(LocalDensity.current) { maxHeight.toPx() }
        val list = pages[1]
        val visibleCards = remember(list, listScroll.value, scale, viewport) {
            list?.buttons?.filter { it.id >= 10 && (it.y + it.h) * scale > listScroll.value &&
                it.y * scale < viewport + listScroll.value }.orEmpty()
        }
        val spread = (26 * (visibleCards.size - 1)).coerceIn(0,130)
        val duration = if (visibleCards.isEmpty()) 70 else 120 + spread
        LaunchedEffect(week, target, active) {
            val from = progress
            if (active && !scene.quiet && from != target) {
                val start = withFrameNanos { it }
                do {
                    val elapsed = withFrameNanos { (it-start)/1_000_000f }
                    progress = if (target > from) (from + elapsed/duration).coerceAtMost(target)
                               else (from - elapsed/duration).coerceAtLeast(target)
                } while (progress != target)
            } else progress = target
        }
        if (progress < 1f || scene.grid) pages[0]?.let {
            PageContent(it, week, events, unit, scale, gridScroll, scene.grid)
        }
        if ((progress > 0f || !scene.grid) && list != null) {
            // All clips replay this page's own measured Compose content. A layout
            // change never asks a software Canvas to capture a ComposeView.
            Box(Modifier.fillMaxSize().drawWithContent {
                val t = progress * duration
                if (progress >= 1f) drawContent()
                else if (t > 0f) {
                    val c = drawContext.canvas.nativeCanvas
                    val layer = c.saveLayerAlpha(0f,0f,size.width,size.height,
                        (255 * surfaceEasing.getInterpolation((t/70).coerceAtMost(1f))).toInt())
                    c.drawColor(0xfff6f8fc.toInt())
                    c.save()
                    for (card in visibleCards) {
                        val y=card.y*scale-listScroll.value
                        c.clipRect(card.x*scale,y,(card.x+card.w)*scale,y+card.h*scale,Region.Op.DIFFERENCE)
                    }
                    drawContent()
                    c.restore()
                    visibleCards.forEachIndexed { i,card ->
                        val delay = if(visibleCards.size<2) 0f else spread*i.toFloat()/(visibleCards.size-1)
                        val fraction = cardEasing.getInterpolation(((t-delay)/120f).coerceIn(0f,1f))
                        if(fraction>0f){
                            val y=card.y*scale-listScroll.value
                            c.save()
                            c.translate(-minOf(72f*scale,size.width*.18f)*(1-fraction),0f)
                            c.clipRect(card.x*scale,y,(card.x+card.w)*scale,y+card.h*scale)
                            val alpha=c.saveLayerAlpha(card.x*scale,y,(card.x+card.w)*scale,y+card.h*scale,(255*fraction).toInt())
                            drawContent()
                            c.restoreToCount(alpha)
                            c.restore()
                        }
                    }
                    c.restoreToCount(layer)
                }
            }) { PageContent(list,week,events,unit,scale,listScroll,!scene.grid) }
        }
    }
}

@Composable
private fun PageContent(scene: WeekScene,week:Int,events:WeekLayer.Events,unit:Dp,scale:Float,
    scroll:ScrollState, selected:Boolean) {
        LaunchedEffect(scroll, scale, selected) {
            if (!selected) return@LaunchedEffect
            snapshotFlow { scroll.value }.collect { if (scale > 0f) events.scrolled(week, it / scale) }
        }
        Column(Modifier.fillMaxSize()) {
            WeekSection(scene, unit, false, week, events)
            Box(Modifier.fillMaxSize().verticalScroll(scroll)) {
                WeekSection(scene, unit, true, week, events)
            }
        }
}

@Composable
private fun WeekSection(scene: WeekScene, unit: Dp, body: Boolean, week: Int, events: WeekLayer.Events) {
    val height = if (body) scene.bodyHeight else scene.headingHeight
    val density = LocalDensity.current
    Box(Modifier.fillMaxWidth().height(unit * height).drawWithContent {
        drawContent()
        if (body) events.drawn(week,scene)
    }) {
        Canvas(Modifier.matchParentSize()) {
            drawIntoCanvas { scene.draw(it.nativeCanvas, body, size.width) }
        }
        scene.labels.forEach { label ->
            if (label.body == body) {
                Box(Modifier.offset(unit * label.x, unit * label.y).size(unit * label.w, unit * label.h).clipToBounds(),
                    contentAlignment = if (label.left) Alignment.CenterStart else Alignment.Center) {
                    BasicText(label.text, Modifier.fillMaxWidth(), style = TextStyle(
                        color = Color(label.color), fontSize = with(density) { (unit * label.size).toSp() },
                        letterSpacing = with(density) { (unit * label.tracking).toSp() },
                        fontWeight = FontWeight(label.weight), lineHeight = with(density) { (unit * label.leading).toSp() },
                        textAlign = if (label.left) TextAlign.Left else TextAlign.Center,
                        platformStyle = PlatformTextStyle(includeFontPadding = false)
                    ), maxLines = label.lines, softWrap = label.lines > 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
        scene.buttons.forEach { button ->
            if (button.body == body) {
                Box(Modifier.offset(unit * button.x, unit * button.y).size(unit * button.w, unit * button.h)
                    .semantics { contentDescription = button.label }
                    .clickable(role = Role.Button) { events.action(week, button.id) })
            }
        }
    }
}
