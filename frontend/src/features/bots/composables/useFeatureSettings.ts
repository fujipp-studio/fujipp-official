import {
  priceReaderConfigCopy,
  priceReaderPresentationCopy,
  presentationModeOptions,
  componentStyleOptions,
  componentStyles,
  variableDescriptions,
  coFeatureCatalog,
} from '../config/feature-editor'
import { parseMessageSets, validateMessageSets } from '../config/message-sets'
import { clone, invalidActionRowPath } from '../models/presentation'
import { memberSpendingPresentationCopy } from '../config/member-spending'
import { walletPresentationCopy } from '../config/wallet-topup'
import { parseReviewList, reviewCreditListKeys } from '../config/review-credit'
import type { PermissionCommandFeature } from '../config/permission-commands'
import { usePresentationEditor } from './usePresentationEditor'
import { useBotSettingsData } from '../composables/useBotSettingsData'
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import {
  fetchFeatureConfiguration,
  updateFeatureConfiguration,
  type FeatureConfiguration,
  type FeatureConfigValue,
  type FeatureLicense,
} from '@/features/bots/api'
import {
  fetchAdminFeatureConfiguration,
  updateAdminFeatureConfiguration,
} from '@/features/admin/api/bots'
import { useAuthStore } from '../../../stores'

export function useFeatureSettings() {
  type EditableValue = string | number | boolean

  const route = useRoute()
  const router = useRouter()
  const authStore = useAuthStore()
  const { session, initialized } = storeToRefs(authStore)
  const { locale, t } = useI18n()

  const text = (english: string, thai: string) => (locale.value === 'th' ? thai : english)

  const licenseId = computed(() => String(route.params.licenseId ?? ''))
  const flowBotId = computed(() => String(route.params.botId ?? ''))
  const inBotSettingsFlow = computed(() => Boolean(flowBotId.value))
  const adminMode = computed(() => route.path.startsWith('/admin/bots/'))

  const isRobloxPayoutFeature = computed(() => {
    const code = license.value?.featureCode
    return code === 'roblox-robux-payout' || 'ROBLOX_GROUPS' in values.value
  })
  const isRobloxPayoutV2 = computed(
    () =>
      isRobloxPayoutFeature.value &&
      (license.value?.version.startsWith('2.') || license.value?.version.startsWith('3.')),
  )
  const isRobloxPayoutV3 = computed(
    () => isRobloxPayoutFeature.value && license.value?.version.startsWith('3.'),
  )
  const isWalletTopupFeature = computed(() => license.value?.featureCode === 'wallet-topup')
  const isPriceReaderFeature = computed(() => license.value?.featureCode === 'price-reader')
  const isMemberSpendingFeature = computed(() => license.value?.featureCode === 'member-spending')
  const isRuntimeAlertFeature = computed(
    () => license.value?.featureCode === 'runtime-expiry-alert',
  )
  const isMessageTriggersFeature = computed(
    () => license.value?.featureCode === 'channel-message-triggers',
  )
  const isShopStatusFeature = computed(() => license.value?.featureCode === 'shop-status')
  const isMessageSetsFeature = computed(() => license.value?.featureCode === 'message-sets')
  const messageSets = computed(() => parseMessageSets(String(values.value.MESSAGE_SETS ?? '[]')))
  const isPaymentTriggerFeature = computed(() => license.value?.featureCode === 'payment-trigger')
  const usesPresentationDesigner = computed(
    () =>
      license.value?.featureCode === 'discord-shop-catalog' ||
      license.value?.featureCode === 'role-shop' ||
      license.value?.featureCode === 'ticket' ||
      isWalletTopupFeature.value ||
      isRobloxPayoutFeature.value ||
      isPriceReaderFeature.value ||
      isMessageTriggersFeature.value ||
      isPaymentTriggerFeature.value ||
      isMessageSetsFeature.value ||
      isShopStatusFeature.value,
  )
  const isWalletPanelCommand = (key: string) =>
    isWalletTopupFeature.value && key === 'PANEL_COMMAND_NAME'

  function robuxPanelRows() {
    if (!isRobloxPayoutV3.value) return []
    try {
      const rows = JSON.parse(String(values.value.ROBUX_PANELS ?? '[]'))
      if (!Array.isArray(rows) || !rows.length)
        return [{ name: 'Main Panel', presentationSlot: 'panel_1' }]
      return rows.slice(0, 25).map((row, index) => ({
        name:
          row && typeof row === 'object'
            ? String(Reflect.get(row, 'name') ?? `Panel ${index + 1}`)
            : `Panel ${index + 1}`,
        presentationSlot:
          row &&
          typeof row === 'object' &&
          /^panel_(?:[1-9]|1\d|2[0-5])$/.test(String(Reflect.get(row, 'presentationSlot') ?? ''))
            ? String(Reflect.get(row, 'presentationSlot'))
            : `panel_${index + 1}`,
      }))
    } catch {
      return [{ name: 'Main Panel', presentationSlot: 'panel_1' }]
    }
  }

  function robuxPanelSlotIndex(slotKey: string) {
    const match = slotKey.match(/^panel_(\d+)$/)
    return match ? Number(match[1]) - 1 : -1
  }

  function presentationSlotLabel(slot: FeatureConfiguration['presentations'][number]) {
    if (isShopStatusFeature.value)
      return slot.key === 'shop_open'
        ? text('Shop open', 'เปิดร้าน')
        : text('Shop closed', 'ปิดร้าน')
    if (isMessageSetsFeature.value)
      return messageSets.value.find((set) => set.presentationSlot === slot.key)?.name ?? slot.label
    if (isMessageTriggersFeature.value && /^template_(?:[1-9]|10)$/.test(slot.key)) {
      const number = slot.key.slice('template_'.length)
      return text(`Message template ${number}`, `Template ข้อความ ${number}`)
    }
    const panelIndex = robuxPanelSlotIndex(slot.key)
    if (isRobloxPayoutV3.value && panelIndex >= 0) {
      return (
        robuxPanelRows().find((panel) => panel.presentationSlot === slot.key)?.name ??
        `Panel ${panelIndex + 1}`
      )
    }
    const copy = isRobloxPayoutFeature.value
      ? robloxCopy.value?.robloxPresentationCopy[slot.key]
      : isPriceReaderFeature.value
        ? priceReaderPresentationCopy[slot.key]
        : isMemberSpendingFeature.value
          ? memberSpendingPresentationCopy[slot.key]
          : isWalletTopupFeature.value
            ? walletPresentationCopy[slot.key]
            : isPaymentTriggerFeature.value
              ? paymentLayout.value?.paymentTriggerPresentationCopy[slot.key]
              : undefined
    return copy ? text(...copy.label) : slot.label
  }
  function presentationSlotDescription(slot: FeatureConfiguration['presentations'][number]) {
    if (isShopStatusFeature.value)
      return text(
        'Announcement sent after changing shop permissions.',
        'ประกาศที่ส่งหลังปรับสิทธิ์ห้องตามสถานะร้าน',
      )
    if (isMessageSetsFeature.value)
      return text('Message sent by the selected SET.', 'ข้อความที่ส่งเมื่อเลือก SET นี้')
    if (isMessageTriggersFeature.value) {
      return text(
        'Reusable message for channel creation and administrator triggers.',
        'ข้อความที่ใช้ร่วมกันได้กับกฎสร้างห้องและข้อความแอดมิน',
      )
    }
    const panelIndex = robuxPanelSlotIndex(slot.key)
    if (isRobloxPayoutV3.value && panelIndex >= 0) {
      const panelName =
        robuxPanelRows().find((panel) => panel.presentationSlot === slot.key)?.name ??
        `Panel ${panelIndex + 1}`
      return text(
        `Message design used only by ${panelName}.`,
        `รูปแบบข้อความที่ใช้เฉพาะกับ ${panelName}`,
      )
    }
    const copy = isRobloxPayoutFeature.value
      ? robloxCopy.value?.robloxPresentationCopy[slot.key]
      : isPriceReaderFeature.value
        ? priceReaderPresentationCopy[slot.key]
        : isMemberSpendingFeature.value
          ? memberSpendingPresentationCopy[slot.key]
          : isWalletTopupFeature.value
            ? walletPresentationCopy[slot.key]
            : isPaymentTriggerFeature.value
              ? paymentLayout.value?.paymentTriggerPresentationCopy[slot.key]
              : undefined
    return copy ? text(...copy.description) : slot.description
  }
  function configFieldLabel(field: FeatureConfiguration['fields'][number]) {
    if (isRobloxPayoutV3.value && field.key === 'ROBUX_RATE') {
      return text('Default Robux rate', 'อัตรา Robux เริ่มต้น')
    }
    const copy = isWalletTopupFeature.value
      ? walletCopy.value?.[field.key]
      : isRobloxPayoutFeature.value
        ? robloxCopy.value?.robloxConfigCopy[field.key]
        : isPriceReaderFeature.value
          ? priceReaderConfigCopy[field.key]
          : undefined
    return copy ? text(...copy.label) : field.label
  }
  function configFieldDescription(field: FeatureConfiguration['fields'][number]) {
    if (isRobloxPayoutV3.value && field.key === 'ROBUX_RATE') {
      return text(
        'Fallback used only when an upgraded group has no group-specific rate.',
        'ใช้เป็นค่าเริ่มต้นเฉพาะกลุ่มที่อัปเกรดมาและยังไม่มี Rate ของตัวเอง',
      )
    }
    const copy = isWalletTopupFeature.value
      ? walletCopy.value?.[field.key]
      : isRobloxPayoutFeature.value
        ? robloxCopy.value?.robloxConfigCopy[field.key]
        : isPriceReaderFeature.value
          ? priceReaderConfigCopy[field.key]
          : undefined
    return copy ? text(...copy.description) : field.description
  }

  const isRobloxGroupField = (key: string) => {
    return (
      isRobloxPayoutFeature.value &&
      (key === 'ROBLOX_GROUPS' || key === 'ROBLOX_CREDENTIALS' || key === 'ROBUX_PANELS')
    )
  }

  const robloxCredentialsConfigured = computed(() => {
    return (
      configuration.value?.fields.find((f) => f.key === 'ROBLOX_CREDENTIALS')?.configured ?? false
    )
  })
  const presentationMode = computed<'EMBED' | 'COMPONENTS_V2' | null>(() => {
    if (
      route.name === 'feature-embed-settings' ||
      route.name === 'bot-feature-embed-settings' ||
      route.name === 'admin-bot-feature-embed-settings'
    )
      return 'EMBED'
    if (
      route.name === 'feature-components-v2-settings' ||
      route.name === 'bot-feature-components-v2-settings' ||
      route.name === 'admin-bot-feature-components-v2-settings'
    )
      return 'COMPONENTS_V2'
    return null
  })
  const pageSections = computed(() =>
    presentationMode.value
      ? [
          {
            id: 'feature-presentation-editor',
            label: t('botSettings.presentationEditor'),
          },
        ]
      : [
          { id: 'feature-config', label: t('botSettings.config') },
          { id: 'feature-presentations', label: t('botSettings.presentations') },
        ],
  )
  const license = ref<FeatureLicense | null>(null)
  const settingsData = useBotSettingsData({ botId: flowBotId, adminMode, licenseId })
  const previewBot = settingsData.bot
  const installedFeatureCodes = ref(new Set<string>())
  const permissionCommandFeatures = ref<PermissionCommandFeature[]>([])
  const configuration = ref<FeatureConfiguration | null>(null)
  const values = ref<Record<string, EditableValue>>({})
  const secrets = ref<Record<string, string>>({})
  const presentations = ref<Record<string, Record<string, unknown>>>({})
  const presentationJson = ref<Record<string, string>>({})
  const advancedSlots = ref(new Set<string>())
  const walletExpandedSlots = ref(new Set<string>())
  type PriceHelpers = Pick<typeof import('../config/price-reader'), 'validatePriceReaderDraft' | 'priceReaderConfiguredPairs'> & Partial<Pick<typeof import('../config/price-reader'), 'priceReaderSampleValues' | 'priceReaderBuildResultValues' | 'readPriceReaderResult' | 'priceReaderVariables' | 'readPriceReaderOcrResult'>> & { priceReaderProcessingValues?: (values: Record<string, unknown>) => Record<string, string> }
  const priceReaderHelpers = shallowRef<PriceHelpers>()
  async function loadPriceReaderOutput() {
    const current = license.value
    if (current?.version !== '3.2.0' || priceReaderHelpers.value?.readPriceReaderResult) return
    try {
      const output = await import('../config/price-reader-counted')
      if (license.value?.id === current.id && license.value.version === current.version)
        priceReaderHelpers.value = { ...priceReaderHelpers.value!, ...output }
    } catch {
      error.value = t('botSettings.unableToLoadFeatureConfiguration')
      throw new Error(error.value)
    }
  }

  const walletCopy = shallowRef<typeof import('../config/wallet-copy')['walletConfigCopy']>()
  const robloxCopy = shallowRef<typeof import('../config/roblox-copy')>()
  const featureValidator = shallowRef<(draft: Record<string, EditableValue>) => boolean>()
  const featurePreview =
    shallowRef<(definition: Record<string, unknown>, slotKey: string) => Record<string, unknown>>()
  const paymentLayout =
    shallowRef<typeof import('../models/payment-trigger-presentation-preview')>()

  const valueLength = (value: unknown) => String(value ?? '').length

  const availableCoFeatures = computed(() =>
    coFeatureCatalog.filter((item) => installedFeatureCodes.value.has(item.featureCode)),
  )
  const loading = ref(true)
  const saving = ref(false)
  const saveConfirmationOpen = ref(false)
  const walletPreviewScope = ref<'all' | 'current'>('current')
  const walletActiveSlotKey = ref('')
  watch(
    () => route.query.message,
    (key) => {
      if (
        typeof key === 'string' &&
        configuration.value?.presentations.some((slot) => slot.key === key)
      )
        walletActiveSlotKey.value = key
    },
  )
  const draggedComponent = ref<{ slotKey: string; index: number; childIndex?: number } | null>(null)
  const error = ref('')
  const toastOpen = ref(false)
  const toastMessage = ref('')
  const toastVariant = ref<'success' | 'error'>('success')
  const savedSnapshot = ref<string | null>(null)
  const hasChanges = computed(
    () =>
      configuration.value !== null &&
      savedSnapshot.value !== null &&
      draftSnapshot(configuration.value) !== savedSnapshot.value,
  )
  const canSave = computed(
    () =>
      hasChanges.value &&
      !loading.value &&
      !saving.value &&
      (!['role-shop', 'wallet-topup', 'ticket'].includes(license.value?.featureCode ?? '') ||
        (featureValidator.value?.(values.value) ?? false)),
  )

  function draftSnapshot(config: FeatureConfiguration) {
    const fieldValues = Object.fromEntries(
      config.fields.map((field) => {
        if (field.secret) return [field.key, secrets.value[field.key] || '']
        try {
          return [field.key, { valid: true, value: parseField(field) }]
        } catch {
          return [field.key, { valid: false, value: values.value[field.key] }]
        }
      }),
    )
    const messages = Object.fromEntries(
      Object.entries(presentations.value).map(([key, definition]) => {
        if (!advancedSlots.value.has(key)) return [key, { valid: true, value: definition }]
        const json = presentationJson.value[key] ?? '{}'
        try {
          const parsed: unknown = JSON.parse(json)
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
            return [key, { valid: true, value: parsed }]
        } catch {
          // An incomplete JSON edit still differs from the saved message.
        }
        return [key, { valid: false, value: json }]
      }),
    )
    // Compare saved data, so JSON formatting and object key order are not edits.
    return JSON.stringify({ fields: fieldValues, messages }, (_, value: unknown) =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
        : value,
    )
  }

  const presentationEditor = usePresentationEditor({
    presentations,
    presentationJson,
    presentationMode,
    text,
    t,
    availableCoFeatures,
    draggedComponent,
    advancedSlots,
    featureButtons: (slotKey) =>
      paymentLayout.value?.paymentTriggerFeatureButtons(
        presentations.value[slotKey] ?? {},
        slotKey,
        license.value?.version,
      ) ?? [],
    projectComponentBlocks: (slotKey, blocks) =>
      paymentLayout.value?.paymentTriggerEditableComponents(
        presentations.value[slotKey] ?? {},
        values.value.TRUEMONEY_ENABLED === true,
        blocks,
        slotKey,
        license.value?.version,
      ) ?? blocks,
  })
  const {
    updatePresentation,
    embedColor,
    updateEmbedColor,
    embedObject,
    updateEmbedObject,
    fixedActions,
    defaultActionLabel,
    moveFixedAction,
    updateActionOverride,
    visualArray,
    addEmbedField,
    updateEmbedField,
    removeEmbedField,
    addLink,
    updateLink,
    removeLink,
    componentBlocks,
    setComponentBlocks,
    supportsBlockBuilder,
    systemComponents,
    updateSystemComponent,
    coFeatureComponents,
    addCoFeature,
    removeCoFeature,
    updateCoFeature,
    availableCoFeatureOptions,
    containerChildren,
    componentCount,
    componentColor,
    updateContainerBlock,
    sectionTextBlocks,
    updateSectionText,
    addSectionText,
    removeSectionText,
    sectionAccessory,
    sectionAccessoryType,
    setSectionAccessory,
    updateSectionAccessory,
    mediaItems,
    mediaItemUrl,
    mediaItemDescription,
    updateMediaItem,
    addMediaItem,
    updateMediaItemField,
    removeMediaItem,
    actionRowButtons,
    componentEmoji,
    updateActionRowButton,
    addActionRowButton,
    featureButtonOptions,
    removeActionRowButton,
    moveActionRowButton,
    updateSeparator,
    addComponentBlock,
    addContainerChild,
    removeContainerChild,
    moveContainerChild,
    updateContainerChildContent,
    updateContainerChild,
    removeComponentBlock,
    updateComponentBlock,
    componentBlockValue,
    moveComponentBlock,
    dropComponentBlock,
    blockSummary,
    visualDefinition,
    variableToken,
    toggleAdvanced,
    previewAdvancedJson,
  } = presentationEditor
  function showToast(message: string, variant: 'success' | 'error') {
    toastMessage.value = message
    toastVariant.value = variant
    toastOpen.value = false
    requestAnimationFrame(() => {
      toastOpen.value = true
    })
  }

  function displayValue(value: FeatureConfigValue | null, type: string): EditableValue {
    if (type === 'BOOLEAN') return typeof value === 'boolean' ? value : false
    if (['INTEGER', 'DECIMAL'].includes(type)) return typeof value === 'number' ? value : ''
    if (type === 'STRING_LIST') return Array.isArray(value) ? value.join('\n') : ''
    if (type === 'JSON') return value === null ? '' : JSON.stringify(value, null, 2)
    return typeof value === 'string' ? value : ''
  }

  type ConfigField = FeatureConfiguration['fields'][number]

  function fieldOptions(field: ConfigField) {
    const configuredOptions = field.ui?.options
    if (Array.isArray(configuredOptions)) {
      return configuredOptions.flatMap((option) => {
        if (typeof option === 'string') return [{ value: option, label: option }]
        if (!option || typeof option !== 'object') return []
        const value = Reflect.get(option, 'value')
        const label = Reflect.get(option, 'label')
        return typeof value === 'string'
          ? [{ value, label: typeof label === 'string' ? label : value }]
          : []
      })
    }
    const enumValues = field.validation?.enum
    const options = Array.isArray(enumValues)
      ? enumValues
          .filter((value): value is string => typeof value === 'string')
          .map((value) => ({
            value,
            label: value.replace(/_/g, ' '),
          }))
      : []
    if (isWalletTopupFeature.value && field.key === 'TRUEMONEY_FEE_MODE')
      return options.map((option) => ({
        ...option,
        label:
          option.value === 'FIXED'
            ? t('botSettings.fixedAmount')
            : option.value === 'PERCENT'
              ? t('botSettings.percentage')
              : option.label,
      }))
    return options
  }

  function isDropdownField(field: ConfigField) {
    return field.ui?.control === 'select' || fieldOptions(field).length > 0
  }

  function variableDescription(variable: string) {
    const description = variableDescriptions[variable]
    if (description) return text(description[0], description[1])
    const readable = variable.replace(/_/g, ' ')
    return text(`Value supplied by the Feature: ${readable}`, `ค่าที่ Feature ส่งมา: ${readable}`)
  }

  function isThresholdRoleField(key: string) {
    return key === 'SPENDING_UPGRADE_TIERS' || key === 'TOP_SPENDER_MILESTONE_ROLES'
  }

  function presentationSampleValues(slotKey: string): Record<string, string> {
    if (license.value?.featureCode === 'ticket')
      return {
        user: '@Fujipp',
        user_name: 'Fujipp',
        category: text('Order', 'สั่งซื้อ'),
        channel: '#ticket-order',
        auto_close: text('1440 minutes after the last message', '1440 นาทีหลังไม่มีข้อความใหม่'),
      }
    if (isShopStatusFeature.value)
      return {
        status: slotKey === 'shop_open' ? text('Open', 'เปิดร้าน') : text('Closed', 'ปิดร้าน'),
        user: '@Fujipp',
        user_name: 'Fujipp',
        channel: '#shop',
        guild_name: 'Example server',
      }
    if (isMessageSetsFeature.value)
      return {
        set_name: messageSets.value.find((set) => set.presentationSlot === slotKey)?.name ?? 'SET',
        user: '@Fujipp',
        user_name: 'Fujipp',
        channel: '#general',
        guild_name: 'Example server',
      }
    if (isWalletTopupFeature.value) {
      return {
        // Wallet runtime currently supplies no member avatar. Do not invent a thumbnail.
        member_avatar_url: '',
        operation: slotKey === 'adjustment_result' ? 'ตั้งยอดเงิน' : 'เติมเงิน',
        transaction_time: '6/10/2569 14:30:00',
        minimum_amount: (Number(values.value.MIN_TOPUP_SATANG ?? 1000) / 100).toFixed(2),
        truemoney_fee:
          values.value.TRUEMONEY_FEE_MODE === 'PERCENT'
            ? `${values.value.TRUEMONEY_FEE_PERCENT ?? 0}%`
            : (Number(values.value.TRUEMONEY_FEE_SATANG ?? 500) / 100).toFixed(2),
        account_name: String(values.value.PROMPTPAY_ACCOUNT_NAME || 'FUJIPP COMPANY'),
      }
    }
    if (isRuntimeAlertFeature.value) {
      return {
        bot_name: previewBot.value?.discordUsername || previewBot.value?.name || 'Discord Bot',
        remaining: text('3 days', '3 วัน'),
        expires_at: text('15 October 2026 at 14:30', '15 ตุลาคม 2569 เวลา 14:30'),
        auto_renew: text('Enabled', 'เปิดอยู่'),
        renew_url: `https://fujipp.com/my-bot/${encodeURIComponent(previewBot.value?.id || flowBotId.value || 'sample-bot')}/settings/runtime`,
      }
    }
    if (isMemberSpendingFeature.value) {
      return {
        member: 'Fujipp',
        member_mention: '@Fujipp',
        today: '500.00',
        this_month: values.value.SPENDING_MONTHLY_ENABLED
          ? slotKey === 'first_card'
            ? '500.00'
            : '1,000.00'
          : '0.00',
        this_month_count: values.value.SPENDING_MONTHLY_ENABLED
          ? slotKey === 'first_card'
            ? '1'
            : '2'
          : '0',
        month: values.value.SPENDING_MONTHLY_ENABLED ? '2026-10' : '',
        total: slotKey === 'first_card' ? '500.00' : '2,500.00',
        count: slotKey === 'first_card' ? '1' : '5',
        member_count: '3',
        avatar: 'https://cdn.discordapp.com/embed/avatars/0.png',
        leaderboard_lines:
          '🥇 @Minnie — 5,000.00 THB\n🥈 @Nont — 3,500.00 THB\n🥉 @Fujipp — 2,500.00 THB',
      }
    }
    if (isPaymentTriggerFeature.value) {
      const sample = paymentLayout.value?.paymentTriggerSampleValues(values.value)
      if (!sample) return {}
      return slotKey === 'payment_success'
        ? { ...sample, fee_amount: '0', total_amount: sample.paid_amount }
        : sample
    }
    if (isPriceReaderFeature.value && slotKey === 'processing' && priceReaderHelpers.value?.priceReaderProcessingValues)
      return priceReaderHelpers.value.priceReaderProcessingValues(values.value)
    if (isPriceReaderFeature.value && !priceReaderHelpers.value?.priceReaderSampleValues) {
      void loadPriceReaderOutput().catch(() => undefined)
    }
    if (isPriceReaderFeature.value)
      return (
        priceReaderHelpers.value?.priceReaderSampleValues?.(
          values.value,
          license.value?.version ?? '',
          previewBot.value?.discordGuildId,
          slotKey === 'error' ? 'error' : 'success',
        ) ?? {}
      )
    return {}
  }

  function goBack() {
    if (presentationMode.value) {
      void router.push(
        inBotSettingsFlow.value
          ? {
              name: adminMode.value ? 'admin-bot-feature-settings' : 'bot-feature-settings',
              params: { botId: flowBotId.value, licenseId: licenseId.value },
            }
          : { name: 'feature-settings', params: { licenseId: licenseId.value } },
      )
      return
    }
    void router.push(
      inBotSettingsFlow.value
        ? {
            name: adminMode.value ? 'admin-bot-package-settings' : 'bot-package-settings',
            params: { botId: flowBotId.value },
          }
        : { name: 'my-bot' },
    )
  }

  async function openPresentation(mode: 'EMBED' | 'COMPONENTS_V2', slotKey?: string) {
    if (isPriceReaderFeature.value) await loadPriceReaderOutput()
    const name = adminMode.value
      ? mode === 'EMBED'
        ? 'admin-bot-feature-embed-settings'
        : 'admin-bot-feature-components-v2-settings'
      : inBotSettingsFlow.value
        ? mode === 'EMBED'
          ? 'bot-feature-embed-settings'
          : 'bot-feature-components-v2-settings'
        : mode === 'EMBED'
          ? 'feature-embed-settings'
          : 'feature-components-v2-settings'
    void router.push({
      name,
      query: {
        ...(route.query.locale ? { locale: route.query.locale } : {}),
        ...(slotKey ? { message: slotKey } : {}),
      },
      params: {
        ...(inBotSettingsFlow.value ? { botId: flowBotId.value } : {}),
        licenseId: licenseId.value,
      },
    })
  }

  function hydrate(config: FeatureConfiguration, selectedSlotKey?: string) {
    values.value = Object.fromEntries(
      config.fields
        .filter((field) => !field.secret)
        .map((field) => [
          field.key,
          license.value?.featureCode === 'review-credit' && reviewCreditListKeys.has(field.key)
            ? JSON.stringify(field.value ?? field.defaultValue ?? [])
            : displayValue(field.value ?? field.defaultValue, field.type),
        ]),
    )
    secrets.value = {}
    presentations.value = {}
    presentationJson.value = {}
    for (const slot of config.presentations) {
      const definition = clone(slot.overrideDefinition ?? slot.defaultDefinition)
      presentations.value[slot.key] = definition
      presentationJson.value[slot.key] = JSON.stringify(definition, null, 2)
    }
    walletExpandedSlots.value = new Set(config.presentations.slice(0, 1).map((slot) => slot.key))
    const requestedSlotKey =
      selectedSlotKey ??
      (usesPresentationDesigner.value && typeof route.query.message === 'string'
        ? route.query.message
        : '')
    walletActiveSlotKey.value =
      visiblePresentationSlots.value.find((slot) => slot.key === requestedSlotKey)?.key ??
      visiblePresentationSlots.value[0]?.key ??
      config.presentations[0]?.key ??
      ''
    savedSnapshot.value = draftSnapshot(config)
  }

  function slotMode(slotKey: string): 'EMBED' | 'COMPONENTS_V2' {
    return String(presentations.value[slotKey]?.mode ?? 'EMBED').toUpperCase() === 'COMPONENTS_V2'
      ? 'COMPONENTS_V2'
      : 'EMBED'
  }

  function setPresentationMode(slotKey: string, mode: string) {
    if (!usesPresentationDesigner.value) return
    const normalized = mode === 'COMPONENTS_V2' ? 'COMPONENTS_V2' : 'EMBED'
    presentations.value[slotKey] = { ...presentations.value[slotKey], mode: normalized }
    presentationJson.value[slotKey] = JSON.stringify(presentations.value[slotKey], null, 2)
  }

  const availablePresentationModes = computed(() =>
    presentationModeOptions.filter(
      (option) =>
        usesPresentationDesigner.value ||
        (configuration.value?.presentations ?? []).some(
          (slot) => slotMode(slot.key) === option.value,
        ),
    ),
  )

  const visiblePresentationSlots = computed(() => {
    const panelSlots = new Set(robuxPanelRows().map((panel) => panel.presentationSlot))
    return (configuration.value?.presentations ?? []).filter((slot) => {
      if (
        isShopStatusFeature.value &&
        values.value[
          slot.key === 'shop_open' ? 'SHOP_OPEN_MESSAGE_TYPE' : 'SHOP_CLOSE_MESSAGE_TYPE'
        ] === 'TEXT'
      )
        return false
      if (
        isMessageSetsFeature.value &&
        !messageSets.value.some((set) => set.presentationSlot === slot.key)
      )
        return false
      if (isRobloxPayoutV3.value) {
        if (slot.key === 'panel') return false
        const panelIndex = robuxPanelSlotIndex(slot.key)
        if (panelIndex >= 0 && !panelSlots.has(slot.key)) return false
      }
      return (
        !presentationMode.value ||
        usesPresentationDesigner.value ||
        slotMode(slot.key) === presentationMode.value
      )
    })
  })

  const editablePresentationSlots = computed(() => {
    if (isMemberSpendingFeature.value && typeof route.query.message === 'string') {
      const selected = visiblePresentationSlots.value.find(
        (slot) => slot.key === route.query.message,
      )
      if (selected) return [selected]
    }
    if (!usesPresentationDesigner.value) return visiblePresentationSlots.value
    const selected =
      walletActiveSlotKey.value &&
      visiblePresentationSlots.value.some((slot) => slot.key === walletActiveSlotKey.value)
        ? walletActiveSlotKey.value
        : visiblePresentationSlots.value[0]?.key
    return visiblePresentationSlots.value.filter((slot) => slot.key === selected)
  })

  function presentationPreviewDefinition(slotKey: string) {
    const definition = presentations.value[slotKey] ?? {}
    const mode = presentationMode.value
    const preview = !mode
      ? definition
      : {
          ...definition,
          mode,
          [mode === 'EMBED' ? 'embed' : 'components_v2']: visualDefinition(slotKey),
        }
    return featurePreview.value?.(preview, slotKey) ?? preview
  }

  function toggleWalletMessage(slotKey: string) {
    walletActiveSlotKey.value = slotKey
    const next = new Set(walletExpandedSlots.value)
    if (next.has(slotKey)) next.delete(slotKey)
    else next.add(slotKey)
    walletExpandedSlots.value = next
  }

  function selectPresentationSlot(slotKey: string) {
    walletActiveSlotKey.value = slotKey
    walletExpandedSlots.value = new Set([slotKey])
  }

  const walletPreviewSlots = computed(() => {
    if (walletPreviewScope.value === 'all') return visiblePresentationSlots.value
    return visiblePresentationSlots.value.filter(
      (slot) => slot.key === (walletActiveSlotKey.value || visiblePresentationSlots.value[0]?.key),
    )
  })

  function requestSave() {
    if (canSave.value) saveConfirmationOpen.value = true
  }

  async function confirmSave() {
    if (!canSave.value) return
    if (await save()) saveConfirmationOpen.value = false
  }

  async function load() {
    loading.value = true
    error.value = ''
    featureValidator.value = undefined
    featurePreview.value = undefined
    paymentLayout.value = undefined
    permissionCommandFeatures.value = []
    if (!initialized.value) await authStore.initialize()
    if (!session.value) {
      error.value = t('botSettings.pleaseSignInBeforeOpeningFeatureSettings')
      loading.value = false
      return
    }
    try {
      await settingsData.load()
      if (settingsData.error.value) throw new Error(settingsData.error.value)
      const allLicenses = settingsData.licenses.value
      const config = adminMode.value
        ? await fetchAdminFeatureConfiguration(flowBotId.value, licenseId.value, session.value)
        : await fetchFeatureConfiguration(licenseId.value, session.value)
      license.value = allLicenses.find((item) => item.id === licenseId.value) ?? null
      if (license.value?.featureCode === 'role-shop') {
        const { roleShopProductsValid } = await import('../models/role-shop')
        featureValidator.value = (draft) => roleShopProductsValid(draft.ROLE_SHOP_PRODUCTS)
      }
      if (isShopStatusFeature.value) {
        const { validateShopDraft } = await import('../config/shop-status-validation')
        featureValidator.value = validateShopDraft
      }
      if (license.value?.featureCode === 'ticket') {
        const [{ ticketPresentationPreview }, { validateTicketDraft }] = await Promise.all([
          import('../models/ticket-presentation-preview'),
          import('../config/ticket-config'),
        ])
        featureValidator.value = validateTicketDraft
        featurePreview.value = (definition, slotKey) =>
          ticketPresentationPreview(
            definition,
            slotKey,
            values.value.TICKET_DISCORD_HISTORY_ENABLED === true,
            values.value.TICKET_BEHAVIOR,
          )
      }
      if (isRobloxPayoutFeature.value || config.fields.some(field => field.key === 'ROBLOX_GROUPS')) robloxCopy.value = await import('../config/roblox-copy')
      if (isWalletTopupFeature.value) {
        const [preview, watermark, copy] = await Promise.all([
          import('../models/wallet-presentation-preview'),
          import('../models/wallet-qr-watermark'),
          import('../config/wallet-copy'),
        ])
        walletCopy.value = copy.walletConfigCopy
        featurePreview.value = preview.walletPresentationPreview
        featureValidator.value = (draft) =>
          watermark.walletQrWatermarkValid(draft.PROMPTPAY_QR_WATERMARK)
      }
      if (isPaymentTriggerFeature.value) {
        const payment = await import('../models/payment-trigger-presentation-preview')
        paymentLayout.value = payment
        featurePreview.value = (definition, slotKey) =>
          payment.paymentTriggerPresentationPreview(
            definition,
            slotKey,
            values.value.TRUEMONEY_ENABLED === true,
            license.value?.version,
          )
      }
      if (isPriceReaderFeature.value) {
        const [{ priceReaderPresentationPreview }, helpers] = await Promise.all([
          import('../models/price-reader-presentation-preview'),
          license.value?.version === '3.2.0'
            ? import('../config/price-reader-counted-core')
            : import('../config/price-reader'),
        ])
        priceReaderHelpers.value = helpers
        featurePreview.value = (definition, slotKey) =>
          priceReaderPresentationPreview(definition, presentationSampleValues(slotKey))
      }
      const installedBotId = license.value?.installations.find(
        (item) => item.status === 'ACTIVE',
      )?.botId
      const targetBotId = flowBotId.value || installedBotId
      installedFeatureCodes.value = new Set(
        allLicenses
          .filter((item) =>
            item.installations.some(
              (installation) =>
                installation.botId === targetBotId && installation.status === 'ACTIVE',
            ),
          )
          .map((item) => item.featureCode),
      )
      configuration.value = config
      hydrate(config)
      if (presentationMode.value && isPriceReaderFeature.value) await loadPriceReaderOutput()
      if (license.value?.featureCode === 'bot-permissions') {
        const { hasPermissionCommandSuggestions, needsCommandConfiguration, permissionCommands } =
          await import('../config/permission-commands')
        const installed = allLicenses.filter(
          (item) =>
            hasPermissionCommandSuggestions(item) &&
            item.installations.some(
              (installation) =>
                installation.botId === targetBotId && installation.status === 'ACTIVE',
            ),
        )
        permissionCommandFeatures.value = await Promise.all(
          installed.map(async (item) => {
            if (!needsCommandConfiguration(item)) return permissionCommands(item)
            try {
              const featureConfig = adminMode.value
                ? await fetchAdminFeatureConfiguration(targetBotId!, item.id, session.value!)
                : await fetchFeatureConfiguration(item.id, session.value!)
              return permissionCommands(item, featureConfig)
            } catch {
              return { id: item.id, name: item.featureName, commands: [], unavailable: true }
            }
          }),
        )
      }
    } catch (cause) {
      error.value =
        cause instanceof Error ? cause.message : t('botSettings.unableToLoadFeatureConfiguration')
    } finally {
      loading.value = false
    }
  }

  function parseField(field: FeatureConfiguration['fields'][number]): FeatureConfigValue {
    const value = values.value[field.key]
    if (license.value?.featureCode === 'review-credit' && reviewCreditListKeys.has(field.key))
      return parseReviewList(String(value))
        .map((item) => item.trim())
        .filter(Boolean)
    if (field.type === 'INTEGER') return Number.parseInt(String(value), 10)
    if (field.type === 'DECIMAL') return Number(value)
    if (field.type === 'BOOLEAN') return Boolean(value)
    if (field.type === 'STRING_LIST')
      return String(value)
        .split('\n')
        .map((item) => item.trim())
        .filter(Boolean)
    if (field.type === 'JSON') return JSON.parse(String(value)) as Record<string, unknown>
    return String(value)
  }

  async function save(): Promise<boolean> {
    if (!session.value || !configuration.value) return false
    saving.value = true
    error.value = ''
    try {
      if (
        isMessageSetsFeature.value &&
        (!validateMessageSets(messageSets.value) ||
          !/^[a-z0-9_-]{1,32}$/.test(String(values.value.MESSAGE_SETS_COMMAND_NAME ?? '')))
      )
        throw new Error(
          text(
            'Check the command name and SET names (maximum 20).',
            'ตรวจสอบชื่อคำสั่งและชื่อ SET (สูงสุด 20 รายการ)',
          ),
        )
      if (license.value?.featureCode === 'discord-shop-catalog') {
        const { parseCatalog,settings } = await import('../config/catalog')
        settings(JSON.parse(String(values.value.CATALOG_SHOP ?? '{}')))
        const banners=JSON.parse(String(values.value.CATALOG_BANNERS ?? '{}'))
        if(!banners || Array.isArray(banners)||typeof banners!=='object'||Object.values(banners).some(v=>typeof v!=='string'||v.length>1500||!URL.canParse(v)||new URL(v).protocol!=='https:'||new URL(v).username||new URL(v).password)) throw Error('ตรวจสอบ URL แบนเนอร์ HTTPS')
        parseCatalog(String(values.value.CATALOG_PRODUCTS ?? '[]'))
        parseCatalog(String(values.value.CATALOG_OVERRIDES ?? '[]'), true)
      }
      if (isShopStatusFeature.value && !featureValidator.value?.(values.value)) {
        saveConfirmationOpen.value = false
        throw new Error(
          text(
            'Check shop command names, announcement text, channel names (up to 100 characters) and permission rules.',
            'ตรวจสอบชื่อคำสั่งร้าน ข้อความประกาศ ชื่อห้อง (สูงสุด 100 ตัวอักษร) และกฎสิทธิ์ห้อง',
          ),
        )
      }
      if (license.value?.featureCode === 'ticket' && !featureValidator.value?.(values.value)) {
        saveConfirmationOpen.value = false
        throw new Error(
          text(
            'Check ticket categories, Discord IDs, timers and form questions.',
            'ตรวจสอบหัวข้อ Ticket, Discord ID, เวลาปิด และคำถามในแบบฟอร์ม',
          ),
        )
      }
      const normalValues: Record<string, FeatureConfigValue> = {}
      if (
        isPriceReaderFeature.value &&
        !priceReaderHelpers.value?.validatePriceReaderDraft(values.value)
      ) {
        saveConfirmationOpen.value = false
        throw new Error(
          text(
            'Check Price Reader text, price tolerance (0–5000 satang), result blocks and pricing tables. Prices must be unique within each item count and Nitro mode.',
            'ตรวจสอบข้อความ ความคลาดเคลื่อนราคา (0–5000 สตางค์) บล็อกผลลัพธ์ และตารางราคารับกด ห้ามราคา Discord ซ้ำภายในจำนวนชิ้นและโหมด Nitro เดียวกัน',
          ),
        )
      }
      const changedSecrets: Record<string, string> = {}
      for (const field of configuration.value.fields) {
        if (field.secret) {
          const secret = secrets.value[field.key]
          if (secret) changedSecrets[field.key] = secret
        } else normalValues[field.key] = parseField(field)
      }
      for (const slot of configuration.value.presentations) {
        if (!advancedSlots.value.has(slot.key)) continue
        const parsed = JSON.parse(presentationJson.value[slot.key] ?? '{}') as unknown
        if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object')
          throw new Error(`${slot.label}: ${t('botSettings.jsonMustBeAnObject')}`)
        presentations.value[slot.key] = parsed as Record<string, unknown>
      }
      for (const slot of configuration.value.presentations) {
        const invalid = invalidActionRowPath(presentations.value[slot.key] ?? {})
        if (invalid) {
          // The native modal's backdrop otherwise hides the validation toast.
          saveConfirmationOpen.value = false
          throw new Error(
            text(
              `${presentationSlotLabel(slot)}: ${invalid} must contain 1–5 buttons. Remove an empty row or split extra buttons into another row.`,
              `${presentationSlotLabel(slot)}: ${invalid} ต้องมี 1–5 ปุ่ม กรุณาลบแถวว่างหรือแยกปุ่มที่เกินไปอีกแถว`,
            ),
          )
        }
      }
      const input = {
        values: normalValues,
        secrets: changedSecrets,
        presentations: presentations.value,
      }
      const updated = adminMode.value
        ? await updateAdminFeatureConfiguration(
            flowBotId.value,
            licenseId.value,
            input,
            session.value,
          )
        : await updateFeatureConfiguration(licenseId.value, input, session.value)
      configuration.value = updated
      hydrate(updated, walletActiveSlotKey.value)
      showToast(
        text(`Saved · Version ${updated.revision}`, `บันทึกแล้ว · Version ${updated.revision}`),
        'success',
      )
      return true
    } catch (cause) {
      showToast(
        cause instanceof Error ? cause.message : t('botSettings.unableToSaveFeatureSettings'),
        'error',
      )
      return false
    } finally {
      saving.value = false
    }
  }

  onMounted(() => void load())

  return {
    inBotSettingsFlow,
    goBack,
    presentationMode,
    text,
    license,
    configuration,
    permissionCommandFeatures,
    saving,
    hasChanges,
    canSave,
    requestSave,
    saveConfirmationOpen,
    error,
    loading,
    isRobloxGroupField,
    configFieldDescription,
    values,
    presentations,
    isDropdownField,
    configFieldLabel,
    fieldOptions,
    isThresholdRoleField,
    secrets,
    isWalletPanelCommand,
    usesPresentationDesigner,
    isRobloxPayoutFeature,
    robloxCredentialsConfigured,
    isRobloxPayoutV2,
    isRobloxPayoutV3,
    openPresentation,
    presentationSlotLabel,
    slotMode,
    presentationModeOptions,
    availablePresentationModes,
    canSwitchPresentationMode: usesPresentationDesigner,
    setPresentationMode,
    visiblePresentationSlots,
    editablePresentationSlots,
    isPriceReaderFeature,
    priceReaderHelpers,
    loadPriceReaderOutput,
    isMemberSpendingFeature,
    isRuntimeAlertFeature,
    isMessageTriggersFeature,
    walletExpandedSlots,
    toggleWalletMessage,
    walletActiveSlotKey,
    selectPresentationSlot,
    presentationSlotDescription,
    toggleAdvanced,
    advancedSlots,
    variableToken,
    variableDescription,
    valueLength,
    visualDefinition,
    updatePresentation,
    embedObject,
    updateEmbedObject,
    embedColor,
    updateEmbedColor,
    fixedActions,
    defaultActionLabel,
    moveFixedAction,
    updateActionOverride,
    componentStyles,
    visualArray,
    addEmbedField,
    updateEmbedField,
    removeEmbedField,
    addLink,
    updateLink,
    removeLink,
    supportsBlockBuilder,
    componentBlocks,
    setComponentBlocks,
    draggedComponent,
    dropComponentBlock,
    blockSummary,
    moveComponentBlock,
    removeComponentBlock,
    updateComponentBlock,
    componentBlockValue,
    mediaItems,
    mediaItemUrl,
    mediaItemDescription,
    updateMediaItem,
    addMediaItem,
    updateMediaItemField,
    removeMediaItem,
    actionRowButtons,
    componentEmoji,
    updateActionRowButton,
    addActionRowButton,
    featureButtonOptions,
    removeActionRowButton,
    moveActionRowButton,
    updateSeparator,
    updateContainerBlock,
    containerChildren,
    componentCount,
    componentColor,
    sectionTextBlocks,
    updateSectionText,
    addSectionText,
    removeSectionText,
    sectionAccessory,
    sectionAccessoryType,
    setSectionAccessory,
    updateSectionAccessory,
    moveContainerChild,
    removeContainerChild,
    updateContainerChildContent,
    updateContainerChild,
    addContainerChild,
    addComponentBlock,
    systemComponents,
    updateSystemComponent,
    componentStyleOptions,
    coFeatureComponents,
    removeCoFeature,
    updateCoFeature,
    availableCoFeatureOptions,
    addCoFeature,
    availableCoFeatures,
    presentationJson,
    previewAdvancedJson,
    presentationPreviewDefinition,
    previewBot,
    presentationSampleValues,
    walletPreviewScope,
    walletPreviewSlots,
    pageSections,
    confirmSave,
    toastOpen,
    toastMessage,
    toastVariant,
    load,
    save,
  }
}
