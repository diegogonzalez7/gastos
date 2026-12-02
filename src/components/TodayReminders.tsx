import { useRef, useState } from 'react'
import { Bell, Check, ReceiptText } from 'lucide-react'
import { money } from '../ledger'
import type { Reminder } from '../reminders'
import { changeReminder, storageMessage } from '../storage'
import { finishDialog, Modal } from './ui'

export function TodayReminders({ reminders, onClose, onRegister, onPaid }: {
  reminders: Reminder[], onClose: () => void, onRegister: (reminder: Reminder) => void, onPaid: (reminder: Reminder) => void,
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dialogRef = useRef<HTMLDialogElement>(null)

  async function markPaid(original: Reminder) {
    if (busy) return
    const paid = { ...original, paid: true }
    setBusy(true)
    setError('')
    try {
      await changeReminder(original, paid)
      onPaid(paid)
    } catch (err) {
      setError(storageMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return <Modal title="Pagos pendientes de hoy" onClose={onClose} busy={busy} className="today-reminders"
    dialogRef={dialogRef} closeOnContentClick>
    {reminders.map(reminder => <section key={reminder.id} className="today-reminder"
      aria-labelledby={'today-reminder-' + reminder.id}>
      <div className="today-reminder-summary">
        <span className="utility-icon" aria-hidden="true"><Bell size={20} /></span>
        <h3 id={'today-reminder-' + reminder.id}>{reminder.title}</h3>
        {reminder.cents !== undefined && <strong className="money">{money(reminder.cents)}</strong>}
      </div>
      <div className="today-reminder-actions">
        <button className="primary" type="button" disabled={busy} onClick={() => void finishDialog(dialogRef.current, () => onRegister(reminder))}>
          <ReceiptText size={16} />Registrar gasto
        </button>
        <button className="secondary" type="button" disabled={busy} onClick={() => void markPaid(reminder)}>
          <Check size={16} />Marcar como pagado
        </button>
      </div>
    </section>)}
    {error && <p className="form-error reminder-feedback" role="alert">{error}</p>}
  </Modal>
}
