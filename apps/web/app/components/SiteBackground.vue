<script setup lang="ts">
import { DEFAULT_BACKGROUND_IMAGE, DEFAULT_BACKGROUND_MOBILE } from '~/utils/site-background'
const { settings, load } = useSiteSettings()
const background = computed(() => settings.value.background)
const mobile = '(max-width:899px)'
const defaultArt = { desktop: DEFAULT_BACKGROUND_IMAGE, mobile: DEFAULT_BACKGROUND_MOBILE }
const selectedId = computed(() => background.value.mode === 'image' ? background.value.assetId : undefined)
const failed = ref(0)
watch(selectedId, () => { failed.value = 0 }, { flush: 'sync' })
const source = computed(() => {
  const id = selectedId.value
  if (id === undefined) return null
  if (id && failed.value === 0) {
    const base = '/api/site-background/' + id
    return { desktop: base + '/1920.webp', mobile: base + '/960.webp' }
  }
  if (id && failed.value === 1) {
    // Older API deployments only serve the original upload.
    const original = '/api/assets/' + id
    return { desktop: original, mobile: original }
  }
  return failed.value > (id ? 2 : 0) ? null : defaultArt
})
const displayed = shallowRef(source.value)
const artwork = ref<HTMLImageElement>()
function imageFailed(event: Event) {
  if (event.target === artwork.value && displayed.value === source.value) failed.value++
}
watch(source, async (next, _, onCleanup) => {
  if (!next) {
    displayed.value = next
    return
  }
  let cancelled = false
  onCleanup(() => { cancelled = true })
  const preview = new Image()
  preview.src = window.matchMedia(mobile).matches ? next.mobile : next.desktop
  try {
    await preview.decode()
    if (!cancelled) displayed.value = next
  } catch {
    if (!cancelled) failed.value++
  }
})
let timer: ReturnType<typeof setInterval> | undefined
function refresh() {
  if (document.visibilityState === 'visible') void load().catch(() => {})
}
onMounted(() => {
  if (artwork.value?.complete && !artwork.value.naturalWidth) failed.value++
  timer = setInterval(refresh, 60000)
  window.addEventListener('focus', refresh)
  document.addEventListener('visibilitychange', refresh)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  window.removeEventListener('focus', refresh)
  document.removeEventListener('visibilitychange', refresh)
})
const colors = computed(() => ({
  '--site-background-light': background.value.color,
  '--site-background-dark': background.value.darkColor,
}))
</script>
<template>
  <div
    class="site-background"
    :style="colors"
    :class="{ 'solid-background': background.mode === 'solid' }"
    aria-hidden="true"
  >
    <Transition name="background-swap">
      <picture v-if="displayed" :key="displayed.desktop" class="header-artwork">
        <source :media="mobile" :srcset="displayed.mobile" />
        <img
          ref="artwork"
          :src="displayed.desktop"
          alt=""
          width="1920"
          height="1356"
          decoding="async"
          fetchpriority="low"
          @error="imageFailed"
        />
      </picture>
    </Transition>
  </div>
</template>
<style>
:root {
  --site-background-light: #f7f6f2;
  --site-background-dark: #1d201c;
}
.site-background {
  position: fixed;
  inset: 0;
  z-index: -1;
  background: var(--site-background-light);
  pointer-events: none;
}
html[data-theme='dark'] .site-background {
  background: var(--site-background-dark);
}
.site-background .header-artwork {
  display: block;
  inset: 0;
  height: 100%;
  width: 100%;
}
.site-background .header-artwork img {
  object-position: center 40%;
}
@media (prefers-reduced-motion: no-preference) {
  .background-swap-enter-active, .background-swap-leave-active {
    transition: opacity 900ms ease-in-out;
  }
  .background-swap-enter-from, .background-swap-leave-to {
    opacity: 0;
  }
}
.site-background .header-artwork::after {
  background: linear-gradient(
    90deg,
    var(--site-background-light),
    transparent 48%,
    transparent 85%,
    var(--site-background-light)
  );
}
html[data-theme='dark'] .site-background .header-artwork::after {
  background: linear-gradient(
    90deg,
    var(--site-background-dark),
    transparent 48%,
    transparent 85%,
    var(--site-background-dark)
  );
}
</style>
