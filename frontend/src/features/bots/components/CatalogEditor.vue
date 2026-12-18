<script setup lang="ts">
import { computed, ref } from 'vue'
import { parseCatalog, type CatalogRow } from '../config/catalog'
const props = defineProps<{ modelValue: string; edits: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [string] }>()
const query = ref('')
const error = ref('')
const preview = computed(() => {
  try {
    return { rows: parseCatalog(props.modelValue, props.edits), error: '' }
  } catch (e) {
    return { rows: [], error: String(e) }
  }
})
const filtered = computed(() =>
  preview.value.rows.filter((p) =>
    [p.id, p.collection, p.name, p.type, ...(p.aliases ?? [])]
      .join(' ')
      .toLowerCase()
      .includes(query.value.toLowerCase()),
  ),
)
function set(rows: CatalogRow[]) {
  emit('update:modelValue', JSON.stringify(rows, null, 2))
}
async function upload(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    if (file.size > 4000000) throw Error('ไฟล์ใหญ่เกิน 4 MB')
    const data = await file.text()
    const incoming = parseCatalog(data, props.edits)
    if (props.edits) {
      const merged = new Map(parseCatalog(props.modelValue, true).map((p) => [p.id, p]))
      for (const row of incoming) merged.set(row.id, { ...merged.get(row.id), ...row })
      set(parseCatalog(JSON.stringify([...merged.values()]), true))
    } else set(incoming)
    error.value = ''
  } catch (e) {
    error.value = String(e)
  }
  input.value = ''
}
function toggle(row: CatalogRow) {
  set(preview.value.rows.map((p) => (p.id === row.id ? { ...p, hidden: !p.hidden } : p)))
}
</script>
<template>
  <section class="grid min-w-0 grid-cols-1 gap-md wrap-anywhere">
    <div class="flex flex-wrap items-center justify-between gap-sm">
      <h3 class="text-lg font-semibold">
        {{ edits ? 'ปรับแต่งรายสินค้า' : 'นำเข้าสินค้าของร้าน' }}
      </h3>
      <span class="text-sm text-text-secondary">{{ preview.rows.length }} รายการ</span>
    </div>
    <p class="text-sm text-text-secondary">
      {{
        edits
          ? 'นำเข้าไฟล์ราคาเดิมหรือแก้ไข JSON ขั้นสูง ระบบรวมตาม id และเก็บชื่อย่อกับรูปที่ไม่ได้แก้ไว้'
          : 'เปิด “ใช้รายการที่นำเข้า” เพื่อใช้สินค้าชุดนี้ ไฟล์ใหม่จะแทนรายการในช่องด้านล่างเมื่อกดบันทึก'
      }}
    </p>
    <input
      type="file"
      class="min-w-0 w-full max-w-full"
      accept="application/json,.json"
      :aria-label="edits ? 'นำเข้า JSON ราคาหรือการปรับแต่ง' : 'เลือกไฟล์สินค้า JSON'"
      @change="upload"
    />
    <textarea
      :value="modelValue"
      :aria-label="edits ? 'รายการปรับแต่ง' : 'ข้อมูลสินค้า JSON'"
      class="field-control min-h-32 resize-y py-sm font-mono text-sm"
      rows="6"
      @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
    />
    <p v-if="preview.error || error" role="alert" class="text-error-text">
      {{ error || preview.error }}
    </p>
    <template v-if="preview.rows.length && !edits">
      <input
        v-model="query"
        type="search"
        class="field-control h-11"
        aria-label="ค้นหาในรายการ"
        placeholder="ค้นหาชื่อ ชื่อย่อ หมวดหมู่ หรือเซ็ต"
      />
      <div class="grid grid-cols-1 gap-sm tablet:grid-cols-2 desktop:grid-cols-3">
        <article
          v-for="p of filtered.slice(0, 12)"
          :key="p.id"
          class="rounded-lg border border-border-subtle p-md"
        >
          <img
            v-if="p.image || p.animation"
            :src="p.image || p.animation"
            :alt="p.name || p.id"
            loading="lazy"
            referrerpolicy="no-referrer"
            class="h-24 w-full object-contain"
          />
          <strong>{{ p.name || p.id }}</strong>
          <p class="text-sm text-text-secondary">
            {{ p.collection }} · {{ p.type }} · {{ p.price }}
          </p>
          <button type="button" class="mt-sm underline" @click="toggle(p)">
            {{ p.hidden ? 'แสดงสินค้า' : 'ซ่อนสินค้า' }}
          </button>
        </article>
      </div>
      <small v-if="filtered.length > 12"
        >แสดง 12 จาก {{ filtered.length }} รายการ ใช้ช่องค้นหาเพื่อเจาะจงสินค้า</small
      >
    </template>
  </section>
</template>
