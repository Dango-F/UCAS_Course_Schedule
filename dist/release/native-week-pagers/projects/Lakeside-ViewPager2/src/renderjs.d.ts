import 'vue'

// The uni-app compiler supplies this module in the view layer. vue-tsc does
// not discover <script module="nativeSwipe" lang="renderjs"> by itself.
declare module 'vue' {
  interface ComponentCustomProperties {
    scrollView: { reset(hidden: boolean): void }
    dotView: { finish(complete: boolean): void }
    editorView: { bindFolds(quiet: boolean): void }
    sheetView: { setExit(epoch: number): void }
    slideView: { prepare(phase: string): void }
    idleView: { configure(job?: { step: number; quiet: number }): void }
    glassPreview: { configure(config: { clarity:number; navMotion:'flow' | 'hop'; qElastic:boolean }): void }
    nativeNav: {
      configure(config: { epoch: number; activeIndex: number; visible: boolean; reducedMotion: boolean; navVisibility: 'fixed' | 'auto'; launchFade: boolean; controlsOpen: boolean; blur: number; tint: number; items: ReadonlyArray<{ label: string; icon: string; aria: string }> }): void
    }
    glassNav: {
      configure(config: { activeIndex: number; reducedMotion: boolean; clarity: number; navMotion:'flow' | 'hop'; qElastic:boolean; navVisibility:'fixed' | 'auto' }): void
    }
    nativeSwipe: {
      setContent(pages: unknown[]): void
      waitForDetail(week: number): void
      positionPager(command: { week: number; smooth: boolean; quiet: boolean; revision: number }): void
      syncSettledWeek(week: number): void
      dismissGridAdd(): void
    }
    nativeSwipeV3: { configure(config: { week: number; maxWeek: number; reducedMotion: boolean; revision: number }): void }
  }
}
