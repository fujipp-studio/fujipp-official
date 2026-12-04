<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useQueryClient } from '@tanstack/vue-query'
import { clearAccountQueries } from './shared/api/queryClient'
import { useRoute, useRouter } from 'vue-router'

import darkFaviconUrl from './assets/brand/fujipp-mark-tab-dark.svg?url'
import lightFaviconUrl from './assets/brand/fujipp-mark-tab-light.svg?url'
import { AppNavbar } from './shared/layout'
import { AppScrollRail } from './shared/ui'
import { useDesktopSmoothScroll } from './shared/ui/useDesktopSmoothScroll'
import { useWorkPreload } from './features/work/composables/useWorkPreload'
import { useAuthStore, useThemeStore } from './stores'
import { useAdminToolsVisibility } from './features/admin/composables/useAdminToolsVisibility'

const ImpersonationBanner = defineAsyncComponent(
  () => import('./features/auth/ImpersonationBanner.vue'),
)
const AdminTools = defineAsyncComponent(
  () => import('./features/admin/components/AdminTools.vue'),
)
const SeasonalEffects = defineAsyncComponent(
  () => import('./features/seasonal-effects/components/SeasonalEffects.vue'),
)
const seasonalEffectsEnabled = import.meta.env.VITE_PERFORMANCE_AUDIT !== 'true'

const route = useRoute()
const router = useRouter()
useDesktopSmoothScroll()
useWorkPreload()
const auth = useAuthStore()
const queryClient = useQueryClient()
watch(() => `${auth.session?.user?.id}:${auth.impersonation?.token ?? ''}`, () => clearAccountQueries(queryClient), { flush: 'sync' })
const theme = useThemeStore()
const { currentUser, initialized, isAuthenticated } = storeToRefs(auth)
const { isDarkTheme } = storeToRefs(theme)
const themeFaviconUrls = new Map([
  ['dark', darkFaviconUrl],
  ['light', lightFaviconUrl],
])
const { visible: adminToolsVisible, initialize: initializeAdminToolsVisibility } = useAdminToolsVisibility()
const activeNavigationItem = computed(() => {
  if (route.path === '/privacy') return ''
  if (route.path === '/about') return 'About'
  if (route.path === '/resume' || route.path === '/resume/' || route.path === '/resume.pdf') return 'Resume'
  if (route.path === '/account') return 'Account'
  if (route.path.startsWith('/work')) return 'Portfolio'
  if (route.path.startsWith('/store')) return 'Store'
  if (route.path.startsWith('/my-bot')) return 'My bot'
  return 'Home'
})

onMounted(initializeAdminToolsVisibility)

watch(
  isDarkTheme,
  (dark) => {
    const activeTheme = dark ? 'dark' : 'light'
    const href = themeFaviconUrls.get(activeTheme)
    if (!href) return
    const themedHref = new URL(href, window.location.href)
    themedHref.searchParams.set('theme', activeTheme)

    document.querySelectorAll<HTMLLinkElement>('[data-theme-favicon]').forEach((favicon) => {
      favicon.remove()
    })
    const favicon = document.createElement('link')
    favicon.rel = 'icon'
    favicon.type = 'image/svg+xml'
    favicon.setAttribute('sizes', 'any')
    favicon.href = themedHref.href
    favicon.dataset.themeFavicon = activeTheme
    document.head.append(favicon)
  },
  { immediate: true },
)

watch(
  [initialized, isAuthenticated, currentUser, () => route.fullPath],
  async ([ready, authenticated, user]) => {
    if (!ready) return
    if (
      import.meta.env.VITE_PERFORMANCE_AUDIT === 'true' &&
      route.path.startsWith('/store')
    ) {
      return
    }
    const requiresAuth = route.matched.some((record) => record.meta.requiresAuth)
    const roles = route.matched.flatMap((record) => record.meta.roles ?? [])
    const unauthorized = roles.length > 0 && (!user || !roles.includes(user.role))
    if ((requiresAuth && !authenticated) || unauthorized) {
      await router.replace({
        name: 'home',
        query: route.query.locale === 'th' ? { locale: 'th' } : {},
      })
    }
  },
  { immediate: true },
)
</script>

<template>
  <ImpersonationBanner v-if="auth.impersonation" />
  <AppNavbar :style="auth.impersonation ? { position: 'relative' } : undefined" v-if="!route.meta.hideGlobalNavbar" :active-item="activeNavigationItem" />
  <AppScrollRail />
  <RouterView :key="`${currentUser?.id ?? 'guest'}:${auth.impersonation?.token ?? ''}`" />
  <SeasonalEffects v-if="!route.meta.hideGlobalNavbar && seasonalEffectsEnabled" />
  <AdminTools v-if="currentUser?.role === 'ADMIN' && adminToolsVisible && !route.meta.hideGlobalNavbar" />
</template>
