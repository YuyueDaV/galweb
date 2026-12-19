import { test, expect } from './fixtures'

test('慢书架先显示标题和局部占位，手机和桌面端都可继续导航', async ({ page }) => {
  const works = await (await page.request.get('/api/works')).json()
  await page.goto('/')
  await expect(page.locator('.app-loading')).toHaveCount(0)
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/works?view=summary', async (route) => {
    await pending
    await route.fulfill({ json: works })
  })
  try {
    await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '作品书架' }).click()
    await expect(page.locator('.library-page h1')).toBeVisible()
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      await expect(page.locator('.catalog-placeholder')).toBeVisible()
      await expect(page.locator('.app-loading')).toHaveCount(0)
      await expect(page.getByText('书架上还没有找到这部作品')).toHaveCount(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy()
    }
    release()
    await expect(page.locator('.work-card').first()).toBeVisible()
    await expect(page.locator('.catalog-placeholder')).toHaveCount(0)
  } finally {
    release()
  }
})

test('快速跳转不出现橘子；接口失败后加载状态退出并显示重试提示', async ({ page }) => {
  const works = await (await page.request.get('/api/works')).json()
  await page.goto('/')
  await expect(page.locator('.app-loading')).toHaveCount(0)
  let release!: () => void, requested!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  const seen = new Promise<void>((resolve) => {
    requested = resolve
  })
  await page.route('**/api/works?view=summary', async (route) => {
    requested()
    await pending
    await route.fulfill({ json: works })
  })
  const navigation = page
    .getByRole('navigation', { name: '主导航' })
    .getByRole('link', { name: '作品书架', exact: true })
    .click()
  try {
    await seen
    expect(await page.locator('.app-loading').count()).toBe(0)
    release()
    await navigation
    await expect(page).toHaveURL(/\/works$/)
    await expect(page.locator('.app-loading')).toHaveCount(0)
  } finally {
    release()
  }
  await page.unroute('**/api/works?view=summary')
  await page.goto('/')
  await expect(page.locator('.app-loading')).toHaveCount(0)
  await page.route('**/api/works?view=summary', (route) =>
    route.fulfill({ status: 503, json: { message: '测试书库暂不可用' } }),
  )
  await page
    .getByRole('navigation', { name: '主导航' })
    .getByRole('link', { name: '作品书架', exact: true })
    .click()
  await expect(page.getByRole('alert')).toContainText('书库暂时未能加载')
  await expect(page.locator('.app-loading')).toHaveCount(0)
  await expect(page.locator('#main-content')).toHaveAttribute('aria-busy', 'false')
})

for (const entry of [
  { label: 'Tier 榜单', path: '/tiers', endpoint: '/api/tier-lists', heading: /同好会 Tier 榜单/ },
  {
    label: '社团动态与相册',
    path: '/community',
    endpoint: '/api/community-entries',
    heading: /把相遇，留成故事/,
  },
  { label: '我的书单', path: '/library', endpoint: '/api/library', heading: /我的书单/, signIn: true },
]) {
  test(`侧栏进入${entry.label}时显示轻量进度条`, async ({ page, baseURL }) => {
    if (entry.signIn) {
      const login = await page.request.post('/api/auth/login', {
        headers: { Origin: baseURL! },
        data: { username: 'browser_loading', password: 'Isolated moderator password 123!' },
      })
      expect(login.ok()).toBeTruthy()
    }
    await page.setViewportSize({ width: 1366, height: 900 })
    await page.goto('/')
    await expect(page.locator('.app-loading')).toHaveCount(0)
    let release!: () => void
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route(
      (url) => url.pathname === entry.endpoint,
      async (route) => {
        await pending
        await route.continue()
      },
    )
    const navigation = page
      .getByRole('complementary', { name: '社区导航' })
      .getByRole('link', { name: entry.label, exact: true })
      .click()
    try {
      await expect(page.locator('.route-progress')).toBeAttached()
      await expect(page.locator('.app-loading')).toHaveCount(0)
      await expect(page.locator('#main-content')).toHaveAttribute('aria-busy', 'true')
      release()
      await navigation
      await expect(page).toHaveURL((url) => url.pathname === entry.path)
      await expect(page.getByRole('heading', { name: entry.heading })).toBeVisible()
      await expect(page.locator('.app-loading')).toHaveCount(0)
      await expect(page.locator('#main-content')).toHaveAttribute('aria-busy', 'false')
    } finally {
      release()
    }
  })
}
