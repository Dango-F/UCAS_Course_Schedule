<script lang="ts">
import { initializeWidgetPlatform } from './services/widget-platform'
import { refreshWidgetActions } from './services/widget-sync'
import { useScheduleStore } from './stores/schedule'
import { protectNativeLaunchScreen } from './services/launch-screen'
import { enterUpdateForeground, updateForeground } from './services/app-update'
export default {
  onLaunch() { protectNativeLaunchScreen(); initializeWidgetPlatform(); refreshWidgetActions() },
  onShow() {
    refreshWidgetActions()
    enterUpdateForeground()
    // One redraw per app foreground, including a cold launch. Page mounts and
    // internal navigation must not submit the same cards again.
    // #ifdef APP-PLUS
    void useScheduleStore().reconcileWidgets()
    // #endif
  },
  onHide() { updateForeground.value = 0 },
}
</script>
<style lang="scss">
@import './styles/base.scss';
</style>
