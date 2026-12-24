import { animateMotion } from '~/utils/animate-motion'

const order = ['ranking', 'candidates', 'mine', 'ballot'] as const
type Tab = (typeof order)[number]

export function useAwardTabs() {
  const tab = ref<Tab>('candidates')
  const visited = reactive(new Set<Tab>(['candidates']))
  const queries = reactive({ candidates: '', ranking: '' })
  const search = computed({
    get: () => (tab.value === 'ranking' ? queries.ranking : queries.candidates),
    set: (value: string) => {
      queries[tab.value === 'ranking' ? 'ranking' : 'candidates'] = value
    },
  })
  const tabPanel = ref<HTMLElement | null>(null)
  const weightedBallotPanel = ref<HTMLElement | null>(null)
  const scrollOffsets = new Map<Tab, number>()
  let generation = 0
  let native: ViewTransition | undefined
  let fallback: Animation | undefined

  function cancel() {
    generation++
    fallback?.cancel()
    native?.skipTransition()
    native = undefined
    delete document.documentElement.dataset.awardDirection
  }
  function resetTabs() {
    cancel()
    tab.value = 'candidates'
    queries.candidates = queries.ranking = ''
    scrollOffsets.clear()
    visited.clear()
    visited.add('candidates')
  }
  function switchTab(next: Tab) {
    cancel()
    if (next === tab.value) return
    const request = generation
    const direction = order.indexOf(next) > order.indexOf(tab.value) ? 1 : -1
    const panel = tabPanel.value
    if (panel) scrollOffsets.set(tab.value, panel.getBoundingClientRect().top)
    const update = async () => {
      if (request !== generation) return
      visited.add(next)
      tab.value = next
      await nextTick()
      if (request !== generation || !panel) return
      const top = scrollOffsets.get(next)
      if (top !== undefined)
        window.scrollBy({ top: panel.getBoundingClientRect().top - top, behavior: 'instant' })
      if (!native) {
        const surface = next === 'ballot' && weightedBallotPanel.value ? weightedBallotPanel.value : panel
        fallback = animateMotion(
          surface,
          [
            { opacity: 0.5, transform: 'translateX(' + direction * 10 + 'px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 260, easing: 'cubic-bezier(.22,1,.36,1)' },
        )
      }
    }
    if (panel && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.documentElement.dataset.awardDirection = direction > 0 ? 'forward' : 'back'
      try {
        native = document.startViewTransition(update)
        const finish = () => {
          if (request !== generation) return
          native = undefined
          delete document.documentElement.dataset.awardDirection
        }
        void native.finished.then(finish, finish)
        return
      } catch {
        delete document.documentElement.dataset.awardDirection
      }
    }
    void update()
  }
  onBeforeUnmount(cancel)
  return { tab, search, queries, visited, tabPanel, weightedBallotPanel, switchTab, resetTabs }
}
