import { it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { parseCatalog, patchPrices, thaiPrices } from '@/features/bots/config/catalog'
import CatalogEditor from '@/features/bots/components/CatalogEditor.vue'
const product = {
  id: 'a',
  name: 'Petals',
  price: '$3',
  type: 'Frame',
  collection: 'Flowers',
  available: true,
  url: 'https://discord.com/shop',
}
it('validates complete imports and allows per-product overrides', () => {
  expect(parseCatalog(JSON.stringify({ complete: true, products: [product] }))).toEqual([product])
  expect(() => parseCatalog(JSON.stringify([product, product]))).toThrow('รหัส')
  expect(() =>
    parseCatalog(JSON.stringify([{ ...product, url: 'https://discord.com.example.org' }])),
  ).toThrow('url')
  expect(parseCatalog('[{"id":"a","aliases":["ดอกไม้"]}]', true)).toHaveLength(1)
})
it('previews and hides products without losing imported data', async () => {
  const wrapper = mount(CatalogEditor, {
    props: { modelValue: JSON.stringify([product]), edits: false },
  })
  expect(wrapper.text()).toContain('Petals')
  await wrapper.get('button').trigger('click')
  expect(JSON.parse(String(wrapper.emitted('update:modelValue')![0]![0]))).toEqual([
    { ...product, hidden: true },
  ])
})

it('keeps aliases and custom media when changing or resetting a THB pair', () => {
  const original = [{ id: 'sku', aliases: ['flower'], image: 'https://example.org/bloom.png' }]
  const edited = patchPrices(original, 'sku', thaiPrices('120.5', '89'))
  expect(edited[0]).toEqual({ ...original[0], price: '120.50 THB', nitro: '89.00 THB' })
  expect(patchPrices(edited, 'sku')).toEqual(original)
  expect(patchPrices([{ id: 'sku', price: '55.00 THB', nitro: '40.00 THB' }], 'sku')).toEqual([])
  expect(() => thaiPrices('1.11', '1.12')).toThrow('Nitro')
  expect(() => thaiPrices('5.555', '5')).toThrow('ทศนิยม')
  expect(() => thaiPrices('0', '0')).toThrow('มากกว่า')
  expect(
    parseCatalog(
      JSON.stringify(Array.from({ length: 2000 }, (_, id) => ({ id: String(id) }))),
      true,
    ),
  ).toHaveLength(2000)
})

import { quote, settings } from '@/features/bots/config/catalog'
it('previews mapped USD before FX, checks tiers and never converts Orbs', () => {
  const shop = settings({ types: ['Frame'], fee: 15 })
  const row = { ...product, usdThb: 34.2, price: '5.99 USD' }
  expect(quote(row, shop)).toMatchObject({
    price: '60 THB',
    nitro: '45 THB',
    estimated: true,
    tier: 209,
  })
  shop.tiers[1]!.usd = 5.99
  expect(quote(row, shop)).toMatchObject({ price: '70 THB', estimated: false })
  expect(quote({ ...row, price: '4100 Orbs' }, shop)?.price).toBe('สอบถามราคา')
  expect(() => settings({ tiers: [shop.tiers[1], shop.tiers[1]] })).toThrow('ขั้นราคาต้องไม่ซ้ำ')
  expect(() => settings({ delay: 0 })).toThrow('ระยะส่ง')
})
