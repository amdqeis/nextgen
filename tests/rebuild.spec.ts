import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test'

const origin = process.env.PAAREDI_TEST_ORIGIN ?? 'http://127.0.0.1:5173'
const user = process.env.PAAREDI_TEST_ADMIN ?? 'cloud-admin'
const secret = (name: string) => readFileSync(process.env[name]!, 'utf8').trim()
const makePassword = () => randomBytes(24).toString('hex')
const headers = (csrf: string) => ({ Origin: origin, 'X-CSRF-Token': csrf })
const session = async (client: APIRequestContext) =>
  (await (await client.get('/api/v1/auth/session')).json()).data
const fixture = (name: string, rw: number) => ({
  name,
  parent_name: 'Orang Tua Sintetis',
  nik: '00001234',
  gender: 'L',
  date_of_birth: '2024-11-20',
  rt: 2,
  rw,
})
async function login(
  client: APIRequestContext,
  username: string,
  password: string,
) {
  const csrf = (await session(client)).csrf_token
  const login = await client.post('/api/v1/auth/login', {
    headers: headers(csrf),
    data: { username, password },
  })
  expect(login.status()).toBe(200)
  return session(client)
}
async function loginBrowser(page: Page, username: string, password: string) {
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Masuk', exact: true }).click()
}

test('an operator signs in, stays within their RW, and edits a child record', async ({
  browser,
  page,
}, testInfo) => {
  const credential = secret('PAAREDI_TEST_ADMIN_PASSWORD_FILE')
  const replacement = process.env.PAAREDI_TEST_REPLACEMENT_FILE
    ? secret('PAAREDI_TEST_REPLACEMENT_FILE')
    : credential
  const admin = await browser.newContext()
  const operator = await browser.newContext()
  const suffix = randomBytes(4).toString('hex')
  const operatorName = 'operator-' + suffix
  const temporary = makePassword()
  const password = makePassword()
  const caption = 'Anak Sintetis ' + suffix
  const updated = 'Catatan Diperbarui ' + suffix
  let state = await login(admin.request, user, credential)
  if (state.user.must_change_password) {
    const response = await admin.request.post('/api/v1/auth/change-password', {
      headers: headers(state.csrf_token),
      data: {
        current_password: credential,
        new_password: replacement,
        confirm_password: replacement,
      },
    })
    expect(response.status()).toBe(204)
    state = await login(admin.request, user, replacement)
  }
  const { csrf_token: adminToken } = state
  const childIds: number[] = []
  let account: number | undefined
  try {
    const created = await admin.request.post('/api/v1/users', {
      headers: headers(adminToken),
      data: {
        username: operatorName,
        email: operatorName + '@example.test',
        role: 'RW3',
        temporary_password: temporary,
      },
    })
    expect(created.status()).toBe(201)
    account = (await created.json()).data.uid
    let actor = await login(operator.request, operatorName, temporary)
    expect((await operator.request.get('/api/v1/children')).status()).toBe(403)
    expect(
      (
        await operator.request.post('/api/v1/auth/change-password', {
          headers: headers(actor.csrf_token),
          data: {
            current_password: temporary,
            new_password: password,
            confirm_password: password,
          },
        })
      ).status(),
    ).toBe(204)
    actor = await login(operator.request, operatorName, password)
    for (const [name, rw] of [
      [caption, 3],
      ['Tersembunyi ' + suffix, 4],
    ] as const) {
      const response = await admin.request.post('/api/v1/children', {
        headers: headers(adminToken),
        data: fixture(name, rw),
      })
      expect(response.status()).toBe(201)
      childIds.push((await response.json()).data.id)
    }
    expect(
      (await operator.request.get('/api/v1/children/' + childIds[1])).status(),
    ).toBe(404)
    expect((await operator.request.get('/api/v1/children?rw=4')).status()).toBe(
      403,
    )
    expect(
      (
        await operator.request.post('/api/v1/children', {
          headers: { Origin: origin },
          data: fixture('Ditolak', 3),
        })
      ).status(),
    ).toBe(403)
    expect(
      (
        await operator.request.post('/api/v1/children', {
          headers: headers(actor.csrf_token),
          data: fixture('Ditolak', 4),
        })
      ).status(),
    ).toBe(403)

    await page.goto('/data-anak')
    await expect(page.getByRole('heading', { name: 'Masuk' })).toBeVisible()
    await loginBrowser(page, operatorName, password)
    await expect(page.getByRole('heading', { name: 'Data anak' })).toBeVisible()
    await page.getByRole('textbox', { name: 'Cari data anak' }).fill(suffix)
    await page.getByRole('button', { name: 'Cari', exact: true }).click()
    await expect(page.getByText(caption, { exact: true })).toBeVisible()
    await expect(
      page.getByText('Tersembunyi ' + suffix, { exact: true }),
    ).toHaveCount(0)
    await expect(
      page.getByRole('status').filter({ hasText: '1 catatan' }),
    ).toBeVisible()

    // Keep the response pending long enough to demonstrate inline loading and recovery.
    await page.route(
      '**/api/v1/children?*',
      async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 350))
        await route.abort()
      },
      { times: 1 },
    )
    await page.getByRole('textbox', { name: 'Cari data anak' }).fill(caption)
    await page.getByRole('button', { name: 'Cari', exact: true }).click()
    await expect(
      page.getByRole('status').filter({ hasText: 'Memuat data anak' }),
    ).toBeVisible()
    await expect(page.getByRole('alert')).toContainText('Tidak dapat terhubung')
    await page.getByRole('button', { name: 'Coba lagi' }).click()
    await expect(page.getByText(caption, { exact: true })).toBeVisible()

    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 850 })
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width)
      if (width === 320) {
        await page.getByRole('button', { name: 'Menu', exact: true }).click()
        await expect(
          page.getByRole('dialog', { name: 'Menu PAAREDI' }),
        ).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(
          page.getByRole('button', { name: 'Menu', exact: true }),
        ).toBeFocused()
      }
      if (width === 1024) {
        await page.getByRole('button', { name: 'Ringkas navigasi' }).click()
        await expect(
          page.getByRole('button', { name: 'Perluas navigasi' }),
        ).toBeVisible()
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width)
        await page.getByRole('button', { name: 'Perluas navigasi' }).click()
      }
      if (process.env.PAAREDI_TEST_SCREENSHOTS) {
        await page.screenshot({
          path: testInfo.outputPath(`records-${width}.png`),
          animations: 'disabled',
        })
      }
    }
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.getByRole('link', { name: 'Edit ' + caption }).click()
    await page.getByLabel('Nama anak').fill(updated)
    await page.getByRole('button', { name: 'Simpan data' }).click()
    await expect(page.getByRole('heading', { name: updated })).toBeVisible()
    const read = await operator.request.get('/api/v1/children/' + childIds[0])
    const record = (await read.json()).data
    expect(record).toMatchObject({ name: updated, version: 2 })
    expect(
      (
        await operator.request.patch('/api/v1/children/' + childIds[0], {
          headers: headers(actor.csrf_token),
          data: { version: 1, name: 'Kedaluwarsa' },
        })
      ).status(),
    ).toBe(409)
    await page.getByRole('button', { name: 'Hapus data', exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { name: updated })).toBeVisible()
    const dashboard = await operator.request.get(
      '/api/v1/dashboard?reference_date=2024-11-20',
    )
    expect(dashboard.ok()).toBeTruthy()
    expect(
      (await operator.request.get('/api/v1/excel/children/template')).headers()[
        'content-type'
      ],
    ).toContain('spreadsheetml')
    expect(
      (
        await operator.request.post('/api/v1/backups/children', {
          headers: headers(actor.csrf_token),
        })
      ).status(),
    ).toBe(403)
    await page.getByRole('button', { name: 'Keluar', exact: true }).click()
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('link', { name: 'Masuk ke portal' })).toBeVisible()
  } finally {
    for (const id of childIds) {
      const row = await admin.request.get('/api/v1/children/' + id)
      if (row.ok())
        await admin.request.delete('/api/v1/children/' + id, {
          headers: headers(adminToken),
          data: { version: (await row.json()).data.version },
        })
    }
    if (account)
      await admin.request.delete('/api/v1/users/' + account, {
        headers: headers(adminToken),
      })
    await operator.close()
    await admin.close()
  }
})

test.beforeEach(() => {
  if (process.env.PAAREDI_TEST_ISOLATED !== '1')
    throw new Error(
      'Run browser tests only against a disposable database (set PAAREDI_TEST_ISOLATED=1).',
    )
})

test('Excel previews are transactional and backup restores round-trip', async ({
  request,
}) => {
  const credential = process.env.PAAREDI_TEST_REPLACEMENT_FILE
    ? secret('PAAREDI_TEST_REPLACEMENT_FILE')
    : secret('PAAREDI_TEST_ADMIN_PASSWORD_FILE')
  const { csrf_token: csrf } = await login(request, user, credential)
  const token = headers(csrf)
  const suffix = randomBytes(5).toString('hex')
  const caption = 'Workbook ' + suffix
  const children = '/api/v1/children'
  const create = await request.post(children, {
    headers: token,
    data: fixture(caption, 3),
  })
  expect(create.status()).toBe(201)
  const initial = (await create.json()).data
  let cleanupUserToken = token
  try {
    const report = await request.get(
      '/api/v1/reports/age-groups?reference_date=2024-11-20&rw=3',
    )
    expect(report.ok()).toBeTruthy()
    expect((await report.json()).data.groups[0].count_l).toBeGreaterThan(0)
    const members = await request.get(
      '/api/v1/reports/age-groups/members?reference_date=2024-11-20&rw=3&group=0-2',
    )
    expect((await members.json()).data).toContainEqual(
      expect.objectContaining({ id: initial.id, age_years: 0 }),
    )
    expect(
      (await request.get('/api/v1/excel/reports/kb?rw=3')).ok(),
    ).toBeTruthy()

    const exportResponse = await request.get(
      '/api/v1/excel/children/export?search=' + encodeURIComponent(caption),
    )
    expect(exportResponse.ok()).toBeTruthy()
    const spreadsheet = await exportResponse.body()
    const sendWorkbook = (path: string, buffer: Buffer) =>
      request.post('/api/v1' + path, {
        headers: token,
        multipart: {
          file: {
            name: 'roundtrip.xlsx',
            mimeType:
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            buffer,
          },
        },
      })
    expect(
      (
        await sendWorkbook('/excel/imports/preview', Buffer.from('not an xlsx'))
      ).status(),
    ).toBe(422)
    const preview = await sendWorkbook('/excel/imports/preview', spreadsheet)
    expect(preview.status()).toBe(201)
    const { data } = await preview.json()
    expect(data).toMatchObject({
      row_count: 1,
      can_commit: true,
      requires_duplicate_acknowledgement: true,
    })
    const commit = '/api/v1/excel/imports/' + data.preview_id + '/commit'
    expect(
      (
        await request.post(commit, {
          headers: token,
          data: { acknowledge_duplicates: false },
        })
      ).status(),
    ).toBe(422)
    expect(
      (
        await request.post(commit, {
          headers: token,
          data: { acknowledge_duplicates: true },
        })
      ).status(),
    ).toBe(200)
    expect(
      (
        await request.post(commit, {
          headers: token,
          data: { acknowledge_duplicates: true },
        })
      ).status(),
    ).toBe(409)

    const backup = await request.post('/api/v1/backups/children', {
      headers: token,
    })
    expect(backup.ok()).toBeTruthy()
    const staged = await sendWorkbook(
      '/restores/children/preview',
      await backup.body(),
    )
    expect(staged.status()).toBe(201)
    const restore = (await staged.json()).data
    expect(restore).toMatchObject({ can_commit: true })
    const restorePath =
      '/api/v1/restores/children/' + restore.preview_id + '/commit'
    expect(
      (
        await request.post(restorePath, {
          headers: token,
          data: { current_password: credential, confirmation: 'SALAH' },
        })
      ).status(),
    ).toBe(422)
    expect(
      (
        await request.post(restorePath, {
          headers: token,
          data: {
            current_password: credential,
            confirmation: 'GANTI DATA ANAK',
          },
        })
      ).status(),
    ).toBe(200)
    expect((await request.get(children + '/' + initial.id)).ok()).toBeTruthy()
    expect(
      (await request.get('/api/v1/audit-logs?operation=restore')).ok(),
    ).toBeTruthy()

    const savedUsers = await request.post('/api/v1/backups/users', {
      headers: token,
    })
    expect(savedUsers.ok()).toBeTruthy()
    const userPreview = await sendWorkbook(
      '/restores/users/preview',
      await savedUsers.body(),
    )
    expect(userPreview.status()).toBe(201)
    const userRestore = (await userPreview.json()).data
    expect(userRestore).toMatchObject({ can_commit: true })
    expect(
      (
        await request.post(
          '/api/v1/restores/users/' + userRestore.preview_id + '/commit',
          {
            headers: token,
            data: {
              current_password: credential,
              confirmation: 'GANTI DATA AKUN',
            },
          },
        )
      ).status(),
    ).toBe(200)
    expect((await request.get('/api/v1/children')).status()).toBe(401)
    const afterRestore = await login(request, user, credential)
    expect(afterRestore.user.must_change_password).toBeTruthy()
    const nextCsrf = headers(afterRestore.csrf_token)
    expect(
      (
        await request.post('/api/v1/auth/change-password', {
          headers: nextCsrf,
          data: {
            current_password: credential,
            new_password: credential,
            confirm_password: credential,
          },
        })
      ).status(),
    ).toBe(204)
    cleanupUserToken = headers(
      (await login(request, user, credential)).csrf_token,
    )
  } finally {
    const records = await request.get(
      children + '?search=' + encodeURIComponent(caption),
    )
    if (records.ok()) {
      for (const { id, version } of (await records.json()).data) {
        await request.delete(children + '/' + id, {
          headers: cleanupUserToken,
          data: { version },
        })
      }
    }
  }
})
