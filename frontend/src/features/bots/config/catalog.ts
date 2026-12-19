export {
  defaults,
  settings,
  quote,
  type Shop,
} from '../../../../../bot-runner/src/features/discord-shop-catalog/pricing'
export interface CatalogRow {
  sale?: string
  usdThb?: number
  id: string
  name: string
  price: string
  nitro?: string
  credit?: string
  startsAt?: string
  expiresAt?: string
  type: string
  collection: string
  available: boolean
  url: string
  image?: string
  animation?: string
  banner?: string
  aliases?: string[]
  hidden?: boolean
}
export function parseCatalog(value: string, edits = false): CatalogRow[] {
  const json = JSON.parse(value)
  const rows = Array.isArray(json) ? json : json?.complete === true ? json.products : null
  const limit = edits ? 2000 : 900
  if (!Array.isArray(rows) || rows.length > limit)
    throw Error('ใช้รายการ JSON ไม่เกิน ' + limit + ' รายการ')
  const ids = new Set()
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !/^[\w-]{1,64}$/.test(row.id) || ids.has(row.id))
      throw Error('ตรวจสอบรหัสซ้ำหรือรหัสไม่ถูกต้อง')
    ids.add(row.id)
    for (const key of ['name', 'price', 'type', 'collection']) {
      if (
        (!edits || key in row) &&
        (typeof row[key] !== 'string' || !row[key].trim() || row[key].length > 90)
      )
        throw Error(row.id + ' · ' + key)
    }
    if (
      'nitro' in row &&
      (typeof row.nitro !== 'string' || !row.nitro.trim() || row.nitro.length > 90)
    )
      throw Error(row.id + ' · Nitro')
    if (!edits && typeof row.available !== 'boolean') throw Error(row.id + ' · available')
    for (const key of ['url', 'image', 'full', 'animation', 'banner']) {
      if (!(key in row) && (key !== 'url' || edits)) continue
      const u = new URL(row[key])
      if (
        u.protocol !== 'https:' ||
        u.username ||
        u.password ||
        row[key].length > 1500 ||
        (key === 'url' && !['discord.com', 'www.discord.com'].includes(u.hostname))
      )
        throw Error(row.id + ' · ' + key)
    }
    for (const key of ['startsAt', 'expiresAt', 'releasedAt'])
      if (key in row && !Number.isFinite(Date.parse(row[key]))) throw Error(row.id + ' · ' + key)
    if (
      'aliases' in row &&
      (!Array.isArray(row.aliases) || row.aliases.some((x: unknown) => typeof x !== 'string'))
    )
      throw Error(row.id + ' · aliases')
  }
  return rows
}

export type PriceEdit = Partial<CatalogRow> & { id: string }

export function thaiPrices(normal: string, member: string) {
  const parse = (value: string) => {
    const match = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(value.trim())
    if (!match) throw Error('กรอกตัวเลขทั้งสองราคา ทศนิยมไม่เกิน 2 ตำแหน่ง')
    const satang = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
    if (!satang) throw Error('ราคาต้องมากกว่า 0 บาท')
    return satang
  }
  const a = parse(normal),
    b = parse(member)
  if (b > a) throw Error('ราคา Nitro ต้องไม่สูงกว่าราคาปกติ')
  const format = (v: number) =>
    Math.floor(v / 100) + '.' + String(v % 100).padStart(2, '0') + ' THB'
  return { price: format(a), nitro: format(b) }
}

export function patchPrices(rows: PriceEdit[], id: string, pair?: ReturnType<typeof thaiPrices>) {
  const next = rows.slice()
  const index = rows.findIndex((p) => p.id === id)
  const item = { ...rows[index], id }
  if (pair) Object.assign(item, pair)
  else {
    delete item.price
    delete item.nitro
  }
  if (index < 0) {
    if (pair) next.push(item)
  } else if (Object.keys(item).length === 1) next.splice(index, 1)
  else next[index] = item
  return next
}
