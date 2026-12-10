package cn.lakeside.nativeweeks

import android.app.Activity
import android.view.View
import androidx.compose.runtime.*
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.AndroidUiDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.cancel
import androidx.lifecycle.*
import androidx.savedstate.*
import cn.lakeside.weekpager.*
import org.json.JSONObject

object PagerFactory {
    private const val MAX_CALENDAR_WEEK = 20

    @JvmStatic fun create(a:Activity, initial:JSONObject, events:WeekLayer.Events):WeekLayer.Engine {
        val view=ComposeView(a)
        val owner=object:SavedStateRegistryOwner {
            val registry=LifecycleRegistry(this)
            val controller=SavedStateRegistryController.create(this)
            override val lifecycle:Lifecycle get()=registry
            override val savedStateRegistry get()=controller.savedStateRegistry
        }
        owner.controller.performRestore(null)
        owner.registry.currentState=Lifecycle.State.RESUMED
        view.setViewTreeLifecycleOwner(owner)
        view.setViewTreeSavedStateRegistryOwner(owner)
        val scope=CoroutineScope(AndroidUiDispatcher.Main+SupervisorJob())
        val recomposer=Recomposer(scope.coroutineContext)
        view.setParentCompositionContext(recomposer)
        scope.launch { recomposer.runRecomposeAndApplyChanges() }
        view.addOnAttachStateChangeListener(object:View.OnAttachStateChangeListener{
            override fun onViewAttachedToWindow(v:View){}
            override fun onViewDetachedFromWindow(v:View){
                owner.registry.currentState=Lifecycle.State.DESTROYED
                recomposer.cancel()
                scope.cancel()
            }
        })
        var weekCount by mutableIntStateOf(initial.getInt("count").coerceIn(1, MAX_CALENDAR_WEEK))
        var command by mutableStateOf(WeekRequest(initial.getInt("week"),0,false))
        val content=mutableStateMapOf<Int,WeekScene>()
        var glass by mutableStateOf(initial.optBoolean("glass",true))
        view.setContent {
            key(weekCount) { CalendarWeekPager(weekCount, command, glass,
                events::select, events::motion,
                { week, offset -> events.optics((week.toDouble() + offset).coerceIn(1.0, weekCount.toDouble())) }
            ) { week, active ->
                content[week]?.let { scene -> key(week) { CourseWeek(scene, week, active, events) } }
            } }

        }
        return object:WeekLayer.Engine{
            override fun ownsLayoutTransition()=true
            override fun setGlassEnabled(enabled:Boolean){glass=enabled}
            override fun pages(scenes:Map<Int,WeekScene>){content.keys.toList().filterNot(scenes::containsKey).forEach(content::remove);content.putAll(scenes)}
            override fun view():View=view
            override fun position(week:Int,count:Int,currentTeachingWeek:Int,smooth:Boolean){
                weekCount=count.coerceIn(1, MAX_CALENDAR_WEEK)
                command=WeekRequest(week,command.revision+1,smooth)
            }
        }
    }
}
