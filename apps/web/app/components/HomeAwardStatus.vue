<script setup lang="ts">
import { awardStatus, countdown, type PublicCampaign } from '~/utils/award-status'
import { formatAwardTime } from '~/utils/award-time'

const campaign = shallowRef<PublicCampaign | null>(null)
const now = ref(0)
const status = computed(() => awardStatus(campaign.value, now.value))
const destination = computed(() =>
  campaign.value ? { path: '/awards', query: { campaign: campaign.value.id } } : '/awards',
)
let offset = 0
let timer: ReturnType<typeof setTimeout> | undefined
let nextRefresh = 0
let pending: AbortController | undefined

async function refresh() {
  if (pending || document.hidden) return
  const controller = new AbortController()
  pending = controller
  try {
    const data = await $fetch<{ campaign: PublicCampaign | null; serverTime: number }>('/api/award-status', {
      signal: controller.signal,
      timeout: 6000,
      retry: 0,
    })
    if (controller.signal.aborted || !Number.isFinite(data.serverTime)) return
    offset = data.serverTime - Date.now()
    now.value = data.serverTime
    campaign.value = data.campaign
  } catch {
    // Retain the last known schedule, or the ordinary link on an older API.
  } finally {
    pending = undefined
    nextRefresh = Date.now() + 60_000
    if (!controller.signal.aborted) tick()
  }
}

function tick() {
  clearTimeout(timer)
  if (document.hidden) return
  const before = status.value.deadline
  const localTime = Date.now()
  now.value = localTime + offset
  if (localTime >= nextRefresh || (before && now.value >= before)) void refresh()
  if (status.value.deadline) timer = setTimeout(tick, 1000)
  else if (!pending) timer = setTimeout(tick, Math.max(1000, nextRefresh - localTime))
}
onMounted(() => {
  tick()
  document.addEventListener('visibilitychange', tick)
  window.addEventListener('online', refresh)
})
onBeforeUnmount(() => {
  clearTimeout(timer)
  pending?.abort()
  document.removeEventListener('visibilitychange', tick)
  window.removeEventListener('online', refresh)
})
</script>

<template>
  <NuxtLink class="home-award" :to="destination">
    <span class="award-name"
      ><AppIcon name="trophy" :size="18" /><strong
        ><template v-if="campaign">第 {{ campaign.edition }} 届</template>十二橙器</strong
      ></span
    >
    <span class="award-stage">{{ status.label }}</span>
    <span v-if="status.deadline" class="award-clock">
      {{ status.prefix }}
      <time
        :datetime="new Date(status.deadline).toISOString()"
        :title="formatAwardTime(new Date(status.deadline).toISOString()) + '（北京时间）'"
        >{{ countdown(status.deadline, now) }}</time
      >
    </span>
    <span class="award-action">{{ status.action }}<AppIcon name="arrowUpRight" :size="15" /></span>
  </NuxtLink>
</template>

<style scoped>
.home-award {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin-top: 16px;
  padding: 12px 20px;
  min-height: 60px;
  border-radius: var(--radius-card);
  border: 1px solid var(--line);
  background: linear-gradient(110deg, var(--orange-soft), transparent 65%), var(--surface);
  font-size: 14px;
}
.home-award:hover {
  border-color: var(--orange);
}
.award-name,
.award-clock,
.award-action {
  display: inline-flex;
  gap: 8px;
  align-items: center;
}
.award-name strong {
  font-family: var(--serif);
  font-size: 18px;
}
.award-name .app-icon,
.award-action .app-icon {
  color: var(--orange);
}
.award-stage {
  color: var(--ink);
  font-weight: 600;
}
.award-clock {
  color: var(--subtle);
}
.award-clock time {
  color: var(--ink);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.award-action {
  margin-left: auto;
  font-weight: 600;
}
@media (max-width: 600px) {
  .home-award {
    display: grid;
    grid-template-columns: 1fr auto;
    padding: 12px;
    gap: 8px;
    font-size: 13px;
  }
  .award-name strong {
    font-size: 16px;
  }
  .award-stage,
  .award-action {
    grid-column: 2;
    justify-self: end;
  }
  .award-stage + .award-action {
    grid-column: 1 / -1;
  }
  .award-clock {
    flex-wrap: wrap;
    gap: 4px;
  }
  .award-action {
    gap: 4px;
  }
}
</style>
