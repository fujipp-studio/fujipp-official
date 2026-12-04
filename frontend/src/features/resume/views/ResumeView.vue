<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Download, ExternalLink, FileText } from 'lucide-vue-next'
import { AppButton } from '@/shared/ui'
import ResumePdfViewer from '../components/ResumePdfViewer.vue'
import { fetchResume, fetchResumePdf, type ResumeDocument } from '../api'

const { t } = useI18n()
const document = ref<ResumeDocument>()
const pdfUrl = ref('')
const loading = ref(false)
const error = ref(false)
const controller = new AbortController()
async function load() {
  if (loading.value) return
  loading.value = true
  error.value = false
  try {
    const metadata = await fetchResume(controller.signal)
    const blob = await fetchResumePdf(controller.signal)
    if (controller.signal.aborted) return
    if (pdfUrl.value) URL.revokeObjectURL(pdfUrl.value)
    pdfUrl.value = URL.createObjectURL(blob)
    document.value = metadata
  } catch {
    if (!controller.signal.aborted) error.value = true
  } finally {
    loading.value = false
  }
}
onMounted(() => void load())
onBeforeUnmount(() => {
  controller.abort()
  if (pdfUrl.value) URL.revokeObjectURL(pdfUrl.value)
})
</script>

<template>
  <main class="min-h-screen bg-bg-default pt-24 text-text-primary desktop:pt-28">
    <div class="page-container space-y-xl pb-5xl">
      <header class="flex flex-wrap items-end justify-between gap-lg">
        <div class="space-y-sm">
          <p class="flex items-center gap-xs text-label-medium text-text-secondary">
            <FileText class="size-icon-16" aria-hidden="true" />{{ t('resume.eyebrow') }}
          </p>
          <h1 class="text-heading-h1">Anawat Boripakhirun</h1>
          <p class="text-body-large text-text-secondary">
            {{ document?.title ?? t('resume.title') }}
          </p>
        </div>
        <div class="flex flex-wrap gap-sm">
          <AppButton href="/resume.pdf" variant="secondary" class="!w-auto">
            <Download class="size-icon-16" aria-hidden="true" />{{ t('resume.download') }}
          </AppButton>
          <AppButton v-if="pdfUrl" :href="pdfUrl" target="_blank" rel="noopener" variant="secondary" class="!w-auto">
            <ExternalLink class="size-icon-16" aria-hidden="true" />{{ t('resume.open') }}
          </AppButton>
        </div>
      </header>
      <p class="text-body-small text-text-secondary">{{ t('resume.viewerHelp') }}</p>
      <p v-if="loading" role="status">{{ t('resume.loading') }}</p>
      <div
        v-if="error"
        role="alert"
        class="space-y-md rounded-lg border border-error-border bg-error-bg p-lg text-error-text"
      >
        <p>{{ t('resume.loadError') }}</p>
        <AppButton class="!w-auto" variant="secondary" @click="load">{{
          t('resume.retry')
        }}</AppButton>
      </div>
      <ResumePdfViewer v-if="pdfUrl" :src="pdfUrl" @retry="load" />
    </div>
  </main>
</template>
