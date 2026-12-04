<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { FileText } from 'lucide-vue-next'
import { useAuthStore } from '@/stores'
import { AppButton } from '@/shared/ui'
import ResumePdfViewer from '../components/ResumePdfViewer.vue'
import { AdminLayout, AdminPageHeader } from '@/features/admin/components'
import {
  fetchResumeLibrary,
  fetchResumePdf,
  publishResume,
  uploadResume,
  type ResumeLibrary,
} from '../api'

const { t } = useI18n()
const auth = useAuthStore()
const library = ref<ResumeLibrary>()
const selected = ref('')
const title = ref('')
const file = ref<File>()
const input = ref<HTMLInputElement>()
const busy = ref(false)
const error = ref('')
const notice = ref('')
const previewUrl = ref('')
const controller = new AbortController()
function clearPreview() {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = ''
}
async function load() {
  if (!auth.session || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await fetchResumeLibrary(auth.session, controller.signal)
    if (controller.signal.aborted) return
    library.value = result
    selected.value = result.activeId
  } catch {
    if (!controller.signal.aborted) error.value = t('resume.loadError')
  } finally {
    busy.value = false
  }
}
function chooseFile(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0]
  error.value = ''
}
async function upload() {
  if (!auth.session || !library.value || busy.value || !file.value) return
  if (
    !title.value.trim() ||
    file.value.size > 8 * 1024 * 1024 ||
    !file.value.name.toLowerCase().endsWith('.pdf')
  ) {
    error.value = t('resume.invalidFile')
    return
  }
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const result = await uploadResume(
      title.value.trim(),
      file.value,
      auth.session,
      controller.signal,
    )
    if (controller.signal.aborted) return
    library.value.documents.unshift(result)
    selected.value = result.id
    clearPreview()
    title.value = ''
    file.value = undefined
    if (input.value) input.value.value = ''
    notice.value = t('resume.uploaded')
  } catch {
    if (!controller.signal.aborted) error.value = t('resume.uploadError')
  } finally {
    busy.value = false
  }
}
async function publish() {
  if (!auth.session || !library.value || !selected.value || busy.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await publishResume(selected.value, auth.session, controller.signal)
    if (controller.signal.aborted) return
    library.value.activeId = selected.value
    notice.value = t('resume.published')
  } catch {
    if (!controller.signal.aborted) error.value = t('resume.publishError')
  } finally {
    busy.value = false
  }
}
async function preview() {
  if (!auth.session || !selected.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const blob = await fetchResumePdf(controller.signal, auth.session, selected.value)
    if (controller.signal.aborted) return
    clearPreview()
    previewUrl.value = URL.createObjectURL(blob)
  } catch {
    if (!controller.signal.aborted) error.value = t('resume.loadError')
  } finally {
    busy.value = false
  }
}
onMounted(() => void load())
onBeforeUnmount(() => {
  controller.abort()
  clearPreview()
})
</script>

<template>
  <AdminLayout>
    <div class="space-y-xl" :aria-busy="busy">
      <AdminPageHeader
        :title="t('resume.adminTitle')"
        :description="t('resume.adminDescription')"
        :icon="FileText"
      />
      <div class="flex flex-wrap gap-md text-body-small">
        <a href="/resume" target="_blank" rel="noopener" class="underline">{{
          t('resume.viewPublic')
        }}</a>
        <a href="/resume.pdf" class="underline">{{ t('resume.download') }}</a>
      </div>
      <p v-if="error" role="alert" class="rounded-md bg-error-bg p-md text-error-text">
        {{ error }}
      </p>
      <p v-if="notice" role="status" class="rounded-md bg-bg-surface p-md text-text-primary">
        {{ notice }}
      </p>
      <p v-if="busy" role="status">{{ t('resume.loading') }}</p>
      <AppButton
        v-if="!library"
        class="!w-auto"
        variant="secondary"
        :disabled="busy"
        @click="load"
        >{{ t('resume.retry') }}</AppButton
      >
      <template v-if="library">
        <form class="resume-panel space-y-md" @submit.prevent="publish">
          <h2 class="text-heading-h3">{{ t('resume.activeTitle') }}</h2>
          <p class="text-body-small text-text-secondary">{{ t('resume.publishHelp') }}</p>
          <label for="resume-selection" class="block text-label-large">{{
            t('resume.choose')
          }}</label>
          <select
            id="resume-selection"
            v-model="selected"
            :disabled="busy"
            class="resume-input"
            @change="clearPreview"
          >
            <option v-for="item in library.documents" :key="item.id" :value="item.id">
              {{ item.title }}{{ item.id === library.activeId ? ` — ${t('resume.active')}` : '' }}
            </option>
          </select>
          <div class="flex flex-wrap gap-sm">
            <AppButton
              class="!w-auto"
              variant="secondary"
              :disabled="busy || !selected"
              @click="preview"
              >{{ t('resume.preview') }}</AppButton
            >
            <AppButton
              class="!w-auto"
              type="submit"
              :disabled="busy || !selected || selected === library.activeId"
              >{{ t('resume.publish') }}</AppButton
            >
          </div>
        </form>
        <ResumePdfViewer v-if="previewUrl" :src="previewUrl" @retry="preview" />
        <form class="resume-panel space-y-md" @submit.prevent="upload">
          <h2 class="text-heading-h3">{{ t('resume.uploadTitle') }}</h2>
          <p class="text-body-small text-text-secondary">{{ t('resume.uploadHelp') }}</p>
          <label for="resume-title" class="block text-label-large">{{
            t('resume.documentTitle')
          }}</label>
          <input
            id="resume-title"
            v-model="title"
            class="resume-input"
            maxlength="120"
            required
            :disabled="busy"
          />
          <label for="resume-file" class="block text-label-large">{{ t('resume.pdfFile') }}</label>
          <input
            id="resume-file"
            ref="input"
            class="resume-input"
            type="file"
            accept="application/pdf,.pdf"
            required
            :disabled="busy"
            @change="chooseFile"
          />
          <AppButton type="submit" class="!w-auto" :disabled="busy || !file || !title.trim()">{{
            t('resume.upload')
          }}</AppButton>
        </form>
      </template>
    </div>
  </AdminLayout>
</template>

<style scoped>
.resume-panel {
  padding: var(--space-lg);
  border: 1px solid var(--semantic-color-border-border-default);
  border-radius: var(--radius-lg);
  background: var(--semantic-color-background-bg-surface);
}
.resume-input {
  display: block;
  width: 100%;
  min-width: 0;
  padding: var(--space-sm) var(--space-md);
  border: 1px solid var(--semantic-color-border-border-default);
  border-radius: var(--radius-md);
  color: var(--semantic-color-text-text-primary);
  background: var(--semantic-color-background-bg-default);
}
.resume-input:focus-visible {
  outline: 2px solid var(--semantic-color-action-borders-border-focus);
  outline-offset: 2px;
}
</style>
