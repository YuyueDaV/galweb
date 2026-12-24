import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Database } from '../src/database'
import { readConfig } from '../src/config'
import { Platform, type Actor } from '../src/platform'
import { Awards } from '../src/awards'
import { findAwardTieGroups } from '../src/award-rules'

test(
  '同票连续加赛、组内单票、版本和权限保护、历史选票及旧归档重新加赛',
  { skip: process.env.AUTH_INTEGRATION !== '1' },
  async () => {
    const config = readConfig()
    assert.match(config.DB_NAME, /_test$/)
    const db = new Database(config)
    const awards = new Awards(db, new Platform(db))
    try {
      const actors: Actor[] = []
      for (const role of ['admin', 'member', 'member'] as const) {
        const id = randomUUID()
        await db.execute(
          'INSERT INTO users(id,email,email_key,nickname,password_hash,role,email_verified_at,created_at) VALUES (?,?,?,?,?,?,?,?)',
          [
            id,
            id + '@example.com',
            id + '@example.com',
            '加赛' + role,
            'unused',
            role,
            Date.now(),
            Date.now(),
          ],
        )
        actors.push({ id, nickname: '加赛' + role, role, status: 'active' })
      }
      const [admin, member, other] = actors as [Actor, Actor, Actor]
      let c = await awards.create(admin)
      const id = c.id
      const state = () => awards.state(id)
      const refresh = async () => {
        c = await awards.campaign(id)
      }
      const advance = async (phase: 'nomination' | 'voting' | 'results' | 'archived') => {
        await refresh()
        await awards.phase(admin, id, phase, c.version!)
      }
      await awards.settings(admin, id, {
        ...c,
        winnerCount: 4,
        nominationLimit: 6,
        ballotRules: {
          loveLimit: 0,
          likeLimit: 3,
          lovePoints: 2,
          likePoints: 1,
          recommendationPoints: 0,
          recommendationLimit: 3,
        },
      })
      await advance('nomination')
      const marker = randomUUID()
      for (const suffix of ['甲', '乙', '丙', '丁']) await awards.nominate(admin, id, marker + suffix, '', '')
      const nominations = await awards.nominations(id)
      for (const n of nominations) await awards.nominationAction(admin, id, n.id, 'approved')
      const ids = ['甲', '乙', '丙', '丁'].map(
        (suffix) => nominations.find((item) => item.title.endsWith(suffix))!.candidateId,
      )
      const [a, b, cc, d] = ids as [string, string, string, string]
      await advance('voting')
      await awards.vote(member, id, [a, b, cc], 0, {
        loveId: null,
        likeIds: [a, b, cc],
        recommendations: [{ candidateId: b, text: '原始推荐词跨越多轮保留' }],
      })
      await awards.vote(other, id, [a, d], 0, { loveId: null, likeIds: [a, d], recommendations: [] })
      await refresh()
      await assert.rejects(() => awards.phase(admin, id, 'results', c.version!), /同票加赛/)
      await assert.rejects(() => awards.startTieBreak(member, id, c.version!), /管理员/)
      const starts = await Promise.allSettled([
        awards.startTieBreak(admin, id, c.version!),
        awards.startTieBreak(admin, id, c.version!),
      ])
      assert.equal(starts.filter((item) => item.status === 'fulfilled').length, 1)
      await refresh()
      assert.equal(c.votingRound, 2)
      assert.equal(c.votingMode, 'tie-break')
      assert.deepEqual(new Set(c.tieBreakGroups![0]!.candidateIds), new Set([b, cc, d]))
      assert.equal((await awards.state(id, member)).myBallot, null)
      await assert.rejects(() => awards.vote(member, id, [b], 0, undefined, 1), /轮次/)
      await assert.rejects(() => awards.vote(member, id, [a], 0, undefined, 2), /加赛名单/)
      await assert.rejects(() => awards.vote(member, id, [b, cc], 0, undefined, 2), /每组/)
      await assert.rejects(
        () => awards.vote(member, id, [b], 0, { loveId: b, likeIds: [], recommendations: [] }, 2),
        /不使用真爱票/,
      )
      await awards.vote(member, id, [b], 0, undefined, 2)
      await assert.rejects(() => awards.vote(member, id, [cc], 0, undefined, 2), /其他页面/)
      await awards.vote(member, id, null, 1, undefined, 2)
      await awards.vote(member, id, [b], 2, undefined, 2)
      const before = await awards.state(id, member)
      assert.deepEqual(before.myBallot?.candidateIds, [b])
      assert.ok(before.results.every((item) => item.rank === 0 && !('tieBreakScores' in item) && !('rankSlot' in item)))
      assert.ok(!('ballots' in before) && !('rounds' in before))
      await awards.vote(other, id, [cc], 0, undefined, 2)
      const guest = await state()
      assert.deepEqual(await awards.live(id, undefined, guest.rosterKey, 'initial'), { unchanged: true })
      assert.deepEqual(await awards.live(id, member, before.rosterKey, 'initial'), { unchanged: true })
      const staffState = await awards.state(id, admin)
      assert.deepEqual(await awards.live(id, member, staffState.rosterKey, 'initial'), { reload: true })
      const live = await awards.live(id, admin, staffState.rosterKey, 'initial')
      assert.deepEqual(live.scores?.map((item) => [item.id, item.rank, item.tieBreakScores]),
        staffState.results.map((item) => [item.id, item.rank, item.tieBreakScores]))
      assert.ok(live.scoreKey)
      assert.deepEqual(await awards.live(id, admin, staffState.rosterKey, live.scoreKey), { unchanged: true })
      assert.deepEqual(guest.results, before.results)
      assert.equal(guest.ballotCount, before.ballotCount)
      assert.equal((await awards.state(id, admin)).results.find((item) => item.id === d)!.rank, 4)
      await assert.rejects(() => awards.phase(admin, id, 'results', c.version!), /同票加赛/)
      await awards.startTieBreak(admin, id, c.version!)
      await refresh()
      assert.equal(c.votingRound, 3)
      assert.deepEqual(new Set(c.tieBreakGroups![0]!.candidateIds), new Set([b, cc]))
      await awards.settings(admin, id, {
        ...c,
        votingRound: 1,
        votingMode: 'standard',
        tieBreakGroups: [],
        lockedCandidateIds: [],
      })
      await refresh()
      assert.equal(c.votingRound, 3)
      assert.equal(c.votingMode, 'tie-break')
      assert.equal(c.tieBreakGroups!.length, 1)
      await assert.rejects(() => awards.vote(member, id, [d], 0, undefined, 3), /加赛名单/)
      await awards.vote(member, id, [b], 0, undefined, 3)
      await awards.vote(other, id, [cc], 0, undefined, 3)
      await assert.rejects(() => awards.phase(admin, id, 'results', c.version!), /同票加赛/)
      await awards.startTieBreak(admin, id, c.version!)
      await refresh()
      assert.equal(c.votingRound, 4)
      await awards.vote(member, id, [cc], 0, undefined, 4)
      const final = await awards.state(id, admin)
      assert.deepEqual(
        final.results.map((item) => item.id),
        [a, cc, b, d],
      )
      assert.deepEqual(
        final.results.map((item) => item.rank),
        [1, 2, 3, 4],
      )
      assert.deepEqual(
        final.results.map((item) => item.votes),
        [2, 1, 1, 1],
      )
      assert.deepEqual(findAwardTieGroups(final.results), [])
      assert.equal(final.recommendations[0]!.text, '原始推荐词跨越多轮保留')
      assert.equal(final.ballotCount, 7)
      assert.equal((await awards.state(id, admin)).ballots!.length, 7)
      assert.equal('ballots' in await state(), false)
      await assert.rejects(() => awards.startTieBreak(admin, id, c.version!), /没有/)
      await advance('results')
      const published = await state()
      assert.deepEqual(published.results.map(({ id, rank, tieBreakScores }) => ({ id, rank, tieBreakScores })),
        final.results.map(({ id, rank, tieBreakScores }) => ({ id, rank, tieBreakScores })))
      await advance('archived')
      assert.deepEqual((await state()).results, published.results)

      // Model a historical archive that predates the no-ties rule, then repair it through the real API.
      const [row] = await db.rows<{ data: string | { results: typeof final.results } }>(
        'SELECT data FROM award_results WHERE campaign_id=?',
        [id],
      )
      const stored = typeof row!.data === 'string' ? JSON.parse(row!.data) : row!.data
      stored.results = stored.results.map((item: (typeof final.results)[number]) =>
        item.id === b ? { ...item, rank: 2 } : item,
      )
      await db.execute('UPDATE award_results SET data=? WHERE campaign_id=?', [JSON.stringify(stored), id])
      await refresh()
      await awards.startTieBreak(admin, id, c.version!)
      await refresh()
      assert.equal(c.phase, 'voting')
      assert.equal(c.votingRound, 5)
      await awards.vote(member, id, [b], 0, undefined, 5)
      await advance('results')
      await advance('archived')
      assert.deepEqual(
        (await state()).results.map((item) => item.id),
        [a, b, cc, d],
      )
      const history = await awards.state(id, admin)
      assert.equal(history.ballots!.length, 8)
      assert.equal(history.rounds?.length, 4)
      for (const round of [2, 3, 4, 5])
        assert.equal(
          (
            await db.rows('SELECT id FROM notification_broadcasts WHERE event_key=?', [
              `award:${id}:tie-break:${round}`,
            ])
          ).length,
          1,
        )
      for (const phase of ['results', 'archived'])
        assert.equal(
          (
            await db.rows('SELECT id FROM notification_broadcasts WHERE event_key=?', [
              `award:${id}:${phase}:round:5`,
            ])
          ).length,
          1,
        )

      // Positions 4–7 initially cross the five-work cutoff. A second ballot leaves only safe ties.
      const next = await awards.create(admin)
      assert.equal(next.ballotRules!.recommendationPoints, 1)
      await awards.settings(admin, next.id, {
        ...next, nominationLimit: 7, winnerCount: 5, voteLimit: 7,
        ballotRules: { ...next.ballotRules!, loveLimit: 2, likeLimit: 5, lovePoints: 3 },
      })
      const transition = async (phase: 'nomination' | 'voting' | 'results' | 'archived') =>
        awards.phase(admin, next.id, phase, (await awards.campaign(next.id)).version!)
      await transition('nomination')
      for (let index = 0; index < 7; index++) await awards.nominate(admin, next.id, next.id + index, '', '')
      const entries = await awards.nominations(next.id)
      for (const entry of entries) await awards.nominationAction(admin, next.id, entry.id, 'approved')
      const works = entries.map((entry) => entry.candidateId)
      await transition('voting')
      await awards.vote(member, next.id, works, 0, {
        loveId: works[0]!, loveIds: works.slice(0, 2), likeIds: works.slice(2),
        recommendations: [works[0]!, works[2]!].map((candidateId) => ({ candidateId, text: '推荐理由' })),
      })
      await assert.rejects(() => transition('results'), /入选资格/)
      await awards.vote(other, next.id, works.slice(0, 5), 0, {
        loveId: null, likeIds: works.slice(0, 5), recommendations: [],
      })
      const version = (await awards.campaign(next.id)).version!
      await assert.rejects(() => awards.startTieBreak(admin, next.id, version), /没有/)
      await transition('results')
      await transition('archived')
      const shared = (await awards.state(next.id)).results
      assert.deepEqual(shared.map((row) => row.rank), [1, 2, 3, 4, 4, 6, 6])
      assert.equal(shared.filter((item) => item.rank <= 5).length, 5)
    } finally {
      await db.pool.end()
    }
  },
)
