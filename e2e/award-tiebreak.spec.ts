import { test, expect } from './fixtures'

test('同票阻止公布，连续加赛直到名次唯一，每轮通知并保留原始分数', async ({ page, browser }) => {
  const origin = 'http://127.0.0.1:3117'
  const login = await page.request.post('/api/auth/login', {
    headers: { Origin: origin },
    data: { username: 'browser_tiebreak_editor', password: 'Isolated editor password 123!' },
  })
  expect(login.ok()).toBeTruthy()
  const headers = { Origin: origin, 'X-CSRF-Token': (await login.json()).csrfToken }
  const api = page.request
  let c = await (await api.post('/api/admin/award-campaigns', { headers, data: {} })).json()
  const id = c.id
  const state = async () => await (await api.get('/api/award-campaigns/' + id)).json()
  expect(
    (await api.patch('/api/admin/award-campaigns/' + id, { headers, data: { ...c, winnerCount: 3 } })).ok(),
  ).toBeTruthy()
  const advance = async (phase: string) => {
    c = (await state()).campaign
    expect(
      (
        await api.post(`/api/admin/award-campaigns/${id}/transitions`, {
          headers,
          data: { phase, version: c.version },
        })
      ).ok(),
    ).toBeTruthy()
  }
  await advance('nomination')
  const marker = Date.now().toString(36)
  const titles = ['甲', '乙', '丙'].map((name) => '加赛作品' + name + marker)
  for (const title of titles)
    expect(
      (
        await api.post(`/api/award-campaigns/${id}/nominations`, {
          headers,
          data: { title, studio: '测试会社', reason: '同票加赛测试' },
        })
      ).ok(),
    ).toBeTruthy()
  const nominations = (await state()).nominations
  for (const n of nominations)
    expect(
      (
        await api.patch(`/api/award-campaigns/${id}/nominations/${n.id}`, {
          headers,
          data: { status: 'approved', note: '' },
        })
      ).ok(),
    ).toBeTruthy()
  const [a, b, cc] = titles.map(
    (title) => nominations.find((item: { title: string }) => item.title === title).candidateId,
  )
  await advance('voting')
  expect(
    (
      await api.put(`/api/award-campaigns/${id}/ballot`, {
        headers,
        data: {
          candidateIds: [a, b, cc],
          weighted: { loveId: a, likeIds: [b, cc], recommendations: [] },
          version: 0,
          round: 1,
        },
      })
    ).ok(),
  ).toBeTruthy()
  const member = await browser.newContext({ baseURL: origin })
  try {
    const signed = await member.request.post('/api/auth/login', {
      headers: { Origin: origin },
      data: { username: 'browser_member', password: 'Isolated moderator password 123!' },
    })
    expect(signed.ok()).toBeTruthy()
    await page.goto('/admin/awards')
    await page.getByLabel('当前活动').selectOption(id)
    const publish = page.getByRole('button', { name: '结束投票并公布结果', exact: true })
    await expect(publish).toBeDisabled()
    const startTie = async (round: number) => {
      await page.getByRole('button', { name: '开启同票加赛', exact: true }).click()
      await page.getByRole('button', { name: '确认开启同票加赛', exact: true }).click()
      await expect(page.locator('.award-runoff-management')).toContainText(`第 ${round} 轮 · 同票加赛`)
    }
    await startTie(2)
    const visitor = await member.newPage()
    await visitor.setViewportSize({ width: 390, height: 844 })
    await visitor.goto('/awards?campaign=' + id)
    const ballot = visitor.getByRole('region', { name: '同票加赛选票', exact: true })
    await expect(ballot).toBeVisible()
    await expect(ballot).toContainText('加赛票数和排名将在结果公布后公开')
    await expect(visitor.getByRole('button', { name: '实时排名', exact: true })).toHaveCount(0)
    await expect(ballot.locator('.tie-break-group strong')).toHaveCount(0)
    await expect(visitor.locator('.award-live-score').first()).toContainText('原得分')
    await expect(visitor.locator('.award-live-score').filter({ hasText: /本轮加赛|第 \d+ 名/ })).toHaveCount(0)
    await expect(visitor.locator('.weighted-ballot')).toHaveCount(0)
    await expect(ballot.locator('select option')).toHaveCount(3)
    await expect(ballot.locator(`option[value="${a}"]`)).toHaveCount(0)
    await ballot.getByLabel('第 2–3 名加赛').selectOption(b)
    await ballot.getByRole('button', { name: '提交加赛选票', exact: true }).click()
    await expect(ballot.getByRole('status')).toContainText('已提交')
    expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
    await ballot.screenshot({ path: test.info().outputPath('tie-break-ballot-mobile.png') })
    expect(
      (
        await api.put(`/api/award-campaigns/${id}/ballot`, {
          headers,
          data: { candidateIds: [cc], version: 0, round: 2 },
        })
      ).ok(),
    ).toBeTruthy()
    await page.getByRole('button', { name: '刷新投票数据', exact: true }).click()
    await expect(publish).toBeDisabled()
    await startTie(3)
    await visitor.reload()
    await expect(ballot).toContainText('第 3 轮')
    await expect(ballot.getByLabel('第 2–3 名加赛')).toHaveValue('')
    await ballot.getByLabel('第 2–3 名加赛').selectOption(b)
    await ballot.getByRole('button', { name: '提交加赛选票', exact: true }).click()
    await expect(ballot.getByRole('status')).toContainText('已提交')
    await page.getByRole('button', { name: '刷新投票数据', exact: true }).click()
    await expect(publish).toBeEnabled()
    await publish.click()
    await page.getByRole('button', { name: '确认推进', exact: true }).click()
    await expect(page.locator('.award-stage-management li.active')).toContainText('结果公布')
    await page.getByRole('button', { name: '归档本届活动', exact: true }).click()
    await page.getByRole('button', { name: '确认推进', exact: true }).click()
    await expect(page.locator('.award-stage-management li.active')).toContainText('已归档')
    await visitor.reload()
    await expect(visitor.locator('.rank-feature')).toHaveCount(3)
    await expect(visitor.locator('.archive-pending-ties')).toHaveCount(0)
    await expect(visitor.locator('.rank-feature').filter({ hasText: titles[1] })).toContainText('第 3 轮加赛 1 票')
    expect(
      (await visitor.locator('.rank-feature-number').allTextContents()).map((text) =>
        Number(text.trim().slice(0, 2)),
      ),
    ).toEqual([1, 2, 3])
    await expect(visitor.locator('.rank-feature').filter({ hasText: titles[1] })).toContainText('加赛定序')
    const result = await state()
    expect(result.results.map((item: { rank: number }) => item.rank)).toEqual([1, 2, 3])
    expect(result.results.map((item: { votes: number }) => item.votes)).toEqual([2, 1, 1])
    const inbox = await (await member.request.get('/api/notifications')).json()
    expect(
      inbox.items.filter(
        (item: { title: string; link: string }) => item.link.includes(id) && item.title.includes('同票加赛'),
      ),
    ).toHaveLength(2)
  } finally {
    await member.close()
  }
})

test('管理员选组合池并自定义票数，跨区间加赛只重排池内名次', async ({ page, browser }) => {
  const origin = 'http://127.0.0.1:3117'
  const api = page.request
  const signed = await api.post('/api/auth/login', {
    headers: { Origin: origin },
    data: { username: 'browser_tiebreak_editor', password: 'Isolated editor password 123!' },
  })
  expect(signed.ok()).toBeTruthy()
  const headers = { Origin: origin, 'X-CSRF-Token': (await signed.json()).csrfToken }
  const created = await api.post('/api/admin/award-campaigns', { headers, data: {} })
  expect(created.ok()).toBeTruthy()
  const campaign = await created.json()
  const activity = '/api/award-campaigns/' + campaign.id
  const admin = '/api/admin/award-campaigns/' + campaign.id
  const state = async () => await (await api.get(activity)).json()
  const advance = async (phase: string) => {
    const { campaign: current } = await state()
    expect(
      (await api.post(admin + '/transitions', { headers, data: { phase, version: current.version } })).ok(),
    ).toBeTruthy()
  }
  expect(
    (
      await api.patch(admin, {
        headers,
        data: {
          ...campaign,
          winnerCount: 5,
          nominationLimit: 5,
          voteLimit: 5,
          ballotRules: {
            loveLimit: 2,
            likeLimit: 3,
            lovePoints: 3,
            likePoints: 1,
            recommendationPoints: 1,
            recommendationLimit: 1,
          },
        },
      })
    ).ok(),
  ).toBeTruthy()
  await advance('nomination')
  const titles = ['甲', '乙', '丙', '丁', '戊'].map((name) => '合池作品' + name + Date.now().toString(36))
  for (const title of titles) {
    const submitted = await api.post(activity + '/nominations', {
      headers,
      data: { title, studio: '', reason: '' },
    })
    expect(submitted.ok()).toBeTruthy()
    const nomination = await submitted.json()
    expect(
      (
        await api.patch(activity + '/nominations/' + nomination.id, {
          headers,
          data: { status: 'approved', note: '' },
        })
      ).ok(),
    ).toBeTruthy()
  }
  const nominations = (await state()).nominations as { title: string; candidateId: string }[]
  const ids = titles.map((title) => nominations.find((item) => item.title === title)!.candidateId)
  const [a, b, c, d] = ids as [string, string, string, string, string]
  await advance('voting')
  expect(
    (
      await api.put(activity + '/ballot', {
        headers,
        data: {
          candidateIds: ids,
          version: 0,
          round: 1,
          weighted: {
            loveId: a,
            loveIds: [a, b],
            likeIds: ids.slice(2),
            recommendations: [{ candidateId: c, text: '独立名次' }],
          },
        },
      })
    ).ok(),
  ).toBeTruthy()

  await page.goto('/admin/awards?campaign=' + campaign.id)
  await page.getByRole('button', { name: '开启同票加赛', exact: true }).click()
  const options = page.getByRole('group', { name: '合池设置（可选）' })
  await options.getByRole('checkbox', { name: /第 4–5 名/ }).check()
  await expect(options.getByRole('alert')).toContainText('至少选一组需加赛的作品')
  await options.getByRole('checkbox', { name: /第 1–2 名/ }).check()
  const limit = options.getByRole('spinbutton', { name: /池内每人最多可投/ })
  await limit.fill('5')
  const confirm = page.getByRole('button', { name: '确认开启同票加赛', exact: true })
  await expect(confirm).toBeDisabled()
  await limit.fill('2')
  await confirm.click()
  await expect(page.locator('.award-runoff-management')).toContainText('第 2 轮 · 同票加赛')

  const next = await state()
  expect(next.campaign.tieBreakGroups).toMatchObject([
    { rankSlots: [1, 2, 4, 5], voteLimit: 2, pooled: true },
  ])
  expect(next.rounds[0].ballots[0].candidateIds).toEqual(ids)
  const tooMany = await api.put(activity + '/ballot', {
    headers,
    data: { candidateIds: [a, b, d], version: 0, round: 2 },
  })
  expect(tooMany.status()).toBe(422)
  expect((await tooMany.json()).message).toMatch(/最多选择 2/)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/awards?campaign=' + campaign.id)
  const pool = page.getByRole('group', { name: '第 1–2、4–5 名合池加赛', exact: true })
  await expect(pool.getByRole('checkbox')).toHaveCount(4)
  await expect(pool).toContainText('同票时比较原始得分')
  await pool.getByRole('checkbox', { name: titles[0], exact: true }).check()
  await pool.getByRole('checkbox', { name: titles[3], exact: true }).check()
  await expect(pool.getByRole('checkbox', { name: titles[1], exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '提交加赛选票', exact: true }).click()
  await expect(page.getByRole('region', { name: '同票加赛选票' }).getByRole('status')).toContainText('已提交')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  const afterVote = await state()
  await expect(pool.getByRole('checkbox', { name: titles[3], exact: true })).toHaveAccessibleDescription(
    '1 票 原始 1 分',
  )
  expect(afterVote.results.map((item: { id: string }) => item.id)).toEqual([a, d, c, b, ids[4]])
  expect(afterVote.results.find((item: { id: string }) => item.id === c)).toMatchObject({ rank: 3, votes: 2 })
  expect(afterVote.results.find((item: { id: string }) => item.id === d)).toMatchObject({
    rank: 2,
    votes: 1,
    tieBreakScores: [{ round: 2, votes: 1 }],
  })
  const guest = await browser.newPage({ baseURL: origin })
  try {
    await guest.goto('/awards?campaign=' + campaign.id)
    const option = guest.getByRole('checkbox', { name: titles[3], exact: true })
    await expect(option).toHaveAccessibleDescription('原始 1 分')
    const snapshot = await (await guest.request.get(activity)).json()
    for (const item of snapshot.results) {
      expect(item.rank).toBe(0)
      expect(item).not.toHaveProperty('rankSlot')
      expect(item).not.toHaveProperty('tieBreakScores')
    }
    await advance('results')
    const published = await (await guest.request.get(activity)).json()
    expect(published.results[1]).toMatchObject({ id: d, rank: 2, tieBreakScores: [{ round: 2, votes: 1 }] })
  } finally {
    await guest.close()
  }
  expect((await state()).results.map((item: { rank: number }) => item.rank)).toEqual([1, 2, 3, 4, 5])
})
