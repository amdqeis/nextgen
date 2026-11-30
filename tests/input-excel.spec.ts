import { mkdirSync, readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { crc32, deflateRawSync } from 'node:zlib'
import { expect, test, type APIRequestContext, type Download, type Page } from '@playwright/test'

const TEMPLATE_HEADERS = [
  'No',
  'Nama Orang Tua',
  'Nama Anak',
  'NIK',
  'Jenis Kelamin',
  'Tanggal Lahir',
  'Alamat',
  'RT',
  'RW',
]

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function colLetters(colIndex: number): string {
  let n = colIndex + 1
  let out = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    out = String.fromCharCode(65 + rem) + out
    n = Math.floor((n - 1) / 26)
  }
  return out
}

function buildZip(entries: Array<{ name: string; content: string }>): Buffer {
  const localParts: Buffer[] = []
  const centralParts: Buffer[] = []
  let offset = 0

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8')
    const rawBuf = Buffer.from(entry.content, 'utf8')
    const compressed = deflateRawSync(rawBuf)
    const crc = crc32(rawBuf) >>> 0

    const localHeader = Buffer.alloc(30)
    localHeader.writeUInt32LE(0x04034b50, 0)
    localHeader.writeUInt16LE(20, 4)
    localHeader.writeUInt16LE(0, 6)
    localHeader.writeUInt16LE(8, 8) // deflate
    localHeader.writeUInt16LE(0, 10)
    localHeader.writeUInt16LE(0, 12)
    localHeader.writeUInt32LE(crc, 14)
    localHeader.writeUInt32LE(compressed.length, 18)
    localHeader.writeUInt32LE(rawBuf.length, 22)
    localHeader.writeUInt16LE(nameBuf.length, 26)
    localHeader.writeUInt16LE(0, 28)
    localParts.push(localHeader, nameBuf, compressed)

    const centralHeader = Buffer.alloc(46)
    centralHeader.writeUInt32LE(0x02014b50, 0)
    centralHeader.writeUInt16LE(20, 4)
    centralHeader.writeUInt16LE(20, 6)
    centralHeader.writeUInt16LE(0, 8)
    centralHeader.writeUInt16LE(8, 10) // deflate
    centralHeader.writeUInt16LE(0, 12)
    centralHeader.writeUInt16LE(0, 14)
    centralHeader.writeUInt32LE(crc, 16)
    centralHeader.writeUInt32LE(compressed.length, 20)
    centralHeader.writeUInt32LE(rawBuf.length, 24)
    centralHeader.writeUInt16LE(nameBuf.length, 28)
    centralHeader.writeUInt16LE(0, 30)
    centralHeader.writeUInt16LE(0, 32)
    centralHeader.writeUInt16LE(0, 34)
    centralHeader.writeUInt16LE(0, 36)
    centralHeader.writeUInt32LE(0, 38)
    centralHeader.writeUInt32LE(offset, 42)
    centralParts.push(centralHeader, nameBuf)

    offset += localHeader.length + nameBuf.length + compressed.length
  }

  const centralDir = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralDir.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  return Buffer.concat([...localParts, centralDir, eocd])
}

function buildXlsx(
  rows: Array<Array<string | number | null | undefined>>,
  options?: { formulaCell?: { row: number; col: number; formula: string } },
): Buffer {
  const sheetRows = rows
    .map((cells, rIdx) => {
      const rowNum = rIdx + 1
      const cellXml = cells
        .map((val, cIdx) => {
          const ref = `${colLetters(cIdx)}${rowNum}`
          if (
            options?.formulaCell &&
            options.formulaCell.row === rowNum &&
            options.formulaCell.col === cIdx
          ) {
            return `<c r="${ref}"><f>${escapeXml(options.formulaCell.formula)}</f><v>2</v></c>`
          }
          if (val === null || val === undefined || val === '') return ''
          if (typeof val === 'number') {
            return `<c r="${ref}"><v>${val}</v></c>`
          }
          return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(val)}</t></is></c>`
        })
        .filter(Boolean)
        .join('')
      return `<row r="${rowNum}">${cellXml}</row>`
    })
    .join('')

  return buildZip([
    {
      name: '[Content_Types].xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '</Types>',
    },
    {
      name: '_rels/.rels',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
    },
    {
      name: 'xl/workbook.xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets>' +
        '</workbook>',
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '</Relationships>',
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        `<sheetData>${sheetRows}</sheetData>` +
        '</worksheet>',
    },
  ])
}

const origin = process.env.PAAREDI_TEST_ORIGIN ?? 'http://127.0.0.1:5173'
const demoPassword = process.env.PAAREDI_DEMO_PASSWORD ?? 'DemoPaaredi2026!'

const csrfHeaders = (csrf: string) => ({
  Origin: origin,
  'X-CSRF-Token': csrf,
})

async function getSession(client: APIRequestContext) {
  const response = await client.get('/api/v1/auth/session')
  expect(response.status()).toBe(200)
  return (await response.json()).data as {
    user: { uid: number; username: string; role: string; rw_scope: number | null } | null
    csrf_token: string
  }
}

async function loginApi(client: APIRequestContext, username: string, password = demoPassword) {
  const initial = await getSession(client)
  const response = await client.post('/api/v1/auth/login', {
    headers: csrfHeaders(initial.csrf_token),
    data: { username, password },
  })
  expect(response.status()).toBe(200)
  return getSession(client)
}

async function loginBrowser(page: Page, username: string, password = demoPassword) {
  await page.goto('/login')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Masuk', exact: true }).click()
  await expect(page).not.toHaveURL(/\/login/)
}

async function readValidXlsxDownload(download: Download): Promise<Buffer> {
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/i)
  const path = await download.path()
  expect(path).toBeTruthy()
  const buffer = readFileSync(path!)
  expect(buffer.length).toBeGreaterThan(100)
  // XLSX files are ZIP archives starting with "PK\x03\x04"
  expect(buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe(true)
  return buffer
}

async function cleanupChildrenBySearch(client: APIRequestContext, csrf: string, search: string) {
  const listResponse = await client.get(
    `/api/v1/children?search=${encodeURIComponent(search)}&page=1&page_size=100`,
  )
  if (!listResponse.ok()) return
  const payload = (await listResponse.json()) as {
    data: Array<{ id: number; version: number; name: string }>
  }
  for (const child of payload.data) {
    if (!child.name.includes(search)) continue
    await client.delete(`/api/v1/children/${child.id}`, {
      headers: csrfHeaders(csrf),
      data: { version: child.version },
    })
  }
}

test.describe('Child manual input, Excel import/export, and Backup flows', () => {
  test('1. Child manual input: /data-anak/baru create, validation errors, edit, search/verify, delete cleanup', async ({
    browser,
    page,
  }) => {
    const suffix = randomBytes(4).toString('hex')
    const childName = `E2E Anak Manual ${suffix}`
    const updatedName = `E2E Anak Edited ${suffix}`
    const nik = `320101${Date.now().toString().slice(-10)}`

    const apiContext = await browser.newContext()
    const adminSession = await loginApi(apiContext.request, 'demo_admin')

    try {
      await loginBrowser(page, 'demo_rw1')

      // Navigate to /data-anak/baru -> redirects to /data-anak?editor=add
      await page.goto('/data-anak/baru')
      await expect(page).toHaveURL(/\/data-anak\?editor=add/)
      const panel = page.getByLabel('Panel data anak')
      await expect(panel.getByRole('heading', { name: 'Tambah anak' })).toBeVisible()

      // Verify RW is locked to RW 1 for demo_rw1
      const rwSelect = panel.getByLabel('RW', { exact: true })
      await expect(rwSelect).toBeDisabled()
      await expect(rwSelect).toHaveValue('1')

      // Trigger server-side validation error: whitespace-only name & future date_of_birth
      await panel.getByLabel('Nama anak').fill('   ')
      await panel.getByLabel('Nama orang tua').fill('Ibu E2E')
      await panel.getByLabel('NIK').fill(nik)
      await panel.getByLabel('Jenis kelamin').selectOption('L')
      await panel.getByLabel('Tanggal lahir').fill('2099-01-01')
      await panel.getByRole('button', { name: 'Simpan data' }).click()

      await expect(panel.getByRole('alert')).toBeVisible()
      await expect(panel.locator('#err-name')).toBeVisible()
      await expect(panel.locator('#err-dob')).toBeVisible()

      // Fix fields and submit valid child record
      await panel.getByLabel('Nama anak').fill(childName)
      await panel.getByLabel('Tanggal lahir').fill('2022-05-14')
      await panel.getByLabel('Alamat').fill('Jl. Melati No. 10')
      await panel.getByLabel('RT', { exact: true }).fill('3')
      await panel.getByLabel('Akta kelahiran').selectOption('YES')
      await panel.getByRole('button', { name: 'Simpan data' }).click()

      // Should land on detail view with notice
      await expect(page.getByText('Data anak disimpan.')).toBeVisible()
      await expect(page).toHaveURL(/\/data-anak\?(?:.*&)?detail=\d+/)
      const detailUrl = new URL(page.url())
      const childId = detailUrl.searchParams.get('detail')
      expect(childId).toBeTruthy()

      // Edit via /data-anak/:id/edit -> redirects to /data-anak?edit=:id
      await page.goto(`/data-anak/${childId}/edit`)
      await expect(page).toHaveURL(new RegExp(`/data-anak\\?(?:.*&)?edit=${childId}`))
      await expect(panel.getByRole('heading', { name: 'Edit data anak' })).toBeVisible()

      await panel.getByLabel('Nama anak').fill(updatedName)
      await panel.getByLabel('Alamat').fill('Jl. Kenanga No. 22')
      await panel.getByRole('button', { name: 'Simpan data' }).click()

      await expect(page.getByText('Data anak disimpan.')).toBeVisible()
      await expect(panel.getByRole('heading', { name: updatedName })).toBeVisible()

      // Search and verify in /data-anak
      await page.goto('/data-anak')
      await page.getByLabel('Cari data anak').fill(updatedName)
      await page.getByRole('button', { name: 'Cari', exact: true }).click()

      const row = page.locator('tbody tr', { hasText: updatedName })
      await expect(row).toHaveCount(1)
      await expect(row).toContainText('Ibu E2E')
      await expect(row).toContainText('2022-05-14')

      // Open detail and delete cleanup via UI
      await row.getByRole('link', { name: updatedName, exact: true }).click()
      await expect(panel.getByRole('heading', { name: updatedName })).toBeVisible()
      await panel.getByRole('button', { name: 'Hapus data' }).click()

      const deleteDialog = page.getByRole('dialog', { name: 'Hapus data anak?' })
      await expect(deleteDialog).toBeVisible()
      await deleteDialog.getByRole('button', { name: 'Hapus catatan' }).click()

      await expect(page.getByText('Data anak dihapus.')).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Tidak ada hasil' })).toBeVisible()
    } finally {
      await cleanupChildrenBySearch(apiContext.request, adminSession.csrf_token, suffix)
      await apiContext.close()
    }
  })

  test('2. Excel template download, import preview and confirm (valid, invalid file, duplicate NIK ack)', async ({
    browser,
    page,
  }) => {
    const suffix = randomBytes(4).toString('hex')
    const childName = `E2E Excel Import ${suffix}`
    const nik = `320102${Date.now().toString().slice(-10)}`

    const apiContext = await browser.newContext()
    const adminSession = await loginApi(apiContext.request, 'demo_admin')

    try {
      // Seed one child via API, export its valid .xlsx, then delete it so NIK is fresh for non-duplicate import
      const createRes = await apiContext.request.post('/api/v1/children', {
        headers: csrfHeaders(adminSession.csrf_token),
        data: {
          name: childName,
          parent_name: 'Orang Tua Excel',
          nik,
          gender: 'P',
          date_of_birth: '2021-08-17',
          address: 'Jl. Anggrek',
          rt: 4,
          rw: 2,
          akte: 'YES',
          kia: 'NO',
          ktp: 'NO',
        },
      })
      expect(createRes.status()).toBe(201)
      const created = (await createRes.json()).data as { id: number; version: number }

      const exportRes = await apiContext.request.get(
        `/api/v1/excel/children/export?search=${encodeURIComponent(childName)}`,
      )
      expect(exportRes.ok()).toBe(true)
      const validWorkbookBuffer = await exportRes.body()
      expect(validWorkbookBuffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe(
        true,
      )

      const delRes = await apiContext.request.delete(`/api/v1/children/${created.id}`, {
        headers: csrfHeaders(adminSession.csrf_token),
        data: { version: created.version },
      })
      expect(delRes.status()).toBe(204)

      await loginBrowser(page, 'demo_admin')
      await page.goto('/data-anak')

      // Template download
      const templateDownloadPromise = page.waitForEvent('download')
      await page.getByRole('link', { name: 'Template Excel' }).click()
      await readValidXlsxDownload(await templateDownloadPromise)

      // Open Impor Excel dialog
      await page.getByRole('button', { name: 'Impor Excel' }).click()
      const dialog = page.getByRole('dialog', { name: 'Impor data anak' })
      await expect(dialog).toBeVisible()

      const fileInput = dialog.getByLabel('Workbook Excel')
      const inspectBtn = dialog.getByRole('button', { name: 'Periksa workbook' })

      // 2a. Invalid extension error (client-side)
      await fileInput.setInputFiles({
        name: 'not-excel.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('plain text'),
      })
      await inspectBtn.click()
      await expect(dialog.getByRole('alert')).toContainText('.xlsx')

      // 2b. Corrupt .xlsx error (server-side 422)
      await fileInput.setInputFiles({
        name: 'corrupt.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: Buffer.from('not a real xlsx archive'),
      })
      await inspectBtn.click()
      await expect(dialog.getByRole('alert')).toBeVisible()

      // 2c. Valid workbook import (fresh NIK, no duplicate warning)
      await fileInput.setInputFiles({
        name: 'valid-import.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: validWorkbookBuffer,
      })
      await inspectBtn.click()
      await expect(dialog.getByText('1 catatan valid · 0 kesalahan · 0 peringatan')).toBeVisible()
      const commitBtn = dialog.getByRole('button', { name: 'Tambahkan data' })
      await expect(commitBtn).toBeEnabled()
      await commitBtn.click()
      await expect(dialog.getByRole('status')).toContainText('1 catatan berhasil ditambahkan.')

      // 2d. Duplicate NIK acknowledgment on second import of the same workbook
      await fileInput.setInputFiles({
        name: 'duplicate-import.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: validWorkbookBuffer,
      })
      await inspectBtn.click()
      await expect(dialog.getByText(/1 catatan valid · 0 kesalahan · 1 peringatan/)).toBeVisible()
      const dupCheckbox = dialog.getByLabel('Saya setuju menambahkan baris dengan NIK duplikat.')
      await expect(dupCheckbox).toBeVisible()
      await expect(commitBtn).toBeDisabled()
      await dupCheckbox.check()
      await expect(commitBtn).toBeEnabled()
      await commitBtn.click()
      await expect(dialog.getByRole('status')).toContainText('1 catatan berhasil ditambahkan.')

      await dialog.getByRole('button', { name: 'Tutup' }).click()
      await expect(dialog).toBeHidden()

      // Verify imported records appear in search
      await page.getByLabel('Cari data anak').fill(childName)
      await page.getByRole('button', { name: 'Cari', exact: true }).click()
      await expect(page.locator('tbody tr', { hasText: childName })).toHaveCount(2)
    } finally {
      await cleanupChildrenBySearch(apiContext.request, adminSession.csrf_token, suffix)
      await apiContext.close()
    }
  })

  test('3. Excel export from /data-anak and recap Excel exports from /kelompok-usia and /data-kb', async ({
    page,
  }) => {
    await loginBrowser(page, 'demo_admin')

    // Export from /data-anak
    await page.goto('/data-anak')
    await expect(page.locator('tbody tr').first()).toBeVisible()
    const exportDownloadPromise = page.waitForEvent('download')
    await page.getByRole('link', { name: 'Ekspor hasil' }).click()
    await readValidXlsxDownload(await exportDownloadPromise)

    // Recap Excel export from /kelompok-usia (redirects to /rekap#kelompok-usia)
    await page.goto('/kelompok-usia')
    await expect(page).toHaveURL(/\/rekap#kelompok-usia/)
    const ageSection = page.locator('#kelompok-usia')
    const ageExportLink = ageSection.getByRole('link', { name: 'Unduh Excel' })
    await expect(ageExportLink).toBeVisible()
    const ageDownloadPromise = page.waitForEvent('download')
    await ageExportLink.click()
    await readValidXlsxDownload(await ageDownloadPromise)

    // Recap Excel export from /data-kb (redirects to /rekap#data-kb)
    await page.goto('/data-kb')
    await expect(page).toHaveURL(/\/rekap#data-kb/)
    const kbSection = page.locator('#data-kb')
    const kbExportLink = kbSection.getByRole('link', { name: 'Unduh Excel' })
    await expect(kbExportLink).toBeVisible()
    const kbDownloadPromise = page.waitForEvent('download')
    await kbExportLink.click()
    await readValidXlsxDownload(await kbDownloadPromise)
  })

  test('4. Backup Excel download and non-destructive restore preview check on /backup', async ({
    page,
  }) => {
    await loginBrowser(page, 'demo_superadmin')
    await page.goto('/backup')
    await expect(page.getByRole('heading', { name: 'Backup dan pemulihan' })).toBeVisible()

    // Download children backup Excel
    const backupDownloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Unduh backup' }).click()
    const backupBuffer = await readValidXlsxDownload(await backupDownloadPromise)
    await expect(page.getByText('Backup selesai dibuat.')).toBeVisible()

    // Upload the downloaded backup to restore preview (without committing!)
    const restorePanel = page.locator('section', {
      has: page.getByRole('heading', { name: 'Pulihkan dataset' }),
    })
    await restorePanel.getByLabel('Workbook Excel').setInputFiles({
      name: 'backup-children-preview.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: backupBuffer,
    })
    await restorePanel.getByRole('button', { name: 'Periksa workbook' }).click()

    await expect(restorePanel.getByText(/\d+ catatan valid · 0 kesalahan/)).toBeVisible()
    await expect(restorePanel.getByText(/Data saat ini \(\d+ catatan\) akan diganti\./)).toBeVisible()
    await expect(restorePanel.getByLabel(/Konfirmasi dengan mengetik GANTI DATA ANAK/)).toBeVisible()
    await expect(restorePanel.getByLabel('Password saat ini')).toBeVisible()

    // Verify commit button remains disabled unless exact confirmation text is typed, and do NOT commit
    await expect(restorePanel.getByRole('button', { name: 'Ganti dataset' })).toBeDisabled()
  })

  test('5. Excel import actionable guidance: empty/header-only, wrong headers, invalid fields, formula, RW scope mismatch, in-file & DB duplicate NIK, valid import + cleanup to 162', async ({
    browser,
    page,
  }) => {
    const captureDir = '/tmp/orca-excel-import/captures'
    mkdirSync(captureDir, { recursive: true })

    const suffix = randomBytes(4).toString('hex')
    const baseNik = `320105${Date.now().toString().slice(-10)}`
    const dupNik = `320106${Date.now().toString().slice(-10)}`
    const childA = `E2E Guidance A ${suffix}`
    const childB = `E2E Guidance B ${suffix}`

    const apiContext = await browser.newContext()
    const adminSession = await loginApi(apiContext.request, 'demo_admin')

    try {
      await loginBrowser(page, 'demo_admin')
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/data-anak')

      await page.getByRole('button', { name: 'Impor Excel' }).click()
      const dialog = page.getByRole('dialog', { name: 'Impor data anak' })
      await expect(dialog).toBeVisible()

      const fileInput = dialog.getByLabel('Workbook Excel')
      const inspectBtn = dialog.getByRole('button', { name: 'Periksa workbook' })

      // 5a. Empty 0-byte .xlsx file (client-side guidance)
      await fileInput.setInputFiles({
        name: 'empty-zero.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: Buffer.alloc(0),
      })
      await inspectBtn.click()
      await expect(dialog.getByRole('alert')).toContainText('File workbook kosong (0 byte)')
      await expect(dialog.getByRole('alert')).toContainText('buat ulang file .xlsx yang berisi data')

      // 5b. Formula workbook (server-side 422 guidance)
      const formulaBuf = buildXlsx(
        [
          TEMPLATE_HEADERS,
          [1, 'Ibu Formula', 'Anak Formula', baseNik, 'L', '2021-01-01', 'Jl. A', 1, 1],
        ],
        { formulaCell: { row: 2, col: 2, formula: '1+1' } },
      )
      await fileInput.setInputFiles({
        name: 'formula.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: formulaBuf,
      })
      await inspectBtn.click()
      await expect(dialog.getByRole('alert')).toContainText('formula')
      await expect(dialog.getByRole('alert')).toContainText('salin lalu tempel sebagai nilai (Paste Values)')

      // 5c. Missing/wrong headers
      const wrongHeaderBuf = buildXlsx([
        ['No', 'Nama Wali', 'Nama Anak', 'NIK', 'Gender', 'Tgl Lahir', 'Alamat', 'RT', 'RW'],
        [1, 'Ibu Header', 'Anak Header', baseNik, 'L', '2021-01-01', 'Jl. A', 1, 1],
      ])
      await fileInput.setInputFiles({
        name: 'wrong-header.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: wrongHeaderBuf,
      })
      await inspectBtn.click()
      await expect(dialog.getByRole('alert')).toContainText('Header workbook tidak sesuai')
      await expect(dialog.getByRole('alert')).toContainText('Langkah berikutnya')

      // 5d. Header-only workbook (0 data rows) -> capture desktop & mobile empty-data guidance
      const headerOnlyBuf = buildXlsx([TEMPLATE_HEADERS])
      await fileInput.setInputFiles({
        name: 'header-only.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: headerOnlyBuf,
      })
      await inspectBtn.click()
      await expect(dialog.getByText('Workbook belum berisi data anak')).toBeVisible()
      await expect(dialog.getByText('0 catatan valid · 1 kesalahan · 0 peringatan')).toBeVisible()
      await expect(dialog.getByRole('button', { name: 'Tambahkan data' })).toBeHidden()
      await dialog.screenshot({ path: `${captureDir}/empty-data-desktop.png` })

      await page.setViewportSize({ width: 390, height: 844 })
      await dialog.screenshot({ path: `${captureDir}/empty-data-mobile.png` })
      await page.setViewportSize({ width: 1440, height: 900 })

      // 5e. Validation errors (empty required cells, invalid gender, future date, invalid date, non-int RT/RW)
      const invalidRowsBuf = buildXlsx([
        TEMPLATE_HEADERS,
        [1, '', '', baseNik, 'X', '2099-01-01', 'Jl. Melati', -1, 1],
        [2, 'Ibu Tanggal', 'Anak Tanggal', baseNik, 'P', '2020-02-30', 'Jl. Mawar', 1, 1],
        [3, 'Ibu RT', 'Anak RT', baseNik, 'L', '2021-03-04', 'Jl. Kenanga', 'abc', 1],
      ])
      await fileInput.setInputFiles({
        name: 'invalid-rows.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: invalidRowsBuf,
      })
      await inspectBtn.click()
      await expect(
        dialog.getByText('Impor ditahan — perbaiki kesalahan terlebih dahulu'),
      ).toBeVisible()
      await expect(dialog.getByText(/Baris 2 · Kolom Nama Anak/)).toBeVisible()
      await expect(dialog.getByText(/Baris 2 · Kolom Jenis Kelamin/)).toBeVisible()
      await expect(dialog.getByText(/Baris 3 · Kolom Tanggal Lahir/)).toBeVisible()
      await expect(dialog.getByText(/Baris 4 · Kolom RT \/ RW/)).toBeVisible()
      await expect(dialog.getByRole('button', { name: 'Tambahkan data' })).toBeHidden()
      await dialog.screenshot({ path: `${captureDir}/validation-error-desktop.png` })

      await page.setViewportSize({ width: 390, height: 844 })
      await dialog.screenshot({ path: `${captureDir}/validation-error-mobile.png` })
      await page.setViewportSize({ width: 1440, height: 900 })

      // 5f. In-file duplicate NIK (2 rows sharing dupNik) -> unacknowledged blocked, acknowledged succeeds
      const inFileDupBuf = buildXlsx([
        TEMPLATE_HEADERS,
        [1, 'Ibu Dup 1', childA, dupNik, 'L', '2021-05-10', 'Jl. Anggrek 1', 1, 1],
        [2, 'Ibu Dup 2', childB, dupNik, 'P', '2022-06-15', 'Jl. Anggrek 2', 2, 1],
      ])
      await fileInput.setInputFiles({
        name: 'infile-dup.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: inFileDupBuf,
      })
      await inspectBtn.click()
      await expect(dialog.getByText('2 catatan valid · 0 kesalahan · 1 peringatan')).toBeVisible()
      await expect(dialog.getByText('Tindakan untuk NIK duplikat')).toBeVisible()
      await expect(dialog.getByText(/NIK duplikat dengan baris lain di workbook ini/)).toBeVisible()
      const commitBtn = dialog.getByRole('button', { name: 'Tambahkan data' })
      await expect(commitBtn).toBeDisabled()
      await dialog.screenshot({ path: `${captureDir}/duplicate-nik-desktop.png` })

      await page.setViewportSize({ width: 390, height: 844 })
      await dialog.screenshot({ path: `${captureDir}/duplicate-nik-mobile.png` })
      await page.setViewportSize({ width: 1440, height: 900 })

      await dialog.getByLabel('Saya setuju menambahkan baris dengan NIK duplikat.').check()
      await expect(commitBtn).toBeEnabled()
      await commitBtn.click()
      await expect(dialog.getByRole('status')).toContainText('2 catatan berhasil ditambahkan.')

      // Verify search shows imported records
      await dialog.getByRole('button', { name: 'Tutup' }).click()
      await expect(dialog).toBeHidden()
      await page.getByLabel('Cari data anak').fill(suffix)
      await page.getByRole('button', { name: 'Cari', exact: true }).click()
      await expect(page.locator('tbody tr', { hasText: suffix })).toHaveCount(2)

      // 5g. RW scope mismatch as demo_rw1
      await page.getByRole('button', { name: 'Keluar' }).click()
      await expect(page).not.toHaveURL(/\/data-anak/)
      await loginBrowser(page, 'demo_rw1')
      await page.goto('/data-anak')
      await page.getByRole('button', { name: 'Impor Excel' }).click()
      await expect(dialog).toBeVisible()

      const wrongRwBuf = buildXlsx([
        TEMPLATE_HEADERS,
        [1, 'Ibu RW2', `E2E RW2 ${suffix}`, baseNik, 'L', '2021-01-01', 'Jl. RW2', 1, 2],
      ])
      await dialog.getByLabel('Workbook Excel').setInputFiles({
        name: 'rw-mismatch.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: wrongRwBuf,
      })
      await dialog.getByRole('button', { name: 'Periksa workbook' }).click()
      await expect(dialog.getByText(/RW di luar cakupan operator Anda \(hanya RW 1\)/)).toBeVisible()
      await expect(
        dialog.getByText(/sesuaikan nilai RW dengan wilayah RW akun Anda/),
      ).toBeVisible()
    } finally {
      await cleanupChildrenBySearch(apiContext.request, adminSession.csrf_token, suffix)
      const countRes = await apiContext.request.get('/api/v1/children?page=1&page_size=10')
      expect(countRes.ok()).toBe(true)
      const countPayload = (await countRes.json()) as { pagination: { total: number } }
      expect(countPayload.pagination.total).toBe(162)
      await apiContext.close()
    }
  })
})
