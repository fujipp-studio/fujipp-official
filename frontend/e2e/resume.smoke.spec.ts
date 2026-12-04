import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
const pdf = readFileSync(
  new URL('../../backend/src/main/resources/resumes/software-engineer.pdf', import.meta.url),
)
const first = {
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Software Engineer',
  sizeBytes: pdf.length,
  updatedAt: '2026-12-04T00:00:00Z',
}
const second = { ...first, id: '00000000-0000-4000-8000-000000000002', title: 'Frontend Developer' }
async function publicApi(page: Page) {
  await page.route('**/api/v1/resume', (route) => route.fulfill({ json: first }))
  await page.route('**/api/v1/resume/preview.pdf', (route) =>
    route.fulfill({ contentType: 'application/pdf', body: pdf }),
  )
  await page.route('**/api/v1/resume.pdf', (route) =>
    route.fulfill({
      contentType: 'application/pdf',
      headers: { 'Content-Disposition': 'attachment; filename="Resume_Anawat_Boripakhirun.pdf"' },
      body: pdf,
    }),
  )
}
for (const theme of ['LIGHT', 'DARK']) {
  for (const locale of ['en', 'th']) {
    test(`guest reads and downloads Resume in ${locale} ${theme}`, async ({ page, isMobile }, testInfo) => {
      const th = locale === 'th'
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await publicApi(page)
      await page.addInitScript((value) => localStorage.setItem('fujipp-theme-mode', value), theme)
      await page.goto(`/resume?role=GUEST&locale=${locale}`)
      await expect(page.getByRole('heading', { name: 'Anawat Boripakhirun' })).toBeVisible()
      await expect(page.getByText('Software Engineer', { exact: true })).toBeVisible()
      await expect(page.locator('canvas')).toBeVisible()
      await expect(
        page.getByRole('region', { name: th ? 'ตัวอย่างเรซูเม่ PDF' : 'Resume PDF preview' }),
      ).toHaveAttribute('aria-busy', 'false')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme.toLowerCase())
      await expect(page).toHaveTitle('Resume | Fujipp')
      if (!isMobile) await expect(page.getByRole('button', { name: th ? 'เรซูเม่' : 'Resume', exact: true })).toHaveAttribute('aria-current', 'page')
      await expect(
        page.getByRole('link', { name: th ? 'เปิด PDF' : 'Open PDF', exact: true }),
      ).toHaveAttribute('target', '_blank')
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
      await page.screenshot({
        path: testInfo.outputPath(`resume-${locale}-${theme.toLowerCase()}.png`),
        animations: 'disabled',
      })
      const downloadPromise = page.waitForEvent('download')
      await page
        .getByRole('link', { name: th ? 'ดาวน์โหลด PDF' : 'Download PDF', exact: true })
        .click()
      const download = await downloadPromise
      expect(download.suggestedFilename()).toBe('Resume_Anawat_Boripakhirun.pdf')
      expect(readFileSync((await download.path())!)).toEqual(pdf)
      expect(errors).toEqual([])
    })
  }
}
test('guest retries a failed resume request', async ({ page }) => {
  await publicApi(page)
  let calls = 0
  await page.route('**/api/v1/resume', (route) =>
    ++calls === 1 ? route.fulfill({ status: 503, json: {} }) : route.fulfill({ json: first }),
  )
  await page.goto('/resume?role=GUEST&locale=en')
  await expect(page.getByRole('alert')).toContainText('Unable to load')
  await page.getByRole('button', { name: 'Try again', exact: true }).click()
  await expect(page.locator('canvas')).toBeVisible()
  expect(calls).toBe(2)
})
for (const theme of ['LIGHT', 'DARK']) {
  test(`admin previews, uploads and publishes with retry in ${theme}`, async ({
    page,
  }, testInfo) => {
    const th = theme === 'DARK'
    let activeId = first.id
    let publications = 0
    const documents = [first, second]
    await page.addInitScript((value) => localStorage.setItem('fujipp-theme-mode', value), theme)
    await page.route('**/api/v1/admin/resumes', async (route) => {
      expect(route.request().headers().authorization).toMatch(/^Bearer /)
      if (route.request().method() === 'POST') {
        expect(route.request().headers()['content-type']).toContain('multipart/form-data')
        const body = route.request().postDataBuffer()!.toString('latin1')
        expect(body).toContain('Updated Software Engineer')
        expect(body).toContain('%PDF-')
        expect(activeId).toBe(first.id)
        const created = {
          ...first,
          id: '00000000-0000-4000-8000-000000000003',
          title: 'Updated Software Engineer',
        }
        documents.push(created)
        return route.fulfill({ status: 201, json: created })
      }
      return route.fulfill({ json: { activeId, documents } })
    })
    await page.route('**/api/v1/admin/resumes/*/preview.pdf', (route) => {
      expect(route.request().headers().authorization).toMatch(/^Bearer /)
      return route.fulfill({ contentType: 'application/pdf', body: pdf })
    })
    await page.route('**/api/v1/admin/resumes/active', (route) => {
      if (++publications === 1) return route.fulfill({ status: 503, json: {} })
      activeId = route.request().postDataJSON().id
      return route.fulfill({ json: documents.find((document) => document.id === activeId) })
    })
    await page.goto(`/admin/resume?locale=${th ? 'th' : 'en'}`)
    const selector = page.getByLabel(th ? 'เลือกเรซูเม่' : 'Choose a resume', { exact: true })
    await expect(selector).toHaveValue(first.id)
    const publish = page.getByRole('button', {
      name: th ? 'เผยแพร่เรซูเม่ที่เลือก' : 'Publish selected resume',
      exact: true,
    })
    await expect(publish).toBeDisabled()
    await selector.selectOption(second.id)
    await page
      .getByRole('button', {
        name: th ? 'ดูตัวอย่าง PDF ที่เลือก' : 'Preview selected PDF',
        exact: true,
      })
      .click()
    await expect(page.locator('canvas')).toBeVisible()
    await expect(
      page.getByRole('region', { name: th ? 'ตัวอย่างเรซูเม่ PDF' : 'Resume PDF preview' }),
    ).toHaveAttribute('aria-busy', 'false')
    await page
      .getByLabel(th ? 'ชื่อเรซูเม่' : 'Resume title', { exact: true })
      .fill('Updated Software Engineer')
    await page
      .getByLabel(th ? 'ไฟล์ PDF' : 'PDF file', { exact: true })
      .setInputFiles({ name: 'updated.pdf', mimeType: 'application/pdf', buffer: pdf })
    await page.getByRole('button', { name: th ? 'อัปโหลด PDF' : 'Upload PDF', exact: true }).click()
    await expect(selector).toHaveValue('00000000-0000-4000-8000-000000000003')
    await expect(
      page.getByRole('status').filter({ hasText: th ? 'อัปโหลดแล้ว' : 'Uploaded.' }),
    ).toBeVisible()
    expect(publications).toBe(0)
    await publish.click()
    await expect(page.getByRole('alert')).toContainText(
      th ? 'เผยแพร่เรซูเม่ไม่สำเร็จ' : 'Unable to publish',
    )
    expect(activeId).toBe(first.id)
    await publish.click()
    await expect(publish).toBeDisabled()
    expect(activeId).toBe('00000000-0000-4000-8000-000000000003')
    await expect(
      page.getByRole('status').filter({ hasText: th ? 'เผยแพร่แล้ว' : 'Published.' }),
    ).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
    await page.screenshot({
      path: testInfo.outputPath(`resume-admin-${theme.toLowerCase()}.png`),
      animations: 'disabled',
      fullPage: true,
    })
    await page.reload()
    await expect(selector).toHaveValue(activeId)
  })
}
test('admin retries library loading and regular users cannot open the editor', async ({ page }) => {
  let calls = 0
  await page.route('**/api/v1/admin/resumes', (route) =>
    ++calls === 1
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({ json: { activeId: first.id, documents: [first] } }),
  )
  await page.goto('/admin/resume?locale=en')
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('button', { name: 'Try again', exact: true }).click()
  await expect(page.getByLabel('Choose a resume', { exact: true })).toHaveValue(first.id)
  for (const role of ['GUEST', 'USER']) {
    await page.goto(`/admin/resume?role=${role}&locale=en`)
    await expect(page).toHaveURL(/\/(?:\?locale=en)?$/)
    await expect(page.getByLabel('Choose a resume', { exact: true })).toHaveCount(0)
  }
  expect(calls).toBe(2)
})

function twoPagePdf() {
  const stream = (label: string) => `BT /F1 16 Tf 30 150 Td (${label}) Tj ET\n`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ...['First page', 'Second page'].map(
      (label) => `<< /Length ${stream(label).length} >>\nstream\n${stream(label)}endstream`,
    ),
  ]
  let result = '%PDF-1.4\n'
  const offsets = [0]
  objects.forEach((object, index) => {
    offsets.push(result.length)
    result += `${index + 1} 0 obj\n${object}\nendobj\n`
  })
  const xref = result.length
  result += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`
  result += offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
    .join('')
  return Buffer.from(
    `${result}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
  )
}

test('reader changes pages and recovers from a corrupt PDF', async ({ page }) => {
  await publicApi(page)
  let reads = 0
  await page.route('**/api/v1/resume/preview.pdf', (route) =>
    route.fulfill({
      contentType: 'application/pdf',
      body: ++reads === 1 ? Buffer.from('invalid PDF') : twoPagePdf(),
    }),
  )
  await page.goto('/resume?role=GUEST&locale=en')
  const reader = page.getByRole('region', { name: 'Resume PDF preview' })
  await expect(reader.getByRole('alert')).toBeVisible()
  await reader.getByRole('button', { name: 'Try again', exact: true }).click()
  await expect(reader).toHaveAttribute('aria-busy', 'false')
  await expect(reader).toContainText('Page 1 of 2')
  await expect(reader).toContainText('First page')
  await reader.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(reader).toHaveAttribute('aria-busy', 'false')
  await expect(reader).toContainText('Page 2 of 2')
  await expect(reader).toContainText('Second page')
  await expect(reader.getByRole('button', { name: 'Next', exact: true })).toBeDisabled()
  await reader.getByRole('button', { name: 'Previous', exact: true }).click()
  await expect(reader).toContainText('Page 1 of 2')
})


test('guest opens Resume from Thai main navigation', async ({ page, isMobile }) => {
  await publicApi(page)
  await page.goto('/?role=GUEST&locale=th')
  if (isMobile) await page.getByRole('button', { name: 'Open navigation', exact: true }).click()
  await page.getByRole('button', { name: 'เรซูเม่', exact: true }).press('Enter')
  await expect(page).toHaveURL(/\/resume\?locale=th$/)
  await expect(page.locator('canvas')).toBeVisible()
  if (isMobile) await page.getByRole('button', { name: 'Open navigation', exact: true }).click()
  await expect(page.getByRole('button', { name: 'เรซูเม่', exact: true })).toHaveAttribute('aria-current', 'page')
})
