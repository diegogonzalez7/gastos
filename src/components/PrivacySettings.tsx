import { useId, useState } from 'react'
import { saveUsageEnabled, storageMessage } from '../storage'
import { usageConfigured } from '../usage'
import { Modal } from './ui'

export function PrivacySettings({ enabled, onChange, onClose, onBack }: {
  enabled: boolean, onChange: (enabled: boolean) => void, onClose: () => void, onBack: () => void,
}) {
  const hint = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function toggle(next: boolean) {
    setBusy(true)
    setError('')
    try {
      await saveUsageEnabled(next)
      onChange(next)
    } catch (err) {
      setError(storageMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return <Modal title="Privacidad" onClose={onClose} onBack={onBack} busy={busy}>
    <label className="category-visibility">
      <input type="checkbox" checked={enabled} disabled={busy} aria-describedby={hint}
        onChange={event => void toggle(event.target.checked)} />
      <strong>Compartir estadísticas anónimas</strong>
    </label>
    <p id={hint} className="entry-hint reminder-feedback">Cuenta una apertura al día, el primer movimiento guardado y el primer regreso en otro día.
      Solo se comparte el tipo de evento. Tus importes, conceptos y categorías se quedan en este dispositivo.</p>
    {!usageConfigured && <p className="local-note reminder-feedback">El contador aún no está conectado.</p>}
    {error && <p className="form-error reminder-feedback" role="alert">{error}</p>}
  </Modal>
}
