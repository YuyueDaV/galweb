export function animateMotion(
  element: HTMLElement | null,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions,
) {
  if (!element?.animate) return
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
  if (preference.matches) return

  const animation = element.animate(keyframes, options)
  function stopForReducedMotion(event: MediaQueryListEvent) {
    if (event.matches) animation.cancel()
  }
  preference.addEventListener('change', stopForReducedMotion)
  const cleanup = () => preference.removeEventListener('change', stopForReducedMotion)
  void animation.finished.then(cleanup, cleanup)
  return animation
}
