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
