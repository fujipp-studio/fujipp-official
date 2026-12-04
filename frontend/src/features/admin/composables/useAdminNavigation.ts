import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Bot, Cpu, FileText, HeartHandshake, LayoutDashboard, PackageOpen, Sparkles, Users } from 'lucide-vue-next'

export function useAdminNavigation() {
  const { t, locale } = useI18n()
  const destination = (path: string) => ({
    path,
    query: locale.value === 'th' ? { locale: 'th' } : {},
  })
  const modules = computed(() => [
    { id: 'resume', title: t('resume.adminTitle'), description: t('resume.adminDescription'), icon: FileText, path: '/admin/resume' },
    {
      id: 'seasonal-effects',
      title: t('admin.seasonal.title'),
      description: t('admin.seasonal.description'),
      icon: Sparkles,
      path: '/admin/seasonal-effects',
    },
    {
      id: 'users',
      title: t('admin.dashboard.usersMenu'),
      description: t('admin.page.usersDescription'),
      icon: Users,
      path: '/admin/users',
    },
    {
      id: 'packages',
      title: t('admin.dashboard.packagesMenu'),
      description: t('admin.page.featureDescription'),
      icon: PackageOpen,
      path: '/admin/packages',
    },
    {
      id: 'runtime',
      title: t('admin.dashboard.runtimeMenu'),
      description: t('admin.page.runtimeDescription'),
      icon: Cpu,
      path: '/admin/runtime',
    },
    {
      id: 'bots',
      title: t('admin.dashboard.botsMenu'),
      description: t('admin.page.botsDescription'),
      icon: Bot,
      path: '/admin/bots',
    },
    {
      id: 'donations',
      title: t('admin.dashboard.donationsMenu'),
      description: t('admin.donations.description'),
      icon: HeartHandshake,
      path: '/admin/donations',
    },
  ])
  const items = computed(() => [
    {
      id: 'main',
      title: t('admin.sections.overview'),
      description: t('admin.navigation.overviewDescription'),
      icon: LayoutDashboard,
      path: '/admin',
    },
    ...modules.value,
  ])

  return { modules, items, destination }
}
