import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page, type Route } from '@playwright/test'

const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 768, height: 768 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
] as const
const CAPTURE_DIR = process.env.PAAREDI_PORTAL_CAPTURE_DIR?.trim() || ''

interface MockActor {
  uid: number
  username: string
  email: string
  role: 'USER' | 'ADMIN' | 'SUPERADMIN' | `RW${number}`
  must_change_password: boolean
}

interface PortalMockState {
  sessionStatus: number
  actor: MockActor | null
  csrfToken: string
  loginStatus: number
  loginActor: MockActor | null
  signedInSessionFailures: number
  confirmStatus: number
  resetRequestCount: number
  lastChallengeId: string
  lastConfirmBody: Record<string, unknown> | null
  apiRequests: Array<{ method: string; path: string }>
  holdConfirm: boolean
  confirmGate: Promise<void> | null
  releaseConfirm: (() => void) | null
}

function createMockState(overrides: Partial<PortalMockState> = {}): PortalMockState {
  return {
    sessionStatus: 200,
    actor: null,
    csrfToken: 'mock-csrf-token',
    loginStatus: 200,
    signedInSessionFailures: 0,
    confirmStatus: 204,
    loginActor: {
      uid: 101,
      username: 'petugas-uji',
      email: 'petugas@contoh.test',
      role: 'RW12',
      must_change_password: false,
    },
    resetRequestCount: 0,
    lastChallengeId: '',
    lastConfirmBody: null,
    apiRequests: [],
    holdConfirm: false,
    confirmGate: null,
    releaseConfirm: null,
    ...overrides,
  }
}

function armConfirmGate(state: PortalMockState) {
  state.holdConfirm = true
  state.confirmGate = new Promise<void>((resolve) => {
    state.releaseConfirm = () => {
      state.holdConfirm = false
      resolve()
    }
  })
}

async function fulfillJson(route: Route, status: number, payload: unknown) {
  await route.fulfill({
    status,
    contentType: 'application/json; charset=utf-8',
    body: JSON.stringify(payload),
  })
}

async function setupPortalApi(page: Page, state: PortalMockState) {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname.replace(/^\/api\/v1/, '')
    const method = request.method()
    state.apiRequests.push({ method, path })

    if (method === 'GET' && path === '/auth/session') {
      if (state.actor && state.signedInSessionFailures > 0) {
        state.signedInSessionFailures -= 1
        return fulfillJson(route, 503, { error: { message: 'Layanan sesi sementara tidak tersedia.' } })
      }
      if (state.sessionStatus !== 200) {
        return fulfillJson(route, state.sessionStatus, {
          error: { message: 'Layanan sesi sementara tidak tersedia.' },
        })
      }
      return fulfillJson(route, 200, {
        data: { user: state.actor, csrf_token: state.csrfToken },
      })
    }

    if (method === 'POST' && path === '/auth/login') {
      if (request.headers()['x-csrf-token'] !== state.csrfToken) {
        return fulfillJson(route, 403, { error: { message: 'Token sesi tidak cocok.' } })
      }
      if (state.loginStatus !== 200) {
        return fulfillJson(route, state.loginStatus, {
          error: { message: 'Username atau password tidak cocok.' },
        })
      }
      state.actor = state.loginActor
      state.csrfToken += '-rotated'
      return fulfillJson(route, 200, { data: state.actor })
    }

    if (method === 'POST' && path === '/auth/logout') {
      state.actor = null
      return route.fulfill({ status: 204, body: '' })
    }

    if (method === 'POST' && path === '/auth/password-reset/request') {
      state.resetRequestCount += 1
      state.lastChallengeId = `chg-mock-${state.resetRequestCount}`
      return fulfillJson(route, 202, {
        data: { challenge_id: state.lastChallengeId },
      })
    }

    if (method === 'POST' && path === '/auth/password-reset/confirm') {
      state.lastConfirmBody = request.postDataJSON() as Record<string, unknown>
      if (state.holdConfirm && state.confirmGate) {
        await state.confirmGate
      }
      if (state.confirmStatus !== 204) {
        return fulfillJson(route, state.confirmStatus, {
          error: {
            message: state.confirmStatus === 401
              ? 'Silakan masuk kembali.'
              : 'Kode reset tidak valid atau sudah kedaluwarsa.',
          },
        })
      }
      return route.fulfill({ status: 204, body: '' })
    }

    if (method === 'GET' && path === '/children') {
      return fulfillJson(route, 200, {
        data: [],
        pagination: { page: 1, per_page: 20, total: 0, total_pages: 1 },
      })
    }

    if (method === 'GET' && path === '/dashboard') {
      return fulfillJson(route, 200, {
        data: {
          reference_date: url.searchParams.get('reference_date'),
          rw: url.searchParams.get('rw'),
          metrics: { total: 0, count_l: 0, count_p: 0, akte: 0, kia: 0, ktp: 0 },
        },
      })
    }

    if (method === 'GET' && path === '/reports/age-groups') {
      return fulfillJson(route, 200, {
        data: {
          reference_date: url.searchParams.get('reference_date'),
          rw: url.searchParams.get('rw'),
          groups: [],
          total: 0,
        },
      })
    }

    if (
      method === 'GET' &&
      (path.startsWith('/reports') ||
        path.startsWith('/users') ||
        path.startsWith('/backups') ||
        path.startsWith('/audit'))
    ) {
      return fulfillJson(route, 200, { data: {} })
    }

    return fulfillJson(route, 500, {
      error: { message: `Unmocked portal API route: ${method} ${path}` },
    })
  })
}

async function captureIfEnabled(page: Page, name: string, fullPage = true) {
  if (!CAPTURE_DIR) return
  mkdirSync(CAPTURE_DIR, { recursive: true })
  await page.mouse.move(0, 0)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({
    path: join(CAPTURE_DIR, `${name}.png`),
    fullPage,
    animations: 'disabled',
  })
}

async function readScaleX(locator: Locator): Promise<number | null> {
  return locator.evaluate((el) => {
    const transform = getComputedStyle(el).transform
    if (!transform || transform === 'none') return null
    const match = transform.match(/^matrix\(([^,]+),/)
    return match ? Number.parseFloat(match[1]) : null
  })
}

test.describe('PAAREDI public portal', () => {
  test('auth/session 503 from landing -> login -> reset keeps reset form accessible, retries on action, and does not redirect back to landing', async ({
    page,
  }) => {
    const state = createMockState({ sessionStatus: 503 })
    await setupPortalApi(page, state)
    await page.setViewportSize({ width: 390, height: 844 })

    await page.goto('/')
    await expect(page.locator('#portal-title')).toBeVisible()

    await page.locator('a[href="/login"].public-primary').click()
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.locator('#login-title')).toBeVisible()

    await page.locator('a[href="/forgot-password"]').click()
    await expect(page).toHaveURL(/\/forgot-password$/)

    const resetSection = page.locator('.reset-section')
    await expect(resetSection).toBeVisible()
    await expect(resetSection.locator('input[type="email"]')).toBeVisible()
    const submitButton = resetSection.locator('button[type="submit"]')
    await expect(submitButton).toBeVisible()
    await expect(resetSection.getByRole('alert')).toContainText('Layanan sesi')
    await captureIfEnabled(page, 'reset-session-error-390')

    state.sessionStatus = 200
    await resetSection.getByRole('button', { name: 'Coba lagi' }).click()
    await expect(resetSection.getByRole('alert')).toHaveCount(0)
    await expect(page).toHaveURL(/\/forgot-password$/)
    await resetSection.locator('input[type="email"]').fill('petugas@contoh.test')
    await submitButton.click()

    await expect(resetSection.locator('input[inputmode="numeric"]')).toBeVisible()
    await expect(page).toHaveURL(/\/forgot-password$/)
    expect(state.resetRequestCount).toBe(1)
  })

  test('delayed confirm POST allows leaving reset via link and stays on chosen route after release and revisit', async ({
    page,
  }) => {
    const state = createMockState()
    armConfirmGate(state)
    await setupPortalApi(page, state)

    await page.goto('/forgot-password')
    const resetSection = page.locator('.reset-section')
    await resetSection.locator('input[type="email"]').fill('petugas@contoh.test')
    await resetSection.locator('button[type="submit"]').click()

    await expect(resetSection.locator('input[inputmode="numeric"]')).toBeVisible()
    await resetSection.locator('input[inputmode="numeric"]').fill('123456')
    const passwordInputs = resetSection.locator('input[autocomplete="new-password"]')
    await passwordInputs.nth(0).fill('SandiUji12345!')
    await passwordInputs.nth(1).fill('SandiUji12345!')

    const confirmRequest = page.waitForRequest(
      (req) => req.method() === 'POST' && req.url().includes('/api/v1/auth/password-reset/confirm'),
    )
    await resetSection.locator('button[type="submit"]').click()
    await confirmRequest

    await page.getByRole('link', { name: 'Kembali ke beranda' }).click()
    await expect(page).toHaveURL(/\/$/)
    await expect(page.locator('#portal-title')).toBeVisible()

    await page.locator('a[href="/login"].public-primary').click()
    await page.locator('a[href="/forgot-password"]').click()
    await expect(resetSection.locator('input[type="email"]')).toBeVisible()
    const confirmResponse = page.waitForResponse((response) =>
      response.url().endsWith('/auth/password-reset/confirm') && response.request().method() === 'POST',
    )
    state.releaseConfirm?.()
    await confirmResponse
    await page.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    }))
    await expect(page).toHaveURL(/\/forgot-password$/)
    await expect(resetSection.locator('input[type="email"]')).toBeVisible()
  })

  test('delayed OTP 401 from the old session does not sign out a newly authenticated user', async ({ page }) => {
    const state = createMockState({ confirmStatus: 401 })
    armConfirmGate(state)
    await setupPortalApi(page, state)

    await page.goto('/forgot-password/verify')
    await expect(page.getByRole('heading', { name: 'Reset password' })).toBeVisible()
    await page.getByLabel('Email akun').fill('petugas@contoh.test')
    await page.getByRole('button', { name: 'Minta kode reset' }).click()
    await page.getByLabel('Kode enam digit').fill('123456')
    await page.getByLabel('Password baru', { exact: true }).fill('SandiUji12345!')
    await page.getByLabel('Konfirmasi password', { exact: true }).fill('SandiUji12345!')

    const oldConfirm = page.waitForRequest((request) => request.url().endsWith('/auth/password-reset/confirm'))
    await page.getByRole('button', { name: 'Ganti password' }).click()
    await oldConfirm

    await page.getByRole('link', { name: 'Kembali ke halaman masuk' }).click()
    await page.getByLabel('Username').fill('petugas-rw12')
    await page.getByLabel('Password', { exact: true }).fill('SandiUji12345!')
    await page.getByRole('button', { name: 'Masuk', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Ringkasan pendataan' })).toBeVisible()

    const oldResponse = page.waitForResponse((response) => response.url().endsWith('/auth/password-reset/confirm'))
    state.releaseConfirm?.()
    expect((await oldResponse).status()).toBe(401)
    await page.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    }))
    await expect(page).toHaveURL(/\/dashboard$/)
    await page.getByRole('navigation', { name: 'Navigasi utama' })
      .getByRole('link', { name: 'Data anak', exact: true }).click()
    await expect(page).toHaveURL(/\/data-anak$/)

    await page.route((url) => url.pathname === '/api/v1/children', (route) =>
      fulfillJson(route, 401, { error: { message: 'Silakan masuk kembali.' } }),
    )
    await page.reload()
    await expect(page).toHaveURL(/\/login\?expired=1$/)
  })

  test('login resumes the rotated session after the first session refresh fails', async ({ page }) => {
    const state = createMockState({ signedInSessionFailures: 1 })
    await setupPortalApi(page, state)
    await page.goto('/login?next=/data-anak%3Frw%3D12')
    await page.getByLabel('Username').fill('petugas-rw12')
    await page.getByLabel('Password', { exact: true }).fill('SandiUji12345!')

    const signIn = page.getByRole('button', { name: 'Masuk', exact: true })
    await signIn.click()
    await expect(page.getByRole('alert')).toHaveText('Layanan sesi sementara tidak tersedia.')
    await signIn.click()
    await expect(page).toHaveURL(/\/data-anak\?rw=12$/)
    expect(state.apiRequests.filter(({ path }) => path === '/auth/login')).toHaveLength(1)
  })

  test('leaving recovery aborts a stale session read before it can replace the new login cookie', async ({ page }) => {
    const state = createMockState({ confirmStatus: 401 })
    await setupPortalApi(page, state)
    const cookieName = 'portal-session-fixture'
    const rotatedToken = 'csrf-after-login'
    let holdAnonymousRead = false
    const resumeOldRead = Promise.withResolvers<void>()
    const oldReadFinished = Promise.withResolvers<void>()

    await page.route('**/api/v1/auth/session', async (route) => {
      if (holdAnonymousRead) {
        holdAnonymousRead = false
        await resumeOldRead.promise
        try {
          await route.fulfill({
            json: { data: { user: null, csrf_token: 'csrf-from-old-read' } },
            headers: { 'set-cookie': cookieName + '=anonymous; Path=/; HttpOnly' },
          })
        } catch (error) {
          if (!route.request().failure()) throw error
        } finally {
          oldReadFinished.resolve()
        }
        return
      }

      const cookies = await route.request().headerValue('cookie')
      return fulfillJson(route, 200, {
        data: cookies?.includes(cookieName + '=authenticated')
          ? { user: state.loginActor, csrf_token: rotatedToken }
          : { user: null, csrf_token: state.csrfToken },
      })
    })
    await page.route('**/api/v1/auth/login', (route) => route.fulfill({
      json: { data: state.loginActor },
      headers: { 'set-cookie': cookieName + '=authenticated; Path=/; HttpOnly' },
    }))

    await page.goto('/forgot-password')
    await page.getByLabel('Email akun').fill('petugas@contoh.test')
    await page.getByRole('button', { name: 'Minta kode reset' }).click()
    await page.getByLabel('Kode enam digit').fill('123456')
    await page.getByLabel('Password baru', { exact: true }).fill('SandiUji12345!')
    await page.getByLabel('Konfirmasi password', { exact: true }).fill('SandiUji12345!')
    const confirm = page.getByRole('button', { name: 'Ganti password' })
    await confirm.click()
    await expect(page.getByRole('alert')).toHaveText('Silakan masuk kembali.')

    holdAnonymousRead = true
    const staleRequest = page.waitForRequest((request) => request.url().endsWith('/auth/session'))
    await confirm.click()
    const stale = await staleRequest
    const aborted = page.waitForEvent('requestfailed', (request) => request === stale)

    await page.getByRole('link', { name: 'Kembali ke halaman masuk' }).click()
    await aborted
    await page.getByLabel('Username').fill('petugas-rw12')
    await page.getByLabel('Password', { exact: true }).fill('SandiUji12345!')
    await page.getByRole('button', { name: 'Masuk', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Ringkasan pendataan' })).toBeVisible()

    resumeOldRead.resolve()
    await oldReadFinished.promise
    const cookies = await page.context().cookies()
    expect(cookies.find((cookie) => cookie.name === cookieName)?.value).toBe('authenticated')
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Ringkasan pendataan' })).toBeVisible()
  })

  test('OTP resend, invalid code, and expired session recover before redirecting to login', async ({
    page,
  }) => {
    const state = createMockState()
    await setupPortalApi(page, state)

    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/forgot-password')
    const resetSection = page.locator('.reset-section')
    await resetSection.locator('input[type="email"]').fill('petugas@contoh.test')
    await resetSection.locator('button[type="submit"]').click()

    const otpInput = resetSection.locator('input[inputmode="numeric"]')
    await expect(otpInput).toBeVisible()
    await expect(otpInput).toBeFocused()
    expect(state.resetRequestCount).toBe(1)

    await otpInput.fill('111111')
    await resetSection.locator('.reset-actions button[type="button"]').click()
    expect(state.resetRequestCount).toBe(2)
    await expect(otpInput).toHaveValue('')
    await expect(otpInput).toBeFocused()

    const submit = resetSection.locator('button[type="submit"]')
    await submit.click()
    await expect(otpInput).toBeFocused()
    await expect(otpInput).toHaveAttribute('aria-describedby', 'reset-otp-error')
    await expect(page.locator('#reset-new-password-error')).toBeVisible()
    await expect(page.locator('#reset-confirm-password-error')).toBeVisible()
    expect(state.lastConfirmBody).toBeNull()
    await captureIfEnabled(page, 'reset-otp-required-390')

    await otpInput.fill('054321')
    const passwordInputs = resetSection.locator('input[autocomplete="new-password"]')
    await passwordInputs.nth(0).fill('SandiBaruUji123!')
    await passwordInputs.nth(1).fill('SandiBaruUji123!')
    state.confirmStatus = 422
    await submit.click()
    await expect(resetSection.getByRole('alert')).toContainText('Kode reset tidak valid')
    state.confirmStatus = 401
    await submit.click()
    await expect(resetSection.getByRole('alert')).toContainText('Silakan masuk kembali.')
    const sessionReads = state.apiRequests.filter(({ path }) => path === '/auth/session').length

    state.confirmStatus = 204
    await submit.click()

    await expect(page).toHaveURL(/\/login\?reset=1$/)
    await expect(page.locator('.auth-notice')).toBeVisible()
    await captureIfEnabled(page, 'login-reset-notice-390')
    expect(state.apiRequests.filter(({ path }) => path === '/auth/session')).toHaveLength(sessionReads + 1)
    expect(state.lastConfirmBody).toMatchObject({
      challenge_id: 'chg-mock-2',
      otp: '054321',
    })
  })

  test('protected deep-link restore enforces authorization, role, temporary password, and safe next guards', async ({
    page,
  }) => {
    const state = createMockState()
    await setupPortalApi(page, state)

    await page.goto('/data-anak?rw=12')
    await expect(page).toHaveURL(/\/login\?/)
    expect(new URL(page.url()).searchParams.get('next')).toBe('/data-anak?rw=12')
    await page.locator('#auth-username').fill('petugas-rw12')
    await page.locator('#auth-password').fill('SandiSintetis123!')
    await page.locator('button.auth-submit').click()
    await expect(page).toHaveURL(/\/data-anak\?rw=12$/)

    state.actor = null
    state.loginActor = {
      uid: 102,
      username: 'admin-biasa',
      email: 'admin@contoh.test',
      role: 'ADMIN',
      must_change_password: false,
    }
    await page.goto('/backup')
    await expect(page).toHaveURL(/\/login\?/)
    expect(new URL(page.url()).searchParams.get('next')).toBe('/backup')
    await page.locator('#auth-username').fill('admin-biasa')
    await page.locator('#auth-password').fill('SandiSintetis123!')
    await page.locator('button.auth-submit').click()
    await expect(page).toHaveURL(/\/dashboard$/)

    state.actor = null
    state.loginActor = {
      uid: 103,
      username: 'user-baru',
      email: 'user@contoh.test',
      role: 'USER',
      must_change_password: false,
    }
    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/login\?/)
    expect(new URL(page.url()).searchParams.get('next')).toBe('/dashboard')
    await page.locator('#auth-username').fill('user-baru')
    await page.locator('#auth-password').fill('SandiSintetis123!')
    await page.locator('button.auth-submit').click()
    await expect(page).toHaveURL(/\/account$/)

    state.actor = null
    state.loginActor = {
      uid: 104,
      username: 'operator-temp',
      email: 'temp@contoh.test',
      role: 'RW3',
      must_change_password: true,
    }
    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/login\?/)
    expect(new URL(page.url()).searchParams.get('next')).toBe('/dashboard')
    await page.locator('#auth-username').fill('operator-temp')
    await page.locator('#auth-password').fill('SandiSementara123!')
    await page.locator('button.auth-submit').click()
    await expect(page).toHaveURL(/\/change-password$/)

    state.actor = null
    state.loginActor = {
      uid: 105,
      username: 'admin-next',
      email: 'admin2@contoh.test',
      role: 'ADMIN',
      must_change_password: false,
    }
    await page.goto('/login?next=//evil.example')
    await page.locator('#auth-username').fill('admin-next')
    await page.locator('#auth-password').fill('SandiSintetis123!')
    await page.locator('button.auth-submit').click()
    await expect(page).toHaveURL(/\/dashboard$/)
  })

  test('landing, authenticated startup with a filtered URL, and logout keep the right destination', async ({ page }) => {
    const state = createMockState()
    await setupPortalApi(page, state)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await page.getByRole('link', { name: 'Masuk ke portal' }).press('Enter')
    await expect(page).toHaveURL(/\/login$/)
    await page.getByLabel('Username', { exact: true }).fill('petugas-rw12')
    await page.getByLabel('Password', { exact: true }).fill('SandiSintetis123!')
    await page.getByRole('button', { name: 'Masuk', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Ringkasan pendataan' })).toBeVisible()

    await page.goto('/data-anak?rw=12#workspace')
    await expect(page).toHaveURL(/\/data-anak\?rw=12#workspace$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Data anak' })).toBeVisible()
    await page.getByRole('button', { name: 'Keluar', exact: true }).click()
    await expect(page).toHaveURL(/\/$/)
    await expect(page.locator('#portal-title')).toBeVisible()
    expect(state.apiRequests.filter(({ path }) => path === '/auth/logout')).toHaveLength(1)
  })

  test('required validation blocks empty submit and 401 keeps error visible in short viewport', async ({
    page,
  }) => {
    const state = createMockState({ loginStatus: 401 })
    await setupPortalApi(page, state)

    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/login')
    await page.locator('button.auth-submit').click()

    await expect(page.locator('#username-error')).toBeVisible()
    await expect(page.locator('#password-error')).toBeVisible()
    await expect(page.locator('#auth-username')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.locator('#auth-password')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.locator('#auth-username')).toBeFocused()
    expect(state.apiRequests.filter((r) => r.path === '/auth/login')).toHaveLength(0)
    await captureIfEnabled(page, 'login-required-390')

    await page.locator('#auth-username').fill('petugas-uji')
    await expect(page.locator('#username-error')).toBeHidden()
    await page.locator('#auth-password').fill('salah-password')
    await expect(page.locator('#password-error')).toBeHidden()

    await page.setViewportSize({ width: 390, height: 520 })
    await page.locator('button.auth-submit').click()
    const alert = page.locator('#login-feedback')
    await expect(alert).toBeVisible()
    const box = await alert.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.y).toBeGreaterThanOrEqual(0)
    expect(box!.y + box!.height).toBeLessThanOrEqual(520)
    await expect(page.locator('#auth-username')).toHaveAttribute('aria-describedby', 'login-feedback')
    await expect(page.locator('#auth-password')).toHaveAttribute('aria-invalid', 'true')
    await expect(alert).toHaveCSS('opacity', '1')

    await captureIfEnabled(page, 'login-auth-error-390-short', false)
    await page.setViewportSize({ width: 1440, height: 900 })
    await captureIfEnabled(page, 'login-auth-error-1440')

    await page.goto('/forgot-password')
    const email = page.getByLabel('Email akun')
    await page.getByRole('button', { name: 'Minta kode reset' }).click()
    await expect(email).toBeFocused()
    await expect(email).toHaveAttribute('aria-invalid', 'true')
    await expect(page.locator('#reset-email-error')).toBeVisible()
    expect(state.resetRequestCount).toBe(0)
  })

  test('responsive layout at 320/390/768/1024/1440 and 200% text reflow', async ({
    page,
  }) => {
    const state = createMockState()
    await setupPortalApi(page, state)

    for (const viewport of VIEWPORTS) {
      const { width } = viewport
      await page.setViewportSize(viewport)

      await page.goto('/')
      await expect(page.locator('#portal-title')).toBeVisible()
      const landingOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      )
      expect(landingOverflow).toBe(false)
      const landingCta = page.locator('a.public-primary')
      expect(await landingCta.evaluate((button: HTMLElement) => button.offsetHeight)).toBeGreaterThanOrEqual(44)
      await captureIfEnabled(page, `landing-${width}`)

      await page.goto('/login')
      await expect(page.locator('#login-title')).toBeVisible()
      await expect(page.locator('#auth-username')).toHaveValue('')
      await expect(page.getByRole('alert')).toHaveCount(0)
      const loginOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      )
      expect(loginOverflow).toBe(false)
      const loginSubmit = page.locator('button.auth-submit')
      expect(await loginSubmit.evaluate((button: HTMLElement) => button.offsetHeight)).toBeGreaterThanOrEqual(44)
      await captureIfEnabled(page, `login-${width}`)
    }

    for (const viewport of VIEWPORTS) {
      const { width } = viewport
      await page.setViewportSize(viewport)
      await page.goto('/forgot-password')
      await expect(page.locator('.reset-section input[type="email"]')).toBeVisible()
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
      ).toBe(false)
      await captureIfEnabled(page, `reset-request-${width}`)

      await page.locator('.reset-section input[type="email"]').fill('petugas@contoh.test')
      await page.locator('.reset-section button[type="submit"]').click()
      await expect(page.locator('.reset-section input[inputmode="numeric"]')).toBeVisible()
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
      ).toBe(false)
      const resetSubmit = page.locator('.reset-section button[type="submit"]')
      expect(await resetSubmit.evaluate((button: HTMLElement) => button.offsetHeight)).toBeGreaterThanOrEqual(44)
      await captureIfEnabled(page, `reset-otp-${width}`)
    }

    await page.setViewportSize({ width: 640, height: 480 })
    for (const path of ['/', '/login', '/forgot-password']) {
      await page.goto(path)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      )
      expect(overflow).toBe(false)
    }

    await page.setViewportSize(VIEWPORTS[0])
    for (const path of ['/', '/login', '/forgot-password']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
      await page.waitForFunction(() => getComputedStyle(document.documentElement).fontSize === '32px')
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
      expect(overflow).toBe(false)
    }
  })

  test('landing Masuk underline draws and clears from the left, with keyboard and reduced motion feedback', async ({ page }) => {
    await setupPortalApi(page, createMockState())
    await page.goto('/home')
    const link = page.getByRole('navigation', { name: 'Navigasi portal' }).getByRole('link', { name: 'Masuk', exact: true })
    const label = link.getByText('Masuk', { exact: true })

    const clip = () => label.evaluate(el => getComputedStyle(el, '::after').clipPath)
    await expect.poll(clip).toBe('inset(0px 0px 0px 100%)')
    const restingBox = await link.boundingBox()
    await link.hover()
    await expect(link).toHaveCSS('text-decoration-line', 'none')
    await expect.poll(clip).toBe('inset(0px)')
    await page.mouse.move(0, 0)
    await expect.poll(clip).toBe('inset(0px 0px 0px 100%)')
    expect(await link.boundingBox()).toEqual(restingBox)

    // Hold a partial reveal to check continuity at the instant the pointer leaves.
    const slow = await page.addStyleTag({ content: '.landing-masuk-label::after { transition-duration: 10s, 10s; }' })
    await link.hover()
    const entry = await label.evaluate(el => {
      const motion = el.getAnimations({ subtree: true }).find(a => (a as CSSTransition).transitionProperty === 'clip-path')!
      motion.pause()
      motion.currentTime = 1500
      return { start: (motion.effect as KeyframeEffect).getKeyframes()[0].clipPath, partial: getComputedStyle(el, '::after').clipPath }
    })
    expect(entry.start).toBe('inset(0px 100% 0px 0px)')
    expect(entry.partial).not.toEqual(entry.start)
    expect(entry.partial).not.toBe('inset(0px)')
    await page.mouse.move(0, 0)
    const exit = await label.evaluate(el => {
      const motion = el.getAnimations({ subtree: true }).find(a => (a as CSSTransition).transitionProperty === 'clip-path')!
      return (motion.effect as KeyframeEffect).getKeyframes().map(frame => frame.clipPath)
    })
    expect(exit).toEqual([entry.partial, 'inset(0px 0px 0px 100%)'])
    await slow.evaluate(el => el.remove())

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.getByRole('link', { name: 'PAAREDI, beranda' }).focus()
    await page.keyboard.press('Tab')
    await expect(link).toBeFocused()
    expect(await clip()).toBe('inset(0px)')
    expect(await label.evaluate(element => getComputedStyle(element, '::after').transitionProperty)).toBe('none')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/login$/)
  })

  test('landing Masuk gives touch feedback on contact and clears a cancelled tap', async ({ page }) => {
    await setupPortalApi(page, createMockState())
    await page.setViewportSize({ width: 390, height: 844 })
    const touch = await page.context().newCDPSession(page)
    await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true })
    await page.goto('/')
    const link = page.getByRole('link', { name: 'Masuk', exact: true })
    const box = (await link.boundingBox())!
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    const state = () => link.getByText('Masuk').evaluate(el => {
      const line = getComputedStyle(el, '::after')
      return [line.display, line.clipPath]
    })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
    await expect.poll(state).toEqual(['block', 'inset(0px)'])
    await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
    await expect.poll(state).toEqual(['none', 'inset(0px 0px 0px 100%)'])
    await expect(page).toHaveURL(/\/$/)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(page).toHaveURL(/\/login$/)
  })

  test('landing illustration follows page scroll and stays still with reduced motion', async ({ page }) => {
    await setupPortalApi(page, createMockState())
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    const art = page.locator('.landing-parallax-art')
    const offsetY = () => art.evaluate(element => {
      const transform = getComputedStyle(element).transform
      return transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42
    })
    await expect(art).toBeAttached()
    if (await page.evaluate(() => CSS.supports('animation-timeline', 'view()'))) {
      await expect(art).toHaveCSS('animation-timeline', 'view()')
      const start = await offsetY()
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await expect.poll(async () => Math.abs(await offsetY() - start)).toBeGreaterThan(1)
    }
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(art).toHaveCSS('transform', 'none')
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(art).toHaveCSS('transform', 'none')
  })

  test('primary CTA motion applies hover 0.97 and press 0.95 without navigating, and respects reduced motion', async ({
    page,
  }) => {
    const state = createMockState()
    await setupPortalApi(page, state)
    await page.setViewportSize({ width: 1280, height: 800 })

    for (const route of ['/', '/login', '/forgot-password']) {
      await page.goto(route)
      const cta = page.locator('.public-primary')
      await expect(cta).toBeEnabled()
      await cta.hover()
      await expect.poll(() => readScaleX(cta)).toBeCloseTo(0.97, 3)

      await page.mouse.down()
      await expect.poll(() => readScaleX(cta)).toBeCloseTo(0.95, 3)

      await page.mouse.move(0, 0)
      await page.mouse.up()
      expect(new URL(page.url()).pathname).toBe(route)
    }

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    const reducedReveal = await page
      .locator('#portal-title')
      .evaluate((el) => getComputedStyle(el).animationName)
    expect(reducedReveal).toBe('none')

    const landingCta = page.locator('a.public-primary')
    await landingCta.hover()
    expect(await readScaleX(landingCta)).toBeNull()

    await page.mouse.down()
    expect(await readScaleX(landingCta)).toBeNull()

    await page.mouse.move(0, 0)
    await page.mouse.up()
  })
})
