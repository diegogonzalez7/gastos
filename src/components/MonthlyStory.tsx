import { useCategories } from '../categoryContext'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowDownLeft, ArrowRight, ArrowUpRight, ChartNoAxesColumn, ChartPie, ChevronLeft, ChevronRight, CirclePlay, House, Landmark, Pause, PiggyBank, Play, ReceiptText, type LucideIcon } from 'lucide-react'
import { dateLabel, displayCategory, money, monthLabel, netExpense, percent, type Category } from '../ledger'
import type { MonthlyReport } from '../monthlyReport'
import { CategoryBadge, FittedAmount, Modal } from './ui'
import './monthly-story.css'

export function MonthlyStoryLink({ month, unread, onClick }: { month: string, unread: boolean, onClick: () => void }) {
  const label = 'Cierre de ' + monthLabel(month).toLocaleLowerCase('es')
  return <button className={'text-button monthly-story-link' + (unread ? ' unread' : '')} onClick={onClick}
    aria-label={label + (unread ? ', nuevo' : '')} aria-haspopup="dialog">
    <CirclePlay size={16} />
    {label}
    {unread && <span className="story-unread" aria-hidden="true" />}
  </button>
}

interface StorySlide {
  title: string
  tone: string
  icon?: LucideIcon
  content: ReactNode
  footer: ReactNode
}

const slideDuration = 30_000
const storyPercent = new Intl.NumberFormat('es-ES', { style: 'percent', maximumFractionDigits: 1 })

function storySlides({ month, totals, opening, closing, savingsRate, movementCount, expenseCount, spendingDays, largestExpense, previous }: MonthlyReport, categories: Record<string, Category>): StorySlide[] {
  const top = totals.breakdown[0]
  const [year, monthNumber] = month.split('-').map(Number)
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  const bankChange = closing - opening
  const slides: StorySlide[] = [{
    title: 'Balance del mes', tone: 'balance',
    content: <FittedAmount cents={totals.balance} className="story-amount" />,
    footer: movementCount === 0 ? <p className="story-caption">No hay movimientos registrados en este mes.</p> :
      <>
        {totals.expense > 0 && <p className="story-detail">Gasto medio diario <strong className="money">{money(Math.round(totals.expense / daysInMonth))}</strong></p>}
        <div className="story-metrics">
          <div><span><ArrowDownLeft size={15} />Ingresos</span><strong className="money">{money(totals.income)}</strong></div>
          <div><span><ArrowUpRight size={15} />Gastos</span><strong className="money">{money(totals.expense)}</strong></div>
        </div>
      </>,
  }, {
    title: 'Porcentaje de ahorro', tone: 'savings', icon: PiggyBank,
    content: <>
      {savingsRate === null ? <p className="story-highlight">Sin ingresos registrados</p> :
        <p className="story-amount story-savings-rate money" data-negative={savingsRate < 0}>{storyPercent.format(savingsRate)}</p>}
      <p className="story-detail">{savingsRate === null ? 'Hace falta al menos un ingreso para calcular el porcentaje.'
        : savingsRate < 0 ? 'Este mes gastaste más de lo que ingresaste.'
        : savingsRate === 0 ? 'Tus ingresos y gastos netos se equilibraron.'
        : 'Es la parte de tus ingresos que te quedó al cerrar el mes.'}</p>
      {savingsRate !== null && totals.balance !== 0 && <p className="story-insight">
        {totals.balance > 0 ? 'Ahorro en euros' : 'Gasto por encima de tus ingresos'} <strong className="money">{money(Math.abs(totals.balance))}</strong>
      </p>}
    </>,
    footer: <div className="story-metrics">
      <div><span>Ingresos del mes</span><strong className="money">{money(totals.income)}</strong></div>
      <div><span>Gastos del mes</span><strong className="money">{money(totals.expense)}</strong></div>
    </div>,
  }]

  if (top) {
    slides.push({
      title: 'La categoría en la que más gastaste', tone: 'categories', icon: ChartPie,
      content: <>
        <div className="story-category">
          <span className="story-category-share" style={{ '--share': top.share } as CSSProperties}>
            <CategoryBadge category={top.category} />
          </span>
          <strong>{categories[top.category].name}</strong>
        </div>
        <FittedAmount cents={top.cents} className="story-amount" />
        <p className="story-detail">{percent(top.share)} de tus gastos del mes.</p>
      </>,
      footer: totals.breakdown.length === 1 ? <p className="story-caption">Fue la única categoría con gastos este mes.</p> : <>
        <p className="story-detail">{totals.breakdown.length} categorías con gastos</p>
        <ul className="story-breakdown" aria-label="Siguientes categorías por gasto">
          {totals.breakdown.slice(1, 4).map(item => <li key={item.category}>
            <div><span>{categories[item.category].name}</span><strong className="money">{money(item.cents)}</strong></div>
            <div className="story-bar" aria-hidden="true"><i style={{ '--share': item.share } as CSSProperties} /></div>
          </li>)}
        </ul>
      </>,
    })
  }

  if (largestExpense) {
    const category = displayCategory(largestExpense.category)
    slides.push({
      title: 'Tu mayor gasto', tone: 'expense', icon: ReceiptText,
      content: <>
        <FittedAmount cents={netExpense(largestExpense)} className="story-amount" />
        <p className="story-highlight">{largestExpense.concept || categories[category].name}</p>
        <p className="story-detail">{dateLabel(largestExpense.date, { day: 'numeric', month: 'long' })}</p>
        <p className="story-insight"><strong>{percent(netExpense(largestExpense) / totals.expense)}</strong> de tus gastos del mes</p>
      </>,
      footer: <p className="story-caption">{expenseCount} {expenseCount === 1 ? 'gasto' : 'gastos'} en {spendingDays} {spendingDays === 1 ? 'día' : 'días'}.</p>,
    })
  }

  if (previous) {
    const difference = totals.expense - previous.expense
    const rate = previous.expense > 0 ? Math.abs(difference) / previous.expense : null
    const change = difference > 0 ? 'más' : 'menos'
    const maxExpense = Math.max(previous.expense, totals.expense)
    slides.push({
      title: 'Frente al mes anterior', tone: 'comparison', icon: ChartNoAxesColumn,
      content: difference === 0 ? <p className="story-highlight">Gastaste lo mismo</p> : <>
        <p className="story-highlight" data-spending={change}>Gastaste {change}</p>
        <FittedAmount cents={Math.abs(difference)} className="story-amount" />
        {rate !== null && <p className="story-highlight" data-spending={change}>{rate < .001 ? '<0,1 %' : storyPercent.format(rate)} {change}</p>}
      </>,
      footer: <ul className="story-breakdown" aria-label="Gastos mensuales comparados">
        {[previous, { month, expense: totals.expense }].map(item => <li key={item.month}>
          <div><span>{monthLabel(item.month)}</span><strong className="money">{money(item.expense)}</strong></div>
          {item.expense > 0 && <div className="story-bar" aria-hidden="true"><i style={{ '--share': item.expense / maxExpense } as CSSProperties} /></div>}
        </li>)}
      </ul>,
    })
  }

  slides.push({
    title: 'Saldo bancario al cierre', tone: 'closing', icon: Landmark,
    content: <>
      <FittedAmount cents={closing} className="story-amount" />
      <p className="story-detail">El saldo de tu cuenta bancaria al terminar {monthLabel(month).toLocaleLowerCase('es')}.</p>
    </>,
    footer: <>
      <p className="story-detail">{movementCount} {movementCount === 1 ? 'movimiento registrado' : 'movimientos registrados'}.</p>
      <div className="story-metrics">
        <div><span>Saldo al empezar</span><strong className="money">{money(opening)}</strong></div>
        <div><span>Variación del mes</span><strong className="money">{bankChange > 0 ? '+' : ''}{money(bankChange)}</strong></div>
      </div>
    </>,
  })
  return slides
}

export function MonthlyStory({ report, onClose, onHistory, onHome }: {
  report: MonthlyReport, onClose: () => void, onHistory: () => void, onHome: () => void,
}) {
  const [position, setPosition] = useState({ index: 0, direction: 'forward' })
  const [paused, setPaused] = useState(false)
  const pointer = useRef<{ x: number, y: number, id: number } | null>(null)
  const progress = useRef<HTMLSpanElement>(null)
  const playback = useRef({ index: -1, elapsed: 0 })
  const { categories } = useCategories()
  const slides = storySlides(report, categories)
  const index = Math.min(position.index, slides.length - 1)
  const slide = slides[index]
  const SlideIcon = slide.icon
  const last = index === slides.length - 1

  useEffect(() => {
    if (playback.current.index !== index) playback.current = { index, elapsed: 0 }
    const bar = progress.current
    if (!bar) return
    let frame = 0
    let previous = performance.now()
    const draw = () => {
      const fraction = Math.min(playback.current.elapsed / slideDuration, 1)
      bar.style.transform = `scaleX(${fraction})`
      return fraction
    }
    function tick(now: number) {
      playback.current.elapsed += Math.max(0, now - previous)
      previous = now
      if (draw() < 1) frame = requestAnimationFrame(tick)
      else if (!last) setPosition({ index: index + 1, direction: 'forward' })
    }
    function syncVisibility() {
      cancelAnimationFrame(frame)
      previous = performance.now()
      if (!document.hidden && playback.current.elapsed < slideDuration) frame = requestAnimationFrame(tick)
    }
    draw()
    if (paused) return
    syncVisibility()
    document.addEventListener('visibilitychange', syncVisibility)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', syncVisibility)
    }
  }, [index, last, paused])

  function go(next: number) {
    if (next >= 0 && next < slides.length && next !== index) {
      setPosition({ index: next, direction: next > index ? 'forward' : 'back' })
    }
  }

  return <Modal title="Cierre mensual" className="story-dialog" onClose={onClose} onKeyDown={event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      go(index + (event.key === 'ArrowRight' ? 1 : -1))
    }
  }}>
    <div className="story-playback">
      <div className="story-progress" role="group" aria-label="Páginas del resumen">
        {slides.map((item, step) => <button key={item.tone} type="button" aria-label={item.title}
          aria-current={step === index ? 'step' : undefined} onClick={() => go(step)} className={step < index ? 'filled' : ''}>
          <span key={step === index ? 'active' : 'inactive'} ref={step === index ? progress : undefined}
            className="story-progress-fill" aria-hidden="true" />
        </button>)}
      </div>
      <button className="icon-button story-pause" type="button" aria-label={paused ? 'Reanudar historia' : 'Pausar historia'} onClick={() => setPaused(value => !value)}>
        {paused ? <Play size={17} /> : <Pause size={17} />}
      </button>
    </div>
    <div className="story-stage" aria-live="polite" aria-atomic="true"
      onPointerDown={event => { if (event.button === 0) pointer.current = { x: event.clientX, y: event.clientY, id: event.pointerId } }}
      onPointerUp={event => {
        const start = pointer.current
        pointer.current = null
        if (!start || start.id !== event.pointerId) return
        const dx = event.clientX - start.x
        const dy = Math.abs(event.clientY - start.y)
        if (Math.abs(dx) > 45 && Math.abs(dx) > dy) go(index + (dx < 0 ? 1 : -1))
        else if (Math.abs(dx) < 12 && dy < 12) {
          const { left, width } = event.currentTarget.getBoundingClientRect()
          if (event.clientX < left + width / 3) go(index - 1)
          else if (last) onHome()
          else go(index + 1)
        }
      }}
      onPointerCancel={() => { pointer.current = null }}>
      <article key={slide.tone} className={'story-scene story-' + slide.tone} data-direction={position.direction}>
        <div className="story-scene-content">
          <header className="story-scene-heading">
            <div>
              <p className="story-month">{monthLabel(report.month)}</p>
              <h3>{slide.title}</h3>
            </div>
            <div className="story-header-illustration" aria-hidden="true">
              {SlideIcon ? <div className="story-header-icon"><SlideIcon strokeWidth={1.6} /></div> :
                <img className="story-wallet-image" src={import.meta.env.BASE_URL + 'cartera.webp'} alt="" />}
            </div>
          </header>
          <div className="story-scene-details">{slide.content}</div>
          <footer className="story-scene-footer">{slide.footer}</footer>
        </div>
      </article>
    </div>
    <div className="story-actions">
      <button className="secondary story-back" aria-label="Historia anterior" disabled={index === 0} onClick={() => go(index - 1)}><ChevronLeft size={20} /></button>
      {last ? <>
        <button className="secondary story-home" onClick={onHome}><House size={17} />Volver al inicio</button>
        <button className="primary" onClick={onHistory}>Ver movimientos<ArrowRight size={17} /></button>
      </>
        : <button className="primary" onClick={() => go(index + 1)}>Siguiente<ChevronRight size={20} /></button>}
    </div>
  </Modal>
}
