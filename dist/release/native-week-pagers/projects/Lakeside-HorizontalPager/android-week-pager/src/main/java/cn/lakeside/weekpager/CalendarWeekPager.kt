package cn.lakeside.weekpager

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier

data class WeekRequest(val week: Int, val revision: Long, val animate: Boolean)

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun CalendarWeekPager(
    weekCount: Int, request: WeekRequest, glassEnabled: Boolean,
    onCurrentWeek: (Int) -> Unit,
    onMotion: (Boolean) -> Unit,
    onOpticalPosition: (Int, Float) -> Unit,
    page: @Composable (week: Int, active: Boolean) -> Unit
) {
    fun index(week: Int) = week.coerceIn(1, weekCount) - 1
    val state = rememberPagerState(initialPage = index(request.week)) { weekCount }
    val selected = rememberUpdatedState(onCurrentWeek)
    val motion = rememberUpdatedState(onMotion)
    val optics = rememberUpdatedState(onOpticalPosition)
    if (glassEnabled) LaunchedEffect(state) {
        snapshotFlow { state.currentPage to state.currentPageOffsetFraction }.collect { (page,offset) ->
            optics.value(page + 1, offset)
        }
    }
    LaunchedEffect(state) {
        var previousPage: Int? = null
        var previousMotion: Boolean? = null
        snapshotFlow { Pair(state.currentPage, state.isScrollInProgress) }
            .collect { (pageIndex, moving) ->
                if (moving && previousMotion != true) motion.value(true)
                if (previousPage != pageIndex) selected.value(pageIndex + 1)
                if (!moving && previousMotion != false) motion.value(false)
                previousPage = pageIndex
                previousMotion = moving
            }
    }
    LaunchedEffect(state, request.revision) {
        val target = index(request.week)
        if (state.currentPage == target && state.currentPageOffsetFraction == 0f && !state.isScrollInProgress) {
            // No scroll-state transition will be emitted for this command.
            selected.value(target + 1)
            motion.value(false)
        } else {
            if (request.animate) state.animateScrollToPage(target) else state.scrollToPage(target)
        }
    }
    HorizontalPager(state, Modifier.fillMaxSize(), beyondViewportPageCount = 1) {
        page(it + 1, it == state.currentPage)
    }
}
