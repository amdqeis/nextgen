import { expect, test, type Page } from '@playwright/test'

async function mockReports(page: Page) {
  const state = {
    distError: false,
    distDelayMs: 0,
    emptyDist: false,
    distCalls: 0,
    rwMultiplier: 1,
  }

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const { pathname, searchParams } = new URL(request.url())
    const endpoint = pathname.replace('/api/v1', '')
    const json = (payload: unknown, status = 200) => route.fulfill({ status, json: payload })
    const ok = (data: unknown) => json({ data })
    const rw = Number(searchParams.get('rw')) || null
    const scope = { reference_date: searchParams.get('reference_date') || '2026-11-30', rw }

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

    if (endpoint === '/reports/age-groups' || endpoint === '/reports/kb') {
      const intervals = endpoint.endsWith('/kb')
        ? ['0-4', '5-9', '10-14', '15-19', '20-24']
        : ['0-2', '3-6', '7-10', '11-18', '19-24']
      return ok({
        ...scope,
        groups: intervals.map((group, i) => ({
          group,
          count_l: i + 4,
          count_p: i + 3,
          total: i * 2 + 7,
        })),
        total: 55,
      })
    }

    if (endpoint === '/charts/age-distribution') {
      state.distCalls += 1
      if (state.distDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, state.distDelayMs))
      }
      if (state.distError) {
        return json({ error: { message: 'Distribusi usia gagal dimuat.' } }, 503)
      }
      const mult = rw ? state.rwMultiplier : 1
      // Deterministic per-year counts: age i has total = (i + 1) * mult (or 0 when emptyDist)
      // 0-2 => 1 + 2 + 3 = 6
      // 3-6 => 4 + 5 + 6 + 7 = 22
      // 7-10 => 8 + 9 + 10 + 11 = 38
      // 4-8 => 5 + 6 + 7 + 8 + 9 = 35
      // 0-24 => 325 (25+ is age 25 = 26, total 351)
      return ok({
        ...scope,
        groups: Array.from({ length: 26 }, (_, i) => ({
          age: i,
          label: i === 25 ? '25+' : String(i),
          total: state.emptyDist ? 0 : (i + 1) * mult,
        })),
        total: state.emptyDist ? 0 : 351 * mult,
      })
    }

    if (endpoint === '/charts/by-rw') {
      return ok({
        ...scope,
        groups: Array.from({ length: 12 }, (_, i) => ({ rw: i + 1, total: i + 5 })),
      })
    }

    return json({ error: { message: 'Endpoint di luar fixture pengujian' } }, 404)
  })

  return state
}

test.describe('compact /rekap layout and single custom age-range control', () => {
  test('uses 40/60 then 60/40 desktop proportions, keeps 0-2/3-6/7-10 permanent, and validates single custom input', async ({
    page,
  }) => {
    const state = await mockReports(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/rekap')
    await expect(page.locator('#kelompok-usia').getByRole('table')).toBeVisible()

    // Verify desktop 40/60 then 60/40 paired proportions
    const row1 = await page.evaluate(() => {
      const a = document.getElementById('kelompok-usia')!.getBoundingClientRect()
      const b = document.getElementById('data-kb')!.getBoundingClientRect()
      return { aWidth: a.width, bWidth: b.width, sameRow: Math.abs(a.top - b.top) < 4 }
    })
    expect(row1.sameRow).toBe(true)
    expect(row1.aWidth / (row1.aWidth + row1.bWidth)).toBeCloseTo(0.4, 1)

    const row2 = await page.evaluate(() => {
      const a = document.getElementById('distribusi-usia')!.getBoundingClientRect()
      const b = document.getElementById('perbandingan-kelompok')!.getBoundingClientRect()
      return { aWidth: a.width, bWidth: b.width, sameRow: Math.abs(a.top - b.top) < 4 }
    })
    expect(row2.sameRow).toBe(true)
    expect(row2.aWidth / (row2.aWidth + row2.bWidth)).toBeCloseTo(0.6, 1)

    const panel = page.locator('#distribusi-usia')
    await panel.scrollIntoViewIfNeeded()

    // Exactly ONE visible text input in age-range-controls
    await expect(panel.locator('.age-range-controls input')).toHaveCount(1)
    const customInput = panel.getByRole('textbox', { name: 'Rentang usia custom' })
    await expect(customInput).toBeVisible()
    await expect(customInput).toHaveAttribute('type', 'text')

    const submitBtn = panel.getByRole('button', { name: 'Hitung' })
    const resetBtn = panel.getByRole('button', { name: 'Reset' })
    await expect(submitBtn).toHaveClass(/primary/)
    await expect(resetBtn).toBeDisabled()

    // Default permanent buckets: 0-2 (6), 3-6 (22), 7-10 (38) => total 66
    const bars = panel.locator('.report-vchart-col')
    await expect(bars).toHaveCount(3)
    await expect(bars.nth(0)).toContainText('0–2')
    await expect(bars.nth(0)).toContainText('6')
    await expect(bars.nth(1)).toContainText('3–6')
    await expect(bars.nth(1)).toContainText('22')
    await expect(bars.nth(2)).toContainText('7–10')
    await expect(bars.nth(2)).toContainText('38')
    await expect(panel.locator('.report-chart-readout')).toContainText('Total 66 anak')

    // Overlapping custom range with hyphen and spaces: " 4 - 8 " => 35 anak, no extra API call, default totals unchanged
    const callsBefore = state.distCalls
    await customInput.fill(' 4 - 8 ')
    await submitBtn.click()
    await expect(panel.locator('#custom-age-error')).toHaveCount(0)
    await expect(panel.locator('.custom-age-result')).toContainText('4–8 tahun')
    await expect(panel.locator('.custom-age-result')).toContainText('35 anak')
    await expect(customInput).toHaveValue('4–8')
    expect(state.distCalls).toBe(callsBefore)

    // Default chart & table sums/percentages remain 66 (no double-counting)
    await expect(panel.locator('.report-chart-readout')).toContainText('Total 66 anak')
    await panel.getByRole('button', { name: 'Lihat tabel data' }).click()
    const table = panel.getByRole('table')
    await expect(table).toBeVisible()
    await expect(table.locator('tbody tr')).toHaveCount(3)
    await expect(table).toContainText('0–2')
    await expect(table).toContainText('3–6')
    await expect(table).toContainText('7–10')
    await expect(table).not.toContainText('4–8')

    // En-dash and 0–24 upper bound work
    await customInput.fill('0–24')
    await submitBtn.click()
    await expect(panel.locator('.custom-age-result')).toContainText('0–24 tahun')
    await expect(panel.locator('.custom-age-result')).toContainText('325 anak')
    expect(state.distCalls).toBe(callsBefore)

    // Invalid inputs retain previously applied result (0–24 => 325 anak)
    for (const [bad, expectedMsg] of [
      ['8-4', 'tidak boleh lebih besar'],
      ['1.5-4', 'tanpa desimal'],
      ['-1-5', 'tanpa angka negatif'],
      ['0-25', '0–24 tahun'],
      ['25+', '0–24 tahun'],
    ] as const) {
      await customInput.fill(bad)
      await submitBtn.click()
      await expect(panel.locator('#custom-age-error')).toContainText(expectedMsg)
      await expect(customInput).toHaveAttribute('aria-invalid', 'true')
      await expect(panel.locator('.custom-age-result')).toContainText('0–24 tahun')
      await expect(panel.locator('.custom-age-result')).toContainText('325 anak')
    }

    // Empty submit reverts custom result
    await customInput.fill('   ')
    await submitBtn.click()
    await expect(panel.locator('#custom-age-error')).toHaveCount(0)
    await expect(panel.locator('.custom-age-result')).toHaveCount(0)
    await expect(resetBtn).toBeDisabled()

    // Re-apply and test Reset button + scope change recomputation without stale data
    await customInput.fill('4–8')
    await submitBtn.click()
    await expect(panel.locator('.custom-age-result')).toContainText('35 anak')

    state.rwMultiplier = 2
    state.distDelayMs = 200
    await page.getByLabel('Wilayah').selectOption('1')
    await page.getByRole('button', { name: 'Terapkan' }).click()
    await expect(panel.locator('.custom-age-result')).toContainText('Menunggu data')
    await expect(panel.locator('.custom-age-result')).toContainText('70 anak')

    // When #per-rw is absent (RW filtered), Row 2 still stays 60/40 without lonely sparse full-width panel
    await expect(page.locator('#per-rw')).toHaveCount(0)
    const row2AfterFilter = await page.evaluate(() => {
      const a = document.getElementById('distribusi-usia')!.getBoundingClientRect()
      const b = document.getElementById('perbandingan-kelompok')!.getBoundingClientRect()
      return { aWidth: a.width, bWidth: b.width, sameRow: Math.abs(a.top - b.top) < 4 }
    })
    expect(row2AfterFilter.sameRow).toBe(true)
    expect(row2AfterFilter.aWidth / (row2AfterFilter.aWidth + row2AfterFilter.bWidth)).toBeCloseTo(0.6, 1)

    await resetBtn.click()
    await expect(panel.locator('.custom-age-result')).toHaveCount(0)
    await expect(customInput).toHaveValue('')
    await expect(resetBtn).toBeDisabled()

    await page.setViewportSize({ width: 1024, height: 768 })
    await page.getByRole('button', { name: 'Ringkas navigasi' }).click()
    await expect(page.locator('.reports-tables-grid')).toHaveCSS('grid-template-columns', /^\S+px \S+px$/)
    await expect(page.locator('.reports-charts-grid')).toHaveCSS('grid-template-columns', /^\S+px \S+px$/)
  })

  test('preserves empty, loading, and error states and avoids horizontal overflow at 320px and 390px', async ({
    page,
  }) => {
    const state = await mockReports(page)

    // Error state on initial load keeps controls usable and allows retry
    state.distError = true
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/rekap')
    const panel = page.locator('#distribusi-usia')
    await panel.scrollIntoViewIfNeeded()
    await expect(panel.getByRole('alert').last()).toContainText('Distribusi usia gagal dimuat.')
    const customInput = panel.getByRole('textbox', { name: 'Rentang usia custom' })
    await expect(customInput).toBeVisible()
    const failedCalls = state.distCalls
    await customInput.fill('4–8')
    await panel.getByRole('button', { name: 'Hitung' }).click()
    expect(state.distCalls).toBe(failedCalls)

    // Error box has separation below age-range-controls on 390px
    const errorGap = await panel.evaluate((el) => {
      const controls = el.querySelector('.age-range-controls')!.getBoundingClientRect()
      const err = el.querySelector('.report-error-box')!.getBoundingClientRect()
      return err.top - controls.bottom
    })
    expect(errorGap).toBeGreaterThanOrEqual(15.5)

    // Retry succeeds into empty state
    state.distError = false
    state.emptyDist = true
    await panel.getByRole('button', { name: 'Coba lagi' }).click()
    await expect(panel.locator('.empty')).toContainText('Belum ada data pada cakupan ini')
    await expect(panel.locator('.custom-age-result')).toContainText('0 anak')

    // Loading state on scope change + data table fits without clipping at 320px
    state.emptyDist = false
    state.distDelayMs = 250
    await page.setViewportSize({ width: 320, height: 568 })
    await page.getByLabel('Wilayah').selectOption('1')
    await page.getByRole('button', { name: 'Terapkan' }).click()
    await expect(panel.getByText(/Memuat distribusi usia/)).toBeVisible()
    await expect(panel.locator('.report-vchart-col')).toHaveCount(3)

    await panel.getByRole('button', { name: 'Lihat tabel data' }).click()
    const tableFits = await panel.locator('.table-scroll').evaluate((wrap) => {
      const table = wrap.querySelector('table')!
      return table.scrollWidth <= wrap.clientWidth
    })
    expect(tableFits).toBe(true)

    const groupTable = page.locator('#kelompok-usia .table-scroll')
    await expect(groupTable.getByRole('columnheader', { name: 'Perempuan' })).toHaveCSS('white-space', 'nowrap')
    await page.keyboard.press('Tab')
    await groupTable.focus()
    await expect(groupTable).toHaveCSS('outline-offset', '-3px')

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    )
    expect(overflow).toBe(false)
  })
})
