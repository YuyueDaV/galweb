import { notifyUser } from './notifications'
import { Broadcasts } from './broadcasts'
import { createHash, randomUUID } from 'node:crypto'
import type { PoolConnection } from 'mysql2/promise'
import { Database } from './database'
import { Platform, staff, owner, reject, type Actor } from './platform'
import { decode } from './forum'
import {
  phaseNames,
  normalizeWorkTitle,
  validateCampaignSettings,
  validatePhaseTransition,
  campaignWindowMessage,
  ballotRules,
  newAwardBallotRules,
  loveChoices,
  normalizeCampaign,
  normalizeCampaignConfirmation,
  isAwardRecommendationValid,
  validateWeightedBallot,
  collectAwardCandidates,
  validateBallot,
  tallyAwardResults,
  combineAwardRoundResults,
  awardVotingMode,
  awardVotingCandidates,
  findAwardTieGroups,
  requiresAwardTieBreak,
  poolAwardTieGroups,
  validateTieBreakBallot,
  combineAwardTieBreakResults,
  compactAwardTieBreakRanks,
} from './award-rules'
import type {
  AwardCampaign,
  AwardNomination,
  AwardBallot,
  AwardResult,
  CampaignPhase,
  WeightedBallotInput,
  AwardPublicRecommendation,
  AwardAdminBallot,
  AwardVotingMode,
  AwardTieBreakPool,
} from './award-types'
import { Catalog } from './catalog'
import { qqNominationRevision, qqNominationSchema } from './qq-nominations'
import {
  nominationDetailsRevision,
  nominationDetailsSchema,
  candidateEditSchema,
  candidateLinkSchema,
} from './nomination-details'
import type { z } from 'zod'
import { AwardMaintenance } from './award-maintenance'
import type { ownerCandidateSchema } from './nomination-details'
type Row<T> = { data: T | string; version: number }
type RoundArchive = {
  round: number
  mode?: AwardVotingMode
  phase?: CampaignPhase
  candidateIds?: string[]
  tieBreakGroups?: AwardCampaign['tieBreakGroups']
  results: AwardResult[]
  ballots: AwardBallot[]
  ballotCount: number
  closedAt: string
}
type StoredResults = { results?: AwardResult[]; ballotCount?: number; rounds?: RoundArchive[] }
export class Awards {
  get maintenance() {
    return new AwardMaintenance(this)
  }
  platformActor(id: string) {
    return this.platform.actor(id)
  }
  maintenanceAudit(actor: Actor, action: string, id: string, tx: PoolConnection) {
    return this.platform.audit(actor, action, id, tx)
  }
  async writeNomination(nomination: AwardNomination, tx: PoolConnection) {
    await this.db.execute(
      'UPDATE award_nominations SET data=? WHERE id=? AND campaign_id=?',
      [JSON.stringify(nomination), nomination.id, nomination.campaignId],
      tx,
    )
  }
  async updateMaintenanceGroups(
    campaign: AwardCampaign,
    groups: NonNullable<AwardCampaign['tieBreakGroups']>,
    tx: PoolConnection,
  ) {
    await this.db.execute(
      'UPDATE award_campaigns SET data=?,version=version+1 WHERE id=?',
      [
        JSON.stringify({ ...campaign, tieBreakGroups: groups, version: (campaign.version || 0) + 1 }),
        campaign.id,
      ],
      tx,
    )
  }
  constructor(
    readonly db: Database,
    private platform: Platform,
    private catalog = new Catalog(db, platform),
  ) {}
  async campaigns(tx?: PoolConnection) {
    return (
      await this.db.rows<Row<AwardCampaign>>(
        "SELECT data,version FROM award_campaigns WHERE JSON_EXTRACT(data,'$.deletedAt') IS NULL ORDER BY edition DESC",
        [],
        tx,
      )
    ).map((r) => normalizeCampaign({ ...decode(r.data), version: r.version }))
  }
  async publicStatus() {
    // An upcoming draft should not replace an ongoing vote on the homepage.
    const [row] = await this.db.rows<Row<AwardCampaign>>(
      `SELECT data,version FROM award_campaigns WHERE JSON_EXTRACT(data,'$.deletedAt') IS NULL
       ORDER BY (JSON_UNQUOTE(JSON_EXTRACT(data,'$.phase')) IN ('nomination','voting')) DESC,
                edition DESC LIMIT 1`,
    )
    if (!row) return null
    const campaign = normalizeCampaign({ ...decode(row.data), version: row.version })
    const { id, edition, phase, nominationStart, nominationEnd, votingStart, votingEnd } = campaign
    return { id, edition, phase, nominationStart, nominationEnd, votingStart, votingEnd,
      votingMode: awardVotingMode(campaign) }
  }
  async overviewId(requested?: string) {
    // state() already returns the full list. Only resolve the initial selection here.
    const [row] = await this.db.rows<{ id: string }>(
      "SELECT id FROM award_campaigns WHERE JSON_EXTRACT(data,'$.deletedAt') IS NULL ORDER BY (id=?) DESC, edition DESC LIMIT 1",
      [typeof requested === 'string' ? requested : ''],
    )
    return row?.id
  }
  async campaign(id: string, tx?: PoolConnection) {
    const row = (
      await this.db.rows<Row<AwardCampaign>>(
        'SELECT data,version FROM award_campaigns WHERE id=? FOR UPDATE',
        [id],
        tx,
      )
    )[0]
    if (!row || (decode(row.data) as AwardCampaign & { deletedAt?: string }).deletedAt)
      throw reject('活动不存在。', 404)
    return normalizeCampaign({ ...decode(row.data), version: row.version })
  }
  async nominations(id: string, tx?: PoolConnection, includeDeleted = false) {
    return (
      await this.db.rows<Row<AwardNomination>>(
        'SELECT data FROM award_nominations WHERE campaign_id=?',
        [id],
        tx,
      )
    )
      .map((r) => decode(r.data))
      .filter((n) => includeDeleted || !n.deletedAt)
  }
  async ballots(id: string, tx?: PoolConnection) {
    return (
      await this.db.rows<Row<AwardBallot>>('SELECT data FROM award_ballots WHERE campaign_id=?', [id], tx)
    )
      .map((r) => decode(r.data))
      .filter((b) => b.candidateIds.length > 0)
  }
  private async storedResults(id: string, tx?: PoolConnection): Promise<StoredResults> {
    const row = (
      await this.db.rows<Row<StoredResults>>('SELECT data FROM award_results WHERE campaign_id=?', [id], tx)
    )[0]
    return row ? decode(row.data) : {}
  }
  private async linkedStudios(records: { coverRank?: number }[], tx: PoolConnection) {
    const ids = [
      ...new Set(
        records
          .map((item) => item.coverRank)
          .filter((id): id is number => Number.isInteger(id) && Number(id) > 0),
      ),
    ]
    if (!ids.length) return new Map<number, string>()
    const rows = await this.db.rows<{ id: number; data: unknown }>(
      'SELECT id,data FROM works WHERE id IN (' + ids.map(() => '?').join(',') + ')',
      ids,
      tx,
    )
    const studios = new Map<number, string>()
    for (const row of rows) {
      const work = decode(row.data) as { studio?: string; catalogDeleted?: boolean; catalogVisible?: boolean }
      if (!work.catalogDeleted && work.catalogVisible !== false && work.studio?.trim())
        studios.set(row.id, work.studio.trim())
    }
    return studios
  }
  private resultSnapshot(
    c: AwardCampaign,
    stored: StoredResults,
    candidates: ReturnType<typeof collectAwardCandidates>,
    ballots: AwardBallot[],
  ) {
    if (['results', 'archived'].includes(c.phase)) return stored.results || []
    if (c.phase !== 'voting') return []
    const tieBreak = awardVotingMode(c) === 'tie-break'
    const live = tallyAwardResults(
      tieBreak ? awardVotingCandidates(c, candidates) : candidates,
      tieBreak
        ? ballots.filter((ballot) => !validateTieBreakBallot(ballot.candidateIds, c.tieBreakGroups || []))
        : ballots,
      c.id,
      tieBreak ? 'legacy' : c.votingRule,
      ballotRules(c),
    )
    if (tieBreak) {
      const combined = combineAwardTieBreakResults(
        stored.results || [],
        live,
        c.tieBreakGroups || [],
        c.votingRound || 1,
      ).filter((result) => candidates.some((candidate) => candidate.id === result.id))
      return compactAwardTieBreakRanks(combined)
    }
    return stored.rounds?.[0] ? combineAwardRoundResults(stored.rounds[0].results, live) : live
  }
  private async ballotDetails(
    tx: PoolConnection,
    campaign: AwardCampaign,
    stored: StoredResults,
    recommendationCandidates: ReturnType<typeof collectAwardCandidates>,
    allBallots: AwardBallot[],
    isStaff: boolean,
  ) {
    const eligibleIds = awardVotingCandidates(campaign, recommendationCandidates).map((item) => item.id)
    const roundBallots = [
      ...(stored.rounds || []).flatMap((previous) =>
        previous.ballots.map((ballot) => ({
          ...ballot,
          round: previous.round,
          mode: previous.mode || ((previous.round === 1 ? 'standard' : 'supplementary') as AwardVotingMode),
          eligibleCandidateIds: previous.candidateIds,
        })),
      ),
      ...allBallots.map((ballot) => ({
        ...ballot,
        round: campaign.votingRound || 1,
        mode: awardVotingMode(campaign),
        eligibleCandidateIds: eligibleIds,
      })),
    ]
    const ids = [...new Set(roundBallots.map((ballot) => ballot.accountId))]
    const users = ids.length
      ? await this.db.rows<{ id: string; nickname: string; status: string }>(
          'SELECT id,nickname,status FROM users WHERE id IN (' + ids.map(() => '?').join(',') + ')',
          ids,
          tx,
        )
      : []
    const names = new Map(
      users.map((user) => [user.id, user.status === 'deleted' ? '已注销用户' : user.nickname]),
    )
    const recommendations: AwardPublicRecommendation[] =
      campaign.votingRule === 'weighted-v1'
        ? roundBallots.flatMap((ballot) => {
            if (ballot.mode === 'tie-break') return []
            const pool = ballot.eligibleCandidateIds
              ? recommendationCandidates.filter((candidate) =>
                  ballot.eligibleCandidateIds!.includes(candidate.id),
                )
              : ballot.round === 2
                ? recommendationCandidates.filter(
                    (candidate) => !campaign.lockedCandidateIds?.includes(candidate.id),
                  )
                : recommendationCandidates
            if (
              validateWeightedBallot(
                {
                  loveIds: ballot.loveIds,
                  loveId: ballot.loveId || null,
                  likeIds: ballot.likeIds || [],
                  recommendations: ballot.recommendations || [],
                },
                pool,
                ballotRules(campaign),
              )
            )
              return []
            return (ballot.recommendations || [])
              .filter((item) => isAwardRecommendationValid(ballot, item.candidateId))
              .map(({ candidateId, text }) => ({
                candidateId,
                text,
                authorName: names.get(ballot.accountId) || '已注销用户',
                round: ballot.round,
              }))
          })
        : []
    const ballots: AwardAdminBallot[] = isStaff
      ? roundBallots.map(({ eligibleCandidateIds: _eligibleCandidateIds, ...ballot }) => ({
          ...ballot,
          accountName: names.get(ballot.accountId) || '已注销用户',
        }))
      : []
    return { recommendations, ballots }
  }

  // Campaign.version alone doesn't change on edits to individual nominations.
  private rosterKey(campaign: AwardCampaign, nominations: AwardNomination[], actor?: Actor) {
    const visible = nominations.filter(n =>
      (actor && actor.role !== 'member') || n.status === 'approved' || n.status === 'pending' || n.accountId === actor?.id,
    ).sort((a, b) => a.id.localeCompare(b.id))
    return createHash('sha256')
      .update(JSON.stringify([campaign.id, campaign.version, actor?.id, actor?.role, visible]))
      .digest('base64url')
  }

  async live(id: string, actor: Actor | undefined, roster: string, scores?: string, includeRecommendations = false) {
    // A consistent read, without the write lock used when changing stages or voting.
    return this.db.transaction(async (tx) => {
      const [row] = await this.db.rows<Row<AwardCampaign>>(
        "SELECT data, version FROM award_campaigns WHERE id=? AND JSON_EXTRACT(data,'$.deletedAt') IS NULL", [id], tx,
      )
      if (!row) return { reload: true }
      const campaign = normalizeCampaign({ ...decode(row.data), version: row.version })
      const nominations = await this.nominations(id, tx)
      if (this.rosterKey(campaign, nominations, actor) !== roster) return { reload: true }
      if (scores === undefined || campaign.phase !== 'voting') return { unchanged: true }
      // Check visibility before even reading ballot revisions. A change token can reveal activity.
      if (awardVotingMode(campaign) === 'tie-break' && (!actor || actor.role === 'member'))
        return { unchanged: true }

      // Ballot edits increment version. Moderation also updates the campaign audit log,
      // but deliberately doesn't invalidate the member's ballot version.
      const [stamp] = await this.db.rows(
        `SELECT COUNT(*) AS total, SUM(version) AS revisions,
          (SELECT COUNT(*) FROM audit_logs WHERE campaign_id=?) AS events
         FROM award_ballots WHERE campaign_id=?`, [id, id], tx,
      )
      const scoreKey = createHash('sha256').update(JSON.stringify([roster, stamp, includeRecommendations])).digest('base64url')
      if (scoreKey === scores) return { unchanged: true }
      const ballots = await this.ballots(id, tx)
      const stored = await this.storedResults(id, tx)
      const candidates = collectAwardCandidates(nominations, id)
      const ranked = this.resultSnapshot(campaign, stored, candidates, ballots)
      const recommendations = includeRecommendations && campaign.votingRule === 'weighted-v1'
        ? (await this.ballotDetails(tx, campaign, stored, candidates, ballots, false)).recommendations
        : undefined
      return {
        scoreKey,
        recommendations,
        ballotCount: ballots.length + (stored.rounds || []).reduce((sum, round) => sum + round.ballotCount, 0),
        scores: ranked.map(({ id, rank, votes, tieBreakScores, rankSlot, qualifiedRound, loveVotes, likeVotes, recommendationCount }) =>
          ({ id, rank, votes, tieBreakScores, rankSlot, qualifiedRound, loveVotes, likeVotes, recommendationCount })),
      }
    })
  }
  async state(id: string, actor?: Actor) {
    return this.db.transaction(async (tx) => {
      const campaign = await this.campaign(id, tx),
        nominations = await this.nominations(id, tx)
      const isStaff = !!actor && actor.role !== 'member',
        ended = ['results', 'archived'].includes(campaign.phase)
      const stored = await this.storedResults(id, tx)
      const studios = await this.linkedStudios([...nominations, ...(stored.results || [])], tx)
      const hideLive = !isStaff && campaign.phase === 'voting' && awardVotingMode(campaign) === 'tie-break'
      const current = hideLive ? [] : await this.ballots(id, tx),
        candidates = collectAwardCandidates(nominations, id)
      const recommendationCandidates = ended
        ? [
            ...new Map(
              [
                ...candidates,
                ...(stored.results || []),
                ...(stored.rounds || []).flatMap((previous) => previous.results),
              ].map((candidate) => [candidate.id, candidate]),
            ).values(),
          ]
        : candidates
      // Use the pre-round snapshot so even the order of rows cannot disclose the live standings.
      const results: AwardResult[] = hideLive
        ? (stored.results || [])
            .filter((item) => candidates.some((candidate) => candidate.id === item.id))
            .map(({ rankSlot: _slot, tieBreakScores: _scores, ...item }) => ({ ...item, rank: 0 }))
        : this.resultSnapshot(campaign, stored, candidates, current)
      const mine = actor
        ? (
            await this.db.rows<Row<AwardBallot>>(
              'SELECT data,version FROM award_ballots WHERE campaign_id=? AND user_id=?',
              [id, actor.id],
              tx,
            )
          )[0]
        : undefined
      const allBallots = isStaff
        ? (
            await this.db.rows<Row<AwardBallot>>(
              'SELECT data FROM award_ballots WHERE campaign_id=?',
              [id],
              tx,
            )
          ).map((row) => decode(row.data))
        : current
      const currentNominations = new Map(nominations.map((item) => [item.id, item]))
      const sanitize = (n: AwardNomination) => {
        const latest = currentNominations.get(n.id) || n
        // Only presentation metadata changes; historical scores and original submissions stay intact.
        const displayed = {
          ...n,
          studio: studios.get(n.coverRank || 0) || n.studio,
          qqSync: latest.qqSync,
          displayOverride: latest.displayOverride,
        }
        if (isStaff)
          return {
            ...displayed,
            detailsRevision: nominationDetailsRevision(latest),
            ...(campaign.edition === 2 ? { qqSyncRevision: qqNominationRevision(latest) } : {}),
          }
        return n.accountId === actor?.id
          ? displayed
          : { ...displayed, accountId: '', reviewedBy: undefined, reviewNote: undefined }
      }
      const { recommendations, ballots } = await this.ballotDetails(
        tx, campaign, stored, recommendationCandidates, allBallots, isStaff,
      )
      return {
        campaign,
        rosterKey: this.rosterKey(campaign, nominations, actor),
        campaigns: await this.campaigns(tx),
        nominations: nominations
          .filter(
            (n) => isStaff || n.status === 'approved' || n.status === 'pending' || n.accountId === actor?.id,
          )
          .map(sanitize),
        myBallot:
          mine && decode(mine.data).candidateIds.length
            ? { ...decode(mine.data), version: mine.version }
            : null,
        ballotVersion: mine?.version || 0,
        results: results.map((result) => {
          const live = nominations.filter((n) => n.candidateId === result.id && n.status === 'approved')
          const currentWork = nominations.find((n) => n.candidateId === result.id)
          return {
            ...result,
            ...(currentWork ? { title: currentWork.title, coverRank: currentWork.coverRank } : {}),
            studio:
              studios.get(currentWork?.coverRank || result.coverRank || 0) ||
              currentWork?.studio.trim() ||
              result.studio,
            nominations: live.map(sanitize),
          }
        }),
        ballotCount: ended
          ? stored.ballotCount || 0
          : current.length + (stored.rounds || []).reduce((sum, previous) => sum + previous.ballotCount, 0),
        recommendations,
        ...(isStaff ? { ballots, rounds: stored.rounds || [] } : {}),
        audit: isStaff
          ? await this.db.rows(
              'SELECT id,campaign_id AS campaignId,actor,action,created_at AS createdAt FROM audit_logs WHERE campaign_id=? ORDER BY created_at DESC',
              [id],
              tx,
            )
          : [],
      }
    })
  }
  async mutate<T>(
    actor: Actor,
    id: string,
    permission: 'member' | 'admin',
    run: (campaign: AwardCampaign, tx: PoolConnection, current: Actor) => Promise<T>,
  ) {
    return this.db.transaction(async (tx) => {
      await this.platform.lock(`account:${actor.id}`, tx)
      await this.platform.lock(`campaign:${id}`, tx)
      const current = await this.platform.actor(actor.id, tx)
      if (permission === 'admin') staff(current)
      return run(await this.campaign(id, tx), tx, current)
    })
  }
  async create(actor: Actor, input: { edition?: number } = {}) {
    staff(actor)
    return this.db.transaction(async (tx) => {
      await this.platform.lock(`account:${actor.id}`, tx)
      await this.platform.lock('campaign-editions', tx)
      staff(await this.platform.actor(actor.id, tx))
      let edition: number
      if (input.edition != null) {
        edition = input.edition
        const occupied = await this.db.rows<{ id: string; data: unknown }>(
          'SELECT id,data FROM award_campaigns WHERE edition=? FOR UPDATE',
          [edition],
          tx,
        )
        if (occupied.length) {
          const archived = !!(decode(occupied[0]!.data) as AwardCampaign & { deletedAt?: string }).deletedAt
          if (!archived) throw reject(`第 ${edition} 届已存在，请换一个届数。`, 422)
          await this.db.execute('DELETE FROM award_nominations WHERE campaign_id=?', [occupied[0]!.id], tx)
          await this.db.execute('DELETE FROM award_ballots WHERE campaign_id=?', [occupied[0]!.id], tx)
          await this.db.execute('DELETE FROM award_results WHERE campaign_id=?', [occupied[0]!.id], tx)
          await this.db.execute('DELETE FROM award_candidates WHERE campaign_id=?', [occupied[0]!.id], tx)
          await this.db.execute('DELETE FROM award_campaigns WHERE id=?', [occupied[0]!.id], tx)
          await this.platform.audit(actor, `回收已删除的第 ${edition} 届档案`, occupied[0]!.id, tx)
        }
      } else {
        edition = Number(
          (
            await this.db.rows<{ edition: number }>(
              'SELECT COALESCE(MAX(edition),1)+1 edition FROM award_campaigns',
              [],
              tx,
            )
          )[0]!.edition,
        )
      }
      const campaign: AwardCampaign = {
        id: randomUUID(),
        edition,
        title: `第 ${edition} 届澄之响十二橙器`,
        phase: 'draft',
        nominationLimit: 3,
        voteLimit: 3,
        votingRule: 'weighted-v1',
        ballotRules: newAwardBallotRules(edition),
        winnerCount: 12,
        nominationStart: null,
        nominationEnd: null,
        votingStart: null,
        votingEnd: null,
        createdAt: new Date().toISOString(),
        version: 0,
      }
      await this.db.execute(
        'INSERT INTO award_campaigns(id,edition,data) VALUES (?,?,?)',
        [campaign.id, edition, JSON.stringify(campaign)],
        tx,
      )
      await this.platform.audit(actor, '创建新一届活动', campaign.id, tx)
      return campaign
    })
  }
  async settings(actor: Actor, id: string, next: AwardCampaign) {
    return this.mutate(actor, id, 'admin', async (c, tx, current) => {
      if (c.version !== next.version) throw reject('活动已被其他管理员修改，请刷新。')
      const rule = next.votingRule ?? c.votingRule
      if (c.phase !== 'draft' && rule !== c.votingRule) throw reject('活动开放后计分规则已锁定。')
      if (
        c.phase !== 'draft' &&
        (['nominationLimit', 'voteLimit', 'winnerCount'] as const).some((k) => c[k] !== next[k])
      )
        throw reject('活动开放后名额规则已锁定。')
      if (
        ['results', 'archived'].includes(c.phase) &&
        (['nominationStart', 'nominationEnd', 'votingStart', 'votingEnd'] as const).some(
          (k) => c[k] !== next[k],
        )
      )
        throw reject('结果公布后时间已锁定。')
      if (c.phase !== 'draft' && JSON.stringify(ballotRules(c)) !== JSON.stringify(ballotRules(next)))
        throw reject('活动开放后计分规则已锁定。')
      const safe = {
        ...next,
        votingRule: rule,
        ballotRules: next.ballotRules ?? c.ballotRules,
        id: c.id,
        edition: c.edition,
        phase: c.phase,
        votingRound: c.votingRound,
        votingMode: c.votingMode,
        tieBreakGroups: c.tieBreakGroups,
        lockedCandidateIds: c.lockedCandidateIds,
        createdAt: c.createdAt,
        version: c.version! + 1,
      }
      const error = validateCampaignSettings(safe)
      if (error) throw reject(error, 422)
      await this.db.execute(
        'UPDATE award_campaigns SET data=?,version=version+1 WHERE id=?',
        [JSON.stringify(safe), id],
        tx,
      )
      await this.platform.audit(current, '修改活动设置', id, tx)
    })
  }
  async remove(actor: Actor, id: string, version: number, confirmation: string) {
    return this.mutate(actor, id, 'admin', async (c, tx, current) => {
      if (c.version !== version) throw reject('活动已更新，请刷新后再删除。')
      if (normalizeCampaignConfirmation(confirmation) !== normalizeCampaignConfirmation(c.title))
        throw reject('请输入完整活动名称确认删除。', 422)
      await this.db.execute(
        'UPDATE award_campaigns SET data=?,version=version+1 WHERE id=?',
        [JSON.stringify({ ...c, deletedAt: new Date().toISOString(), version: c.version! + 1 }), id],
        tx,
      )
      await this.platform.audit(current, '删除活动：' + c.title, id, tx)
      return { message: '活动已删除。' }
    })
  }
  async phase(actor: Actor, id: string, to: CampaignPhase, version: number) {
    return this.mutate(actor, id, 'admin', async (c, tx, current) => {
      if (version !== c.version) throw reject('活动状态已更新，请刷新。')
      const nominations = await this.nominations(id, tx),
        candidates = collectAwardCandidates(nominations, id)
      const error = validatePhaseTransition(
        c.phase,
        to,
        nominations.filter((n) => n.status === 'pending').length,
        candidates.length,
      )
      if (error) throw reject(error)
      if (to === 'results' || to === 'archived') {
        const ballots = to === 'results' ? await this.ballots(id, tx) : [],
          stored = await this.storedResults(id, tx)
        const results = this.resultSnapshot(c, stored, candidates, ballots)
        if (findAwardTieGroups(results).some((group) => requiresAwardTieBreak(group, c.winnerCount)))
          throw reject('并列影响前三名或入选资格，请先开启同票加赛再公布或归档。', 409)
        const supplementary =
          awardVotingMode(c) === 'supplementary' ||
          stored.rounds?.some(
            (item) => item.mode === 'supplementary' || item.phase === 'results' || item.phase === 'archived',
          )
        if (
          to === 'results' &&
          !supplementary &&
          results.filter((item) => item.votes > 0).length < c.winnerCount
        )
          throw reject(
            '有效得分作品不足计划名额，请先开启二次投票，保留首轮已得分作品并补投其余提名作品。',
            409,
          )
        const result = {
          ...stored,
          results,
          ballotCount:
            ballots.length + (stored.rounds || []).reduce((sum, item) => sum + item.ballotCount, 0),
        }
        if (to === 'results')
          await this.db.execute(
            'INSERT INTO award_results(campaign_id,data) VALUES (?,?) ON DUPLICATE KEY UPDATE data=VALUES(data)',
            [id, JSON.stringify(result)],
            tx,
          )
      }
      await this.db.execute(
        'UPDATE award_campaigns SET data=?,version=version+1 WHERE id=?',
        [JSON.stringify({ ...c, phase: to, version: c.version! + 1 }), id],
        tx,
      )
      await this.platform.audit(current, `推进阶段：${phaseNames[to]}`, id, tx)
      const announcements: Partial<Record<CampaignPhase, { action: string; content: string }>> = {
        nomination: {
          action: '开放提名',
          content: `${c.title}已进入${phaseNames.nomination}，欢迎参与！\n具体开放时间和参与规则请查看活动页。`,
        },
        voting: {
          action: '开放投票',
          content: `${c.title}已进入${phaseNames.voting}，欢迎参与！\n具体开放时间和参与规则请查看活动页。`,
        },
        results: {
          action: '结果公布',
          content: `${c.title}的投票结果已公布。欢迎查看本届入选作品、最终名次与成员推荐词。`,
        },
        archived: {
          action: '本届已归档',
          content: `${c.title}已归档，设置与结果保持只读。欢迎翻开本届评选档案，重温共同喜欢的故事。`,
        },
      }
      const announcement = announcements[to]
      if (announcement) {
        await new Broadcasts(this.db, this.platform).deliver(
          current,
          `award:${id}:${to}${awardVotingMode(c) === 'tie-break' ? ':round:' + (c.votingRound || 1) : ''}`,
          'activity',
          `${c.title} · ${announcement.action}`,
          announcement.content,
          '/awards?campaign=' + encodeURIComponent(id),
          tx,
        )
      }
    })
  }
  window(c: AwardCampaign, phase: 'nomination' | 'voting') {
    if (c.phase !== phase) throw reject('当前阶段不允许此操作。')
    const error = campaignWindowMessage(c, phase)
    if (error) throw reject(error)
  }
  async startRunoff(actor: Actor, id: string, version: number) {
    return this.mutate(actor, id, 'admin', async (c, tx, current) => {
      if (c.version !== version) throw reject('活动状态已更新，请刷新。', 409)
      if (c.phase !== 'voting' || (c.votingRound || 1) !== 1)
        throw reject('仅首轮投票阶段可以开启二次投票。', 409)
      const candidates = collectAwardCandidates(await this.nominations(id, tx), id)
      const ballots = await this.ballots(id, tx)
      const results = tallyAwardResults(candidates, ballots, id, c.votingRule, ballotRules(c))
      const locked = results.filter((item) => item.votes > 0).map((item) => item.id)
      if (locked.length >= c.winnerCount) throw reject('首轮有效得分作品已达到计划名额，无需二次投票。', 409)
      const archived: StoredResults = {
        rounds: [
          {
            round: 1,
            mode: 'standard',
            phase: c.phase,
            candidateIds: candidates.map((item) => item.id),
            results,
            ballots: (
              await this.db.rows<Row<AwardBallot>>(
                'SELECT data FROM award_ballots WHERE campaign_id=?',
                [id],
                tx,
              )
            ).map((row) => decode(row.data)),
            ballotCount: ballots.length,
            closedAt: new Date().toISOString(),
          },
        ],
      }
      await this.db.execute(
        'INSERT INTO award_results(campaign_id,data) VALUES (?,?) ON DUPLICATE KEY UPDATE data=VALUES(data)',
        [id, JSON.stringify(archived)],
        tx,
      )
      await this.db.execute('DELETE FROM award_ballots WHERE campaign_id=?', [id], tx)
      await this.db.execute(
        'UPDATE award_campaigns SET data=?,version=version+1 WHERE id=?',
        [
          JSON.stringify({
            ...c,
            votingRound: 2,
            votingMode: 'supplementary',
            lockedCandidateIds: locked,
            votingStart: null,
            votingEnd: null,
            version: c.version! + 1,
          }),
          id,
        ],
        tx,
      )
      await this.platform.audit(current, '开启二次投票，保留首轮 ' + locked.length + ' 部已得分作品', id, tx)
      await new Broadcasts(this.db, this.platform).deliver(
        current,
        'award:' + id + ':runoff',
        'activity',
        c.title + ' · 二次投票',
        '首轮已得分作品保留，请为其余已提名作品补投，补足入选名额。',
        '/awards?campaign=' + encodeURIComponent(id),
        tx,
      )
    })
  }
  async startTieBreak(actor: Actor, id: string, version: number, pool?: AwardTieBreakPool) {
    return this.mutate(actor, id, 'admin', async (c, tx, current) => {
      if (c.version !== version) throw reject('活动状态已更新，请刷新。', 409)
      if (!['voting', 'results', 'archived'].includes(c.phase))
        throw reject('仅投票、公布或归档后的同票结果可以开启加赛。', 409)
      const candidates = collectAwardCandidates(await this.nominations(id, tx), id)
      const ballots = await this.ballots(id, tx)
      const stored = await this.storedResults(id, tx)
      const results = this.resultSnapshot(c, stored, candidates, ballots)
      const ties = findAwardTieGroups(results)
      const required = ties.filter((group) => requiresAwardTieBreak(group, c.winnerCount))
      if (!required.length) throw reject('当前没有影响前三名或入选资格的并列作品。', 409)
      if (
        c.phase === 'voting' &&
        awardVotingMode(c) === 'standard' &&
        results.filter((item) => item.votes > 0).length < c.winnerCount
      )
        throw reject('有效得分作品不足计划名额，请先开启二次投票补足名单，再处理同票加赛。', 409)
      const planned = pool ? poolAwardTieGroups(ties, pool) : required
      if (!planned) throw reject('同票名单或名次已更新，请刷新后重新选择要合并的组。', 409)
      if (pool && !required.some((group) => pool.candidateIds.includes(group.candidateIds[0]!)))
        throw reject('合池中至少要有一组影响前三名或入选资格的并列作品。', 422)
      const groups = planned.filter((group) => group.pooled || requiresAwardTieBreak(group, c.winnerCount))
      if (pool && (!Number.isInteger(pool.voteLimit) || pool.voteLimit < 1 || pool.voteLimit > Math.min(pool.candidateIds.length, 100)))
        throw reject('合池每人可投票数须在 1 到池内作品数之间，且最多 100 票。', 422)
      const round = c.votingRound || 1
      const nextRound = round + 1
      const history: RoundArchive = {
        round,
        mode: awardVotingMode(c),
        phase: c.phase,
        results,
        candidateIds: awardVotingCandidates(c, candidates).map((item) => item.id),
        tieBreakGroups: c.tieBreakGroups,
        ballots: (
          await this.db.rows<Row<AwardBallot>>('SELECT data FROM award_ballots WHERE campaign_id=?', [id], tx)
        ).map((row) => decode(row.data)),
        ballotCount: ballots.length,
        closedAt: new Date().toISOString(),
      }
      const rounds = [...(stored.rounds || []), history]
      await this.db.execute(
        'INSERT INTO award_results(campaign_id,data) VALUES (?,?) ON DUPLICATE KEY UPDATE data=VALUES(data)',
        [
          id,
          JSON.stringify({
            ...stored,
            results,
            rounds,
            ballotCount: rounds.reduce((sum, item) => sum + item.ballotCount, 0),
          }),
        ],
        tx,
      )
      await this.db.execute('DELETE FROM award_ballots WHERE campaign_id=?', [id], tx)
      await this.db.execute(
        'UPDATE award_campaigns SET data=?,version=version+1 WHERE id=?',
        [
          JSON.stringify({
            ...c,
            phase: 'voting',
            votingMode: 'tie-break',
            votingRound: nextRound,
            tieBreakGroups: groups,
            votingStart: null,
            votingEnd: null,
            version: c.version! + 1,
          }),
          id,
        ],
        tx,
      )
      const poolSummary = pool ? `；合池 ${pool.candidateIds.length} 部，每人最多 ${pool.voteLimit} 票` : ''
      await this.platform.audit(current, `开启第 ${nextRound} 轮同票加赛，共 ${groups.length} 组${poolSummary}`, id, tx)
      await new Broadcasts(this.db, this.platform).deliver(
        current,
        `award:${id}:tie-break:${nextRound}`,
        'activity',
        `${c.title} · 第 ${nextRound} 轮同票加赛`,
        pool
          ? `每人最多为池内 ${pool.voteLimit} 部作品各投 1 票。合池按本轮票数排序，同票时原始得分高的作品在前。其他组单独计票，每人每组最多投 1 票。`
          : '每组每人最多选择一部作品。加赛只决定组内名次，保留原始得分。仅当并列影响前三名或入选资格时继续加赛。',
        '/awards?campaign=' + encodeURIComponent(id),
        tx,
      )
    })
  }
  async nominate(
    actor: Actor,
    id: string,
    title: string,
    studio: string,
    reason: string,
    source: { workId?: number; subjectId?: number; coverAssetId?: string } = {},
    maintenance?: z.infer<typeof ownerCandidateSchema>,
  ) {
    await this.platform.actor(actor.id)
    if (source.workId && source.subjectId) throw reject('请选择一种作品来源。', 422)
    if (source.coverAssetId && (source.workId || source.subjectId))
      throw reject('自选封面仅用于手动添加新作品。', 422)
    const subject = source.subjectId ? await this.catalog.bangumi.detail(source.subjectId, true) : undefined
    return this.mutate(actor, id, 'member', async (c, tx, current) => {
      if (maintenance) owner(current)
      else this.window(c, 'nomination')
      const known = await this.catalog.nominationWork(current, tx, {
        title,
        studio,
        workId: source.workId,
        subject,
        coverAssetId: source.coverAssetId,
      })
      const normalized = normalizeWorkTitle(known.title)
      if (!normalized) throw reject('作品名称无效。', 422)
      const nominations = await this.nominations(id, tx),
        mine = nominations.filter(
          (n) => !n.adminAdded && n.accountId === actor.id && !['withdrawn', 'rejected'].includes(n.status),
        )
      if (current.role !== 'super_admin' && mine.length >= c.nominationLimit)
        throw reject('已达到本届提名上限。')
      if (
        current.role !== 'super_admin' &&
        mine.some((n) => n.coverRank === known.rank || normalizeWorkTitle(n.title) === normalized)
      )
        throw reject('你已提名过这部作品，同一用户不能重复提交。', 409)
      const previous = nominations.find((n) => n.coverRank === known.rank)
      let candidate = previous
        ? { id: previous.candidateId }
        : (
            await this.db.rows<{ id: string }>(
              'SELECT id FROM award_candidates WHERE campaign_id=? AND normalized_title=?',
              [id, normalized],
              tx,
            )
          )[0]
      if (!candidate) {
        candidate = { id: randomUUID() }
        await this.db.execute(
          'INSERT INTO award_candidates(id,campaign_id,normalized_title,data) VALUES (?,?,?,?)',
          [
            candidate.id,
            id,
            normalized,
            JSON.stringify({
              title: known.title,
              studio: known.studio,
              coverRank: known.rank,
            }),
          ],
          tx,
        )
      } else if (
        !(await this.nominations(id, tx)).some((n) => n.candidateId === candidate!.id) &&
        (await this.nominations(id, tx, true)).some((n) => n.candidateId === candidate!.id)
      )
        throw reject('该作品已移除，请在作品维护中恢复后再补录提名。', 409)
      const n: AwardNomination = {
        id: randomUUID(),
        campaignId: id,
        candidateId: candidate.id,
        title: known.title,
        studio: known.studio,
        coverRank: known.rank,
        workSource: {
          kind: source.workId ? 'catalog' : source.subjectId ? 'bangumi' : 'manual',
          workId: known.rank,
          ...(source.subjectId ? { subjectId: source.subjectId } : {}),
          title,
        },
        reason,
        accountId: actor.id,
        accountName: current.nickname,
        status: maintenance ? 'approved' : 'pending',
        createdAt: new Date().toISOString(),
        ...(maintenance
          ? {
              adminAdded: true,
              reviewedBy: current.nickname,
              informationSource: maintenance.informationSource,
              displayOverride: {
                nominatorName: maintenance.nominatorName,
                nominatedAt: maintenance.nominatedAt,
                reason: maintenance.reason,
                source: maintenance.source,
              },
            }
          : {}),
      }
      await this.db.execute(
        'INSERT INTO award_nominations(id,campaign_id,candidate_id,user_id,status,data) VALUES (?,?,?,?,?,?)',
        [n.id, id, candidate.id, actor.id, n.status, JSON.stringify(n)],
        tx,
      )
      await this.platform.audit(
        current,
        maintenance ? '超级管理员补录候选作品及提名人' : '提交作品提名',
        id,
        tx,
      )
      return { id: n.id }
    })
  }
  async editNominationDetails(actor: Actor, id: string, raw: z.input<typeof nominationDetailsSchema>) {
    const input = nominationDetailsSchema.parse(raw)
    return this.mutate(actor, id, 'admin', async (campaign, tx, current) => {
      const active = await this.nominations(id, tx)
      const nominations = new Map(active.map((item) => [item.id, item]))
      const checked = (entry: { id: string; revision: string }) => {
        const nomination = nominations.get(entry.id)
        if (!nomination) throw reject('提名不存在或不属于当前活动。', 404)
        if (nominationDetailsRevision(nomination) !== entry.revision)
          throw reject('提名信息已被修改，请刷新记录后重新编辑；本次未保存任何修改。', 409)
        return nomination
      }
      const updates = input.entries.map((entry) => ({ entry, nomination: checked(entry) }))
      const removals = input.removals.map(checked)
      const target = input.additions.length
        ? active.find((n) => n.candidateId === input.candidateId)
        : undefined
      if (input.additions.length && !target) throw reject('候选作品不存在或不属于当前活动。', 404)
      const approvedTarget = active.some(
        (n) => n.candidateId === input.candidateId && n.status === 'approved',
      )
      const afterNomination = ['voting', 'results', 'archived'].includes(campaign.phase)
      if (updates.some(({ entry }) => entry.approve)) {
        owner(current)
        if (!afterNomination) throw reject('提名阶段请通过审核操作确认提名。', 422)
      }
      if (afterNomination && input.additions.length && !approvedTarget && current.role !== 'super_admin')
        throw reject('投票开始后只能给已通过的候选作品补充提名人。', 409)
      const additionStatus = afterNomination ? 'approved' : 'pending'
      const removalIds = new Set(removals.map((n) => n.id))
      if (afterNomination) {
        for (const n of removals.filter((n) => n.status === 'approved')) {
          const hasApproved =
            active.some(
              (other) =>
                other.candidateId === n.candidateId &&
                other.status === 'approved' &&
                !removalIds.has(other.id),
            ) ||
            (input.additions.length > 0 && input.candidateId === n.candidateId) ||
            updates.some(({ entry, nomination }) => entry.approve && nomination.candidateId === n.candidateId)
          if (!hasApproved)
            throw reject('投票开始后，每部作品需保留至少一位已通过的提名人；可先增加提名人再删除。', 409)
        }
      }
      for (const { entry, nomination } of updates) {
        if (entry.approve && nomination.status !== 'approved') {
          const previousStatus = nomination.status
          nomination.status = 'approved'
          nomination.reviewedBy = current.nickname
          nomination.reviewNote = '超级管理员补录确认'
          await this.platform.audit(
            current,
            `补录确认有效提名 ${nomination.id}：${previousStatus} → approved`,
            id,
            tx,
          )
        }
        const previous = nomination.displayOverride || {
          nominatorName: nomination.qqSync?.nominatorName || nomination.accountName,
          nominatedAt: nomination.qqSync?.nominatedAt || nomination.createdAt,
          reason: nomination.reason,
        }
        nomination.displayOverride = {
          nominatorName: entry.nominatorName,
          nominatedAt: new Date(entry.nominatedAt).toISOString(),
          reason: entry.reason,
          source: entry.source ?? nomination.displayOverride?.source,
        }
        await this.db.execute(
          'UPDATE award_nominations SET status=?,data=? WHERE id=? AND campaign_id=?',
          [nomination.status, JSON.stringify(nomination), nomination.id, id],
          tx,
        )
        await this.platform.audit(
          current,
          `编辑提名展示 ${nomination.id}：${previous.nominatorName} → ${entry.nominatorName}；更新${
            [
              previous.nominatorName !== entry.nominatorName ? '姓名' : '',
              previous.nominatedAt !== nomination.displayOverride.nominatedAt ? '时间' : '',
              previous.reason !== entry.reason ? '提名词' : '',
              nomination.displayOverride.source !== ('source' in previous ? previous.source : undefined)
                ? '来源'
                : '',
            ]
              .filter(Boolean)
              .join('、') || '展示信息'
          }`,
          id,
          tx,
        )
      }
      for (const nomination of removals) {
        nomination.deletedAt = new Date().toISOString()
        nomination.deletedBy = current.id
        await this.db.execute(
          'UPDATE award_nominations SET data=? WHERE id=? AND campaign_id=?',
          [JSON.stringify(nomination), nomination.id, id],
          tx,
        )
        await this.platform.audit(
          current,
          `删除提名人 ${nomination.id}：${nomination.displayOverride?.nominatorName || nomination.qqSync?.nominatorName || nomination.accountName}`,
          id,
          tx,
        )
      }
      for (const entry of input.additions) {
        const nomination: AwardNomination = {
          id: randomUUID(),
          campaignId: id,
          candidateId: target!.candidateId,
          title: target!.title,
          studio: target!.studio,
          coverRank: target!.coverRank,
          ...(target!.coverRank
            ? { workSource: { kind: 'catalog' as const, workId: target!.coverRank, title: target!.title } }
            : {}),
          reason: entry.reason,
          accountId: current.id,
          accountName: current.nickname,
          status: additionStatus,
          createdAt: new Date().toISOString(),
          adminAdded: true,
          displayOverride: {
            nominatorName: entry.nominatorName,
            nominatedAt: new Date(entry.nominatedAt).toISOString(),
            reason: entry.reason,
            source: entry.source,
          },
          ...(additionStatus === 'approved' ? { reviewedBy: current.nickname } : {}),
        }
        await this.db.execute(
          'INSERT INTO award_nominations(id,campaign_id,candidate_id,user_id,status,data) VALUES (?,?,?,?,?,?)',
          [
            nomination.id,
            id,
            nomination.candidateId,
            current.id,
            nomination.status,
            JSON.stringify(nomination),
          ],
          tx,
        )
        await this.platform.audit(current, `增加提名人 ${nomination.id}：${entry.nominatorName}`, id, tx)
      }
      return {
        message: `已修改 ${updates.length} 条、新增 ${input.additions.length} 条、删除 ${removals.length} 条提名。`,
      }
    })
  }
  private async candidateWork(id: string, candidateId: string, tx: PoolConnection) {
    const nominations = (await this.nominations(id, tx, true)).filter((n) => n.candidateId === candidateId)
    const target = nominations.find((n) => !n.deletedAt)
    if (!target?.coverRank) throw reject('候选作品不存在或未关联书库，请先补齐作品资料。', 404)
    const works = await this.catalog.works(tx)
    const work = works.find((item) => item.rank === target.coverRank)
    if (!work || work.catalogDeleted) throw reject('书库作品不存在或已删除。', 404)
    return { nominations, work, works }
  }
  async ensureCandidateLibrary(actor: Actor, id: string, candidateId: string) {
    return this.mutate(actor, id, 'admin', async (campaign, tx, current) => {
      owner(current)
      await this.platform.lock('catalog', tx)
      const active = await this.nominations(id, tx)
      const nomination = active.find((n) => n.candidateId === candidateId)
      if (!nomination) throw reject('候选作品不存在或不属于当前活动。', 404)
      const works = await this.catalog.works(tx)
      const linked = works.find((work) => work.rank === nomination.coverRank)
      if (linked?.catalogDeleted)
        throw reject('关联作品已移出书库，请先由超级管理员在后台恢复或更正关联。', 409)
      if (linked && linked.catalogVisible !== false)
        return { candidateId, workId: linked.rank, created: false }
      const fromBangumi = nomination.workSource?.subjectId
        ? works.find((work) => work.bangumi?.id === nomination.workSource!.subjectId && !work.catalogDeleted)
        : undefined
      const work = await this.catalog.nominationWork(current, tx, {
        title: nomination.title,
        studio: nomination.studio,
        workId: linked?.rank || fromBangumi?.rank,
      })
      const normalized = normalizeWorkTitle(work.title)
      if (!normalized) throw reject('作品名称无效，无法补录书库。', 422)
      const duplicate = active.find((n) => n.candidateId !== candidateId && n.coverRank === work.rank)
      const sameTitle = (
        await this.db.rows<{ id: string }>(
          'SELECT id FROM award_candidates WHERE campaign_id=? AND normalized_title=?',
          [id, normalized],
          tx,
        )
      )[0]
      const conflict = sameTitle && sameTitle.id !== candidateId
      if (conflict && active.some((n) => n.candidateId === sameTitle.id && n.coverRank !== work.rank))
        throw reject('同名候选关联了不同作品，请先核对书库来源。', 409)
      if (duplicate && !['draft', 'nomination'].includes(campaign.phase))
        throw reject('该书库作品已有正式候选；投票开始后不能自动合并，请核对原始来源。', 409)
      const nextId = duplicate?.candidateId || candidateId
      if (nextId !== candidateId) {
        await this.db.execute(
          "UPDATE award_candidates SET normalized_title=?,data=JSON_SET(data,'$.mergedInto',?) WHERE id=? AND campaign_id=?",
          ['@merged:' + candidateId, nextId, candidateId, id],
          tx,
        )
      }
      if (conflict && sameTitle.id !== nextId) {
        await this.db.execute(
          'UPDATE award_candidates SET normalized_title=? WHERE id=? AND campaign_id=?',
          ['@unused:' + sameTitle.id, sameTitle.id, id],
          tx,
        )
      }
      await this.db.execute(
        'UPDATE award_candidates SET normalized_title=?,data=? WHERE id=? AND campaign_id=?',
        [
          normalized,
          JSON.stringify({ title: work.title, studio: work.studio, coverRank: work.rank }),
          nextId,
          id,
        ],
        tx,
      )
      for (const n of (await this.nominations(id, tx, true)).filter((n) => n.candidateId === candidateId)) {
        n.candidateId = nextId
        n.coverRank = work.rank
        n.title = work.title
        n.studio = work.studio
        await this.db.execute(
          'UPDATE award_nominations SET candidate_id=?,data=? WHERE id=? AND campaign_id=?',
          [nextId, JSON.stringify(n), n.id, id],
          tx,
        )
      }
      const created = !works.some((item) => item.rank === work.rank)
      await this.platform.audit(
        current,
        `补全候选书库关联 ${candidateId} → #${work.rank}（${created ? '自动补录' : '复用已有'}${nextId !== candidateId ? '并合并提名' : ''}）`,
        id,
        tx,
      )
      return { candidateId: nextId, workId: work.rank, created }
    })
  }
  async candidateInfo(actor: Actor, id: string, candidateId: string) {
    return this.mutate(actor, id, 'admin', async (_campaign, tx, current) => {
      owner(current)
      await this.platform.lock('catalog', tx)
      const { nominations, work } = await this.candidateWork(id, candidateId, tx)
      const publicWork = (await this.catalog.publicWorks(tx)).find((item) => item.rank === work.rank)
      return {
        work: publicWork || work,
        submissions: nominations
          .filter((n) => !n.deletedAt)
          .map((n) => ({
            id: n.id,
            accountName: n.accountName,
            createdAt: n.createdAt,
            workSource: n.workSource || null,
          })),
      }
    })
  }
  private async correctSnapshotMetadata(
    id: string,
    candidateId: string,
    metadata: { title: string; studio: string; coverRank: number },
    tx: PoolConnection,
  ) {
    const stored = await this.storedResults(id, tx)
    if (!stored.results && !stored.rounds) return
    for (const result of [
      ...(stored.results || []),
      ...(stored.rounds || []).flatMap((round) => round.results),
    ]) {
      if (result.id === candidateId) Object.assign(result, metadata)
    }
    await this.db.execute(
      'UPDATE award_results SET data=? WHERE campaign_id=?',
      [JSON.stringify(stored), id],
      tx,
    )
  }
  async linkCandidateWork(
    actor: Actor,
    id: string,
    candidateId: string,
    input: z.infer<typeof candidateLinkSchema>,
  ) {
    return this.mutate(actor, id, 'admin', async (campaign, tx, current) => {
      owner(current)
      const preserveIdentity = !['draft', 'nomination'].includes(campaign.phase)
      await this.platform.lock('catalog', tx)
      const { nominations, work, works } = await this.candidateWork(id, candidateId, tx)
      if (work.rank !== input.currentWorkId || work.version !== input.currentVersion)
        throw reject('当前作品关联或资料已变更，请重新打开窗口。', 409)
      const target = works.find(
        (item) => item.rank === input.workId && item.catalogVisible !== false && !item.catalogDeleted,
      )
      if (!target) throw reject('所选书库作品不存在或已移除。', 404)
      if (target.version !== input.version) throw reject('所选书库作品已被修改，请刷新后重试。', 409)
      if (target.rank === work.rank) throw reject('当前已关联这部书库作品。', 409)
      const normalized = normalizeWorkTitle(target.title)
      if (!normalized) throw reject('所选书库作品名称无效，请先修正书库资料。', 422)
      const active = await this.nominations(id, tx)
      const known = active.find((n) => n.candidateId !== candidateId && n.coverRank === target.rank)
      const sameTitle = (
        await this.db.rows<{ id: string }>(
          'SELECT id FROM award_candidates WHERE campaign_id=? AND normalized_title=?',
          [id, normalized],
          tx,
        )
      )[0]
      if (
        sameTitle &&
        sameTitle.id !== candidateId &&
        active.some((n) => n.candidateId === sameTitle.id && n.coverRank !== target.rank)
      )
        throw reject('同名候选关联了另一部书库作品，请先核对作品版本。', 409)
      const nextId = known?.candidateId || sameTitle?.id || candidateId
      if (preserveIdentity && nextId !== candidateId)
        throw reject('本届已有这个书库作品；投票后不合并候选身份，请核对或移除重复候选。', 409)
      if (nextId !== candidateId)
        await this.db.execute(
          "UPDATE award_candidates SET normalized_title=?,data=JSON_SET(data,'$.mergedInto',?) WHERE id=? AND campaign_id=?",
          ['@merged:' + candidateId, nextId, candidateId, id],
          tx,
        )
      await this.db.execute(
        'UPDATE award_candidates SET normalized_title=?,data=? WHERE id=? AND campaign_id=?',
        [
          normalized,
          JSON.stringify({ title: target.title, studio: target.studio, coverRank: target.rank }),
          nextId,
          id,
        ],
        tx,
      )
      for (const n of nominations) {
        n.candidateId = nextId
        n.title = target.title
        n.studio = target.studio
        n.coverRank = target.rank
        await this.db.execute(
          'UPDATE award_nominations SET candidate_id=?,data=? WHERE id=? AND campaign_id=?',
          [nextId, JSON.stringify(n), n.id, id],
          tx,
        )
      }
      await this.platform.audit(
        current,
        `更正候选书库来源 ${candidateId}：#${work.rank} → #${target.rank}${nextId !== candidateId ? '，合并到候选 ' + nextId : ''}`,
        id,
        tx,
      )
      await this.correctSnapshotMetadata(
        id,
        nextId,
        { title: target.title, studio: target.studio, coverRank: target.rank },
        tx,
      )
      return { candidateId: nextId, workId: target.rank, merged: nextId !== candidateId }
    })
  }
  async editCandidate(
    actor: Actor,
    id: string,
    candidateId: string,
    input: z.infer<typeof candidateEditSchema>,
  ) {
    return this.mutate(actor, id, 'admin', async (_campaign, tx, current) => {
      owner(current)
      await this.platform.lock('catalog', tx)
      const { nominations, work: previous, works } = await this.candidateWork(id, candidateId, tx)
      if (previous.rank !== input.workId) throw reject('作品关联已变更，请重新打开窗口后编辑。', 409)
      if (previous.version !== input.version) throw reject('作品已被其他管理员修改，请刷新后重试。', 409)
      const normalized = normalizeWorkTitle(input.title)
      if (!normalized) throw reject('作品名称无效。', 422)
      const duplicate = await this.db.rows<{ id: string }>(
        'SELECT id FROM award_candidates WHERE campaign_id=? AND normalized_title=? AND id<>?',
        [id, normalized, candidateId],
        tx,
      )
      if (
        duplicate.length ||
        works.some((work) => work.rank !== previous.rank && normalizeWorkTitle(work.title) === normalized)
      )
        throw reject('该名称已对应其他作品，不能通过修改名称合并候选。', 409)
      const { workId: _workId, ...changes } = input
      const work = { ...previous, ...changes, version: previous.version + 1 }
      await this.db.execute('UPDATE works SET data=? WHERE id=?', [JSON.stringify(work), work.rank], tx)
      await this.db.execute(
        'UPDATE award_candidates SET normalized_title=?,data=? WHERE id=? AND campaign_id=?',
        [
          normalized,
          JSON.stringify({ title: work.title, studio: work.studio, coverRank: work.rank }),
          candidateId,
          id,
        ],
        tx,
      )
      for (const n of nominations) {
        n.title = work.title
        n.studio = work.studio
        if (input.informationSource !== undefined) n.informationSource = input.informationSource
        await this.db.execute('UPDATE award_nominations SET data=? WHERE id=?', [JSON.stringify(n), n.id], tx)
      }
      await this.correctSnapshotMetadata(
        id,
        candidateId,
        { title: work.title, studio: work.studio, coverRank: work.rank },
        tx,
      )
      await this.platform.audit(current, `编辑候选作品 ${candidateId}：${work.title}`, id, tx)
      return work
    })
  }
  async syncQqNomination(
    actor: Actor,
    id: string,
    nominationId: string,
    input: z.infer<typeof qqNominationSchema>,
  ) {
    return this.mutate(actor, id, 'admin', async (campaign, tx, current) => {
      if (campaign.edition !== 2) throw reject('QQ群提名临时同步仅限第二届活动。', 403)
      const nomination = (await this.nominations(id, tx)).find((item) => item.id === nominationId)
      if (!nomination) throw reject('提名不存在或不属于当前活动。', 404)
      if (qqNominationRevision(nomination) !== input.revision)
        throw reject('提名信息已被修改，请刷新后重新同步。', 409)
      const previous = nomination.qqSync || {
        nominatorName: nomination.accountName,
        nominatedAt: nomination.createdAt,
      }
      nomination.qqSync = {
        nominatorName: input.nominatorName,
        nominatedAt: new Date(input.nominatedAt).toISOString(),
      }
      if (nomination.displayOverride)
        nomination.displayOverride = { ...nomination.displayOverride, ...nomination.qqSync }
      await this.db.execute(
        'UPDATE award_nominations SET data=? WHERE id=? AND campaign_id=?',
        [JSON.stringify(nomination), nomination.id, id],
        tx,
      )
      await this.platform.audit(
        current,
        `第二届QQ群提名同步 ${nomination.id}：${previous.nominatorName}（${previous.nominatedAt}）→${nomination.qqSync.nominatorName}（${nomination.qqSync.nominatedAt}）`,
        id,
        tx,
      )
      return { message: '第二届QQ群提名信息已同步。' }
    })
  }
  async nominationAction(
    actor: Actor,
    id: string,
    nominationId: string,
    action: 'withdrawn' | 'approved' | 'rejected',
    note = '',
  ) {
    return this.mutate(actor, id, action === 'withdrawn' ? 'member' : 'admin', async (c, tx) => {
      if (action === 'withdrawn') this.window(c, 'nomination')
      else if (c.phase !== 'nomination') throw reject('仅可在提名阶段审核。')
      const n = (await this.nominations(id, tx)).find((n) => n.id === nominationId)
      if (!n) throw reject('提名不存在。', 404)
      if (action === 'withdrawn') {
        if (n.accountId !== actor.id) throw reject('只能撤回本人提名。', 403)
      } else if (n.status !== 'pending') throw reject('这条提名已经处理。')
      if (action === 'rejected' && !note.trim()) throw reject('退回时必须填写原因。', 422)
      n.status = action
      n.reviewNote = note
      if (action !== 'withdrawn') n.reviewedBy = actor.nickname
      await this.db.execute(
        'UPDATE award_nominations SET status=?,data=? WHERE id=?',
        [action, JSON.stringify(n), n.id],
        tx,
      )
      await this.platform.audit(
        actor,
        `处理提名：${action === 'approved' ? '通过' : action === 'rejected' ? '退回' : '撤回'}`,
        id,
        tx,
      )
      if (action !== 'withdrawn')
        await notifyUser(
          this.db,
          n.accountId,
          'nomination',
          n.title + (action === 'approved' ? ' 的提名已通过审核。' : ' 的提名已退回，请查看审核原因。'),
          '/awards?campaign=' + id,
          tx,
        )
    })
  }
  async reviewRecommendation(
    actor: Actor,
    id: string,
    input: { round: number; ballotId: string; candidateId: string; text: string; valid: boolean; version: number },
  ) {
    return this.mutate(actor, id, 'admin', async (campaign, tx, current) => {
      if (campaign.version !== input.version) throw reject('活动已更新，请刷新后再处理推荐词。', 409)

      const isCurrentRound = (campaign.votingRound || 1) === input.round
      const stored = isCurrentRound ? undefined : await this.storedResults(id, tx)
      const previous = stored?.rounds?.find((item) => item.round === input.round)
      const mode = isCurrentRound ? awardVotingMode(campaign) : previous?.mode
      if (campaign.votingRule !== 'weighted-v1' || mode === 'tie-break')
        throw reject('本轮没有可审核的推荐词。', 404)

      const row = isCurrentRound
        ? (
            await this.db.rows<Row<AwardBallot>>(
              'SELECT data FROM award_ballots WHERE id=? AND campaign_id=?',
              [input.ballotId, id],
              tx,
            )
          )[0]
        : undefined
      const ballot = row ? decode(row.data) : previous?.ballots.find((item) => item.id === input.ballotId)
      const recommendation = ballot?.candidateIds.includes(input.candidateId)
        ? ballot.recommendations?.find((item) => item.candidateId === input.candidateId)
        : undefined
      if (!ballot || !recommendation) throw reject('推荐词已撤回或不存在，请刷新。', 404)
      if (recommendation.text !== input.text) throw reject('推荐词已修改，请刷新后再处理。', 409)
      if (isAwardRecommendationValid(ballot, input.candidateId) === input.valid) return

      const invalidIds = new Set(ballot.invalidRecommendationIds)
      if (input.valid) invalidIds.delete(input.candidateId)
      else invalidIds.add(input.candidateId)
      ballot.invalidRecommendationIds = invalidIds.size ? [...invalidIds] : undefined
      if (stored) {
        // Closed rounds and published results retain their score snapshots.
        await this.db.execute('UPDATE award_results SET data=? WHERE campaign_id=?', [JSON.stringify(stored), id], tx)
      } else {
        await this.db.execute('UPDATE award_ballots SET data=? WHERE id=? AND campaign_id=?', [
          JSON.stringify(ballot), input.ballotId, id,
        ], tx)
      }
      await this.platform.audit(
        current,
        `第 ${input.round} 轮推荐词${input.valid ? '恢复有效' : '标记无效'}（选票 ${input.ballotId}，作品 ${input.candidateId}）`,
        id,
        tx,
      )
    })
  }
  async vote(
    actor: Actor,
    id: string,
    ids: string[] | null,
    version: number,
    weighted?: WeightedBallotInput,
    round = 1,
  ) {
    return this.mutate(actor, id, 'member', async (c, tx) => {
      this.window(c, 'voting')
      if (round !== (c.votingRound || 1)) throw reject('投票轮次已更新，请刷新后重新填写本轮选票。', 409)
      const available = awardVotingCandidates(c, collectAwardCandidates(await this.nominations(id, tx), id))
      const tieBreak = awardVotingMode(c) === 'tie-break'
      const existing = (
        await this.db.rows<Row<AwardBallot>>(
          'SELECT data,version FROM award_ballots WHERE campaign_id=? AND user_id=?',
          [id, actor.id],
          tx,
        )
      )[0]
      if ((existing?.version || 0) !== version) throw reject('选票已在其他页面修改，请刷新。')
      {
        if (ids !== null) {
          const error = tieBreak
            ? validateTieBreakBallot(ids, c.tieBreakGroups || [])
            : validateBallot(ids, available, c.voteLimit)
          if (error) throw reject(error, 422)
          if (ids.some((candidateId) => !available.some((candidate) => candidate.id === candidateId)))
            throw reject('候选名单已更新，请重新选择仍在本轮的作品。', 422)
          if (tieBreak) {
            if (weighted) throw reject('同票加赛每部作品一票，不使用真爱票、喜爱票或推荐词加分。', 422)
          } else if (c.votingRule === 'weighted-v1') {
            if (!weighted) throw reject('请按真爱票和喜爱票重新填写选票。', 422)
            const problem = validateWeightedBallot(weighted, available, ballotRules(c))
            if (problem) throw reject(problem, 422)
            const chosen = [...loveChoices(weighted), ...weighted.likeIds]
            if (JSON.stringify([...ids].sort()) !== JSON.stringify([...chosen].sort()))
              throw reject('选票作品与票种不一致。', 422)
          } else if (weighted) throw reject('本届使用原计票规则。', 422)
        }
        const previous = existing ? decode(existing.data) : undefined
        const ballot: AwardBallot = {
          id: previous?.id || randomUUID(),
          campaignId: id,
          accountId: actor.id,
          candidateIds: ids || [],
          ...(ids && !tieBreak && c.votingRule === 'weighted-v1' ? weighted : {}),
          invalidRecommendationIds: previous?.invalidRecommendationIds,
          updatedAt: new Date().toISOString(),
        }
        await this.db.execute(
          'INSERT INTO award_ballots(id,campaign_id,user_id,data) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE data=VALUES(data),version=version+1',
          [ballot.id, id, actor.id, JSON.stringify(ballot)],
          tx,
        )
      }
      await this.platform.audit(actor, ids ? '提交或修改选票' : '撤回选票', id, tx)
    })
  }
}
