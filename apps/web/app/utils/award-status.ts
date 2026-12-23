import type { AwardCampaign } from '~/types/awards'

export type PublicCampaign = Pick<
  AwardCampaign,
  | 'id'
  | 'edition'
  | 'phase'
  | 'nominationStart'
  | 'nominationEnd'
  | 'votingStart'
  | 'votingEnd'
  | 'votingMode'
>

export function awardStatus(campaign: PublicCampaign | null, now: number) {
  if (!campaign) return { label: '历届书单与活动', action: '查看活动' }
  if (campaign.phase === 'archived') return { label: '已归档', action: '回顾书单' }
  if (campaign.phase === 'results') return { label: '结果已公布', action: '查看结果' }
  if (campaign.phase === 'draft') return { label: '筹备中', action: '查看安排' }

  const nominating = campaign.phase === 'nomination'
  const name = nominating
    ? '提名'
    : campaign.votingMode === 'tie-break'
      ? '加赛'
      : campaign.votingMode === 'supplementary'
        ? '补充投票'
        : '投票'
  const start = Date.parse((nominating ? campaign.nominationStart : campaign.votingStart) || '')
  const end = Date.parse((nominating ? campaign.nominationEnd : campaign.votingEnd) || '')
  if (now >= end) return { label: name + '已截止', action: '查看进展' }
  if (now < start) return { label: name + '即将开始', action: '查看安排', deadline: start, prefix: '距开始' }
  return {
    label: name + '中',
    action: '参与' + name,
    deadline: Number.isFinite(end) ? end : undefined,
    prefix: '距截止',
  }
}

export function countdown(deadline: number, now: number) {
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000))
  const days = Math.floor(seconds / 86400)
  const clock = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
    .map((value) => String(value).padStart(2, '0'))
    .join(':')
  return (days ? days + '天 ' : '') + clock
}
