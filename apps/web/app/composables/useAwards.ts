import type {
  AwardCampaign,
  AwardNomination,
  AwardBallot,
  AwardAuditEntry,
  AwardResult,
  CampaignPhase,
  WeightedBallotInput,
  AwardPublicRecommendation,
  AwardAdminBallot,
  AwardTieBreakPool,
} from '~/types/awards'
import type { AwardVoteReport } from '~/utils/award-vote-export'
import { loveChoices, collectAwardCandidates, awardVotingCandidates } from '~/utils/awards'
const fallback: AwardCampaign = {
  id: 'orange-awards-2',
  edition: 2,
  title: '第二届澄之响十二橙器',
  phase: 'draft',
  nominationLimit: 3,
  voteLimit: 3,
  votingRule: 'weighted-v1',
  winnerCount: 12,
  nominationStart: null,
  nominationEnd: null,
  votingStart: null,
  votingEnd: null,
  createdAt: '2026-10-31T00:00:00.000Z',
  version: 0,
}
type AwardDetail = {
  rosterKey?: string
  campaign: AwardCampaign
  nominations: AwardNomination[]
  myBallot: (AwardBallot & { version: number }) | null
  ballotVersion?: number
  ballotCount: number
  results: AwardResult[]
  recommendations?: AwardPublicRecommendation[]
  ballots?: AwardAdminBallot[]
  audit: AwardAuditEntry[]
}
type AwardRuntime = {
  rosterKey?: string
  scoreKey?: string
  listFetchedAt?: number
  pending?: { id: string; account: string; list: boolean; task: Promise<void> }
}
export function useAwards() {
  const app = useNuxtApp() as ReturnType<typeof useNuxtApp> & { _czxAwards?: AwardRuntime }
  const runtime = (app._czxAwards ||= {})
  const auth = useAuth(),
    identity = usePreviewIdentity()
  const campaigns = useState<AwardCampaign[]>('award-campaigns', () => [{ ...fallback }]),
    selectedCampaignId = useState('award-selected-id', () => ''),
    current = useState<AwardCampaign>('award-current', () => ({ ...fallback }))
  const nominations = useState<AwardNomination[]>('award-nominations', () => []),
    myBallot = useState<(AwardBallot & { version: number }) | null>('award-my-ballot', () => null),
    ballotVersion = useState('award-ballot-version', () => 0),
    ballotCount = useState('award-ballot-count', () => 0),
    results = useState<AwardResult[]>('award-results', () => []),
    recommendations = useState<AwardPublicRecommendation[]>('award-recommendations', () => []),
    ballots = useState<AwardAdminBallot[]>('award-admin-ballots', () => []),
    audit = useState<AwardAuditEntry[]>('award-audit', () => []),
    online = useState('awards-online', () => false),
    lastUpdated = useState('awards-last-updated', () => 0),
    revision = useState('award-revision', () => 0)
  const campaign = computed(() => current.value),
    campaignNominations = computed(() => nominations.value),
    candidates = computed(() => collectAwardCandidates(nominations.value, campaign.value.id)),
    visibleCandidates = computed(() =>
      collectAwardCandidates(nominations.value, campaign.value.id, campaign.value.phase === 'nomination'),
    ),
    votingCandidates = computed(() =>
      awardVotingCandidates(campaign.value, collectAwardCandidates(nominations.value, campaign.value.id)),
    ),
    myNominations = computed(() =>
      nominations.value.filter(
        (n) =>
          !!identity.account.value.id &&
          !n.adminAdded &&
          n.accountId === identity.account.value.id &&
          n.status !== 'withdrawn',
      ),
    )
  function refresh(options: { list?: boolean; force?: boolean } = {}): Promise<void> {
    const requestedId = selectedCampaignId.value
    const account = auth.user.value?.id || ''
    const listRequired =
      options.list !== false || !requestedId || Date.now() - (runtime.listFetchedAt || 0) >= 60_000
    const pending = runtime.pending
    if (
      !options.force &&
      pending &&
      pending.id === requestedId &&
      pending.account === account &&
      (!listRequired || pending.list)
    )
      return pending.task
    const sequence = ++revision.value
    const task: Promise<void> = (async () => {
      await auth.initialize()
      const activeAccount = auth.user.value?.id || ''
      if (sequence !== revision.value) return
      let id = requestedId
      let overview: AwardDetail | undefined
      if (listRequired) {
        const query = new URLSearchParams({ view: 'overview' })
        if (requestedId) query.set('campaign', requestedId)
        const response = await auth.request<AwardCampaign[] | (AwardDetail & { campaigns: AwardCampaign[] })>(
          '/award-campaigns?' + query,
        )
        if (sequence !== revision.value || activeAccount !== (auth.user.value?.id || '')) return
        // Older API deployments return only the list and still need a detail request.
        const list = Array.isArray(response) ? response : response.campaigns
        if (!Array.isArray(response)) overview = response
        campaigns.value = list
        runtime.listFetchedAt = Date.now()
        id = overview?.campaign.id ?? list.find((c) => c.id === requestedId)?.id ?? list[0]?.id ?? ''
      }
      if (!id) {
        runtime.rosterKey = runtime.scoreKey = undefined
        selectedCampaignId.value = ''
        current.value = { ...fallback, id: '' }
        nominations.value = []
        myBallot.value = null
        ballotVersion.value = 0
        ballotCount.value = 0
        results.value = []
        recommendations.value = []
        ballots.value = []
        audit.value = []
        online.value = true
        return
      }
      selectedCampaignId.value = id
      if (runtime.pending) {
        runtime.pending.id = id
        runtime.pending.account = activeAccount
      }
      const data = overview ?? await auth.request<AwardDetail>('/award-campaigns/' + id)
      if (sequence !== revision.value || activeAccount !== (auth.user.value?.id || '')) return
      runtime.rosterKey = data.rosterKey
      runtime.scoreKey = undefined
      if (JSON.stringify(current.value) !== JSON.stringify(data.campaign)) current.value = data.campaign
      nominations.value = data.nominations
      if (JSON.stringify(myBallot.value) !== JSON.stringify(data.myBallot)) myBallot.value = data.myBallot
      ballotVersion.value = data.ballotVersion ?? data.myBallot?.version ?? 0
      ballotCount.value = data.ballotCount
      const nominationStudios = new Map(
        data.nominations
          .filter((item) => item.studio?.trim())
          .map((item) => [item.candidateId, item.studio.trim()]),
      )
      results.value = data.results.map((item) =>
        item.studio?.trim() ? item : { ...item, studio: nominationStudios.get(item.id) || '' },
      )
      lastUpdated.value = Date.now()
      recommendations.value = data.recommendations || []
      ballots.value = data.ballots || []
      audit.value = data.audit.map((a) => ({ ...a, createdAt: new Date(Number(a.createdAt)).toISOString() }))
      online.value = true
    })().finally(() => {
      if (runtime.pending?.task === task) runtime.pending = undefined
    })
    runtime.pending = { id: requestedId, account, list: listRequired, task }
    return task
  }
  async function refreshLive(view: 'candidates' | 'ranking' | 'status' | 'manual', signal: AbortSignal) {
    const scores = view !== 'status'
    const id = campaign.value.id
    if (!id || runtime.pending) return
    if (view === 'manual' || !runtime.rosterKey) return refresh({ list: false })
    const sequence = revision.value
    const account = auth.user.value?.id
    const data = await $fetch<{
      reload?: boolean
      scoreKey?: string
      recommendations?: AwardPublicRecommendation[]
      scores?: Omit<AwardResult, 'title' | 'studio' | 'coverRank' | 'nominations'>[]
      ballotCount?: number
    }>('/api/award-campaigns/' + encodeURIComponent(id) + '/live', {
      query: { view, roster: runtime.rosterKey, scores: scores ? runtime.scoreKey || 'initial' : undefined },
      signal, timeout: 10000, retry: 0,
    })
    if (signal.aborted || revision.value !== sequence || auth.user.value?.id !== account || id !== selectedCampaignId.value) return
    if (data.reload) return refresh()
    if (!scores) return
    if (data.scores) {
      const previous = new Map(results.value.map(item => [item.id, item]))
      if (data.scores.some(item => !previous.has(item.id))) return refresh()
      const next = data.scores.map(score => {
        const item = previous.get(score.id)!
        const { title, studio, coverRank, nominations } = item
        if (score.votes === item.votes && score.rank === item.rank && score.rankSlot === item.rankSlot &&
          score.loveVotes === item.loveVotes && score.likeVotes === item.likeVotes &&
          score.qualifiedRound === item.qualifiedRound && score.recommendationCount === item.recommendationCount &&
          JSON.stringify(score.tieBreakScores) === JSON.stringify(item.tieBreakScores)) return item
        return { title, studio, coverRank, nominations, ...score }
      })
      if (next.length !== results.value.length || next.some((item, i) => item !== results.value[i])) results.value = next
      ballotCount.value = data.ballotCount ?? ballotCount.value
      if (data.recommendations) recommendations.value = data.recommendations
      runtime.scoreKey = data.scoreKey
    }
    lastUpdated.value = Date.now()
  }
  async function initialize() {
    const task = refresh()
    const sequence = revision.value
    try {
      await task
    } catch {
      if (sequence === revision.value) online.value = false
    }
  }
  async function mutate(path: string, body: unknown, method: 'POST' | 'PATCH' | 'PUT' | 'DELETE' = 'POST') {
    await auth.request(path, body, method)
    // A read started before this write cannot satisfy its post-save refresh.
    await refresh({ force: true })
  }
  const root = () => `/award-campaigns/${campaign.value.id}`,
    adminRoot = () => `/admin/award-campaigns/${campaign.value.id}`
  async function createCampaign(edition?: number) {
    const c = await auth.request<AwardCampaign>('/admin/award-campaigns', edition ? { edition } : {})
    selectedCampaignId.value = c.id
    await refresh()
    return c
  }
  return {
    campaigns,
    selectedCampaignId,
    campaign,
    campaignNominations,
    nominations,
    candidates,
    visibleCandidates,
    votingCandidates,
    myNominations,
    myBallot,
    results,
    recommendations,
    ballots,
    audit,
    ballotCount,
    online,
    lastUpdated,
    refreshLive,
    initialize,
    refresh,
    persist: initialize,
    createCampaign,
    deleteCampaign: (confirmation: string) =>
      mutate(adminRoot(), { confirmation, version: campaign.value.version }, 'DELETE'),
    saveWeightedBallot: (weighted: WeightedBallotInput) =>
      mutate(
        root() + '/ballot',
        {
          candidateIds: [...loveChoices(weighted), ...weighted.likeIds],
          weighted,
          version: ballotVersion.value,
          round: campaign.value.votingRound || 1,
        },
        'PUT',
      ),
    saveSettings: (next: AwardCampaign) => mutate(adminRoot(), next, 'PATCH'),
    movePhase: (phase: CampaignPhase) =>
      mutate(adminRoot() + '/transitions', { phase, version: campaign.value.version }),
    startRunoff: () => mutate(adminRoot() + '/runoff', { version: campaign.value.version }),
    startTieBreak: (pool?: AwardTieBreakPool) =>
      mutate(adminRoot() + '/tie-break', { version: campaign.value.version, pool }),
    async fetchVoteReport(id: string): Promise<AwardVoteReport> {
      const report = await auth.request<Omit<AwardVoteReport, 'ballots'> & { ballots?: AwardAdminBallot[] }>(
        '/award-campaigns/' + encodeURIComponent(id),
      )
      if (!Array.isArray(report.ballots)) throw new Error('请使用管理员账号导出投票统计。')
      return { ...report, ballots: report.ballots }
    },
    submitNomination: (
      title: string,
      studio: string,
      reason: string,
      source: { workId?: number; subjectId?: number; coverAssetId?: string } = {},
    ) => mutate(root() + '/nominations', { title, studio, reason, ...source }),
    withdrawNomination: (id: string) =>
      mutate(root() + '/nominations/' + id, { status: 'withdrawn' }, 'PATCH'),
    reviewNomination: (id: string, status: 'approved' | 'rejected', note: string) =>
      mutate(root() + '/nominations/' + id, { status, note }, 'PATCH'),
    reviewRecommendation: (input: { round: number; ballotId: string; candidateId: string; text: string; valid: boolean }) =>
      mutate(adminRoot() + '/recommendations', { ...input, version: campaign.value.version }, 'PATCH'),
    editNominationDetails: (input: {
      entries: {
        id: string
        nominatorName: string
        nominatedAt: string
        reason: string
        source: string
        revision: string
        approve?: true
      }[]
      candidateId: string
      additions: { nominatorName: string; nominatedAt: string; reason: string; source: string }[]
      removals: { id: string; revision: string }[]
    }) => mutate(adminRoot() + '/nomination-details', input, 'PATCH'),
    saveBallot: (candidateIds: string[]) =>
      mutate(
        root() + '/ballot',
        { candidateIds, version: ballotVersion.value, round: campaign.value.votingRound || 1 },
        'PUT',
      ),
    withdrawBallot: () =>
      mutate(
        root() + '/ballot',
        { candidateIds: null, version: ballotVersion.value, round: campaign.value.votingRound || 1 },
        'PUT',
      ),
  }
}
