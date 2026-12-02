import { useState, type FormEvent } from 'react'
import { ChevronRight, GripVertical, Plus } from 'lucide-react'
import { useCategories } from '../categoryContext'
import { maxCategoryName, newEntryId, searchText, type CategoryChange, type CategoryConfig } from '../ledger'
import { saveCategories, storageMessage } from '../storage'
import { CategoryBadge, Modal } from './ui'
import { useCategoryReorder } from './useCategoryReorder'

type CategoryKind = 'expense' | 'income'
type CategoryDraft = { id?: string, kind: CategoryKind, name: string, hidden: boolean, original: CategoryConfig }
const fallback = (id: string | undefined) => id === 'otherExpense' || id === 'otherIncome'

export function CategorySettings({ config, onClose, onBack, onSaved }: {
  config: CategoryConfig, onClose: () => void, onBack: () => void, onSaved: (next: CategoryConfig) => void,
}) {
  const { categories, ids, hidden } = useCategories()
  const [draft, setDraft] = useState<CategoryDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const { listRef, preview } = useCategoryReorder(!!draft, (id, target) => void reorder(id, target))

  async function reorder(id: string, target: string, focusRow?: HTMLButtonElement) {
    if (busy || id === target) return
    const order = ids.filter(item => !fallback(item))
    const from = order.indexOf(id)
    const to = order.indexOf(target)
    if (from < 0 || to < 0 || categories[id].kind !== categories[target].kind) return
    order.splice(from, 1)
    order.splice(to, 0, id)
    const next = { ...config, order }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await saveCategories(next, config)
      onSaved(next)
      setNotice('Orden guardado')
      if (focusRow) requestAnimationFrame(() => focusRow.focus({ preventScroll: true }))
    } catch (err) {
      setError(storageMessage(err))
    } finally {
      setBusy(false)
    }
  }

  function openDraft(kind: CategoryKind, id?: string) {
    setError('')
    setNotice('')
    setDraft({ id, kind, name: id ? categories[id].name : '', hidden: !!id && hidden.has(id), original: config })
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft || busy) return
    const name = draft.name.trim()
    if (!name || name.length > maxCategoryName) {
      setError('Escribe un nombre de hasta 40 caracteres.')
      return
    }
    if (ids.some(id => id !== draft.id && categories[id].kind === draft.kind && searchText(categories[id].name) === searchText(name))) {
      setError('Ya hay una categoría de este tipo con ese nombre.')
      return
    }
    const id = draft.id ?? 'custom-' + newEntryId()
    const previous = draft.original.changes.find(change => change.id === id)
    const change: CategoryChange = { id, name, hidden: draft.hidden, kind: draft.id ? previous?.kind : draft.kind }
    const changes = previous ? draft.original.changes.map(item => item.id === id ? change : item) : [...draft.original.changes, change]
    const next = { ...draft.original, changes }
    setBusy(true)
    setError('')
    try {
      await saveCategories(next, draft.original)
      onSaved(next)
      setDraft(null)
      setNotice('Categoría guardada')
    } catch (err) {
      setError(storageMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const back = () => draft ? setDraft(null) : onBack()
  return <Modal title={draft ? (draft.id ? 'Editar categoría' : 'Nueva categoría') : 'Categorías'}
    onClose={onClose} onBack={back} busy={busy} backChangesContent={!!draft}>
    {draft ? <form className="entry-form" onSubmit={save}>
      {!draft.id && <label className="field">Tipo<select value={draft.kind}
        onChange={event => setDraft({ ...draft, kind: event.target.value as CategoryKind })}>
        <option value="expense">Gasto</option><option value="income">Ingreso</option>
      </select></label>}
      <label className="field">Nombre<input value={draft.name} required maxLength={maxCategoryName}
        onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
      {draft.id && !fallback(draft.id) && <label className="category-visibility">
        <input type="checkbox" checked={draft.hidden} onChange={event => setDraft({ ...draft, hidden: event.target.checked })} />
        <span>Ocultar en los movimientos nuevos<small>Seguirá apareciendo en el historial.</small></span>
      </label>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>Guardar categoría</button>
    </form> : <div className="category-settings" ref={listRef}>
      <button className="primary" type="button" disabled={busy} onClick={() => openDraft('expense')}><Plus size={18} />Nueva categoría</button>
      <p className="entry-hint">Mantén pulsada una categoría y arrástrala para ordenar.</p>
      {notice && <p className={notice === 'Orden guardado' ? 'category-order-status' : 'local-note'} role="status">{notice}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {(['expense', 'income'] as const).map(kind => {
        const group = ids.filter(id => categories[id].kind === kind)
        const sortable = group.filter(id => !fallback(id))
        return <section key={kind}>
          <h3>{kind === 'expense' ? 'Gastos' : 'Ingresos'}</h3>
          <div className="settings-navigation">
            {group.map(id => <button key={id} type="button" disabled={busy}
              aria-label={'Editar ' + categories[id].name + (kind === 'income' ? ' · ingresos' : ' · gastos')}
              data-reorder-id={fallback(id) ? undefined : id}
              data-dragged={preview?.id === id || undefined}
              data-drop-side={preview?.target === id && preview.id !== id ? preview.side : undefined}
              aria-keyshortcuts={fallback(id) ? undefined : 'Alt+ArrowUp Alt+ArrowDown'}
              onKeyDown={event => {
                if (fallback(id) || !event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
                event.preventDefault()
                const target = sortable[sortable.indexOf(id) + (event.key === 'ArrowUp' ? -1 : 1)]
                if (target) void reorder(id, target, event.currentTarget)
              }}
              onClick={() => openDraft(kind, id)}>
              <CategoryBadge category={id} />
              <span><strong>{categories[id].name}</strong>{hidden.has(id) && <small>Oculta</small>}</span>
              {fallback(id) ? <ChevronRight size={16} /> : <GripVertical size={18} />}
            </button>)}
          </div>
        </section>
      })}
    </div>}
  </Modal>
}
