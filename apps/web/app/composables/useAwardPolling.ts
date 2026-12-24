import type { AwardCampaign } from '~/types/awards'

export function useAwardPolling(
  campaign: Ref<AwardCampaign>,
  ready: Ref<boolean>,
  tab: Ref<string>,
  refresh: (view: 'candidates' | 'ranking' | 'status' | 'manual', signal: AbortSignal) => Promise<void>,
) {
  const liveRefreshing = ref(false)
  const liveError = ref('')
  let timer: ReturnType<typeof setInterval> | undefined
  let pending: AbortController | undefined
  const ranking = computed(() => tab.value === 'ranking' && campaign.value.phase === 'voting')
  const active = () =>
    ready.value && !!campaign.value.id && campaign.value.phase !== 'archived' && !document.hidden

  function stop() {
    clearInterval(timer)
    pending?.abort()
    pending = undefined
    liveRefreshing.value = false
  }
  async function poll(manual = false) {
    if ((!manual && !active()) || pending) return
    const request = new AbortController()
    pending = request
    liveRefreshing.value = true
    try {
      const candidates = tab.value === 'candidates' && campaign.value.phase === 'voting'
      const view = ranking.value ? 'ranking' : candidates ? 'candidates' : 'status'
      await refresh(manual && view === 'status' ? 'manual' : view, request.signal)
      if (pending === request) liveError.value = ''
    } catch {
      if (pending === request) liveError.value = '活动暂时无法更新，请稍后重试'
    } finally {
      if (pending === request) {
        pending = undefined
        liveRefreshing.value = false
      }
    }
  }
  function schedule(immediate: boolean) {
    stop()
    if (!active()) return
    if (immediate) void poll()
    timer = setInterval(poll, ranking.value ? 5000 : 30000)
  }
  const resume = () => schedule(true)
  onMounted(() => {
    watch(
      [ready, () => campaign.value.id, () => campaign.value.phase, tab],
      (current, previous) => {
        liveError.value = ''
        schedule(current[3] !== previous[3] && ranking.value)
      },
      { immediate: true },
    )
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
  })
  onBeforeUnmount(() => {
    stop()
    document.removeEventListener('visibilitychange', resume)
    window.removeEventListener('online', resume)
  })
  return { liveRefreshing, liveError, refreshScores: () => poll(true) }
}
