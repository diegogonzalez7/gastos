import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive, Bell, CalendarClock, Check, ChevronRight, CircleAlert, Database, Ellipsis, LayoutDashboard,
  List, MonitorSmartphone, Moon, Palette, PieChart, Plus, Settings, Shield, SlidersHorizontal, Sun, X, type LucideIcon,
} from 'lucide-react'
import {
  accountBalances, calendarDay, capitalize, categoryCatalog, dateLabel, defaultCategories, displayCategory, entriesThrough, latestFirst, monthLabel, monthly, shiftMonth, summarize, type CategoryId, type Entry, type Refund,
} from './ledger'
import { readLedger, saveDesign, saveEntry, saveFavorite, saveTheme, storageMessage, watchEntries } from './storage'
import { Brand, Modal } from './components/ui'
import { Backups } from './components/Backups'
import { MonthControl } from './components/Calendar'
import { HistorySettings } from './components/HistorySettings'
import { CategorySettings } from './components/CategorySettings'
import { CategoryContext } from './categoryContext'
import { OpeningBalance } from './components/OpeningBalance'
import { Refunds } from './components/Refunds'
import { Editor, type EditorDraft } from './components/Editor'
import { CategoryView, Dashboard, FavoriteManager, History } from './components/LedgerViews'
import { readFavorites, type Favorite } from './favorites'
import { Reminders } from './components/Reminders'
import { TodayReminders } from './components/TodayReminders'
import { MonthlyAlert } from './components/MonthlyAlert'
import { ReportStory, StoryLink } from './components/ReportStory'
import { annualReport, monthlyReport } from './monthlyReport'
import type { Reminder } from './reminders'
import { DesignPicker } from './components/DesignPicker'
import { MovementConfirmation } from './components/MovementConfirmation'
import { PrivacySettings } from './components/PrivacySettings'
import { sendPendingUsage, trackUsage, usageConfigured } from './usage'
import { defaultUsageState } from './usageState'
import { cacheAppearance, designLabel, hasLandscape, savedDesign, savedTheme, type Design, type Theme } from './appearance'

const pages = {
  resumen: { label: 'Resumen', icon: LayoutDashboard },
  movimientos: { label: 'Movimientos', icon: List },
  categorias: { label: 'Categorías', icon: PieChart },
}
type Page = keyof typeof pages
const pageIds = Object.keys(pages) as Page[]
const seenReportKey = 'mi-dinero:seen-monthly-story'
const newMovementHash = '#nuevo-movimiento'
const settingsSections = [
  { id: 'general', label: 'General', detail: 'Mes de inicio', icon: SlidersHorizontal },
  { id: 'categories', label: 'Categorías', detail: 'Añadir, renombrar y ocultar', icon: PieChart },
  { id: 'appearance', label: 'Apariencia', detail: 'Tema y diseño', icon: Palette },
  { id: 'monthly-alert', label: 'Notificaciones', detail: 'Aviso del cierre mensual', icon: CalendarClock },
  { id: 'privacy', label: 'Privacidad', detail: 'Estadísticas de uso', icon: Shield },
  { id: 'backup', label: 'Copias de seguridad', detail: 'Dropbox, exportar y restaurar', icon: Archive },
] as const

function savedSeenReport() {
  try { return localStorage.getItem(seenReportKey) } catch { return null }
}

function pageFromHash(): Page {
  const value = location.hash.slice(1)
  return Object.hasOwn(pages, value) ? value as Page : 'resumen'
}
const themeOptions: { value: Theme, label: string, icon: LucideIcon }[] = [
  { value: 'system', label: 'Sistema', icon: MonitorSmartphone },
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Oscuro', icon: Moon },
]
function ThemeControl({ theme, onChange }: { theme: Theme, onChange: (theme: Theme) => void }) {
  return <div className="theme-control" role="group" aria-label="Apariencia">
    {themeOptions.map(({ value, label, icon: Icon }) => <button key={value} onClick={() => onChange(value)}
      title={label} aria-label={'Tema ' + label.toLowerCase()} aria-pressed={theme === value}>
      <Icon size={16} /><span>{label}</span></button>)}
  </div>
}

export default function App() {
  const [today, setToday] = useState(calendarDay)
  const [page, setPage] = useState<Page>(pageFromHash)
  const [historyStart, setHistoryStart] = useState(() => today.slice(0, 4) + '-01')
  const [selectedMonth, setMonth] = useState(() => today.slice(0, 7))
  const currentMonth = today.slice(0, 7)
  const firstHistoryMonth = historyStart > currentMonth ? currentMonth : historyStart
  const month = selectedMonth > currentMonth ? currentMonth : selectedMonth < firstHistoryMonth ? firstHistoryMonth : selectedMonth
  const [allMonths, setAllMonths] = useState(false)
  const [category, setCategory] = useState<CategoryId | null>(null)
  const [theme, setTheme] = useState<Theme>(savedTheme)
  const [design, setDesign] = useState<Design>(savedDesign)
  const [openingCents, setOpeningCents] = useState(0)
  const [editingOpening, setEditingOpening] = useState<number | null>(null)
  const [entries, setEntries] = useState<Entry[]>([])
  const [reminders, setReminders] = useState<Reminder[]>([])
  const [dismissedReminderDay, setDismissedReminderDay] = useState<string | null>(null)
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [loadError, setLoadError] = useState('')
  const [usageEnabled, setUsageEnabled] = useState(defaultUsageState.enabled)
  const [editor, setEditor] = useState<(EditorDraft & { fromTodayReminders?: boolean }) | null>(null)
  const [refundDialog, setRefundDialog] = useState<{ entry: Entry, selected?: Refund } | null>(null)
  const [categoryConfig, setCategoryConfig] = useState(defaultCategories)
  const catalog = useMemo(() => categoryCatalog(categoryConfig), [categoryConfig])
  const [favorites, setFavorites] = useState(readFavorites)
  const [utility, setUtility] = useState<(typeof settingsSections)[number]['id'] | 'more' | 'reminders' | 'designs' | 'favorites' | 'settings' | null>(null)
  const [storyPeriod, setStoryPeriod] = useState<string | null>(null)
  const [seenReport, setSeenReport] = useState(savedSeenReport)
  const [toast, setToast] = useState<{ label: string, undo?: () => Promise<void> } | null>(null)
  const [confirmation, setConfirmation] = useState<{ entry: Entry, fromReminder: boolean } | null>(null)
  const dismissConfirmation = useCallback(() => setConfirmation(null), [])
  const pageContent = useRef<HTMLDivElement>(null)
  const undoInProgress = useRef(false)
  const sequence = useRef(0)

  const reload = useCallback(async () => {
    const order = ++sequence.current
    try {
      const ledger = await readLedger()
      if (order === sequence.current) {
        setOpeningCents(ledger.openingCents)
        setEntries(latestFirst(ledger.entries))
        setReminders(ledger.reminders)
        setHistoryStart(ledger.settings.historyStart)
        setTheme(ledger.settings.theme)
        setDesign(ledger.settings.design)
        setFavorites(ledger.favorites)
        setCategoryConfig(ledger.categoryConfig)
        setUsageEnabled(ledger.usageEnabled)
        cacheAppearance(ledger.settings.theme, ledger.settings.design)
        setLoadState('ready')
      }
    } catch (err) {
      if (order === sequence.current) { setLoadState('error'); setLoadError(storageMessage(err)) }
    }
  }, [])
  useEffect(() => { void reload(); return watchEntries(reload) }, [reload])
  useEffect(() => {
    if (loadState !== 'ready' || !usageEnabled || !usageConfigured) return
    const opened = () => { if (!document.hidden) void trackUsage('open') }
    opened()
    document.addEventListener('visibilitychange', opened)
    window.addEventListener('online', sendPendingUsage)
    return () => {
      document.removeEventListener('visibilitychange', opened)
      window.removeEventListener('online', sendPendingUsage)
    }
  }, [loadState, usageEnabled])
  useEffect(() => {
    let timer: number
    let localMonth = calendarDay().slice(0, 7)
    function refreshDay() {
      const now = new Date()
      const day = calendarDay(now)
      const nextMonth = day.slice(0, 7)
      if (nextMonth !== localMonth) {
        const previous = localMonth
        localMonth = nextMonth
        setMonth(selected => selected === previous && nextMonth >= firstHistoryMonth ? nextMonth : selected)
      }
      setToday(day)
      const midnight = new Date(now)
      midnight.setHours(24, 0, 0, 0)
      window.clearTimeout(timer)
      timer = window.setTimeout(refreshDay, midnight.getTime() - now.getTime())
    }
    refreshDay()
    function onVisibilityChange() {
      refreshDay()
      if (!document.hidden) setDismissedReminderDay(null)
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [firstHistoryMonth])
  useEffect(() => {
    document.documentElement.toggleAttribute('data-app-ready', loadState !== 'loading')
  }, [loadState])
  const canOpenShortcut = loadState === 'ready' && !editor && !utility &&
    editingOpening === null && !refundDialog && !storyPeriod && !confirmation
  useEffect(() => {
    const navigate = () => {
      if (location.hash === newMovementHash) {
        if (loadState !== 'ready') return
        history.replaceState(history.state, '', '#' + page)
        if (canOpenShortcut) setEditor({ date: calendarDay(), focusAmount: true })
        return
      }
      setPage(pageFromHash())
      window.scrollTo(0, 0)
    }
    if (location.hash === newMovementHash) navigate()
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [loadState, page, canOpenShortcut])
  useEffect(() => {
    document.title = pages[page].label + ' · Mi Dinero'
  }, [page])
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const root = document.documentElement
      const dark = design === 'original' ? theme === 'dark' || (theme === 'system' && media.matches) : design !== 'sand'
      if (design === 'original') delete root.dataset.design
      else root.dataset.design = design
      root.dataset.theme = dark ? 'dark' : 'light'
      const canvas = getComputedStyle(root).getPropertyValue('--canvas').trim()
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', canvas)
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [design, theme])
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), toast.undo ? 10_000 : 3600)
    return () => window.clearTimeout(timer)
  }, [toast])

  const postedEntries = useMemo(() => entriesThrough(entries, today), [entries, today])
  const monthEntries = useMemo(() => monthly(postedEntries, month), [postedEntries, month])
  const totals = useMemo(() => summarize(monthEntries), [monthEntries])
  const account = useMemo(() => accountBalances({ entries: postedEntries, openingCents }, month), [postedEntries, openingCents, month])
  const lastClosedMonth = shiftMonth(currentMonth, -1)
  const previousMonth = shiftMonth(month, -1)
  const reportLinkMonth = previousMonth >= firstHistoryMonth && previousMonth < currentMonth ? previousMonth : null
  const unreadReport = reportLinkMonth === lastClosedMonth && seenReport !== lastClosedMonth &&
    postedEntries.some(entry => entry.date.startsWith(lastClosedMonth) || entry.refunds?.some(refund => refund.date.startsWith(lastClosedMonth)))
  const firstHistoryDay = firstHistoryMonth + '-01'
  const annual = useMemo(() => {
    if (!currentMonth.endsWith('-01') || lastClosedMonth >= currentMonth || lastClosedMonth < firstHistoryMonth) return null
    const closed = annualReport(postedEntries, openingCents, lastClosedMonth.slice(0, 4), firstHistoryMonth)
    return closed.movementCount ? closed : null
  }, [postedEntries, openingCents, currentMonth, lastClosedMonth, firstHistoryMonth])
  const report = useMemo(() => {
    if (!storyPeriod) return null
    if (storyPeriod.length === 4) return annual?.year === storyPeriod ? annual : null
    return storyPeriod >= firstHistoryMonth && storyPeriod < currentMonth
      ? monthlyReport(postedEntries, openingCents, storyPeriod, firstHistoryMonth) : null
  }, [annual, postedEntries, openingCents, storyPeriod, firstHistoryMonth, currentMonth])
  const dueReminders = useMemo(() => reminders.filter(reminder => !reminder.paid && calendarDay(new Date(reminder.at)) === today)
    .sort((a, b) => a.at - b.at), [reminders, today])
  const showTodayReminders = loadState === 'ready' && dismissedReminderDay !== today && dueReminders.length > 0 &&
    !utility && !editor && editingOpening === null && !refundDialog && !report && !confirmation
  const wholeHistory = page === 'movimientos' && allMonths
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const animation = pageContent.current?.animate([
      { opacity: .52, transform: 'translateY(6px)' },
      { opacity: 1, transform: 'none' },
    ], { duration: 240, easing: 'cubic-bezier(.2, .75, .25, 1)' })
    return () => animation?.cancel()
  }, [month, wholeHistory])
  function notify(label: string, undo?: () => Promise<void>) { setToast({ label, undo }) }
  async function undoDeletion(action: () => Promise<void>) {
    if (undoInProgress.current) return
    undoInProgress.current = true
    notify('Recuperando…')
    try { await action(); await reload(); notify('Movimiento recuperado') }
    catch (error) { notify(error instanceof DOMException && error.name === 'ConstraintError' ? 'El movimiento ya existe.' : storageMessage(error)) }
    finally { undoInProgress.current = false }
  }
  async function changeTheme(next: Theme) {
    try { await saveTheme(next); await reload() }
    catch (error) { notify(storageMessage(error)) }
  }
  async function changeDesign(next: Design) {
    try { await saveDesign(next); await reload() }
    catch (error) { notify(storageMessage(error)) }
  }
  function goTo(next: Page) {
    if (page !== next) location.hash = next
    setPage(next)
    window.scrollTo(0, 0)
  }
  function showHistory(id?: CategoryId) {
    setCategory(id ?? null)
    setAllMonths(false)
    goTo('movimientos')
  }
  function add(id?: CategoryId) {
    const date = wholeHistory || month === currentMonth ? today : month + '-01'
    setEditor({ date, category: id })
  }
  function edit(entry: Entry) { setEditor({ date: entry.date, original: entry }) }
  function registerReminder(reminder: Reminder, fromTodayReminders = false) {
    setUtility(null)
    setEditor({ date: calendarDay(), reminder, category: displayCategory(reminder.category ?? 'otherExpense'), fromTodayReminders })
  }
  function closeEditor() {
    if (editor?.reminder && !editor.fromTodayReminders) setUtility('reminders')
    setEditor(null)
  }
  function openRefunds(entry: Entry, selected?: Refund) {
    setEditor(null)
    setRefundDialog({ entry, selected })
  }
  function editFavorite(favorite?: Favorite) {
    setUtility(null)
    setEditor({ date: calendarDay(), favorite, mode: 'favorite' })
  }
  async function changeFavorite(id: string, favorite: Favorite | null) {
    setFavorites(await saveFavorite(id, favorite))
    setEditor(null)
    notify(favorite ? 'Favorito guardado' : 'Favorito eliminado')
  }
  function saved(date: string | null, message: string, undo?: () => Promise<void>) {
    if (date) setMonth(date.slice(0, 7))
    setEditor(null)
    void reload()
    notify(message, undo)
  }
  function movementSaved(entry: Entry) {
    if (editor?.original) { saved(entry.date, 'Cambios guardados'); return }
    if (entry.kind !== 'withdrawal') void trackUsage('first_movement')
    const paidReminder = editor?.reminder
    if (paidReminder) setReminders(current => current.map(item => item.id === paidReminder.id ? { ...item, paid: true } : item))
    setEntries(current => latestFirst([...current.filter(item => item.id !== entry.id), entry]))
    setMonth(entry.date.slice(0, 7))
    setToast(null)
    setEditor(null)
    setConfirmation({ entry, fromReminder: !!editor?.reminder })
    void reload()
  }
  function openMonthlyStory() {
    if (!reportLinkMonth) return
    if (unreadReport) {
      setSeenReport(reportLinkMonth)
      try { localStorage.setItem(seenReportKey, reportLinkMonth) } catch { /* The story still opens. */ }
    }
    setStoryPeriod(reportLinkMonth)
  }
  const navLinks = (mobile: boolean) => pageIds.map(key => {
    const Icon = pages[key].icon
    return <a key={key} className="nav-item" href={'#' + key} aria-current={page === key ? 'page' : undefined}
      onClick={() => { setUtility(null); if (key === 'movimientos') setCategory(null) }}>
      <Icon size={mobile ? 21 : 19} strokeWidth={1.8} /><span>{pages[key].label}</span></a>
  })
  const closeUtility = () => setUtility(null)
  const backToSettings = () => setUtility('settings')
  const addButton = (mobile: boolean) => <button className={'primary new-button ' + (mobile ? 'mobile-new' : 'desktop-new')}
    aria-label="Nuevo movimiento" onClick={() => add()} disabled={loadState !== 'ready'}>
    <Plus size={19} />{mobile ? <span>Nuevo</span> : <><span className="new-label-full">Nuevo movimiento</span><span className="new-label-compact">Nuevo</span></>}
  </button>

  return <CategoryContext.Provider value={catalog}><div className="app-shell" inert={loadState === 'loading'}>
    {hasLandscape(design) && <div className="app-landscape" aria-hidden="true" />}
    <a href="#main-content" className="skip-link" onClick={event => { event.preventDefault(); document.getElementById('main-content')?.focus() }}>Saltar al contenido</a>
    <aside className="sidebar">
      <a href="#resumen" className="brand-link" aria-label="Mi Dinero, resumen"><Brand /></a>
      <nav className="side-navigation" aria-label="Navegación principal">{navLinks(false)}</nav>
      <div className="sidebar-bottom">
        <button className="nav-item backup-nav" disabled={loadState !== 'ready'} onClick={() => setUtility('reminders')}><Bell size={19} />Recordatorios</button>
        <button className="nav-item backup-nav" onClick={backToSettings}><Settings size={19} />Ajustes</button>
        <div className="local-status"><span />Datos en este dispositivo</div>
      </div>
    </aside>
    <header className="mobile-top"><a href="#resumen" className="brand-link"><Brand /></a>{addButton(true)}</header>
    <main id="main-content" tabIndex={-1} className="main-content">
      <div className="main-inner">
        <header className="page-header">
          <div><h1>{pages[page].label}</h1><p>{capitalize(dateLabel(today, { weekday: 'long', day: 'numeric', month: 'long' }))}</p></div>
          <div className="header-actions"><MonthControl month={month} firstHistoryMonth={firstHistoryMonth} currentMonth={currentMonth} allMonths={wholeHistory} allowAll={page === 'movimientos'}
            onChange={(next, all = false) => { setMonth(next); setAllMonths(all) }} />{addButton(false)}</div>
        </header>
        {loadState === 'error'
          ? <div className="storage-error" role="alert"><CircleAlert size={23} /><p>{loadError}</p><button className="secondary" onClick={reload}>Reintentar</button></div>
          : loadState === 'ready' && <div key={page} ref={pageContent} className="page-content">
            {page === 'resumen' ? <>
              {(annual || reportLinkMonth) && <div className="monthly-story-entry">
                {annual && <StoryLink label={'Cierre anual de ' + annual.year} onClick={() => setStoryPeriod(annual.year)} />}
                {reportLinkMonth && <StoryLink label={'Cierre de ' + monthLabel(reportLinkMonth).toLocaleLowerCase('es')}
                  unread={unreadReport} onClick={openMonthlyStory} />}
              </div>}
              <Dashboard account={account} openingCents={openingCents} onOpening={() => setEditingOpening(openingCents)} entries={entries} month={month} firstHistoryDay={firstHistoryDay} today={today}
                totals={totals} onAdd={add} onEdit={edit} onEditRefund={openRefunds}
                favorites={favorites} onUseFavorite={favorite => setEditor({ date: calendarDay(), favorite })}
                onManageFavorites={() => favorites.length ? setUtility('favorites') : editFavorite()}
                onHistory={showHistory} onCategories={() => goTo('categorias')} />
            </>
            : page === 'movimientos' ? <History entries={entries} month={wholeHistory ? null : month} firstHistoryDay={firstHistoryDay} today={today} category={category} onClearCategory={() => setCategory(null)}
              onEdit={edit} onEditRefund={openRefunds} onAdd={add} />
            : <CategoryView totals={totals} onHistory={showHistory} onAdd={add} />}
          </div>}
      </div>
    </main>
    <nav className="mobile-nav" aria-label="Navegación principal">{navLinks(true)}
      <button className="nav-item" onClick={() => setUtility('more')}><Ellipsis size={21} /><span>Más</span></button></nav>
    {editingOpening !== null && <OpeningBalance original={editingOpening} onClose={() => setEditingOpening(null)}
      onSaved={() => { setEditingOpening(null); void reload(); notify('Saldo inicial guardado') }} />}
    {editor && <Editor key={editor.original?.id ?? 'new'} draft={editor} firstHistoryDay={firstHistoryDay} today={today} onClose={closeEditor}
      onDuplicate={entry => setEditor({ date: calendarDay(), copy: entry })} onSaved={movementSaved} onFavorite={changeFavorite} onRefunds={openRefunds}
      onDeleted={entry => saved(null, 'Movimiento eliminado', () => saveEntry(entry))} />}
    {refundDialog && <Refunds entry={refundDialog.entry} selected={refundDialog.selected} firstHistoryDay={firstHistoryDay} today={today} onClose={() => {
      if (!refundDialog.selected) edit(refundDialog.entry)
      setRefundDialog(null)
    }} onSaved={(message, undo) => { setRefundDialog(null); void reload(); notify(message, undo) }} />}
    {utility === 'favorites' && <FavoriteManager favorites={favorites} onEdit={editFavorite} onClose={() => setUtility(null)} />}
    {report && <ReportStory key={storyPeriod} report={report} onClose={() => setStoryPeriod(null)}
      onHistory={'month' in report ? () => { setStoryPeriod(null); setMonth(report.month); showHistory() } : undefined}
      onHome={() => { setStoryPeriod(null); setMonth(currentMonth); goTo('resumen') }} />}
    {utility === 'more' && <Modal title="Más opciones" onClose={closeUtility}>
      <button className="more-backup more-reminders" disabled={loadState !== 'ready'} onClick={() => setUtility('reminders')}><Bell size={20} />Recordatorios<ChevronRight size={17} /></button>
      <button className="more-backup" onClick={backToSettings}><Settings size={20} />Ajustes<ChevronRight size={17} /></button>
    </Modal>}
    {utility === 'reminders' && <Reminders reminders={reminders} onClose={() => setUtility(null)} onChange={reload} onRegister={registerReminder} />}
    {showTodayReminders && <TodayReminders reminders={dueReminders} onClose={() => setDismissedReminderDay(today)}
      onRegister={reminder => registerReminder(reminder, true)} onPaid={paid => {
        setReminders(current => current.map(item => item.id === paid.id ? paid : item))
        if (dueReminders.length === 1) notify('Recordatorio marcado como pagado')
        void reload()
      }} />}
    {utility === 'settings' && <Modal title="Ajustes" onClose={closeUtility}>
      <div className="settings-navigation">
        {settingsSections.map(({ id, label, detail, icon: Icon }) => <button key={id} type="button" aria-label={label}
          aria-describedby={`settings-${id}`} aria-haspopup="dialog" disabled={(id === 'general' || id === 'categories' || id === 'privacy') && loadState !== 'ready'}
          onClick={() => setUtility(id)}>
          <span className="utility-icon"><Icon size={19} /></span>
          <span><strong>{label}</strong><small id={`settings-${id}`}>{detail}</small></span>
          <ChevronRight size={16} />
        </button>)}
      </div>
      <p className="local-note settings-local-note"><Database size={17} />Tus datos se guardan en este dispositivo.</p>
    </Modal>}
    {utility === 'privacy' && <PrivacySettings enabled={usageEnabled} onClose={closeUtility} onBack={backToSettings}
      onChange={next => { setUsageEnabled(next); void reload() }} />}
    {utility === 'categories' && <CategorySettings config={categoryConfig} onClose={closeUtility} onBack={backToSettings}
      onSaved={next => { setCategoryConfig(next); void reload() }} />}
    {utility === 'appearance' && <Modal title="Apariencia" onClose={closeUtility} onBack={backToSettings}>
      {design === 'original' && <ThemeControl theme={theme} onChange={changeTheme} />}
      <button className="design-launch" aria-label="Elegir diseño" aria-haspopup="dialog" onClick={() => setUtility('designs')}>
        <Palette size={16} /><span>Diseños</span><strong>{designLabel(design)}</strong>
      </button>
    </Modal>}
    {utility === 'monthly-alert' && <MonthlyAlert onClose={closeUtility} onBack={backToSettings} />}
    {utility === 'designs' && <DesignPicker selected={design} originalTheme={theme} onChange={changeDesign}
      onClose={closeUtility} onBack={() => setUtility('appearance')} />}
    {utility === 'general' && <HistorySettings start={firstHistoryMonth} onClose={closeUtility} onBack={backToSettings} onSaved={next => {
      setHistoryStart(next)
      setMonth(selected => selected < next ? next : selected)
      setUtility(null)
      void reload()
      notify('Mes de inicio guardado')
    }} />}
    {utility === 'backup' && <Backups ledger={loadState === 'ready' ? {
      entries, openingCents, reminders, favorites, categoryConfig, settings: { historyStart, theme, design },
    } : null} onClose={closeUtility} onBack={backToSettings}
      onRestored={() => { setUtility(null); void reload(); notify('Copia restaurada') }} />}
    {confirmation && <MovementConfirmation {...confirmation} entries={postedEntries} onDismiss={dismissConfirmation} />}
    {toast && <div className="toast"><span className="toast-message" role="status"><Check size={17} />{toast.label}</span>
      {toast.undo && <button className="toast-undo" onClick={() => { if (toast.undo) void undoDeletion(toast.undo) }}>Deshacer</button>}
      <button aria-label="Ocultar aviso" onClick={() => setToast(null)}><X size={14} /></button>
    </div>}
  </div></CategoryContext.Provider>
}
