import type { Ref } from 'vue'
import { animateMotion } from '~/utils/animate-motion'

export function useTabHighlight(
  rail: Ref<HTMLElement | null>,
  highlight: Ref<HTMLSpanElement | null>,
  selected: Ref<string>,
) {
  let animation: Animation | undefined
  let target: { x: number; y: number; width: number; height: number } | undefined

  function position(animate: boolean) {
    const marker = highlight.value
    const button = rail.value?.querySelector<HTMLButtonElement>(':scope > button[aria-pressed="true"]')
    if (!marker || !button?.offsetWidth) return

    const next = {
      x: button.offsetLeft,
      y: button.offsetTop,
      width: button.offsetWidth,
      height: button.offsetHeight,
    }
    const previous = target
    if (previous && previous.x === next.x && previous.y === next.y &&
        previous.width === next.width && previous.height === next.height) return

    // Start at the current visual position if a rapid tap interrupts a slide.
    const start = animate && previous ? marker.getBoundingClientRect() : undefined
    animation?.cancel()
    target = next
    Object.assign(marker.style, {
      left: `${next.x}px`,
      top: `${next.y}px`,
      width: `${next.width}px`,
      height: `${next.height}px`,
    })
    marker.dataset.positioned = ''

    if (!start || !previous) return
    if (previous.y !== next.y) {
      animation = animateMotion(marker, [{ opacity: 0.15 }, { opacity: 1 }], {
        duration: 150,
        easing: 'ease-out',
      })
      return
    }

    const end = marker.getBoundingClientRect()
    animation = animateMotion(marker, [
      { transform: `translate(${start.x - end.x}px, ${start.y - end.y}px) scaleX(${start.width / end.width})` },
      { transform: 'none' },
    ], { duration: 240, easing: 'cubic-bezier(0.2, 0.75, 0.25, 1)' })
  }

  watch([rail, highlight], ([group, marker], _, onCleanup) => {
    target = undefined
    if (!group || !marker) return
    position(false)
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => position(false))
    observer?.observe(group)
    for (const button of group.querySelectorAll('button')) observer?.observe(button)
    onCleanup(() => {
      observer?.disconnect()
      animation?.cancel()
    })
  }, { flush: 'post' })

  watch(selected, () => position(true), { flush: 'post' })
  return position
}
