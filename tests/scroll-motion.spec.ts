import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

const CAPTURE_DIR = '/tmp/orca-scroll-motion/captures'

async function mockPortalAndReports(page: Page) {
  let activeUser: {
    uid: number
    username: string
    email: string
    role: 'ADMIN'
    rw_scope: null
    must_change_password: false
  } | null = {
    uid: 1,
    username: 'admin-demo',
    email: 'admin@example.test',
    role: 'ADMIN',
    rw_scope: null,
    must_change_password: false,
  }

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const { pathname, searchParams } = new URL(request.url())
    const endpoint = pathname.replace('/api/v1', '')
    const json = (payload: unknown, status = 200) => route.fulfill({ status, json: payload })
    const ok = (data: unknown) => json({ data })
    const rw = Number(searchParams.get('rw')) || null
    const referenceDate = searchParams.get('reference_date') || '2026-11-28'
    const scope = { reference_date: referenceDate, rw }

    if (endpoint === '/auth/session') {
      return ok({ user: activeUser, csrf_token: 'fixtures' })
    }
    if (endpoint === '/reports/age-groups' || endpoint === '/reports/kb') {
      const isKb = endpoint.endsWith('/kb')
      const offset = referenceDate === '2026-10-15' ? 2 : 0
      const intervals = isKb
        ? ['0-4', '5-9', '10-14', '15-19', '20-24']
        : ['0-2', '3-6', '7-10', '11-18', '19-24']
      return ok({
        ...scope,
        groups: intervals.map((group, i) => ({
          group,
          count_l: i + 4 + offset,
          count_p: i + 3 + offset,
          total: i * 2 + 7 + offset * 2,
        })),
        total: 55 + offset * 10,
      })
    }
    if (endpoint === '/charts/age-distribution') {
      const offset = referenceDate === '2026-10-15' ? 1 : 0
      return ok({
        ...scope,
        groups: Array.from({ length: 26 }, (_, i) => ({
          age: i,
          label: i === 25 ? '25+' : String(i),
          total: ((i * 7) % 13) + offset,
        })),
        total: 156 + offset * 26,
      })
    }
    if (endpoint === '/charts/by-rw') {
      const offset = referenceDate === '2026-10-15' ? 3 : 0
      return ok({
        ...scope,
        groups: Array.from({ length: 12 }, (_, i) => ({
          rw: i + 1,
          total: ((i * 7) % 23) + offset,
        })),
      })
    }
    return json({ error: { message: 'Endpoint di luar fixture pengujian' } }, 404)
  })

  return {
    setLoggedOut() {
      activeUser = null
    },
  }
}

async function waitForSettledReveal(page: Page, selector: string) {
  const locator = page.locator(selector)
  await expect(locator).toHaveAttribute('data-revealed', 'true')
  await expect
    .poll(async () => locator.evaluate((el) => getComputedStyle(el).opacity))
    .toBe('1')
  await expect
    .poll(async () =>
      locator.evaluate((el) => {
        const t = getComputedStyle(el).transform
        return t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)'
      }),
    )
    .toBe(true)
}

test.describe('scroll-reveal motion on Landing and Reports', () => {
  test.beforeAll(() => {
    mkdirSync(CAPTURE_DIR, { recursive: true })
  })

  test('landing page desktop and mobile reveal below-the-fold sections on scroll and stay revealed', async ({
    page,
  }) => {
    const mock = await mockPortalAndReports(page)
    mock.setLoggedOut()

    // Desktop 1440x900
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await expect(page.locator('#portal-title')).toBeVisible()
    await expect(page.locator('.landing-header')).toHaveCSS('opacity', '1')
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(CAPTURE_DIR, 'landing-desktop-top.png') })

    await page.locator('.landing-scope').scrollIntoViewIfNeeded()
    await waitForSettledReveal(page, '.landing-scope-copy')
    await waitForSettledReveal(page, '.landing-runway')
    const pillarCount = await page.locator('.landing-pillar').count()
    expect(pillarCount).toBe(3)
    for (let i = 0; i < pillarCount; i++) {
      await waitForSettledReveal(page, `.landing-pillar >> nth=${i}`)
    }
    await page.screenshot({ path: join(CAPTURE_DIR, 'landing-desktop-revealed.png') })

    // Scroll back up: revealed sections stay revealed
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(page.locator('.landing-scope-copy')).toHaveAttribute('data-revealed', 'true')
    await expect(page.locator('.landing-runway')).toHaveAttribute('data-revealed', 'true')

    // Mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    await expect(page.locator('#portal-title')).toBeVisible()
    await expect(page.locator('.landing-runway')).not.toHaveAttribute('data-revealed', 'true')
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(CAPTURE_DIR, 'landing-mobile-top.png') })

    await page.locator('.landing-scope-copy').scrollIntoViewIfNeeded()
    await waitForSettledReveal(page, '.landing-scope-copy')
    await page.locator('.landing-runway').scrollIntoViewIfNeeded()
    await waitForSettledReveal(page, '.landing-runway')
    await page.screenshot({ path: join(CAPTURE_DIR, 'landing-mobile-revealed.png') })
  })

  test('reports page reveals below-the-fold panels on scroll and does not replay on filter change', async ({
    page,
  }) => {
    await mockPortalAndReports(page)

    // Desktop 1440x900
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/rekap')
    await expect(page.locator('#kelompok-usia').getByRole('table')).toBeVisible()
    await expect(page.locator('#data-kb').getByRole('table')).toBeVisible()

    // Above-the-fold panels are immediately visible without scroll-reveal hiding
    await expect(page.locator('#kelompok-usia')).toHaveCSS('opacity', '1')
    await expect(page.locator('#data-kb')).toHaveCSS('opacity', '1')
    await expect(page.locator('#per-rw')).not.toHaveAttribute('data-revealed', 'true')
    await page.screenshot({ path: join(CAPTURE_DIR, 'reports-desktop-top.png') })

    // Scroll to charts
    await page.locator('#distribusi-usia').scrollIntoViewIfNeeded()
    await waitForSettledReveal(page, '#distribusi-usia')
    await page.locator('#per-rw').scrollIntoViewIfNeeded()
    await waitForSettledReveal(page, '#perbandingan-kelompok')
    await waitForSettledReveal(page, '#per-rw')
    await page.screenshot({ path: join(CAPTURE_DIR, 'reports-desktop-revealed.png') })

    // Change filter while panels are already revealed -> must not re-hide or replay entrance
    let sawFilterReset = false
    const onMutation = await page.evaluate(() => {
      const ids = ['distribusi-usia', 'perbandingan-kelompok', 'per-rw']
      ;(window as unknown as { __revealDrop?: boolean }).__revealDrop = false
      const observer = new MutationObserver(() => {
        for (const id of ids) {
          const el = document.getElementById(id)
          if (el && el.getAttribute('data-revealed') !== 'true') {
            ;(window as unknown as { __revealDrop?: boolean }).__revealDrop = true
          }
        }
      })
      for (const id of ids) {
        const el = document.getElementById(id)
        if (el) observer.observe(el, { attributes: true, attributeFilter: ['data-revealed'] })
      }
      return true
    })
    expect(onMutation).toBe(true)

    await page.locator('.reports-filter-fields input[type="date"]').fill('2026-10-15')
    await page.getByRole('button', { name: 'Terapkan', exact: true }).click()
    await expect(page.locator('#kelompok-usia .report-meta-strip')).toContainText('2026-10-15')
    await expect(page.locator('#distribusi-usia')).toHaveAttribute('data-revealed', 'true')
    await expect(page.locator('#perbandingan-kelompok')).toHaveAttribute('data-revealed', 'true')
    await expect(page.locator('#per-rw')).toHaveAttribute('data-revealed', 'true')
    sawFilterReset = await page.evaluate(
      () => Boolean((window as unknown as { __revealDrop?: boolean }).__revealDrop),
    )
    expect(sawFilterReset).toBe(false)

    // Scroll back up: revealed state persists
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(page.locator('#distribusi-usia')).toHaveAttribute('data-revealed', 'true')

    // Mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/rekap')
    await expect(page.locator('#kelompok-usia').getByRole('table')).toBeVisible()
    await expect(page.locator('#kelompok-usia')).toHaveCSS('opacity', '1')
    await expect(page.locator('#per-rw')).not.toHaveAttribute('data-revealed', 'true')
    await page.screenshot({ path: join(CAPTURE_DIR, 'reports-mobile-top.png') })

    await page.locator('#data-kb').scrollIntoViewIfNeeded()
    await waitForSettledReveal(page, '#data-kb')
    await page.locator('#distribusi-usia').scrollIntoViewIfNeeded()
    await waitForSettledReveal(page, '#distribusi-usia')
    await page.locator('#per-rw').scrollIntoViewIfNeeded()
    await waitForSettledReveal(page, '#perbandingan-kelompok')
    await waitForSettledReveal(page, '#per-rw')
    await page.screenshot({ path: join(CAPTURE_DIR, 'reports-mobile-revealed.png') })
  })

  test('prefers-reduced-motion renders all sections immediately without transition', async ({
    page,
  }) => {
    const mock = await mockPortalAndReports(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })

    // Landing
    mock.setLoggedOut()
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    await expect(page.locator('.landing-scope-copy')).toHaveAttribute('data-revealed', 'true')
    await expect(page.locator('.landing-scope-copy')).toHaveCSS('opacity', '1')
    const landingDuration = await page
      .locator('.landing-scope-copy')
      .evaluate((el) => Number.parseFloat(getComputedStyle(el).transitionDuration))
    expect(landingDuration).toBeLessThanOrEqual(0.001)
    await expect(page.locator('.landing-runway')).toHaveAttribute('data-revealed', 'true')
    await expect(page.locator('.landing-runway')).toHaveCSS('opacity', '1')

    // Reports
    await page.setViewportSize({ width: 390, height: 844 })
    await page.route('**/api/v1/auth/session', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          data: {
            user: {
              uid: 1,
              username: 'admin-demo',
              email: 'admin@example.test',
              role: 'ADMIN',
              rw_scope: null,
              must_change_password: false,
            },
            csrf_token: 'fixtures',
          },
        },
      })
    })
    await page.goto('/rekap')
    await expect(page.locator('#data-kb')).toHaveAttribute('data-revealed', 'true')
    await expect(page.locator('#data-kb')).toHaveCSS('opacity', '1')
    const reportsDuration = await page
      .locator('#distribusi-usia')
      .evaluate((el) => Number.parseFloat(getComputedStyle(el).transitionDuration))
    expect(reportsDuration).toBeLessThanOrEqual(0.001)
    await expect(page.locator('#distribusi-usia')).toHaveAttribute('data-revealed', 'true')
    await expect(page.locator('#distribusi-usia')).toHaveCSS('opacity', '1')
    await expect(page.locator('#perbandingan-kelompok')).toHaveAttribute('data-revealed', 'true')
    await expect(page.locator('#per-rw')).toHaveAttribute('data-revealed', 'true')
  })
})
