<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores'
import { apiFetch, authenticatedHeaders, backendUrl, readJson } from '@/shared/api/http'
import AppButton from '@/shared/ui/buttons/AppButton.vue'
import { useFeatureEditor } from '../composables/featureEditorContext'
import { parseCatalog, patchPrices, thaiPrices, type CatalogRow } from '../config/catalog'

const { values, license } = useFeatureEditor()
const route = useRoute(),
  auth = useAuthStore()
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
const filtered = computed(() => {
  const q = query.value.toLowerCase().trim()
  const overrides = new Map(edits.value?.map((r) => [r.id, r]))
  return rows.value.filter((p) => {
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
const edit = computed(() => edits.value?.find((p) => p.id === selected.value?.id))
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
      {{ error }} <button type="button" class="underline" @click="reload++">ลองอีกครั้ง</button>
    </div>
    <p v-else-if="!rows.length">ยังไม่มีสินค้าที่เปิดขาย</p>
    <template v-else>
      <div class="grid min-w-0 grid-cols-1 gap-md tablet:grid-cols-2">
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
      <div
        v-if="selected"
        class="grid min-w-0 grid-cols-1 gap-md rounded-lg border border-border-subtle p-md"
      >
        <div class="flex flex-wrap items-center gap-md">
          <img
            v-if="selected.image"
            :src="selected.image"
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
      <a
        v-if="rows.some((p) => p.credit)"
        class="text-sm underline"
        href="https://itemshop.gg/discord"
        target="_blank"
        rel="noopener noreferrer"
        >Data from itemshop.gg</a
      >
    </template>
  </section>
</template>
