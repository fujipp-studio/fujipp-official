import { expect, test } from '@playwright/test'
import { configuration, license } from '../src/__tests__/fixtures/domain'

for (const theme of ['LIGHT', 'DARK'])
  test('imports private catalog ' + theme, async ({ page }, info) => {
    await page.addInitScript((value) => localStorage.setItem('fujipp-theme-mode', value), theme)
    const item = {
      ...license,
      featureCode: 'discord-shop-catalog',
      featureName: 'Discord Shop Catalog',
      version: '1.0.0',
    }
    const config = {
      ...configuration,
      presentations: [],
      fields: [
        {
          key: 'CATALOG_SHOP',
          label: 'ร้าน',
          type: 'JSON',
          defaultValue: {},
          value: {},
          required: false,
          secret: false,
          configured: true,
          validation: null,
          ui: null,
          description: '',
        },
        {
          key: 'CATALOG_OVERRIDES',
          label: 'ราคา',
          type: 'JSON',
          defaultValue: [],
          value: [{ id: '123', aliases: ['ดอกไม้'] }],
          required: false,
          secret: false,
          configured: true,
          validation: null,
          ui: null,
          description: '',
        },
        {
          key: 'CATALOG_PRODUCTS',
          label: 'สินค้า',
          type: 'JSON',
          defaultValue: [],
          value: [],
          required: false,
          secret: false,
          configured: true,
          validation: null,
          ui: null,
          description: '',
        },
      ],
    }
    await page.route('**/api/v1/feature-licenses', (route) => route.fulfill({ json: [item] }))
    await page.route('**/api/v2/feature-licenses*', (route) =>
      route.fulfill({ json: { items: [item], nextCursor: null, hasMore: false } }),
    )
    let saved: unknown
    await page.route('**/configuration', (route) => {
      if (route.request().method() === 'PUT') {
        const data = route.request().postDataJSON().values
        saved = data.CATALOG_OVERRIDES
        for (const field of config.fields) field.value = data[field.key]
      }
      return route.fulfill({ json: config })
    })
    await page.route('**/catalog-items', (route) =>
      route.fulfill({
        json: [
          {
            id: '234',
            name: 'Sun',
            type: 'Profile Frame',
            collection: 'Nature',
            url: 'https://discord.com/shop',
            price: 'USD 2.99',
          },
          {
            id: '123',
            name: 'Berry Bunny',
            type: 'Profile Frame',
            collection: 'Frames',
            url: 'https://discord.com/shop',
            price: '5.99 USD',
            usdThb: 34.2,
            nitro: '4.99 USD',
            credit: 'https://itemshop.gg/discord',
          },
        ],
      }),
    )
    await page.goto('/my-bot/fixture-bot/settings/packages/fixture-license?locale=th')
    const row = {
      id: 'petal',
      name: 'Spring Bloom',
      collection: 'Spring',
      type: 'Frame',
      url: 'https://discord.com/shop',
      available: true,
      price: 'THB 149',
    }
    const section = page.locator('#feature-config')
    async function tab(name: string) {
      if (info.project.name === 'mobile') {
        await section.getByRole('combobox').first().click()
        await page.getByRole('option', { name, exact: true }).click()
      } else await section.getByRole('tab', { name, exact: true }).click()
    }
    await expect(section.locator('textarea')).toHaveCount(0)
    await tab('ราคาอัตโนมัติ')
    await expect(section.getByLabel('บาทไทยขั้น 19')).toHaveValue('860')
    await section.getByLabel('ไม่มี Nitro บวกเพิ่ม').fill('15')
    await expect(section.getByText(/ขั้น 209 · มี Nitro 45 THB · ไม่มี Nitro 60 THB/)).toBeVisible()
    await section.screenshot({
      path: info.outputPath('rules-' + theme + '.png'),
      animations: 'disabled',
    })
    await tab('ขั้นสูง')
    await page.getByLabel('เลือกไฟล์สินค้า JSON').setInputFiles({
      name: 'catalog.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify([row])),
    })
    await expect(page.getByText('Spring Bloom', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'ซ่อนสินค้า' }).click()
    await expect(page.getByLabel('ข้อมูลสินค้า JSON')).toHaveValue(/"hidden": true/)
    await tab('สินค้า')
    const prices = page.getByRole('region', { name: 'ราคาไทย' })
    await prices.getByRole('searchbox').fill('ดอกไม้')
    await expect(prices.getByText('Berry Bunny', { exact: true })).toBeVisible()
    await prices.getByLabel('ราคาปกติ (บาท)').fill('123.5')
    await prices.getByLabel('ราคา Nitro (บาท)').fill('124')
    await expect(prices.getByRole('alert')).toBeVisible()
    await prices.getByLabel('ราคา Nitro (บาท)').fill('99')
    await prices.getByRole('button', { name: 'ใช้ราคาคู่นี้' }).click()
    await expect(prices.getByText(/ตั้งราคาบาทแล้ว 1/)).toBeVisible()
    await prices.getByRole('button', { name: 'คืนราคาต้นทาง' }).click()
    await expect(prices.getByLabel('ราคาปกติ (บาท)')).toHaveValue('')
    await prices.getByLabel('ราคาปกติ (บาท)').fill('123.5')
    await prices.getByLabel('ราคา Nitro (บาท)').fill('99')
    await prices.getByRole('button', { name: 'ใช้ราคาคู่นี้' }).click()
    await page.getByRole('button', { name: 'บันทึกทั้งหมด', exact: true }).click()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'ยืนยันการบันทึก', exact: true })
      .click()
    await expect
      .poll(() => saved)
      .toEqual([{ id: '123', aliases: ['ดอกไม้'], price: '123.50 THB', nitro: '99.00 THB' }])
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await tab('ราคาอัตโนมัติ')
    await expect(section.getByLabel('ไม่มี Nitro บวกเพิ่ม')).toHaveValue('15')
    await tab('สินค้า')
    expect(await section.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    await page.locator('#feature-config').screenshot({
      path: info.outputPath('catalog-' + theme + '.png'),
      animations: 'disabled',
      style:
        '.navbar, .admin-tools, .app-scroll-rail, .section-indicator, .app-toast { visibility: hidden !important; }',
    })
  })
