<script setup lang="ts">
import { computed, ref } from 'vue'
import { defaults, quote, settings, type Shop } from '../config/catalog'
import FeatureSettingToggle from './FeatureSettingToggle.vue'
import AppButton from '@/shared/ui/buttons/AppButton.vue'
const shop = defineModel<Shop>({ required: true })
const props = defineProps<{ types: string[]; rate: number }>()
const sample = ref(5.99)
const result = computed(() =>
  quote(
    {
      price: sample.value + ' USD',
      nitro: sample.value + ' USD',
      type: shop.value.types[0] ?? '',
      usdThb: props.rate,
    },
    shop.value,
  ),
)
const error = computed(() => {
  try {
    settings(shop.value)
    return ''
  } catch (e) {
    return (e as Error).message
  }
})
</script>
<template>
  <div class="grid min-w-0 gap-lg">
    <FeatureSettingToggle
      v-model="shop.enabled"
      label="คำนวณราคาขายอัตโนมัติ"
      description="ราคาที่กำหนดรายชิ้นมีผลก่อนตารางนี้เสมอ"
    />
    <div class="grid gap-md tablet:grid-cols-2">
      <label
        >ฐานราคา Discord<select v-model="shop.base" class="field-control mt-xs h-11">
          <option value="regular">ราคาปกติ</option>
          <option value="nitro">ราคา Nitro</option>
          <option value="sale">ราคาลด ถ้าไม่มีใช้ปกติ</option>
        </select></label
      >
      <label
        >ไม่มี Nitro บวกเพิ่ม (บาท)<input
          v-model.number="shop.fee"
          class="field-control mt-xs h-11"
          type="number"
          min="0"
      /></label>
      <label
        >บาทต่อ USD · 0 ใช้เรทอัตโนมัติ<input
          v-model.number="shop.rate"
          class="field-control mt-xs h-11"
          type="number"
          min="0"
          step="0.01"
      /></label>
      <label
        >ยอมให้คลาดเคลื่อน (%)<input
          v-model.number="shop.tolerance"
          class="field-control mt-xs h-11"
          type="number"
          min="0"
          max="25"
      /></label>
    </div>
    <fieldset>
      <legend class="mb-sm font-semibold">หมวดที่ใช้ตารางราคา</legend>
      <div class="flex flex-wrap gap-md">
        <label v-for="type in types" :key="type"
          ><input v-model="shop.types" type="checkbox" :value="type" /> {{ type }}</label
        >
      </div>
    </fieldset>
    <div class="rounded-lg bg-bg-surface-subtle p-md">
      <label
        >ทดลองราคา USD<input
          v-model.number="sample"
          type="number"
          min="0"
          step="0.01"
          class="field-control mt-xs h-11"
      /></label>
      <p class="mt-sm text-sm text-text-secondary">
        เรทจากฟีด {{ rate || 'ยังไม่มี' }} · ใช้คู่ USD ที่ตั้งไว้ก่อน
        หากไม่มีจึงเทียบขั้นที่ใกล้ที่สุด ราคาประมาณอาจต่างจาก Discord
      </p>
      <p class="mt-sm font-semibold" role="status">
        {{
          !result
            ? 'ปิดการคำนวณหรือยังไม่ได้เลือกหมวด'
            : result.nitro
              ? (result.estimated ? 'ประมาณ ' : '') +
                result.basis +
                ' บาท → ขั้น ' +
                result.tier +
                ' · มี Nitro ' +
                result.nitro +
                ' · ไม่มี Nitro ' +
                result.price
              : 'ไม่ตรงขั้นราคา · สอบถามราคา'
        }}
      </p>
    </div>
    <p v-if="error" role="alert" class="text-error-text">{{ error }}</p>
    <div class="grid gap-sm">
      <div class="grid grid-cols-[1fr_1fr_1fr_1fr_2rem] gap-xs text-xs text-text-secondary">
        <span>USD</span><span>บาทไทย</span><span>มี Nitro</span><span>ไม่มี Nitro</span>
      </div>
      <div
        v-for="(tier, i) in shop.tiers"
        :key="i"
        class="grid grid-cols-[1fr_1fr_1fr_1fr_2rem] items-center gap-xs"
      >
        <input
          class="field-control h-11 min-w-0 px-xs"
          type="number"
          min="0"
          step=".01"
          placeholder="อัตโนมัติ"
          :value="tier.usd || ''"
          :aria-label="'USD ขั้น ' + (i + 1)"
          @input="tier.usd = Number(($event.target as HTMLInputElement).value)"
        />
        <input
          v-model.number="tier.thb"
          class="field-control h-11 min-w-0 px-xs"
          type="number"
          min="1"
          :aria-label="'บาทไทยขั้น ' + (i + 1)"
        />
        <input
          v-model.number="tier.shop"
          class="field-control h-11 min-w-0 px-xs"
          type="number"
          min="1"
          :aria-label="'ขาย Nitro ขั้น ' + (i + 1)"
        />
        <span class="text-center">{{ Number(tier.shop) + Number(shop.fee) }}</span>
        <button
          type="button"
          class="h-11 text-xl"
          :aria-label="'ลบขั้น ' + (i + 1)"
          @click="shop.tiers.splice(i, 1)"
        >
          ×
        </button>
      </div>
    </div>
    <div class="flex flex-wrap gap-sm">
      <AppButton @click="shop.tiers.push({ thb: 0, shop: 0 })">เพิ่มขั้นราคา</AppButton
      ><AppButton variant="secondary" @click="shop.tiers = defaults().tiers"
        >คืนตารางเริ่มต้น</AppButton
      >
    </div>
  </div>
</template>
