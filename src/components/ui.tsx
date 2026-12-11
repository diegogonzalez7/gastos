import { useCategories } from '../categoryContext'
import { useEffect, useId, useLayoutEffect, useRef, type CSSProperties, type KeyboardEventHandler, type ReactNode, type RefObject } from 'react'
import {
  Coffee, Music, PawPrint, Scissors, Shirt, Utensils, BookOpen, BriefcaseBusiness, Gift, HeartPulse, House, Landmark, Laptop, Layers3,
  ChevronLeft, Plane, ReceiptText, ShoppingBag, ShoppingBasket, Ticket, TrainFront, X, type LucideIcon,
} from 'lucide-react'
import { money, type CategoryId } from '../ledger'

const icons: Record<CategoryId, LucideIcon> = {
  food: ShoppingBasket, transport: TrainFront, leisure: Ticket, home: House,
  health: HeartPulse, shopping: ShoppingBag, travel: Plane, education: BookOpen,
  otherExpense: Layers3, salary: BriefcaseBusiness, freelance: Laptop, withdrawal: Landmark,
  supermarket: ShoppingBasket, meal: Utensils, machine: Coffee, clothes: Shirt, hair: Scissors, vet: PawPrint,
  spotify: Music, giftExpense: Gift, bet: Ticket, quiniela: Ticket, betIncome: Ticket, quinielaIncome: Ticket,
  pets: PawPrint, subscriptions: ReceiptText, gift: Gift, otherIncome: Landmark,
}

export function CategoryBadge({ category }: { category: CategoryId }) {
  const { categories } = useCategories()
  const Icon = icons[category] ?? Layers3
  return <span className="category-badge"
    style={{ '--category-color': categories[category].color } as CSSProperties}>
    <Icon size={21} strokeWidth={1.8} aria-hidden="true" />
  </span>
}

export function Brand() {
  return <span className="brand">
    <img width="39" height="39" src={import.meta.env.BASE_URL + 'icons/icon-192.png'} alt="" />
    <span>Mi Dinero</span>
  </span>
}

export function FittedAmount({ cents, className, showSign = false }: { cents: number, className: string, showSign?: boolean }) {
  const amount = (showSign && cents > 0 ? '+' : '') + money(cents)
  const amountBox = useRef<HTMLDivElement>(null)
  const amountMeasure = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const box = amountBox.current!
    const measure = amountMeasure.current!
    function fit() {
      const naturalWidth = measure.getBoundingClientRect().width
      if (!naturalWidth || !box.clientWidth) return
      const scale = Math.min(1, (box.clientWidth - 1) / naturalWidth)
      box.style.setProperty('--balance-scale', String(scale))
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(box)
    observer.observe(measure)
    return () => observer.disconnect()
  }, [amount])

  return <div ref={amountBox} className={className + ' fitted-amount'}>
    <span ref={amountMeasure} className="fitted-amount-measure money" aria-hidden="true">{amount}</span>
    <span className="fitted-amount-value money">{amount}</span>
  </div>
}

export function AmountInput({ label, value, onChange, inputRef, selectOnFocus = false, required = true }: {
  label: string, value: string, onChange: (value: string) => void, selectOnFocus?: boolean, required?: boolean,
  inputRef?: RefObject<HTMLInputElement | null>,
}) {
  const placeholder = '0,00'
  return <label className="field">{label}
    <span className="amount-input money">
      <span className="amount-input-value">
        <span className="amount-input-measure" aria-hidden="true">{value || placeholder}</span>
        <input ref={inputRef} type="text" inputMode="decimal" placeholder={placeholder} aria-label={label}
          maxLength={20} required={required} autoComplete="off" value={value}
          onFocus={selectOnFocus ? event => event.currentTarget.select() : undefined}
          onChange={event => {
            let next = event.currentTarget.value.trim().replace(/^[,.]/, '0,')
            // Keep pasted Spanish amounts with thousands separators editable.
            if (/^-?\d{1,3}(\.\d{3})+,\d{0,2}$/.test(next)) next = next.replaceAll('.', '')
            if (/^-?\d*(?:[,.]\d{0,2})?$/.test(next)) onChange(next)
          }} />
      </span>
      <span className="amount-input-currency" aria-hidden="true">€</span>
    </span>
  </label>
}

export async function finishDialog(dialog: HTMLDialogElement | null, finish: () => void) {
  if (!dialog) { finish(); return }
  if (dialog.hasAttribute('data-exiting')) return
  const sheet = dialog.querySelector<HTMLElement>('.sheet')!
  dialog.setAttribute('data-exiting', '')
  sheet.inert = true
  await Promise.allSettled(sheet.getAnimations().map(animation => animation.finished))
  if (dialog.isConnected) finish()
}

export function Modal({
  title, children, onClose, onBack, busy = false, className = '', onKeyDown, dialogRef,
  closeChangesContent = false, backChangesContent = false, closeOnContentClick = false,
}: {
  title: string, children: ReactNode, onClose: () => void, onBack?: () => void, busy?: boolean, className?: string,
  onKeyDown?: KeyboardEventHandler<HTMLDialogElement>, dialogRef?: RefObject<HTMLDialogElement | null>,
  closeChangesContent?: boolean, backChangesContent?: boolean, closeOnContentClick?: boolean,
}) {
  const fallbackRef = useRef<HTMLDialogElement>(null)
  const ref = dialogRef ?? fallbackRef
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    const viewport = window.visualViewport
    const fitViewport = () => {
      if (!viewport || window.innerWidth > 520) return
      dialog.style.top = viewport.offsetTop + 'px'
      dialog.style.bottom = 'auto'
      dialog.style.height = viewport.height + 'px'
      dialog.style.maxHeight = viewport.height + 'px'
    }
    let revealTimer: number
    const revealField = (event: FocusEvent) => {
      const field = event.target
      if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement)) return
      window.clearTimeout(revealTimer)
      revealTimer = window.setTimeout(() => {
        if (field === document.activeElement) field.scrollIntoView({ block: 'nearest' })
      }, 300)
    }
    fitViewport()
    viewport?.addEventListener('resize', fitViewport)
    viewport?.addEventListener('scroll', fitViewport)
    dialog.addEventListener('focusin', revealField)
    const original = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.clearTimeout(revealTimer)
      viewport?.removeEventListener('resize', fitViewport)
      viewport?.removeEventListener('scroll', fitViewport)
      dialog.removeEventListener('focusin', revealField)
      dialog.close()
      document.body.style.overflow = original
    }
  }, [ref])
  function request(action: () => void, changesContent: boolean) {
    if (busy || ref.current?.hasAttribute('data-exiting')) return
    if (changesContent) action()
    else void finishDialog(ref.current, action)
  }
  return <dialog ref={ref} className={'dialog ' + className} aria-labelledby={titleId} onKeyDown={onKeyDown}
    onCancel={event => { event.preventDefault(); request(onClose, closeChangesContent) }}
    onClick={event => {
      const target = event.target
      if (target === ref.current || (closeOnContentClick && target instanceof Element &&
        !target.closest('button, a, input, select, textarea, label, summary'))) request(onClose, closeChangesContent)
    }}>
    <div className="sheet">
      <div className="sheet-handle" aria-hidden="true" />
      <div className="sheet-heading">
        {onBack && <button type="button" className="icon-button sheet-back" aria-label="Volver" onClick={() => request(onBack, backChangesContent)} disabled={busy}><ChevronLeft size={21} /></button>}
        <h2 id={titleId}>{title}</h2>
        <button className="icon-button sheet-close" aria-label="Cerrar" onClick={() => request(onClose, closeChangesContent)} disabled={busy}><X size={19} /></button>
      </div>
      {children}
    </div>
  </dialog>
}

export function EmptyState({ title, description, action }: {
  title: string, description?: string, action?: ReactNode,
}) {
  return <div className="empty-state">
    <div className="empty-art" aria-hidden="true"><i /><ReceiptText size={26} strokeWidth={1.45} /></div>
    <h3>{title}</h3>
    {description && <p>{description}</p>}
    {action}
  </div>
}
