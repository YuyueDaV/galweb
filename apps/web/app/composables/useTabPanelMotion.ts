import type { WatchSource } from 'vue'
import { animateMotion } from '~/utils/animate-motion'

export function useTabPanelMotion(
  selected: WatchSource<unknown>,
  panel: () => HTMLElement | null,
  options: { resize?: boolean } = {},
) {
  let animation: Animation | undefined

  watch(selected, async (_, __, onCleanup) => {
    let interrupted = false
    onCleanup(() => { interrupted = true })
    const previousHeight = options.resize ? panel()?.getBoundingClientRect().height : undefined
    animation?.cancel()
    await nextTick()
    if (interrupted) return

    const element = panel()
    if (!element?.offsetWidth) return
    const keyframes: Keyframe[] = [{ opacity: 0.48 }, { opacity: 1 }]
    if (previousHeight) {
      const height = element.getBoundingClientRect().height
      if (Math.abs(height - previousHeight) >= 1) {
        keyframes[0] = { ...keyframes[0], height: `${previousHeight}px` }
        keyframes[1] = { ...keyframes[1], height: `${height}px` }
        for (const keyframe of keyframes) keyframe.overflow = 'clip'
      }
    }
    animation = animateMotion(element, keyframes, {
      duration: 220,
      easing: 'cubic-bezier(0.2, 0.75, 0.25, 1)',
    })
  })
  onScopeDispose(() => animation?.cancel())
}
