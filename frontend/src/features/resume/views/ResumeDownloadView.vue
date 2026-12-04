<script setup lang="ts">
import { onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { resumeDownloadUrl } from '../api'
const { t } = useI18n()
onMounted(() => window.location.replace(resumeDownloadUrl))
</script>
<template>
  <main class="page-container min-h-screen space-y-md pt-24 text-text-primary">
    <h1 class="text-heading-h1">{{ t('resume.download') }}</h1>
    <a :href="resumeDownloadUrl" class="underline">{{ t('resume.download') }}</a>
  </main>
</template>
