<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
  type PDFDocumentLoadingTask,
  type RenderTask,
} from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { AppButton } from '@/shared/ui'

const props = defineProps<{ src: string }>()
const emit = defineEmits<{ retry: [] }>()
const { t } = useI18n()
GlobalWorkerOptions.workerSrc = workerUrl
const container = ref<HTMLDivElement>()
const canvas = ref<HTMLCanvasElement>()
const pageNumber = ref(1)
const pageCount = ref(0)
const text = ref('')
const busy = ref(false)
const error = ref(false)
let document: PDFDocumentProxy | undefined
let loadingTask: PDFDocumentLoadingTask | undefined
let rendering: RenderTask | undefined
let observer: ResizeObserver | undefined
let revision = 0
let frame = 0
let disposed = false

async function render() {
  if (!document || !container.value || !canvas.value) return
  const current = ++revision
  const previous = rendering
  rendering?.cancel()
  busy.value = true
  error.value = false
  try {
    await previous?.promise.catch(() => {})
    const page = await document.getPage(pageNumber.value)
    if (disposed || current !== revision || !canvas.value || !container.value) return
    const width = container.value.clientWidth
    if (!width) return
    const scale = width / page.getViewport({ scale: 1 }).width
    const viewport = page.getViewport({ scale: scale * Math.min(window.devicePixelRatio || 1, 2) })
    canvas.value.width = Math.ceil(viewport.width)
    canvas.value.height = Math.ceil(viewport.height)
    rendering = page.render({ canvas: canvas.value, viewport })
    await rendering.promise
    const content = await page.getTextContent()
    if (disposed || current !== revision) return
    text.value = content.items.map((item) => ('str' in item ? item.str : '')).join(' ')
  } catch (cause) {
    if (
      !disposed &&
      current === revision &&
      !(cause instanceof Error && cause.name === 'RenderingCancelledException')
    )
      error.value = true
  } finally {
    if (current === revision) busy.value = false
  }
}
async function load() {
  ++revision
  rendering?.cancel()
  document = undefined
  pageCount.value = 0
  pageNumber.value = 1
  text.value = ''
  busy.value = true
  error.value = false
  const previous = loadingTask
  const task = getDocument({ url: props.src })
  loadingTask = task
  void previous?.destroy()
  try {
    const result = await task.promise
    if (disposed || loadingTask !== task) return
    document = result
    pageCount.value = result.numPages
    await nextTick()
    await render()
  } catch {
    if (!disposed && loadingTask === task) {
      error.value = true
      busy.value = false
    }
  }
}
watch(
  () => props.src,
  () => void load(),
)
watch(pageNumber, () => {
  text.value = ''
  void render()
})
onMounted(() => {
  observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => void render())
  })
  if (container.value) observer.observe(container.value)
  void load()
})
onBeforeUnmount(() => {
  disposed = true
  ++revision
  cancelAnimationFrame(frame)
  observer?.disconnect()
  rendering?.cancel()
  void loadingTask?.destroy()
})
</script>

<template>
  <section class="pdf-reader space-y-md" :aria-label="t('resume.viewerTitle')" :aria-busy="busy">
    <div class="flex flex-wrap items-center justify-between gap-sm">
      <AppButton
        class="!w-auto"
        variant="secondary"
        :disabled="busy || pageNumber <= 1"
        @click="pageNumber--"
        >{{ t('resume.previous') }}</AppButton
      >
      <p v-if="pageCount" role="status" class="text-label-medium">
        {{ t('resume.pageCount', { page: pageNumber, count: pageCount }) }}
      </p>
      <AppButton
        class="!w-auto"
        variant="secondary"
        :disabled="busy || pageNumber >= pageCount"
        @click="pageNumber++"
        >{{ t('resume.next') }}</AppButton
      >
    </div>
    <p v-if="busy" role="status">{{ t('resume.loading') }}</p>
    <div v-if="error" role="alert" class="space-y-sm text-error-text">
      <p>{{ t('resume.loadError') }}</p>
      <AppButton class="!w-auto" variant="secondary" @click="emit('retry')">{{
        t('resume.retry')
      }}</AppButton>
    </div>
    <div ref="container" class="pdf-reader__page">
      <canvas ref="canvas" aria-hidden="true" class="pdf-reader__canvas" />
      <p class="sr-only">{{ text }}</p>
    </div>
  </section>
</template>

<style scoped>
.pdf-reader {
  padding: var(--space-md);
  border: 1px solid var(--semantic-color-border-border-default);
  border-radius: var(--radius-lg);
  background: var(--semantic-color-background-bg-surface);
}
.pdf-reader__page {
  width: 100%;
  max-width: var(--layout-content-max-width);
  margin-inline: auto;
}
.pdf-reader__canvas {
  display: block;
  width: 100%;
  height: auto;
}
</style>
