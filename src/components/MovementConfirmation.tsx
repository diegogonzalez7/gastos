import { useCategories } from '../categoryContext'
import { useCallback, useEffect, useId, useRef } from 'react'
import { Check } from 'lucide-react'
import { dateLabel, displayCategory, money, monthly, paymentSource, summarize, type Entry } from '../ledger'
import { FittedAmount } from './ui'
import './movement-confirmation.css'

const labels = {
  expense: { title: 'Gasto registrado', total: 'Gastos del mes' },
  income: { title: 'Ingreso registrado', total: 'Ingresos del mes' },
  withdrawal: { title: 'Retirada registrada', total: 'Retiradas del mes' },
} as const

export function MovementConfirmation({ entry, entries, fromReminder, onDismiss }: {
  entry: Entry, entries: Entry[], fromReminder: boolean, onDismiss: () => void,
}) {
  const { categories } = useCategories()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const exit = useRef<Animation[]>([])
  const timer = useRef(0)
  const titleId = useId()
  const label = labels[entry.kind]
  const movements = monthly(entries, entry.date.slice(0, 7))
  const totals = summarize(movements)
  const monthTotal = entry.kind === 'withdrawal'
    ? movements.reduce((total, movement) => total + (movement.kind === 'withdrawal' ? movement.cents : 0), 0)
    : entry.kind === 'income' ? totals.income : totals.expense
  const description = entry.concept || categories[displayCategory(entry.category)].name
  const method = entry.kind === 'withdrawal' ? 'Cuenta bancaria → Efectivo' : paymentSource(entry) === 'cash' ? 'Efectivo' : 'Cuenta bancaria'

  const dismiss = useCallback((quick: boolean) => {
    const dialog = dialogRef.current
    const card = cardRef.current
    if (!dialog || !card) return
    if (exit.current.length) {
      if (quick) exit.current.forEach(animation => animation.updatePlaybackRate(2.3))
      return
    }
    window.clearTimeout(timer.current)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { onDismiss(); return }

    const opacity = getComputedStyle(dialog).opacity
    const transform = getComputedStyle(card).transform
    dialog.getAnimations({ subtree: true }).forEach(animation => animation.cancel())
    const options: KeyframeAnimationOptions = {
      duration: quick ? 140 : 310, easing: 'cubic-bezier(.3, 0, .65, 1)', fill: 'forwards',
    }
    exit.current = [
      dialog.animate([{ opacity }, { opacity: 0 }], options),
      card.animate([{ transform }, { transform: 'translateY(6px) scale(.975)' }], options),
    ]
    void Promise.all(exit.current.map(animation => animation.finished)).then(onDismiss, () => {})
  }, [onDismiss])

  useEffect(() => {
    const dialog = dialogRef.current!
    cardRef.current?.setAttribute('autofocus', '')
    dialog.showModal()
    const originalOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    timer.current = window.setTimeout(() => dismiss(false), 2500)
    return () => {
      window.clearTimeout(timer.current)
      exit.current.forEach(animation => animation.cancel())
      dialog.close()
      document.body.style.overflow = originalOverflow
    }
  }, [dismiss])

  return <dialog ref={dialogRef} className="movement-confirmation" aria-labelledby={titleId} data-kind={entry.kind}
    onClick={() => dismiss(true)} onCancel={event => { event.preventDefault(); dismiss(true) }}>
    <div ref={cardRef} className="movement-confirmation-card" tabIndex={-1}>
      <span className="movement-confirmation-check" aria-hidden="true"><Check size={22} strokeWidth={2.4} /></span>
      <h2 id={titleId}>{label.title}</h2>
      <FittedAmount cents={entry.kind === 'income' ? entry.cents : -entry.cents} className="movement-confirmation-amount" showSign />
      <p className="movement-confirmation-concept">{description}</p>
      <p className="movement-confirmation-detail">{dateLabel(entry.date, { dateStyle: 'medium' })} · {method}</p>
      <dl className="movement-confirmation-totals">
        <div><dt>{label.total}</dt><dd className="money">{money(monthTotal)}</dd></div>
        <div><dt>Balance del mes</dt><dd className="money">{money(totals.balance)}</dd></div>
      </dl>
      {fromReminder && <p className="movement-confirmation-detail" role="status">Recordatorio marcado como pagado</p>}
      <button className="text-button movement-confirmation-dismiss" type="button">Cerrar confirmación</button>
    </div>
  </dialog>
}
