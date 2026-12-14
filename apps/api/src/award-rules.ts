// Generated from packages/domain by scripts/sync-award-rules.mjs. Do not edit.
import type {
  AwardBallotRules,
  AwardVotingRule,
  WeightedBallotInput,
  AccountRole,
  AwardPermission,
  AwardCampaign,
  AwardNomination,
  AwardCandidate,
  AwardBallot,
  AwardResult,
  CampaignPhase,
  AwardVotingMode,
  AwardTieBreakGroup,
  AwardTieBreakPool,
} from './award-types'

export const roleNames: Record<AccountRole, string> = {
  member: '普通成员',
  admin: '管理员',
  super_admin: '超级管理员',
}
export const phaseNames: Record<CampaignPhase, string> = {
  draft: '筹备中',
  nomination: '提名阶段',
  voting: '投票阶段',
  results: '结果公布',
  archived: '已归档',
}
export const permissionLabels: Record<AwardPermission, string> = {
  'nomination.submit': '提交与撤回本人提名',
  'ballot.submit': '提交与修改本人选票',
  'campaign.manage': '配置名额、时间与推进阶段',
  'nomination.review': '审核提名与推荐语',
  'campaign.create': '创建新一届活动',
  'campaign.archive': '归档活动结果',
  'campaign.delete': '删除活动',
  'account.view': '查看账号与角色',
  'account.status': '启用与禁用账号',
  'account.manage': '分配管理员权限',
}
const memberPermissions: AwardPermission[] = ['nomination.submit', 'ballot.submit']
const adminPermissions: AwardPermission[] = [
  ...memberPermissions,
  'campaign.manage',
  'nomination.review',
  'campaign.create',
  'campaign.archive',
  'campaign.delete',
]
export function hasAwardPermission(role: AccountRole, permission: AwardPermission) {
  return (
    role === 'super_admin' || (role === 'admin' ? adminPermissions : memberPermissions).includes(permission)
  )
}

export function isStaffRole(role: string) {
  return role === 'admin' || role === 'super_admin'
}

export function isOwnerRole(role: string) {
  return role === 'super_admin'
}

export const DEFAULT_BALLOT_RULES: AwardBallotRules = {
  loveLimit: 1,
  likeLimit: 2,
  lovePoints: 2,
  likePoints: 1,
  recommendationPoints: 2,
  recommendationLimit: 3,
}
export function ballotRules(campaign: AwardCampaign): AwardBallotRules {
  return campaign.ballotRules || { ...DEFAULT_BALLOT_RULES }
}
// Persist the new defaults on creation. Old records without rules retain their original weights.
export function newAwardBallotRules(edition: number): AwardBallotRules {
  return { ...DEFAULT_BALLOT_RULES, recommendationPoints: edition >= 3 ? 1 : 2 }
}
export function loveChoices(input: Pick<WeightedBallotInput, 'loveId' | 'loveIds'>) {
  return input.loveIds ?? (input.loveId ? [input.loveId] : [])
}
export function validateBallotRules(rules: AwardBallotRules) {
  for (const key of ['loveLimit', 'likeLimit'] as const)
    if (!Number.isInteger(rules[key]) || rules[key] < 0 || rules[key] > 10)
      return '每种票数需为 0–10 的整数。'
  if (rules.loveLimit + rules.likeLimit < 1) return '至少需要开放一种选票。'
  for (const key of ['lovePoints', 'likePoints', 'recommendationPoints'] as const)
    if (!Number.isInteger(rules[key]) || rules[key] < 0 || rules[key] > 100) return '分值需为 0–100 的整数。'
  if (
    !Number.isInteger(rules.recommendationLimit) ||
    rules.recommendationLimit < 0 ||
    rules.recommendationLimit > rules.loveLimit + rules.likeLimit
  )
    return '推荐词份数上限不能超过可投作品数。'
  return ''
}
export function campaignVotingRule(campaign: AwardCampaign): AwardVotingRule {
  return campaign.votingRule || (campaign.phase === 'draft' ? 'weighted-v1' : 'legacy')
}
export function normalizeCampaign(campaign: AwardCampaign): AwardCampaign {
  const votingRule = campaignVotingRule(campaign)
  return {
    ...campaign,
    votingRule,
    ...(votingRule === 'weighted-v1' ? { ballotRules: ballotRules(campaign) } : {}),
    voteLimit:
      votingRule === 'weighted-v1'
        ? ballotRules(campaign).loveLimit + ballotRules(campaign).likeLimit
        : campaign.voteLimit,
  }
}
export function awardVotingMode(campaign: AwardCampaign): AwardVotingMode {
  return campaign.votingMode || ((campaign.votingRound || 1) > 1 ? 'supplementary' : 'standard')
}
export function awardVotingCandidates(campaign: AwardCampaign, candidates: AwardCandidate[]) {
  if (awardVotingMode(campaign) === 'tie-break') {
    const ids = new Set(campaign.tieBreakGroups?.flatMap((group) => group.candidateIds) || [])
    return candidates.filter((item) => ids.has(item.id))
  }
  return candidates.filter((item) => !campaign.lockedCandidateIds?.includes(item.id))
}
export function findAwardTieGroups(results: AwardResult[]): AwardTieBreakGroup[] {
  const groups = new Map<number, AwardResult[]>()
  for (const item of results) {
    if (item.votes <= 0 || item.rank <= 0) continue
    const tied = groups.get(item.rank) || []
    tied.push(item)
    groups.set(item.rank, tied)
  }
  return [...groups]
    .filter(([, tied]) => tied.length > 1)
    .sort(([a], [b]) => a - b)
    .map(([rank, tied]) => {
      const rankSlots = tied.map((item, index) => item.rankSlot ?? rank + index).sort((a, b) => a - b)
      return {
        rank,
        candidateIds: tied.map((item) => item.id),
        ...(rankSlots.some((slot, index) => slot !== rank + index) ? { rankSlots } : {}),
      }
    })
}

function tieBreakRankSlots(group: AwardTieBreakGroup) {
  return (
    group.rankSlots?.slice(0, group.candidateIds.length) ||
    group.candidateIds.map((_, index) => group.rank + index)
  )
}

export function requiresAwardTieBreak(group: AwardTieBreakGroup, winnerCount: number) {
  // A merged group can straddle the cutoff even when its occupied ranks are not consecutive.
  return group.rank <= winnerCount &&
    (group.rank <= 3 || tieBreakRankSlots(group).some((slot) => slot > winnerCount))
}

export function planAwardTieBreakPool(groups: AwardTieBreakGroup[], selectedRanks: number[]) {
  const selected = groups.filter((group) => selectedRanks.includes(group.rank))
  if (!selected.length) return null
  const rankSlots = selected.flatMap(tieBreakRankSlots).sort((a, b) => a - b)
  return {
    rank: rankSlots[0]!,
    candidateIds: selected.flatMap((group) => group.candidateIds),
    rankSlots,
  }
}

export function poolAwardTieGroups(groups: AwardTieBreakGroup[], input: AwardTieBreakPool) {
  const ids = new Set(input.candidateIds)
  const selected = groups.filter((group) => group.candidateIds.every((id) => ids.has(id)))
  const pool = planAwardTieBreakPool(
    groups,
    selected.map((group) => group.rank),
  )
  if (
    !pool ||
    input.candidateIds.length !== ids.size ||
    pool.candidateIds.length !== ids.size ||
    pool.rankSlots.length !== input.rankSlots.length ||
    pool.rankSlots.some((slot, index) => slot !== input.rankSlots[index])
  )
    return null
  return [
    ...groups.filter((group) => !selected.includes(group)),
    { ...pool, pooled: true as const, voteLimit: input.voteLimit },
  ].sort((a, b) => a.rank - b.rank)
}

export function awardTieBreakVoteLimit(group: AwardTieBreakGroup) {
  return Math.min(group.voteLimit ?? 1, group.candidateIds.length)
}

export function formatAwardTieBreakRanks(group: AwardTieBreakGroup) {
  const ranges: { start: number; end: number }[] = []
  for (const slot of tieBreakRankSlots(group).slice(0, group.candidateIds.length)) {
    const last = ranges.at(-1)
    if (last && slot === last.end + 1) last.end = slot
    else ranges.push({ start: slot, end: slot })
  }
  return (
    '第 ' + ranges.map(({ start, end }) => (start === end ? start : `${start}–${end}`)).join('、') + ' 名'
  )
}
export function validateTieBreakBallot(ids: string[], groups: AwardTieBreakGroup[]) {
  const available = new Set(groups.flatMap((group) => group.candidateIds))
  if (!ids.length) return '请至少为一组同票作品投票。'
  if (ids.length > 100) return '本轮最多可为 100 部作品投票。'
  const choices = new Set(ids)
  if (choices.size !== ids.length) return '同一部作品只能获得你的一票。'
  if (ids.some((id) => !available.has(id))) return '选票包含不在本轮加赛名单中的作品。'
  for (const group of groups) {
    const limit = awardTieBreakVoteLimit(group)
    if (group.candidateIds.filter((id) => choices.has(id)).length > limit)
      return group.pooled ? `合池每人最多选择 ${limit} 部作品。` : '同票加赛每组最多选择一部作品。'
  }
  return ''
}

// Each group can only assign the places it occupied before this round.
export function combineAwardTieBreakResults(
  previous: AwardResult[],
  current: AwardResult[],
  groups: AwardTieBreakGroup[],
  round: number,
): AwardResult[] {
  const scores = new Map(current.map((item) => [item.id, item.votes]))
  const updated = new Map<string, AwardResult>()
  for (const group of groups) {
    const slots = tieBreakRankSlots(group)
    // The original score breaks vote ties only within a merged pool.
    const compare = (a: AwardResult, b: AwardResult) =>
      (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0) || (group.pooled ? b.votes - a.votes : 0)
    const members = previous
      .filter((item) => group.candidateIds.includes(item.id))
      .sort((a, b) => compare(a, b) || a.id.localeCompare(b.id))
    let rank = group.rank
    members.forEach((item, index) => {
      const votes = scores.get(item.id) || 0
      const slot = slots[index]!
      if (!index || compare(members[index - 1]!, item) !== 0) rank = slot
      updated.set(item.id, {
        ...item,
        rank,
        ...(group.rankSlots || item.rankSlot != null ? { rankSlot: slot } : {}),
        tieBreakScores: [...(item.tieBreakScores || []), { round, votes }],
      })
    })
  }
  return previous.map((item) => updated.get(item.id) || item).sort((a, b) => a.rank - b.rank)
}

// Compact ranks after candidate removal using the occupied slots, including those reserved by ties.
export function compactAwardTieBreakRanks(results: AwardResult[]): AwardResult[] {
  const offsets = new Map<number, number>()
  const occupied = results
    .map((item) => {
      const offset = offsets.get(item.rank) || 0
      offsets.set(item.rank, offset + 1)
      return { item, slot: item.rankSlot ?? item.rank + offset }
    })
    .sort((a, b) => a.slot - b.slot)
  const ranks = new Map<number, number>()
  return occupied
    .map(({ item }, index) => {
      const slot = index + 1
      if (!ranks.has(item.rank)) ranks.set(item.rank, slot)
      return {
        ...item,
        rank: ranks.get(item.rank)!,
        ...(item.rankSlot != null ? { rankSlot: slot } : {}),
      }
    })
    .sort((a, b) => a.rank - b.rank)
}
export function isAwardRecommendationValid(ballot: AwardBallot | null, candidateId: string) {
  return !ballot?.invalidRecommendationIds?.includes(candidateId)
}

export function validateWeightedBallot(
  input: WeightedBallotInput,
  candidates: AwardCandidate[],
  rules: AwardBallotRules = DEFAULT_BALLOT_RULES,
) {
  const love = loveChoices(input)
  if (love.length > rules.loveLimit) return '真爱票超过本届上限。'
  if (input.likeIds.length > rules.likeLimit) return '喜爱票超过本届上限。'
  const ids = [...love, ...input.likeIds]
  const error = validateBallot(ids, candidates, rules.loveLimit + rules.likeLimit)
  if (error) return error
  if (input.recommendations.length > rules.recommendationLimit) return '推荐词超过本届份数上限。'
  const seen = new Set<string>()
  for (const item of input.recommendations) {
    if (!ids.includes(item.candidateId)) return '推荐词只能写给自己投票的作品。'
    if (seen.has(item.candidateId)) return '每个作品只能提交一份推荐词。'
    seen.add(item.candidateId)
    if (!item.text.trim() || item.text.trim().length > 600) return '推荐词需为 1–600 个字符。'
  }
  return ''
}
export function normalizeWorkTitle(title: string) {
  return title
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[\p{P}\p{Z}\s]/gu, '')
}

export function nominationDisplayName(nomination: AwardNomination) {
  return (
    nomination.displayOverride?.nominatorName || nomination.qqSync?.nominatorName || nomination.accountName
  )
}

export function nominationDisplayTime(nomination: AwardNomination) {
  return nomination.displayOverride?.nominatedAt || nomination.qqSync?.nominatedAt || nomination.createdAt
}

export function nominationDisplayReason(nomination: AwardNomination) {
  return nomination.displayOverride?.reason ?? nomination.reason
}

export function nominationDisplaySource(nomination: AwardNomination) {
  return (
    nomination.displayOverride?.source?.trim() ||
    (nomination.qqSync ? 'QQ群' : nomination.adminAdded ? '后台补录' : '网站')
  )
}

export function validateCampaignSettings(campaign: AwardCampaign) {
  if (campaign.votingRule === 'weighted-v1') {
    const error = validateBallotRules(ballotRules(campaign))
    if (error) return error
    if (campaign.voteLimit !== ballotRules(campaign).loveLimit + ballotRules(campaign).likeLimit)
      return '总票数与票种配置不一致。'
  }
  if (!campaign.title.trim() || campaign.title.length > 80) return '活动名称需为 1–80 个字。'
  for (const [name, value] of [
    ['每人提名数', campaign.nominationLimit],
    ['每人票数', campaign.voteLimit],
    ['入选名额', campaign.winnerCount],
  ] as const) {
    if (!Number.isInteger(value) || value < 1 || value > 100) return `${name}需为 1–100 的整数。`
  }
  const pairs = [
    [campaign.nominationStart, campaign.nominationEnd, '提名'],
    [campaign.votingStart, campaign.votingEnd, '投票'],
  ] as const
  for (const [start, end, label] of pairs) {
    if (Boolean(start) !== Boolean(end)) return `请同时填写${label}开始与结束时间，或同时留空。`
    if (
      start &&
      end &&
      (!Number.isFinite(Date.parse(start)) ||
        !Number.isFinite(Date.parse(end)) ||
        Date.parse(start) >= Date.parse(end))
    )
      return `${label}结束时间必须晚于开始时间。`
  }
  if (
    campaign.nominationEnd &&
    campaign.votingStart &&
    Date.parse(campaign.votingStart) < Date.parse(campaign.nominationEnd)
  )
    return '投票开始时间不能早于提名结束时间。'
  return ''
}

export function campaignWindowMessage(
  campaign: AwardCampaign,
  phase: 'nomination' | 'voting',
  now = Date.now(),
) {
  const start = phase === 'nomination' ? campaign.nominationStart : campaign.votingStart
  const end = phase === 'nomination' ? campaign.nominationEnd : campaign.votingEnd
  const label = phase === 'nomination' ? '提名' : '投票'
  if (start && now < Date.parse(start)) return `${label}时间尚未开始。`
  if (end && now >= Date.parse(end)) return `${label}时间已结束。`
  return ''
}

export function collectAwardCandidates(
  nominations: AwardNomination[],
  campaignId: string,
  includePending = false,
): AwardCandidate[] {
  const grouped = new Map<string, AwardCandidate>()
  for (const item of nominations) {
    if (
      item.campaignId !== campaignId ||
      (item.status !== 'approved' && !(includePending && item.status === 'pending'))
    )
      continue
    const existing = grouped.get(item.candidateId)
    if (existing) existing.nominations.push(item)
    else
      grouped.set(item.candidateId, {
        id: item.candidateId,
        title: item.title,
        studio: item.studio,
        coverRank: item.coverRank,
        nominations: [item],
      })
  }
  return [...grouped.values()].sort(
    (a, b) => b.nominations.length - a.nominations.length || a.title.localeCompare(b.title, 'zh-CN'),
  )
}

export function validateBallot(candidateIds: string[], candidates: AwardCandidate[], limit: number) {
  if (!candidateIds.length) return '请至少选择一部作品。'
  if (new Set(candidateIds).size !== candidateIds.length) return '同一部作品只能获得你的一票。'
  if (candidateIds.length > limit) return `本届每人最多选择 ${limit} 部作品。`
  const available = new Set(candidates.map((candidate) => candidate.id))
  if (candidateIds.some((id) => !available.has(id))) return '选票包含不在正式候选名单中的作品，请重新选择。'
  return ''
}

export function tallyAwardResults(
  candidates: AwardCandidate[],
  ballots: AwardBallot[],
  campaignId: string,
  rule: AwardVotingRule = 'legacy',
  rules: AwardBallotRules = DEFAULT_BALLOT_RULES,
): AwardResult[] {
  // Keep only the last submitted ballot per account, including on restored preview data.
  const latestBallots = new Map<string, AwardBallot>()
  for (const ballot of ballots) {
    if (ballot.campaignId !== campaignId) continue
    const previous = latestBallots.get(ballot.accountId)
    if (!previous || Date.parse(previous.updatedAt) <= Date.parse(ballot.updatedAt))
      latestBallots.set(ballot.accountId, ballot)
  }
  const counts = new Map(candidates.map((candidate) => [candidate.id, 0]))
  const breakdown = new Map(
    candidates.map((c) => [c.id, { loveVotes: 0, likeVotes: 0, recommendationCount: 0 }]),
  )
  for (const ballot of latestBallots.values()) {
    if (rule === 'weighted-v1') {
      const input = {
        loveId: ballot.loveId ?? null,
        loveIds: ballot.loveIds,
        likeIds: ballot.likeIds || [],
        recommendations: ballot.recommendations || [],
      }
      if (validateWeightedBallot(input, candidates, rules)) continue
      for (const id of loveChoices(input)) {
        counts.set(id, counts.get(id)! + rules.lovePoints)
        breakdown.get(id)!.loveVotes++
      }
      for (const id of input.likeIds) {
        counts.set(id, counts.get(id)! + rules.likePoints)
        breakdown.get(id)!.likeVotes++
      }
      for (const rec of input.recommendations) {
        if (!isAwardRecommendationValid(ballot, rec.candidateId)) continue
        counts.set(rec.candidateId, counts.get(rec.candidateId)! + rules.recommendationPoints)
        breakdown.get(rec.candidateId)!.recommendationCount++
      }
    } else
      for (const id of new Set(ballot.candidateIds)) if (counts.has(id)) counts.set(id, counts.get(id)! + 1)
  }
  const sorted = candidates
    .map((candidate) => ({
      ...candidate,
      ...(rule === 'weighted-v1' ? breakdown.get(candidate.id) : {}),
      votes: counts.get(candidate.id) || 0,
      rank: 0,
    }))
    .sort((a, b) => b.votes - a.votes || a.title.localeCompare(b.title, 'zh-CN'))
  for (let index = 0; index < sorted.length; index++)
    sorted[index]!.rank =
      index > 0 && sorted[index]!.votes === sorted[index - 1]!.votes ? sorted[index - 1]!.rank : index + 1
  return sorted
}

// Earlier qualified works keep their places; a supplementary round fills the remaining places.
export function combineAwardRoundResults(previous: AwardResult[], current: AwardResult[]): AwardResult[] {
  const locked = new Map(previous.filter((item) => item.votes > 0).map((item) => [item.id, item]))
  const combined = current
    .map((item) => {
      const first = locked.get(item.id)
      return first
        ? { ...item, ...first, qualifiedRound: 1 }
        : item.votes > 0
          ? { ...item, qualifiedRound: 2 }
          : { ...item }
    })
    .sort(
      (a, b) =>
        (a.qualifiedRound || 3) - (b.qualifiedRound || 3) ||
        b.votes - a.votes ||
        a.title.localeCompare(b.title, 'zh-CN'),
    )
  return combined.map((item, index) => ({
    ...item,
    rank:
      index > 0 &&
      item.votes === combined[index - 1]!.votes &&
      item.qualifiedRound === combined[index - 1]!.qualifiedRound
        ? combined.findIndex(
            (other) => other.votes === item.votes && other.qualifiedRound === item.qualifiedRound,
          ) + 1
        : index + 1,
  }))
}

export function validatePhaseTransition(
  from: CampaignPhase,
  to: CampaignPhase,
  pendingCount: number,
  candidateCount: number,
) {
  const next: Partial<Record<CampaignPhase, CampaignPhase>> = {
    draft: 'nomination',
    nomination: 'voting',
    voting: 'results',
    results: 'archived',
  }
  if (next[from] !== to) return '活动需按筹备、提名、投票、公布、归档的顺序推进。'
  if (to === 'voting' && pendingCount) return '请先处理所有待审核提名，再开启投票。'
  if (to === 'voting' && !candidateCount) return '至少需要一部审核通过的作品才能开启投票。'
  return ''
}

export function normalizeCampaignConfirmation(value: string) {
  return value.normalize('NFKC').replace(/\s+/gu, '')
}
