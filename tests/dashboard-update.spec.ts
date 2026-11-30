import { mkdirSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

const CAPTURE_DIR = '/tmp/orca-dashboard-noreload/captures'

interface MockState {
  version: number
  failSummary: boolean
  summaryGate: Promise<void> | null
  ageGate: Promise<void> | null
  emptyScope: boolean
  dashboardCalls: number
  ageCalls: number
}

async function mockDashboardApi(page: Page) {
  const state: MockState = {
    version: 1,
    failSummary: false,
    summaryGate: null,
    ageGate: null,
    emptyScope: false,
    dashboardCalls: 0,
    ageCalls: 0,
  }

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const { pathname, searchParams } = new URL(request.url())
    const endpoint = pathname.replace('/api/v1', '')
    const json = (payload: unknown, status = 200) => route.fulfill({ status, json: payload })
    const ok = (data: unknown) => json({ data })
    const rw = Number(searchParams.get('rw')) || null
    const referenceDate = searchParams.get('reference_date') ?? '2026-11-28'

    if (endpoint === '/auth/session') {
      return ok({
        user: {
          uid: 1,
          username: 'admin-demo',
          email: 'admin@example.test',
          role: 'ADMIN',
          rw_scope: null,
          must_change_password: false,
        },
        csrf_token: 'fixtures',
      })
    }

    if (endpoint === '/dashboard') {
      state.dashboardCalls += 1
      if (state.summaryGate) await state.summaryGate
      if (state.failSummary) {
        return json({ error: { message: 'Ringkasan sementara tidak tersedia.' } }, 503)
      }
      if (state.emptyScope) {
        return ok({
          reference_date: referenceDate,
          rw,
          metrics: { total: 0, count_l: 0, count_p: 0, akte: 0, kia: 0, ktp: 0 },
        })
      }
      const boost = state.version * 10 + (rw ?? 0)
      return ok({
        reference_date: referenceDate,
        rw,
        metrics: {
          total: 150 + boost,
          count_l: 78 + state.version * 5 + (rw ?? 0),
          count_p: 72 + state.version * 5,
          akte: 123 + state.version * 6,
          kia: 104 + state.version * 4,
          ktp: 40 + state.version * 3,
        },
      })
    }

    if (endpoint === '/reports/age-groups') {
      state.ageCalls += 1
      if (state.ageGate) await state.ageGate
      const intervals = ['0-2', '3-6', '7-10', '11-18', '19-24']
      if (state.emptyScope) {
        return ok({
          reference_date: referenceDate,
          rw,
          groups: intervals.map((group) => ({ group, count_l: 0, count_p: 0, total: 0 })),
          total: 0,
        })
      }
      const groups = intervals.map((group, index) => {
        const countL = 4 + index + state.version * 2
        const countP = 3 + index + state.version
        return { group, count_l: countL, count_p: countP, total: countL + countP }
      })
      const total = groups.reduce((sum, item) => sum + item.total, 0)
      return ok({ reference_date: referenceDate, rw, groups, total })
    }

    return json({ error: { message: 'Endpoint di luar fixture pengujian' } }, 404)
  })

  return state
}

async function captureNodeRefs(page: Page) {
  await page.evaluate(() => {
    const win = window as unknown as { __dashboardNodes?: Record<string, Element | null> }
    win.__dashboardNodes = {
      pageContainer: document.querySelector('.overview-dashboard'),
      header: document.querySelector('.overview-heading'),
      filters: document.querySelector('.overview-filters'),
      indicators: document.querySelector('.overview-indicators'),
      agesPanel: document.querySelector('.overview-ages'),
      ageTable: document.querySelector('.overview-age-table'),
      firstAgeRow: document.querySelector('.overview-age-table tbody tr'),
      firstAgeBar: document.querySelector('.overview-age-table .overview-bar'),
      ageFooter: document.querySelector('.overview-panel-footer'),
      documentsPanel: document.querySelector('.overview-documents'),
      firstDocumentBar: document.querySelector('.overview-documents .overview-bar'),
      shortcutsPanel: document.querySelector('.overview-shortcuts'),
    }
  })
}

async function assertSameNodeRefs(page: Page) {
  const results = await page.evaluate(() => {
    const win = window as unknown as { __dashboardNodes?: Record<string, Element | null> }
    const saved = win.__dashboardNodes ?? {}
    const current: Record<string, Element | null> = {
      pageContainer: document.querySelector('.overview-dashboard'),
      header: document.querySelector('.overview-heading'),
      filters: document.querySelector('.overview-filters'),
      indicators: document.querySelector('.overview-indicators'),
      agesPanel: document.querySelector('.overview-ages'),
      ageTable: document.querySelector('.overview-age-table'),
      firstAgeRow: document.querySelector('.overview-age-table tbody tr'),
      firstAgeBar: document.querySelector('.overview-age-table .overview-bar'),
      ageFooter: document.querySelector('.overview-panel-footer'),
      documentsPanel: document.querySelector('.overview-documents'),
      firstDocumentBar: document.querySelector('.overview-documents .overview-bar'),
      shortcutsPanel: document.querySelector('.overview-shortcuts'),
    }
    return Object.entries(saved).map(([key, node]) => ({
      key,
      existed: Boolean(node),
      same: node !== null && node === current[key],
    }))
  })
  for (const item of results) {
    expect(item.existed, `saved node ${item.key} should exist`).toBe(true)
    expect(item.same, `DOM node ${item.key} should keep the exact same reference`).toBe(true)
  }
}

test.beforeAll(() => {
  mkdirSync(CAPTURE_DIR, { recursive: true })
})

test('desktop: updates data in place without remounting DOM nodes, loading flash, or layout jump', async ({ page }) => {
  const state = await mockDashboardApi(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/dashboard')

  await expect(page.getByRole('heading', { name: 'Ringkasan pendataan' })).toBeVisible()
  await expect(page.locator('.overview-metric dd').first()).toHaveText('160')
  await expect(page.locator('.overview-age-table tfoot td')).toHaveText('70')

  await captureNodeRefs(page)
  const initialIndicatorsTop = await page.locator('.overview-indicators').evaluate((el) => el.getBoundingClientRect().top)
  const initialTableTop = await page.locator('.overview-age-table').evaluate((el) => el.getBoundingClientRect().top)

  await page.screenshot({ path: `${CAPTURE_DIR}/desktop-before.png`, fullPage: true })

  // 1. Filter change with delayed response: verify zero skeleton/full-page loading flash & zero layout jump
  let releaseSummary!: () => void
  let releaseAge!: () => void
  state.summaryGate = new Promise<void>((resolve) => { releaseSummary = resolve })
  state.ageGate = new Promise<void>((resolve) => { releaseAge = resolve })
  state.version = 2

  await page.locator('.overview-filters input[type="date"]').fill('2026-05-01')
  await page.locator('.overview-filters select').selectOption('12')
  await page.getByRole('button', { name: 'Terapkan' }).click()

  // While pending (>150ms), existing numbers stay visible, no skeleton appears, and layout does not jump
  await page.waitForTimeout(220)
  await expect(page.locator('.skeleton')).toHaveCount(0)
  await expect(page.locator('.boot')).toHaveCount(0)
  await expect(page.locator('.overview-metric dd').first()).toHaveText('160')
  const pendingIndicatorsTop = await page.locator('.overview-indicators').evaluate((el) => el.getBoundingClientRect().top)
  const pendingTableTop = await page.locator('.overview-age-table').evaluate((el) => el.getBoundingClientRect().top)
  expect(Math.abs(pendingIndicatorsTop - initialIndicatorsTop)).toBeLessThanOrEqual(1)
  expect(Math.abs(pendingTableTop - initialTableTop)).toBeLessThanOrEqual(1)

  releaseSummary()
  releaseAge()

  await expect(page.locator('.overview-metric dd').first()).toHaveText('182')
  await expect(page.locator('.overview-age-table tfoot td')).toHaveText('85')
  await assertSameNodeRefs(page)

  // 2. Manual refresh updates numbers in place
  state.version = 3
  await page.getByRole('button', { name: 'Perbarui' }).click()
  await expect(page.locator('.overview-metric dd').first()).toHaveText('192')
  await expect(page.locator('.overview-age-table tfoot td')).toHaveText('100')
  await assertSameNodeRefs(page)

  // 3. Error + retry keeps existing DOM nodes and recovers cleanly
  state.failSummary = true
  await page.getByRole('button', { name: 'Perbarui' }).click()
  await expect(page.locator('.overview-status-slot .error').first()).toContainText('Ringkasan sementara tidak tersedia.')
  await expect(page.locator('.overview-metric dd').first()).toHaveText('192')
  state.failSummary = false
  state.version = 4
  await page.locator('.overview-retry-inline').first().click()
  await expect(page.locator('.overview-metric dd').first()).toHaveText('202')
  await assertSameNodeRefs(page)

  // 4. Empty scope -> non-empty scope keeps table and panels mounted
  state.emptyScope = true
  await page.getByRole('button', { name: 'Perbarui' }).click()
  await expect(page.locator('.overview-ages .overview-empty')).toBeVisible()
  await assertSameNodeRefs(page)

  state.emptyScope = false
  await page.getByRole('button', { name: 'Perbarui' }).click()
  await expect(page.locator('.overview-age-table')).toBeVisible()
  await expect(page.locator('.overview-metric dd').first()).toHaveText('202')
  await assertSameNodeRefs(page)

  await page.screenshot({ path: `${CAPTURE_DIR}/desktop-after.png`, fullPage: true })
})

test('mobile (390x844): updates data in place and captures before/after screenshots', async ({ page }) => {
  const state = await mockDashboardApi(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/dashboard')

  await expect(page.getByRole('heading', { name: 'Ringkasan pendataan' })).toBeVisible()
  await expect(page.locator('.overview-metric dd').first()).toHaveText('160')
  await captureNodeRefs(page)

  await page.screenshot({ path: `${CAPTURE_DIR}/mobile-before.png`, fullPage: true })

  state.version = 3
  await page.locator('.overview-filters select').selectOption('7')
  await page.getByRole('button', { name: 'Terapkan' }).click()

  await expect(page.locator('.overview-metric dd').first()).toHaveText('187')
  await expect(page.locator('.overview-age-table tfoot td')).toHaveText('100')
  await assertSameNodeRefs(page)

  await page.screenshot({ path: `${CAPTURE_DIR}/mobile-after.png`, fullPage: true })
})

test('initial load shows loading state and honors prefers-reduced-motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const state = await mockDashboardApi(page)
  let releaseSummary!: () => void
  state.summaryGate = new Promise<void>((resolve) => { releaseSummary = resolve })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/dashboard')

  // Initial empty load (>150ms) reveals skeleton loading state
  await expect(page.locator('.overview-main .skeleton')).toBeVisible()
  releaseSummary()

  await expect(page.locator('.overview-metric dd').first()).toHaveText('160')
  const motion = await page.locator('.overview-bar').first().evaluate((el) => {
    const cs = getComputedStyle(el)
    return { animationName: cs.animationName, transitionDuration: cs.transitionDuration }
  })
  expect(motion.animationName).toBe('none')
  expect(parseFloat(motion.transitionDuration)).toBeLessThanOrEqual(0.01)
})
