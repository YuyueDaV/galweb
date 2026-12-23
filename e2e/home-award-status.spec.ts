import { test, expect } from './fixtures'

test('首页按服务器时间切换活动状态，到期不再邀请投票', async ({ page }) => {
  const base = Date.UTC(2026, 11, 24)
  await page.clock.install({ time: new Date(base - 86400000) })
  const campaign = {
    id: 'clock-test',
    edition: 5,
    phase: 'voting',
    votingMode: 'tie-break',
    votingStart: new Date(base + 10000).toISOString(),
    votingEnd: new Date(base + 25000).toISOString(),
  }
  let calls = 0
  await page.route('**/api/award-status', (route) => {
    const serverTime = [base, base + 12000, base + 28000][Math.min(calls++, 2)]
    return route.fulfill({ json: { campaign, serverTime } })
  })
  await page.goto('/')
  const card = page.locator('.home-award')
  await expect(card).toHaveAttribute('href', '/awards?campaign=clock-test')
  await expect(card).toContainText('加赛即将开始')
  await expect(card).toContainText('距开始')
  await page.clock.fastForward(12000)
  await expect(card).toContainText('参与加赛')
  await expect(card).toContainText('距截止')
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy()
    await card.screenshot({ path: test.info().outputPath('home-award-' + width + '.png') })
  }
  await page.clock.fastForward(16000)
  await expect(card).toContainText('加赛已截止')
  await expect(card.locator('time')).toHaveCount(0)
  await expect(card).not.toContainText('参与加赛')
  await expect.poll(() => calls).toBe(3)
})

test('首页活动只公开时间与阶段，接口失败后保留普通入口', async ({ page }) => {
  const response = await page.request.get('/api/award-status')
  expect(response.ok()).toBeTruthy()
  const data = await response.json()
  expect(data.serverTime).toEqual(expect.any(Number))
  expect(Object.keys(data.campaign).sort()).toEqual(
    [
      'id',
      'edition',
      'phase',
      'nominationStart',
      'nominationEnd',
      'votingStart',
      'votingEnd',
      'votingMode',
    ].sort(),
  )
  await page.route('**/api/award-status', (route) => route.fulfill({ status: 503 }))
  await page.goto('/')
  await expect(page.locator('.post-list')).toBeVisible()
  await expect(page.locator('.home-award')).toHaveAttribute('href', '/awards')
  await expect(page.locator('.home-award time')).toHaveCount(0)
  await expect(page.locator('.compose-modal')).toHaveCount(0)
})
