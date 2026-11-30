import { expect, test, type Page } from '@playwright/test'
import type { Child, ChildInput } from '../apps/web/src/api'

function row(id: number, name: string, rw = 12): Child {
  return {
    id, name, rw, rt: 3, nik: '000000' + id, parent_name: 'Orang Tua Contoh',
    gender: 'P', date_of_birth: '2023-06-12', address: null,
    akte: 'YES', kia: 'YES', ktp: 'NO', version: 1,
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  }
}

async function mockAdmin(page: Page, role: 'ADMIN' | 'RW12' = 'ADMIN') {
  const state = {
    children: [row(12, 'Anak Contoh Usia'), row(13, 'Anak Contoh Wilayah', 7)],
    saveError: false,
    kbError: false,
    calls: [] as string[],
    patchGate: null as Promise<void> | null,
  }
  await page.route('**/api/v1/**', async route => {
    const request = route.request()
    const { pathname, searchParams } = new URL(request.url())
    const endpoint = pathname.replace('/api/v1', '')
    const body = () => request.postDataJSON() as ChildInput
    const json = (payload: unknown, status = 200) => route.fulfill({ status, json: payload })
    const ok = (data: unknown, status?: number) => json({ data }, status)
    const pageOf = (data: unknown[]) => json({ data, pagination: { page: 1, page_size: 10, total: data.length, total_pages: 1 } })
    const method = request.method()
    const rw = Number(searchParams.get('rw')) || null
    const scope = { reference_date: searchParams.get('reference_date'), rw }
    state.calls.push(request.url())
    if (endpoint === '/auth/session') return ok({
      user: { uid: 1, username: 'admin-demo', email: 'admin@example.test', role, rw_scope: role === 'RW12' ? 12 : null, must_change_password: false },
      csrf_token: 'fixtures',
    })
    if (endpoint === '/children' && method === 'GET') {
      const query = searchParams.get('search') ?? ''
      const rows = state.children.filter(item => (!rw || item.rw === rw) && item.name.includes(query))
      return pageOf(rows)
    }
    if (endpoint === '/children' && method === 'POST') {
      if (state.saveError) return json({ error: { message: 'Catatan belum tersimpan.' } }, 422)
      const child = { ...row(15, ''), ...body() }
      state.children.unshift(child)
      return ok(child, 201)
    }
    if (/^\/children\/\d+$/.test(endpoint)) {
      const record = state.children.find(item => item.id === Number(endpoint.split('/').at(-1)))
      if (!record) return json({ error: { message: 'Data tidak ditemukan.' } }, 404)
      if (method === 'PATCH') {
        if (state.patchGate) await state.patchGate
        Object.assign(record, body(), { version: record.version + 1 })
      }
      return ok(record)
    }
    if (endpoint === '/dashboard') return ok({
      ...scope, metrics: { total: 150, count_l: 78, count_p: 72, akte: 123, kia: 104, ktp: 40 },
    })
    if (endpoint.endsWith('/members')) return pageOf([{ ...state.children[0], age_years: 3 }])
    if (endpoint === '/reports/age-groups' || endpoint === '/reports/kb') {
      if (endpoint.endsWith('/kb') && state.kbError) return json({ error: { message: 'Rekap KB belum tersedia.' } }, 503)
      const intervals = endpoint.endsWith('/kb')
        ? ['0-4', '5-9', '10-14', '15-19', '20-24']
        : ['0-2', '3-6', '7-10', '11-18', '19-24']
      return ok({ ...scope, groups: intervals.map((group, i) => ({ group, count_l: i + 4, count_p: i + 3, total: i * 2 + 7 })), total: 55 })
    }
    if (endpoint === '/charts/age-distribution') return ok({
      ...scope, groups: Array.from({ length: 26 }, (_, i) => ({ age: i, label: i === 25 ? '25+' : String(i), total: (i * 7) % 13 })), total: 156,
    })
    if (endpoint === '/charts/by-rw') return ok({
      ...scope, groups: Array.from({ length: 12 }, (_, i) => ({ rw: i + 1, total: (i * 7) % 23 })),
    })
    return json({ error: { message: 'Endpoint di luar fixture pengujian' } }, 404)
  })
  return state
}

test('create and edit on Data anak preserve search, district, and current form on a failed save', async ({ page }) => {
  const mock = await mockAdmin(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/data-anak?rw=12')
  await expect(page.getByRole('link', { name: 'Anak Contoh Usia', exact: true })).toBeVisible()
  const search = page.getByRole('textbox', { name: 'Cari data anak' })
  await search.fill('Contoh')
  await page.getByRole('button', { name: 'Cari', exact: true }).click()
  await page.getByRole('link', { name: 'Tambah anak', exact: true }).click()
  await expect(page).toHaveURL(/\/data-anak\?.*editor=add/)
  const editor = page.locator('.child-side-panel')
  await expect(editor.getByRole('heading', { name: 'Tambah anak' })).toBeVisible()
  mock.saveError = true
  await editor.getByLabel('Nama anak').fill('Anak Contoh Baru')
  await editor.getByLabel('Nama orang tua').fill('Orang Tua Contoh')
  await editor.getByLabel('Tanggal lahir').fill('2020-08-05')
  await editor.getByLabel('NIK').fill('00000015')
  await expect(editor.getByLabel(/^RW$/)).toHaveValue('12')
  await editor.getByRole('button', { name: 'Simpan data', exact: true }).click()
  await expect(editor.getByRole('alert')).toContainText('Catatan belum tersimpan.')
  await expect(editor.getByLabel('Nama anak')).toHaveValue('Anak Contoh Baru')
  mock.saveError = false
  await editor.getByRole('button', { name: 'Simpan data', exact: true }).click()
  await expect(page).toHaveURL(/\/data-anak\?.*detail=15/)
  await expect(page.getByRole('link', { name: 'Anak Contoh Baru', exact: true })).toBeVisible()
  await expect(search).toHaveValue('Contoh')
  await expect(editor.getByRole('heading', { name: 'Anak Contoh Baru', exact: true })).toBeVisible()

  await editor.getByRole('button', { name: 'Edit data', exact: true }).click()
  await editor.getByLabel('Nama anak').fill('Anak Contoh Diperbarui')
  let completeSave!: () => void
  mock.patchGate = new Promise<void>(resolve => { completeSave = resolve })
  await editor.getByRole('button', { name: 'Simpan data', exact: true }).click()
  await expect(editor.getByRole('button', { name: 'Menyimpan…' })).toBeDisabled()
  await page.getByRole('link', { name: 'Edit Anak Contoh Usia', exact: true }).click()
  await expect(page).toHaveURL(/\/data-anak\?.*edit=15/)
  completeSave()
  await expect(page.getByRole('link', { name: 'Anak Contoh Diperbarui', exact: true })).toBeVisible()
  await expect(search).toHaveValue('Contoh')
  expect(new URL(page.url()).searchParams.get('rw')).toBe('12')
})

test('one report workspace shares filters and preserves legacy links; individual report failure can retry', async ({ page }) => {
  const mock = await mockAdmin(page)
  mock.kbError = true
  await page.goto('/data-kb?rw=12&reference_date=2026-10-31')
  await expect(page).toHaveURL(/\/rekap\?.*#data-kb$/)
  for (const id of ['kelompok-usia', 'data-kb', 'distribusi-usia', 'perbandingan-kelompok']) {
    await expect(page.locator('#' + id)).toBeVisible()
  }
  await expect(page.locator('#kelompok-usia').getByRole('table')).toBeVisible()
  await expect(page.locator('#data-kb').getByRole('alert')).toContainText('Rekap KB belum tersedia.')
  await expect(page.locator('#data-kb').getByRole('alert')).toHaveCSS('border-radius', '0px')
  await expect(page.locator('#per-rw')).toHaveCount(0)
  expect(mock.calls.some(url => url.includes('/charts/by-rw'))).toBe(false)
  const expectedRequests = mock.calls.filter(url => /\/reports\/(age-groups|kb)\?|\/charts\/age-distribution\?/.test(url))
  expect(expectedRequests).toHaveLength(3)
  for (const url of expectedRequests) {
    expect(new URL(url).searchParams.get('reference_date')).toBe('2026-10-31')
    expect(new URL(url).searchParams.get('rw')).toBe('12')
  }

  mock.kbError = false
  await page.locator('#data-kb').getByRole('button', { name: 'Coba lagi' }).click()
  await expect(page.locator('#data-kb').getByRole('table')).toBeVisible()
  await expect(page.getByRole('link', { name: /Unduh.*Excel/ })).toHaveCount(2)
  await page.locator('.reports-filter-fields').getByRole('combobox').selectOption('')
  await page.getByRole('button', { name: 'Terapkan', exact: true }).click()
  await expect(page.locator('#per-rw')).toBeVisible()
  const byRw = mock.calls.find(url => url.includes('/charts/by-rw'))
  expect(new URL(byRw!).searchParams.has('rw')).toBe(false)

  const kb = page.locator('#data-kb')
  const firstGroup = kb.getByRole('button', { name: '0-4', exact: true })
  await expect(kb.locator('.report-meta-strip')).toContainText('Semua RW · 2026-10-31')
  await expect(firstGroup).toBeEnabled()

  mock.kbError = true
  await page.locator('.reports-filter-fields input[type="date"]').fill('2026-11-07')
  await page.locator('.reports-filter-fields').getByRole('combobox').selectOption('7')
  await page.getByRole('button', { name: 'Terapkan', exact: true }).click()
  await expect(kb.getByRole('alert')).toContainText('Rekap KB belum tersedia.')
  await expect(kb.locator('.report-meta-strip')).toContainText('Hasil terakhir · Semua RW · 2026-10-31')
  await expect(firstGroup).toBeDisabled()
  await expect(kb.getByRole('link', { name: 'Unduh Excel' })).toHaveCount(0)
  expect(mock.calls.some(url => url.includes('/members'))).toBe(false)

  mock.kbError = false
  await kb.getByRole('button', { name: 'Coba lagi' }).click()
  await firstGroup.click()
  await expect(kb.getByRole('heading', { name: 'Anggota kelompok 0-4' })).toBeVisible()
  const members = new URL(mock.calls.find(url => url.includes('/reports/kb/members'))!)
  expect(members.searchParams.get('reference_date')).toBe('2026-11-07')
  expect(members.searchParams.get('rw')).toBe('7')
})

test('compact sidebar stays the same width across routes after a smooth toggle', async ({ page }) => {
  await mockAdmin(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/dashboard')
  const rail = page.locator('.rail')
  const shell = page.locator('.shell')
  const width = () => rail.evaluate(el => el.getBoundingClientRect().width)
  const expanded = await width()
  await rail.getByRole('button', { name: 'Ringkas navigasi' }).click()
  const intermediate = await shell.evaluate(el => {
    const transition = el.getAnimations().find(animation => (animation as CSSTransition).transitionProperty === 'grid-template-columns')
    if (!transition) throw new Error('Sidebar grid transition missing')
    transition.pause()
    transition.currentTime = 70
    const result = el.querySelector('.rail')!.getBoundingClientRect().width
    transition.finish()
    return result
  })
  const collapsed = await width()
  expect(intermediate).toBeLessThan(expanded)
  expect(intermediate).toBeGreaterThan(collapsed)
  for (const [link, pathname] of [['Data anak', '/data-anak'], ['Rekap', '/rekap'], ['Ringkasan', '/dashboard']]) {
    await rail.getByRole('link', { name: link, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(pathname + '(?:[?#]|$)'))
    await expect.poll(width).toBe(collapsed)
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await rail.getByRole('button', { name: 'Perluas navigasi' }).click()
  await expect.poll(width).toBe(expanded)
  expect(await shell.evaluate(el => el.getAnimations().length)).toBe(0)
})
