<template>
  <view v-if="open || closing" class="editor-fold" :class="{ closing, opening }"
    :inert="closing || undefined" :aria-hidden="closing || undefined" @animationend.self="finish">
    <view class="editor-fold-inner"><slot /></view>
  </view>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps<{ open: boolean; reducedMotion: boolean }>()
// Initial content is already open when the editor slides in.
const opening = ref(false)
const closing = ref(false)
let fallback: ReturnType<typeof setTimeout> | undefined

function finish() {
  clearTimeout(fallback)
  opening.value = false
  closing.value = false
}

watch(() => props.open, open => {
  finish()
  if (props.reducedMotion) return
  opening.value = open
  closing.value = !open
  // Some Android WebViews omit animationend when a parent is hidden.
  fallback = setTimeout(finish, 400)
})
watch(() => props.reducedMotion, quiet => { if (quiet) finish() })
onBeforeUnmount(() => clearTimeout(fallback))
</script>

<style scoped>
.editor-fold { overflow:hidden; }
.editor-fold.opening { animation:unfold var(--editor-fold-duration) cubic-bezier(.32,.08,.24,1) backwards; }
.editor-fold-inner { overflow:hidden; }
.editor-fold.closing { height:0; animation:fold var(--editor-fold-duration) cubic-bezier(.4,0,.32,1) both; pointer-events:none; }
/* Hold the starting height until the view layer receives animationstart. */
@keyframes unfold { from { opacity:0; height:0; } to { opacity:1; } }
@keyframes fold { from { opacity:1; height:auto; } 85%,to { opacity:0; } }
@media (prefers-reduced-motion:reduce) { .editor-fold.opening,.editor-fold.closing { animation-duration:1ms; } }
</style>
