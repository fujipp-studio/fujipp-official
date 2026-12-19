<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores'
import { apiFetch, authenticatedHeaders, backendUrl, readJson } from '@/shared/api/http'
import AppButton from '@/shared/ui/buttons/AppButton.vue'
import { useFeatureEditor } from '../composables/featureEditorContext'
import { parseCatalog, patchPrices, thaiPrices, type CatalogRow } from '../config/catalog'

import { useId } from 'vue'
import { Store, Tags, Package, Image, Settings2 } from 'lucide-vue-next'
import FeatureSettingsCard from './FeatureSettingsCard.vue'
import FeatureSettingsCategories from './FeatureSettingsCategories.vue'
import FeatureSettingsLayout from './FeatureSettingsLayout.vue'
import FeatureSettingToggle from './FeatureSettingToggle.vue'
import CatalogRules from './CatalogRules.vue'
import CatalogEditor from './CatalogEditor.vue'
import { defaults, settings, quote, type Shop } from '../config/catalog'
const { values, license, configuration } = useFeatureEditor()
const route = useRoute(),
  auth = useAuthStore()
const idPrefix = useId()
const tabs = [
  { key: 'products', label: 'สินค้า', icon: Package },
  { key: 'rules', label: 'ราคาอัตโนมัติ', icon: Tags },
  { key: 'sets', label: 'เซ็ตและแบนเนอร์', icon: Image },
  { key: 'general', label: 'ตั้งค่าร้าน', icon: Store },
  { key: 'advanced', label: 'ขั้นสูง', icon: Settings2 },
]
const tab = ref('products')
const shop = ref<Shop>(defaults())
let written = ''
watch(
  () => values.value.CATALOG_SHOP,
  (raw) => {
    if (raw === written) return
    try {
      shop.value = settings(JSON.parse(String(raw ?? '{}')))
    } catch {
      shop.value = defaults()
    }
  },
  { immediate: true },
)
watch(
  shop,
  (value) => {
    written = JSON.stringify(value)
    values.value.CATALOG_SHOP = written
  },
  { deep: true, flush: 'sync' },
)
const category = ref(''),
  collection = ref(''),
  missing = ref(false)
const local = computed(() => values.value.CATALOG_LOCAL === true)
const rows = ref<CatalogRow[]>([]),
  query = ref(''),
  selectedId = ref('')
const normal = ref(''),
  member = ref(''),
  feedback = ref(''),
  error = ref(''),
  busy = ref(false),
  reload = ref(0)
const edits = computed(() => {
  try {
    return parseCatalog(String(values.value.CATALOG_OVERRIDES ?? '[]'), true)
  } catch {
    return null
  }
})
watch(
  [local, () => values.value.CATALOG_PRODUCTS, () => license.value?.id, () => auth.session, reload],
  async ([fromFile, products, id, session], _, cleanup) => {
    const controller = new AbortController()
    cleanup(() => controller.abort())
    busy.value = true
    error.value = ''
    rows.value = []
    try {
      if (fromFile) {
        const now = Date.now()
        rows.value = parseCatalog(String(products ?? '[]')).filter(
          (p) =>
            p.available &&
            (!p.startsAt || Date.parse(p.startsAt) <= now) &&
            (!p.expiresAt || Date.parse(p.expiresAt) > now),
        )
      } else {
        if (!session || !id) return
        const path = route.path.startsWith('/admin/bots/')
          ? '/admin/bots/' + encodeURIComponent(String(route.params.botId)) + '/licenses/'
          : '/feature-licenses/'
        const response = await apiFetch(
          backendUrl + '/api/v1' + path + encodeURIComponent(id) + '/catalog-items',
          { headers: authenticatedHeaders(session), signal: controller.signal },
        )
        const data = await readJson<CatalogRow[]>(response, 'โหลดสินค้าไม่ได้')
        if (!controller.signal.aborted) rows.value = data
      }
    } catch {
      if (!controller.signal.aborted)
        error.value = fromFile
          ? 'ตรวจสอบ JSON สินค้าของร้าน'
          : 'โหลดแคตตาล็อกไม่ได้ ตรวจสอบการซิงก์แล้วลองอีกครั้ง'
    } finally {
      if (!controller.signal.aborted) busy.value = false
    }
  },
  { immediate: true },
)
const types = computed(() => [
  ...new Set([...defaults().types, ...shop.value.types, ...rows.value.map((p) => p.type)]),
])
const sets = computed(() => [...new Set(rows.value.map((p) => p.collection))])
const setId = ref('')
const setName = computed(() =>
  sets.value.includes(setId.value) ? setId.value : (sets.value[0] ?? ''),
)
const sample = computed(() => rows.value.find((p) => p.collection === setName.value))
const banners = computed<Record<string, string>>(() => {
  try {
    return JSON.parse(String(values.value.CATALOG_BANNERS ?? '{}')) || {}
  } catch {
    return {}
  }
})
const banner = computed({
  get: () => banners.value[setName.value] || '',
  set: (url: string) => {
    const next = { ...banners.value }
    if (url) next[setName.value] = url
    else delete next[setName.value]
    values.value.CATALOG_BANNERS = JSON.stringify(next)
  },
})
function updateSet(patch: Shop['collections'][string]) {
  const k = setName.value
  shop.value.collections = {
    ...shop.value.collections,
    [k]: { ...shop.value.collections[k], ...patch },
  }
}
const custom = computed(() => shop.value.collections[setName.value])
const manual = computed(() => new Map(edits.value?.map((r) => [r.id, r])))
function output(p: CatalogRow) {
  const edit = manual.value.get(p.id)
  if (edit?.price || edit?.nitro)
    return { price: edit.price || p.price, nitro: edit.nitro ?? '', source: 'กำหนดเอง' }
  const q = quote(p, shop.value)
  if (!q) return { price: p.sale || p.price, nitro: p.nitro, source: 'ต้นทาง' }
  return {
    price: q.price,
    nitro: q.nitro,
    source: q.basis
      ? (q.estimated ? 'ประมาณ ' : '') + q.basis + ' บาท' + (q.tier ? ' → ขั้น ' + q.tier : '')
      : 'ไม่มีราคาที่จับคู่ได้',
  }
}
const unmatched = computed(() => rows.value.filter((p) => output(p).price === 'สอบถามราคา').length)
const fields = computed(
  () =>
    configuration.value?.fields.filter(
      (f) =>
        !['CATALOG_SHOP', 'CATALOG_PRODUCTS', 'CATALOG_OVERRIDES', 'CATALOG_BANNERS'].includes(
          f.key,
        ),
    ) ?? [],
)
const filtered = computed(() => {
  const q = query.value.toLowerCase().trim()
  const overrides = new Map(edits.value?.map((r) => [r.id, r]))
  return rows.value.filter((p) => {
    if (
      (category.value && category.value !== p.type) ||
      (collection.value && collection.value !== p.collection) ||
      (missing.value && output(p).price !== 'สอบถามราคา')
    )
      return false
    const edit = overrides.get(p.id)
    return [
      p.id,
      p.name,
      p.type,
      p.collection,
      edit?.name,
      ...(edit?.aliases ?? []),
      ...(p.aliases ?? []),
    ]
      .join(' ')
      .toLowerCase()
      .includes(q)
  })
})
const selected = computed(
  () => filtered.value.find((p) => p.id === selectedId.value) ?? filtered.value[0],
)
const page = computed(() =>
  Math.max(0, Math.floor(filtered.value.findIndex((p) => p.id === selected.value?.id) / 6)),
)
const cards = computed(() => filtered.value.slice(page.value * 6, page.value * 6 + 6))
const edit = computed(() => edits.value?.find((p) => p.id === selected.value?.id))
const aliases = ref(''),
  image = ref(''),
  hidden = ref(false)
function updateProduct() {
  if (!selected.value || !edits.value) return
  const id = selected.value.id
  const row = {
    ...edit.value,
    id,
    aliases: aliases.value
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean),
    hidden: hidden.value,
    image: image.value.trim() || undefined,
  }
  const raw = JSON.stringify([...edits.value.filter((r) => r.id !== id), row])
  try {
    parseCatalog(raw, true)
    values.value.CATALOG_OVERRIDES = raw
    feedback.value = 'เพิ่มข้อมูลสินค้าในแบบร่างแล้ว'
  } catch {
    feedback.value = 'ตรวจสอบ URL รูปภาพ HTTPS'
  }
}
const validation = computed(() => {
  if (!normal.value && !member.value) return ''
  try {
    thaiPrices(normal.value, member.value)
    return ''
  } catch (e) {
    return (e as Error).message
  }
})
const count = computed(
  () =>
    edits.value?.filter((r) => r.price?.endsWith(' THB') && r.nitro?.endsWith(' THB')).length ?? 0,
)
function fill() {
  aliases.value = edit.value?.aliases?.join(', ') ?? ''
  image.value = edit.value?.image ?? ''
  hidden.value = edit.value?.hidden ?? false
  normal.value = edit.value?.price?.match(/^([\d.]+) THB$/)?.[1] ?? ''
  member.value = edit.value?.nitro?.match(/^([\d.]+) THB$/)?.[1] ?? ''
}
watch(
  [selected, edits],
  () => {
    fill()
    feedback.value = ''
  },
  { immediate: true, flush: 'sync' },
)
function apply(reset = false) {
  if (!selected.value || !edits.value) return
  const pair = reset ? undefined : thaiPrices(normal.value, member.value)
  values.value.CATALOG_OVERRIDES = JSON.stringify(
    patchPrices(edits.value, selected.value.id, pair),
    null,
    2,
  )
  feedback.value = reset
    ? 'คืนราคาต้นทางแล้ว กดบันทึกทั้งหมดเพื่อยืนยัน'
    : 'เพิ่มราคาในแบบร่างแล้ว กดบันทึกทั้งหมดเพื่อยืนยัน'
}
function download() {
  const data = edits.value
    ?.filter((p) => p.price?.endsWith(' THB') && p.nitro?.endsWith(' THB'))
    .map(({ id, price, nitro }) => ({ id, price, nitro }))
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
  )
  link.download = 'thai-price-overrides.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
}
</script>
<template>
  <FeatureSettingsCategories
    v-model="tab"
    label="ตั้งค่า Discord Shop"
    :categories="tabs"
    :id-prefix="idPrefix"
  />
  <div
    :id="idPrefix + '-panel-' + tab"
    role="tabpanel"
    :aria-labelledby="idPrefix + '-tab-' + tab"
    class="mt-md"
  >
    <FeatureSettingsLayout>
      <FeatureSettingsCard v-if="tab === 'rules'" title="ตารางราคาขาย" :icon="Tags">
        <CatalogRules
          v-model="shop"
          :types="types"
          :rate="rows.find((row) => row.usdThb)?.usdThb ?? 0"
        />
      </FeatureSettingsCard>
      <FeatureSettingsCard v-else-if="tab === 'sets'" title="เซ็ตและแบนเนอร์" :icon="Image">
        <div v-if="sample" class="grid gap-md">
          <label
            >เลือกเซ็ต<select v-model="setId" class="field-control mt-xs h-11">
              <option value="" disabled>{{ sets[0] }}</option>
              <option v-for="name in sets" :key="name">{{ name }}</option>
            </select></label
          >
          <img
            v-if="banner || sample.banner"
            class="w-full rounded-lg object-contain"
            :src="banner || sample.banner"
            alt="ตัวอย่างแบนเนอร์"
            referrerpolicy="no-referrer"
          />
          <p>
            {{ rows.filter((p) => p.collection === setName).length }} รายการ · เว้น URL
            ว่างเพื่อใช้แบนเนอร์อัตโนมัติ
          </p>
          <label
            >URL แบนเนอร์ HTTPS<input
              v-model.trim="banner"
              class="field-control mt-xs h-11"
              type="url"
              placeholder="https://"
          /></label>
          <label
            >ชื่อที่แสดง<input
              :value="custom?.label"
              class="field-control mt-xs h-11"
              maxlength="90"
              :placeholder="setName"
              @input="updateSet({ label: ($event.target as HTMLInputElement).value })"
          /></label>
          <label
            >ลำดับเซ็ต<input
              type="number"
              min="0"
              class="field-control mt-xs h-11"
              :value="custom?.order"
              @input="updateSet({ order: Number(($event.target as HTMLInputElement).value) })"
          /></label>
          <FeatureSettingToggle
            label="ซ่อนเซ็ตนี้"
            :model-value="!!custom?.hidden"
            @update:model-value="updateSet({ hidden: $event })"
          />
        </div>
        <p v-else>ยังไม่มีเซ็ตที่เปิดขาย</p>
      </FeatureSettingsCard>
      <FeatureSettingsCard v-else-if="tab === 'general'" title="หน้าร้านและการประกาศ" :icon="Store">
        <div class="grid gap-lg">
          <FeatureSettingToggle
            v-model="shop.autoPost"
            label="ประกาศสินค้าใหม่และการเปลี่ยนแปลงอัตโนมัติ"
          />
          <label
            >เว้นระยะประกาศทั้งหมด (5–600 วินาที)<input
              v-model.number="shop.delay"
              class="field-control mt-xs h-11"
              type="number"
              min="5"
              max="600"
          /></label>
          <p class="text-sm text-text-secondary">
            ใช้ /{{ values.CATALOG_COMMAND || 'catalog' }} announce-all เพื่อเริ่ม ดูสถานะ
            หรือหยุดคิวในห้องประกาศ
          </p>
          <template v-for="field in fields" :key="field.key">
            <FeatureSettingToggle
              v-if="field.type === 'BOOLEAN'"
              :model-value="values[field.key] === true"
              :label="field.label"
              :description="field.description"
              @update:model-value="values[field.key] = $event"
            />
            <label v-else
              >{{ field.label
              }}<input v-model="values[field.key]" class="field-control mt-xs h-11" /><small
                class="text-text-secondary"
                >{{ field.description }}</small
              ></label
            >
          </template>
        </div>
      </FeatureSettingsCard>
      <FeatureSettingsCard
        v-else-if="tab === 'advanced'"
        title="นำเข้าและแก้ไข JSON"
        :icon="Settings2"
      >
        <CatalogEditor
          v-for="key in ['CATALOG_PRODUCTS', 'CATALOG_OVERRIDES']"
          :key="key"
          :edits="key === 'CATALOG_OVERRIDES'"
          :model-value="String(values[key] ?? '[]')"
          @update:model-value="values[key] = $event"
        />
        <label
          >แบนเนอร์รายเซ็ต<textarea
            :value="String(values.CATALOG_BANNERS ?? '{}')"
            @input="values.CATALOG_BANNERS = ($event.target as HTMLTextAreaElement).value"
            class="field-control min-h-32 font-mono"
          />
        </label>
      </FeatureSettingsCard>
      <FeatureSettingsCard v-else>
        <section
          class="mb-xl grid min-w-0 grid-cols-1 gap-md border-b border-border-subtle pb-xl"
          aria-label="ราคาไทย"
        >
          <div class="flex flex-wrap items-center justify-between gap-sm">
            <div>
              <h3 class="text-xl font-semibold">ราคาสินค้าของร้าน</h3>
              <p class="text-sm text-text-secondary">
                ตั้งราคาบาทแล้ว {{ count }} รายการ · ค่าที่ตั้งไว้จะคงอยู่เมื่อซิงก์ใหม่
              </p>
            </div>
            <AppButton variant="secondary" :disabled="!count" @click="download"
              >ส่งออกราคา JSON</AppButton
            >
          </div>
          <p v-if="busy" role="status">กำลังโหลดรายการสินค้า…</p>
          <div v-else-if="error" role="alert">
            {{ error }}
            <button type="button" class="underline" @click="reload++">ลองอีกครั้ง</button>
          </div>
          <p v-else-if="!rows.length">ยังไม่มีสินค้าที่เปิดขาย</p>
          <template v-else>
            <div class="grid min-w-0 grid-cols-1 gap-md tablet:grid-cols-2">
              <label
                >หมวดหมู่<select v-model="category" class="field-control mt-xs h-11">
                  <option value="">ทุกหมวด</option>
                  <option v-for="type in types" :key="type">{{ type }}</option>
                </select></label
              >
              <label
                >เซ็ตสินค้า<select v-model="collection" class="field-control mt-xs h-11">
                  <option value="">ทุกเซ็ต</option>
                  <option v-for="name in sets" :key="name">{{ name }}</option>
                </select></label
              >
              <FeatureSettingToggle
                v-model="missing"
                class="tablet:col-span-2"
                label="เฉพาะสินค้าที่ยังจับคู่ราคาไม่ได้"
              />
              <label
                >ค้นหาสินค้า<input
                  v-model="query"
                  type="search"
                  class="field-control mt-xs h-11 w-full"
                  placeholder="ชื่อ ชื่อย่อ เซ็ต หรือ SKU"
              /></label>
              <label class="min-w-0"
                >เลือกสินค้า ({{ filtered.length }})<select
                  class="field-control mt-xs h-11 w-full min-w-0"
                  :value="selected?.id"
                  @change="selectedId = ($event.target as HTMLSelectElement).value"
                >
                  <option v-for="row in filtered" :key="row.id" :value="row.id">
                    {{ row.name }} · {{ row.type }} · {{ row.collection }}
                  </option>
                </select></label
              >
            </div>
            <div v-if="filtered.length > 1" class="grid grid-cols-2 gap-sm tablet:grid-cols-3">
              <button
                v-for="p in cards"
                :key="p.id"
                type="button"
                :aria-pressed="selected?.id === p.id"
                class="grid min-w-0 content-start gap-xs rounded-lg border p-sm text-left hover:bg-bg-surface-hover"
                :class="
                  selected?.id === p.id
                    ? 'border-text-primary bg-bg-surface-hover'
                    : 'border-border-subtle'
                "
                @click="selectedId = p.id"
              >
                <img
                  v-if="manual.get(p.id)?.image || p.image"
                  :src="manual.get(p.id)?.image || p.image"
                  class="mx-auto size-20 object-contain"
                  alt=""
                  loading="lazy"
                  referrerpolicy="no-referrer"
                />
                <span class="truncate text-sm font-semibold">{{
                  manual.get(p.id)?.name || p.name
                }}</span>
                <span class="text-xs text-text-secondary">{{
                  manual.get(p.id)?.hidden ? 'ซ่อนแล้ว' : output(p).price
                }}</span>
              </button>
            </div>
            <div v-if="filtered.length > 6" class="flex items-center justify-between gap-sm">
              <button
                type="button"
                class="p-sm disabled:opacity-50"
                :disabled="!page"
                @click="selectedId = filtered[(page - 1) * 6]?.id ?? ''"
              >
                ก่อนหน้า
              </button>
              <span>{{ page + 1 }} / {{ Math.ceil(filtered.length / 6) }}</span>
              <button
                type="button"
                class="p-sm disabled:opacity-50"
                :disabled="(page + 1) * 6 >= filtered.length"
                @click="selectedId = filtered[(page + 1) * 6]?.id ?? ''"
              >
                ถัดไป
              </button>
            </div>
            <div
              v-if="selected"
              class="grid min-w-0 grid-cols-1 gap-md rounded-lg border border-border-subtle p-md"
            >
              <div class="flex flex-wrap items-center gap-md">
                <img
                  v-if="edit?.image || selected.image"
                  :src="edit?.image || selected.image"
                  class="size-16 rounded-lg object-contain"
                  alt=""
                  referrerpolicy="no-referrer"
                />
                <div class="min-w-0 flex-1 wrap-anywhere">
                  <strong>{{ edit?.name || selected.name }}</strong>
                  <p class="text-sm text-text-secondary">
                    {{ selected.collection }} · {{ selected.type }} · {{ selected.id }}
                  </p>
                  <p class="text-sm">
                    ราคาต้นทาง {{ selected.price
                    }}<span v-if="selected.nitro"> · Nitro {{ selected.nitro }}</span>
                  </p>
                </div>
                <a
                  :href="selected.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-sm underline"
                  >ดูใน Discord ↗</a
                >
              </div>
              <div class="rounded-lg border border-border-subtle p-md">
                <p class="text-sm text-text-secondary">{{ output(selected).source }}</p>
                <strong
                  >ไม่มี Nitro {{ output(selected).price }}
                  <span v-if="output(selected).nitro">
                    · มี Nitro {{ output(selected).nitro }}</span
                  ></strong
                >
              </div>
              <div class="grid grid-cols-1 gap-md tablet:grid-cols-2" @input="feedback = ''">
                <label
                  >ราคาปกติ (บาท)<input
                    v-model="normal"
                    type="text"
                    inputmode="decimal"
                    placeholder="0.00"
                    class="field-control mt-xs h-11 w-full"
                /></label>
                <label
                  >ราคา Nitro (บาท)<input
                    v-model="member"
                    type="text"
                    inputmode="decimal"
                    placeholder="0.00"
                    class="field-control mt-xs h-11 w-full"
                /></label>
              </div>
              <p v-if="validation" class="text-sm text-error-text" role="alert">{{ validation }}</p>
              <div class="flex flex-wrap items-center gap-sm">
                <AppButton :disabled="!normal || !member || !!validation || !edits" @click="apply()"
                  >ใช้ราคาคู่นี้</AppButton
                >
                <AppButton
                  variant="secondary"
                  :disabled="!edit?.price && !edit?.nitro"
                  @click="apply(true)"
                  >คืนราคาต้นทาง</AppButton
                >
              </div>
              <p class="text-sm text-text-secondary" role="status">
                {{ feedback || 'กดใช้ราคาคู่นี้ก่อนเลือกสินค้าอื่น จากนั้นกดบันทึกทั้งหมด' }}
              </p>
            </div>
            <p v-else>ไม่พบสินค้า ลองเปลี่ยนคำค้นหา</p>
            <details v-if="selected" class="rounded-lg border border-border-subtle p-md">
              <summary class="cursor-pointer font-semibold">ชื่อย่อ รูปภาพ และการมองเห็น</summary>
              <div class="mt-md grid gap-md">
                <label
                  >ชื่อย่อ คั่นด้วยจุลภาค<input v-model="aliases" class="field-control mt-xs h-11"
                /></label>
                <label
                  >URL ภาพแทนต้นฉบับ<input
                    v-model="image"
                    type="url"
                    class="field-control mt-xs h-11"
                /></label>
                <FeatureSettingToggle v-model="hidden" label="ซ่อนสินค้านี้" />
                <AppButton @click="updateProduct">ใช้ข้อมูลสินค้า</AppButton>
              </div>
            </details>
          </template>
        </section>
      </FeatureSettingsCard>
      <template #summary>
        <FeatureSettingsCard as="aside" title="Discord Shop" :icon="Store">
          <div class="grid gap-md">
            <p class="text-sm text-text-secondary">
              {{ local ? 'ข้อมูลของร้าน' : 'ข้อมูลจากเซิร์ฟเวอร์' }} ·
              {{ rows.length.toLocaleString() }} รายการ · {{ sets.length }} เซ็ต
            </p>
            <p>รอตั้งราคา {{ unmatched }} รายการ</p>
            <AppButton variant="secondary" :disabled="busy" @click="reload++"
              >โหลดรายการใหม่</AppButton
            >
            <template v-if="selected">
              <p class="border-t border-border-subtle pt-md text-sm text-text-secondary">
                ตัวอย่างหน้าสมุดสินค้า
              </p>
              <img
                v-if="edit?.image || selected.image"
                :src="edit?.image || selected.image"
                class="mx-auto max-h-48 max-w-full object-contain"
                alt=""
                referrerpolicy="no-referrer"
              />
              <strong class="wrap-anywhere"
                >{{ selected.name }} · {{ output(selected).price }}</strong
              >
              <AppButton
                variant="secondary"
                @click="shop.featured = shop.featured === selected.id ? '' : selected.id"
                >{{
                  shop.featured === selected.id ? 'กลับไปแนะนำสินค้าใหม่' : 'ใช้เป็นสินค้าแนะนำ'
                }}</AppButton
              >
            </template>
            <a
              v-if="rows.some((p) => p.credit)"
              class="text-xs text-text-secondary underline"
              href="https://itemshop.gg/discord"
              target="_blank"
              rel="noopener noreferrer"
              >itemshop.gg</a
            >
          </div>
        </FeatureSettingsCard>
      </template>
    </FeatureSettingsLayout>
  </div>
</template>
