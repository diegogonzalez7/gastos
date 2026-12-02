import { reminderTitleLimit, validReminderTime, type Reminder } from './reminders.ts'
import { validDesign, validTheme, type Design, type Theme } from './appearance.ts'

export type Kind = 'expense' | 'income' | 'withdrawal'
export type PaymentSource = 'cash' | 'bank'
export interface Refund { id: string, cents: number, date: string, payment: PaymentSource }

export type Category = { name: string, kind: Kind, color: string }
export type CategoryId = string
export const categories: Record<CategoryId, Category> = {
  food: { name: 'Alimentación', kind: 'expense', color: '#f0a451' },
  transport: { name: 'Transporte', kind: 'expense', color: '#689ccf' },
  leisure: { name: 'Ocio', kind: 'expense', color: '#a18bd0' },
  home: { name: 'Hogar', kind: 'expense', color: '#57a897' },
  health: { name: 'Salud', kind: 'expense', color: '#d47b86' },
  shopping: { name: 'Compras', kind: 'expense', color: '#bf8f68' },
  travel: { name: 'Viajes', kind: 'expense', color: '#6ba7b8' },
  education: { name: 'Educación', kind: 'expense', color: '#99aa63' },
  otherExpense: { name: 'Otro', kind: 'expense', color: '#8998a2' },
  supermarket: { name: 'Supermercado', kind: 'expense', color: '#85a458' },
  meal: { name: 'Comer fuera', kind: 'expense', color: '#ca7750' },
  machine: { name: 'Máquina Trabajo', kind: 'expense', color: '#ba8759' },
  clothes: { name: 'Ropa', kind: 'expense', color: '#c285ac' },
  hair: { name: 'Peluquería', kind: 'expense', color: '#bb91bf' },
  vet: { name: 'Veterinario', kind: 'expense', color: '#7a9fb3' },
  spotify: { name: 'Spotify', kind: 'expense', color: '#56a969' },
  giftExpense: { name: 'Regalo', kind: 'expense', color: '#bc879d' },
  bet: { name: 'Bet365', kind: 'expense', color: '#599778' },
  quiniela: { name: 'Quiniela', kind: 'expense', color: '#b1965e' },
  betIncome: { name: 'Bet365', kind: 'income', color: '#599778' },
  quinielaIncome: { name: 'Quiniela', kind: 'income', color: '#b1965e' },
  salary: { name: 'Nómina', kind: 'income', color: '#55a889' },
  freelance: { name: 'Trabajo independiente', kind: 'income', color: '#639bb5' },
  gift: { name: 'Regalos', kind: 'income', color: '#b78cc5' },
  otherIncome: { name: 'Otro', kind: 'income', color: '#879f93' },
  pets: { name: 'Mascotas', kind: 'expense', color: '#7a9fb3' },
  subscriptions: { name: 'Suscripciones', kind: 'expense', color: '#56a969' },
  withdrawal: { name: 'Retirada de efectivo', kind: 'withdrawal', color: '#7a9fb3' },
} as const

const personalCategoryIds = [
  'food', 'transport', 'machine', 'clothes', 'hair', 'vet', 'meal', 'spotify',
  'giftExpense', 'bet', 'quiniela', 'otherExpense',
  'salary', 'betIncome', 'quinielaIncome', 'gift', 'otherIncome',
]

const baseCategoryIds = [
  'food', 'transport', 'clothes', 'hair', 'meal', 'giftExpense', 'home', 'health', 'leisure',
  'pets', 'subscriptions', 'otherExpense', 'salary', 'gift', 'otherIncome',
]
const personalOnly = personalCategoryIds.filter(id => !baseCategoryIds.includes(id))
const fallbackIds = ['otherExpense', 'otherIncome']
export const maxCategoryName = 40
export type CategoryChange = { id: CategoryId, name: string, hidden: boolean, kind?: 'expense' | 'income', deleted?: true }
export type CategoryConfig = { legacy: boolean, changes: CategoryChange[], order?: CategoryId[] }
export const defaultCategories: CategoryConfig = { legacy: false, changes: [] }
export const legacyCategories: CategoryConfig = { legacy: true, changes: [] }

export function categoryCatalog(config: CategoryConfig) {
  const values = { ...categories }
  for (const { id, name, kind } of config.changes) {
    if (kind) values[id] = { name, kind, color: kind === 'income' ? '#55a889' : '#8298ad' }
    else values[id] = { ...values[id], name }
  }
  const starting = config.legacy ? [...personalCategoryIds, ...baseCategoryIds] : baseCategoryIds
  const selectable = new Set([...starting, ...config.changes.map(change => change.id)])
  const deleted = new Set(config.changes.filter(change => change.deleted).map(change => change.id))
  for (const id of deleted) selectable.delete(id)
  const ids = [...new Set([...(config.order ?? []).filter(id => selectable.has(id)), ...selectable])]
    .filter(id => !fallbackIds.includes(id)).concat(fallbackIds)
  const hidden = new Set(config.changes.filter(change => change.hidden).map(change => change.id))
  return { categories: values, ids, visibleIds: ids.filter(id => !hidden.has(id)), hidden, deleted }
}

export function mergeCategoryConfigs(current: CategoryConfig, incoming: CategoryConfig | undefined, references: CategoryId[]): CategoryConfig {
  const changes = new Map(current.changes.map(change => [change.id, change]))
  for (const change of incoming?.changes ?? []) {
    const existing = changes.get(change.id)
    if (existing && existing.kind !== change.kind) throw new Error('La copia contiene una categoría con un tipo distinto al guardado.')
    changes.set(change.id, change)
  }
  const order = (incoming?.order ?? current.order)?.filter(id => !changes.get(id)?.deleted)
  return {
    legacy: current.legacy || !!incoming?.legacy || references.some(id => personalOnly.includes(id)),
    changes: [...changes.values()],
    ...(order ? { order } : {}),
  }
}

// Keep historical categories readable and combine existing supermarket entries with food.
export function displayCategory(category: CategoryId): CategoryId {
  return category === 'supermarket' ? 'food' : category
}

export interface Entry {
  id: string
  kind: Kind
  cents: number
  category: CategoryId
  concept: string
  date: string
  createdAt: number
  payment?: PaymentSource
  fromFavorite?: true
  refunds?: Refund[]
}

export function refundedCents(entry: Entry) {
  return entry.refunds?.reduce((total, refund) => total + refund.cents, 0) ?? 0
}

export const netExpense = (entry: Entry) => entry.cents - refundedCents(entry)

export function paymentSource({ category, payment }: Pick<Entry, 'category' | 'payment'>): PaymentSource {
  if (category === 'withdrawal') return 'bank'
  return category === 'machine' ? 'cash' : payment ?? 'bank'
}

export function newEntryId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  // getRandomValues also works on a phone connected to an HTTP development server.
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

export const MAX_CENTS = 99_999_999_999
export const MAX_CONCEPT = 120
export const currency = new Intl.NumberFormat('es-ES', {
  style: 'currency', currency: 'EUR', useGrouping: 'always',
})
export const money = (cents: number) => currency.format(cents / 100).replace(/\s+€$/, '\u202f€')

const percentFormat = new Intl.NumberFormat('es-ES', { style: 'percent', maximumFractionDigits: 0 })
export const percent = (fraction: number) => fraction > 0 && fraction < 0.01 ? '<1 %' : percentFormat.format(fraction)

function unsignedCents(input: string): number | null {
  let value = input.trim()
  if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(value)) value = value.replaceAll('.', '')
  if (!/^(?:\d+([.,]\d{1,2})?|[.,]\d{1,2})$/.test(value)) return null
  const [whole, fraction = ''] = value.split(/[.,]/)
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return Number.isSafeInteger(cents) && cents <= MAX_CENTS ? cents : null
}

export function parseAmount(input: string): number | null {
  return unsignedCents(input) || null
}

export function parseOpening(input: string): number | null {
  const value = input.trim()
  const negative = value.startsWith('-')
  const cents = unsignedCents(negative ? value.slice(1) : value)
  return cents === null ? null : negative ? -cents : cents
}

export interface Ledger {
  entries: Entry[]
  openingCents: number
  reminders?: Reminder[]
}

export type Favorite = Pick<Entry, 'id' | 'category' | 'concept' | 'cents' | 'payment'>
export type BackupSettings = { historyStart: string, theme: Theme, design: Design }
export interface BackupExtras { favorites?: Favorite[], settings?: BackupSettings, categoryConfig?: CategoryConfig }

export function accountBalances({ entries, openingCents }: Ledger, month: string) {
  let closing = openingCents
  let total = openingCents
  for (const entry of entries) {
    if (paymentSource(entry) === 'bank') {
      const signed = entry.kind === 'income' ? entry.cents : -entry.cents
      total += signed
      if (entry.date.slice(0, 7) <= month) closing += signed
    }
    for (const refund of entry.refunds ?? []) {
      if (refund.payment === 'cash') continue
      total += refund.cents
      if (refund.date.slice(0, 7) <= month) closing += refund.cents
    }
  }
  return { closing, total }
}

export function calendarDay(date = new Date()): string {
  return [String(date.getFullYear()).padStart(4, '0'), pad(date.getMonth() + 1), pad(date.getDate())].join('-')
}

function pad(number: number) { return String(number).padStart(2, '0') }

export function validDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1]
}

export function validMonth(value: unknown): value is string {
  return typeof value === 'string' && validDay(value + '-01')
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const index = Math.max(0, Math.min(9999 * 12 - 1, (y - 1) * 12 + m - 1 + delta))
  return String(Math.floor(index / 12) + 1).padStart(4, '0') + '-' + pad(index % 12 + 1)
}

export function dateLabel(day: string, options: Intl.DateTimeFormatOptions): string {
  return new Date(day + 'T12:00:00').toLocaleDateString('es-ES', options)
}

export const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase('es') + text.slice(1)
export const monthLabel = (month: string) =>
  capitalize(dateLabel(month + '-01', { month: 'long', year: 'numeric' }))

export function monthly(entries: Entry[], month: string) {
  return entries.filter(entry => entry.date.slice(0, 7) === month)
}

// Keep dates from older backups in storage until they can appear in the ledger.
export function entriesThrough(entries: Entry[], day: string) {
  return entries.filter(entry => entry.date <= day).map(entry => {
    if (!entry.refunds?.some(refund => refund.date > day)) return entry
    return { ...entry, refunds: entry.refunds.filter(refund => refund.date <= day) }
  })
}

export function latestFirst(entries: Entry[]) {
  return [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt || a.id.localeCompare(b.id))
}

export function summarize(entries: Entry[]) {
  let income = 0
  let expense = 0
  const amounts = new Map<CategoryId, number>()
  for (const entry of entries) {
    if (entry.kind === 'income') {
      income += entry.cents
    } else if (entry.kind === 'expense') {
      const net = netExpense(entry)
      if (!net) continue
      expense += net
      const category = displayCategory(entry.category)
      amounts.set(category, (amounts.get(category) ?? 0) + net)
    }
  }
  const breakdown = [...amounts].sort((a, b) => b[1] - a[1])
    .map(([category, cents]) => ({ category, cents, share: cents / expense }))
  return { income, expense, balance: income - expense, breakdown }
}

export type Summary = ReturnType<typeof summarize>

export function searchText(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es').trim()
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const validId = (value: unknown): value is string => typeof value === 'string' && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value)

function readCategoryConfig(value: unknown): CategoryConfig {
  if (!record(value) || typeof value.legacy !== 'boolean' || !Array.isArray(value.changes)) {
    throw new Error('La copia contiene categorías no válidas.')
  }
  const ids = new Set<CategoryId>()
  const changes: CategoryChange[] = value.changes.map((item: unknown) => {
    if (!record(item)) throw new Error('La copia contiene una categoría no válida.')
    const { id, name, kind, hidden, deleted } = item
    const builtIn = typeof id === 'string' && [...baseCategoryIds, ...personalCategoryIds].includes(id)
    if (typeof id !== 'string' || ids.has(id) || typeof name !== 'string' || !name.trim() ||
      name.trim().length > maxCategoryName || typeof hidden !== 'boolean' || (deleted !== undefined && deleted !== true) ||
      (builtIn ? kind !== undefined || (fallbackIds.includes(id) && (hidden || deleted)) :
        (!id.startsWith('custom-') || !validId(id.slice(7)) || (kind !== 'expense' && kind !== 'income')))) {
      throw new Error('La copia contiene una categoría no válida o duplicada.')
    }
    ids.add(id)
    return { id, name: name.trim(), hidden, ...(kind === 'expense' || kind === 'income' ? { kind } : {}), ...(deleted ? { deleted } : {}) }
  })
  const config: CategoryConfig = { legacy: value.legacy, changes }
  if (value.order !== undefined) {
    const selectable = new Set(categoryCatalog(config).ids.filter(id => !fallbackIds.includes(id)))
    if (!Array.isArray(value.order) || !value.order.every(id => typeof id === 'string' && selectable.has(id)) ||
      new Set(value.order).size !== value.order.length) throw new Error('El orden de las categorías de la copia no es válido.')
    config.order = value.order
  }
  return config
}

function readReminders(value: unknown, catalog: Record<CategoryId, Category>): Reminder[] {
  if (!Array.isArray(value)) throw new Error('La lista de recordatorios de la copia no es válida.')
  const ids = new Set<string>()
  return value.map(item => {
    if (!record(item)) throw new Error('La copia contiene un recordatorio ilegible.')
    const { id, title, at, paid, cents, category } = item
    if (!validId(id) || ids.has(id.toLowerCase()) || typeof title !== 'string' || !title.trim() ||
      title.length > reminderTitleLimit || !validReminderTime(at) || typeof paid !== 'boolean' ||
      (cents !== undefined && (typeof cents !== 'number' || !Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_CENTS)) ||
      (category !== undefined && (typeof category !== 'string' || !Object.hasOwn(catalog, category) ||
        catalog[category].kind !== 'expense'))) {
      throw new Error('La copia contiene recordatorios inválidos o duplicados.')
    }
    ids.add(id.toLowerCase())
    return { id: id.toLowerCase(), title: title.trim(), at, paid,
      ...(cents === undefined ? {} : { cents }), ...(category === undefined ? {} : { category: category as CategoryId }) }
  })
}

export function validFavorite(value: unknown, catalog = categories): value is Favorite {
  return record(value) && validId(value.id) && typeof value.category === 'string' && Object.hasOwn(catalog, value.category) &&
    typeof value.concept === 'string' && value.concept.length <= MAX_CONCEPT &&
    (value.payment === undefined || value.payment === 'cash' || value.payment === 'bank') &&
    typeof value.cents === 'number' && Number.isSafeInteger(value.cents) && value.cents > 0 && value.cents <= MAX_CENTS
}

function readRefunds(value: unknown, expense: Entry): Refund[] {
  if (!Array.isArray(value)) throw new Error('La copia contiene reembolsos no válidos.')
  const ids = new Set<string>()
  let total = 0
  return value.map((item: unknown) => {
    if (!record(item)) throw new Error('La copia contiene un reembolso ilegible.')
    const { id, cents, date, payment } = item
    if (!validId(id) || ids.has(id.toLowerCase()) || typeof cents !== 'number' || !Number.isSafeInteger(cents) || cents <= 0 ||
      !validDay(date) || (payment !== 'bank' && payment !== 'cash')) throw new Error('La copia contiene un reembolso con datos no válidos.')
    total += cents
    if (total > expense.cents) throw new Error('Los reembolsos de la copia superan el importe de un gasto.')
    ids.add(id.toLowerCase())
    return { id: id.toLowerCase(), cents, date, payment }
  })
}

function readEntry(value: unknown, version: number, catalog: Record<CategoryId, Category>): Entry {
  if (!record(value)) throw new Error('La copia contiene un movimiento ilegible.')
  const { id, kind, cents, category, concept, date, createdAt, payment, fromFavorite, refunds } = value
  if (!validId(id)
      || (kind !== 'income' && kind !== 'expense' && !(version >= 3 && kind === 'withdrawal'))
      || typeof cents !== 'number' || !Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_CENTS
      || typeof category !== 'string' || !Object.hasOwn(catalog, category)
      || catalog[category].kind !== kind
      || (payment !== undefined && ((kind !== 'expense' && !(kind === 'income' && version >= 5)) || (payment !== 'cash' && payment !== 'bank')))
      || (fromFavorite !== undefined && (kind !== 'expense' || fromFavorite !== true))
      || (refunds !== undefined && (kind !== 'expense' || version < 4))
      || typeof concept !== 'string' || concept.length > MAX_CONCEPT
      || !validDay(date) || typeof createdAt !== 'number' || !Number.isSafeInteger(createdAt) || createdAt < 0) {
    throw new Error('La copia contiene un movimiento con datos no válidos.')
  }
  const entry: Entry = { id: id.toLowerCase(), kind, cents, category: category as CategoryId, concept: concept.trim(), date, createdAt }
  if (payment !== undefined) entry.payment = paymentSource({ ...entry, payment })
  if (fromFavorite === true) entry.fromFavorite = true
  if (refunds !== undefined) entry.refunds = readRefunds(refunds, entry)
  return entry
}

export function makeBackup({ entries, openingCents, reminders }: Ledger, { favorites, settings, categoryConfig }: BackupExtras = {}) {
  const transactions = entries.map<Entry>(({ payment, ...entry }) => {
    const source = paymentSource({ category: entry.category, payment })
    if (entry.kind === 'expense') return { ...entry, payment: source, refunds: entry.refunds?.length ? entry.refunds : undefined }
    return source === 'cash' ? { ...entry, payment: source } : entry
  })
  const version = categoryConfig ? 6 : transactions.some(entry => entry.kind === 'income' && entry.payment === 'cash') ? 5
    : transactions.some(entry => entry.refunds?.length) ? 4 : 3
  return { app: 'mi-dinero', version, currency: 'EUR', openingCents, exportedAt: new Date().toISOString(), transactions, reminders, favorites, settings, categoryConfig }
}

export function readBackup(text: string): Ledger & BackupExtras {
  let data: unknown
  try { data = JSON.parse(text) } catch { throw new Error('El archivo no contiene JSON válido.') }
  if (!record(data) || data.app !== 'mi-dinero') throw new Error('Selecciona una copia creada con Mi Dinero.')
  const { version } = data
  if ((version !== 1 && version !== 2 && version !== 3 && version !== 4 && version !== 5 && version !== 6) || data.currency !== 'EUR') throw new Error('La versión o la moneda de esta copia es incompatible.')
  if (!Array.isArray(data.transactions)) throw new Error('Falta la lista de movimientos en la copia.')
  const categoryConfig = version === 6 ? readCategoryConfig(data.categoryConfig) : undefined
  const catalog = categoryConfig ? categoryCatalog(categoryConfig).categories : categories
  const entries = data.transactions.map(value => readEntry(value, version, catalog))
  if (new Set(entries.map(entry => entry.id)).size !== entries.length) throw new Error('La copia contiene movimientos duplicados.')
  const openingCents = data.version === 1 ? 0 : data.openingCents
  if (typeof openingCents !== 'number' || !Number.isSafeInteger(openingCents) || Math.abs(openingCents) > MAX_CENTS) {
    throw new Error('La copia contiene un saldo inicial no válido.')
  }
  const backup: Ledger & BackupExtras = { entries, openingCents }
  if (categoryConfig) backup.categoryConfig = categoryConfig
  if (data.reminders !== undefined) backup.reminders = readReminders(data.reminders, catalog)
  if (data.favorites !== undefined) {
    if (!Array.isArray(data.favorites) || !data.favorites.every((item): item is Favorite => validFavorite(item, catalog)) ||
      new Set(data.favorites.map(favorite => favorite.id.toLowerCase())).size !== data.favorites.length) {
      throw new Error('La copia contiene favoritos con datos no válidos o duplicados.')
    }
    backup.favorites = data.favorites.map(({ id, category, concept, cents, payment }) => ({
      id: id.toLowerCase(), category, concept: concept.trim(), cents, ...(payment === undefined ? {} : { payment }),
    }))
  }
  if (data.settings !== undefined) {
    const settings = data.settings
    if (!record(settings) || !validMonth(settings.historyStart) || !validTheme(settings.theme) || !validDesign(settings.design)) {
      throw new Error('La copia contiene ajustes no válidos.')
    }
    backup.settings = { historyStart: settings.historyStart, theme: settings.theme, design: settings.design }
  }
  return backup
}

export function equalEntry(a: Entry | undefined, b: Entry) {
  return a?.id === b.id && a.kind === b.kind && a.cents === b.cents && a.category === b.category &&
    a.concept === b.concept && a.date === b.date && a.createdAt === b.createdAt && paymentSource(a) === paymentSource(b) && a.fromFavorite === b.fromFavorite &&
    (a.refunds?.length ?? 0) === (b.refunds?.length ?? 0) && (a.refunds ?? []).every((refund, index) => {
      const other = b.refunds![index]
      return refund.id === other.id && refund.cents === other.cents && refund.date === other.date && refund.payment === other.payment
    })
}

export function compareEntries(current: Entry[], incoming: Entry[]) {
  const remaining = new Map(current.map(entry => [entry.id, entry]))
  let added = 0
  let changed = 0
  for (const entry of incoming) {
    const previous = remaining.get(entry.id)
    if (!previous) added++
    else if (!equalEntry(previous, entry)) changed++
    remaining.delete(entry.id)
  }
  return { added, changed, removed: remaining.size }
}
