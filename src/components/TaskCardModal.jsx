import { useState } from 'react'
import { OWNERS } from '../lib/fund.js'
import { MAX_ADDRESS, MAX_CARD_TITLE, MAX_ITEM_NAME, MAX_ITEM_NOTE, MAX_TASK_ITEMS, newTaskItemId } from '../lib/tripTasks.js'
import { useSubmit } from '../lib/useSubmit.js'
import { addTaskCard, updateTaskCard } from '../services/tripTasks.js'
import { Field, FormFooter } from './FormParts.jsx'
import { PlusIcon, TrashIcon } from './Icons.jsx'
import Modal from './Modal.jsx'

const emptyItem = () => ({ id: newTaskItemId(), name: '', address: '', owner: 'shared', note: '', done: false })
const toDraft = (item) => ({ address: '', note: '', owner: 'shared', ...item })

function OwnerPicker({ value, onChange, name }) {
  return (
    <div role="radiogroup" aria-label="負責對象" className="inline-flex gap-1 rounded-full bg-blush-50 p-1">
      {Object.entries(OWNERS).map(([key, label]) => (
        <label
          key={key}
          className="flex min-h-8 min-w-11 cursor-pointer items-center justify-center rounded-full px-2.5 text-xs font-medium text-ink-soft transition-colors has-checked:bg-white has-checked:text-rose-deeper has-checked:shadow-card has-focus-visible:outline-2 has-focus-visible:outline-rose-deep"
        >
          <input type="radio" name={name} className="sr-only" checked={value === key} onChange={() => onChange(key)} />
          {label}
        </label>
      ))}
    </div>
  )
}

function ItemEditor({ item, index, onChange, onRemove }) {
  const update = (changes) => onChange({ ...item, ...changes })
  return (
    <li className="space-y-2.5 rounded-2xl border border-blush-100 bg-linear-to-br from-white to-blush-50 p-3.5">
      <div className="flex items-center gap-2">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-blush-100 text-xs font-bold text-rose-deep tabular-nums">{index + 1}</span>
        <input
          className="field min-h-11 min-w-0 flex-1"
          aria-label={`細項 ${index + 1} 名稱`}
          maxLength={MAX_ITEM_NAME}
          placeholder="細項名稱，例如：購買迪士尼早享卡"
          value={item.name}
          onChange={(event) => update({ name: event.target.value })}
        />
        <button type="button" className="btn-icon -mr-1" aria-label={`刪除細項 ${item.name || index + 1}`} onClick={onRemove}>
          <TrashIcon />
        </button>
      </div>
      <input
        className="field min-h-11 text-sm"
        aria-label="地點或地址（選填）"
        maxLength={MAX_ADDRESS}
        placeholder="📍 地點／地址（選填）"
        value={item.address}
        onChange={(event) => update({ address: event.target.value })}
      />
      <input
        className="field min-h-11 text-sm"
        aria-label="備註小提醒（選填）"
        maxLength={MAX_ITEM_NOTE}
        placeholder="💬 備註小提醒（選填）"
        value={item.note}
        onChange={(event) => update({ note: event.target.value })}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-ink-soft">負責對象</span>
        <OwnerPicker name={`owner-${item.id}`} value={item.owner} onChange={(owner) => update({ owner })} />
      </div>
    </li>
  )
}

// card 為 undefined 時是新增
export default function TaskCardModal({ goal, card, onClose }) {
  const [title, setTitle] = useState(card?.title ?? '')
  const [before] = useState(() => (card?.items ?? []).map(toDraft))
  const [items, setItems] = useState(() => (card ? before : [emptyItem()]))
  const { busy, error, setError, run } = useSubmit(onClose)

  function change(next) {
    setItems(items.map((item) => (item.id === next.id ? next : item)))
    setError('')
  }

  function submit(event) {
    event.preventDefault()
    const name = title.trim()
    if (!name) return setError('請幫這張任務卡片取個主題名稱。')
    // 沒填名稱的空白細項直接略過
    const filled = items
      .filter((item) => item.name.trim() || item.address.trim() || item.note.trim())
      .map((item) => ({ ...item, name: item.name.trim(), address: item.address.trim(), note: item.note.trim() }))
    const unnamed = items.findIndex((item) => !item.name.trim() && (item.address.trim() || item.note.trim()))
    if (unnamed >= 0) return setError(`第 ${unnamed + 1} 個細項還沒有名稱。`)
    run(() => (card ? updateTaskCard(card.id, { title: name, before, items: filled }) : addTaskCard({ goalId: goal.id, title: name, items: filled })))
  }

  return (
    <Modal title={card ? '編輯任務卡片' : '新增任務卡片 ✨'} onClose={onClose}>
      <form className="space-y-5" onSubmit={submit}>
        <p className="text-sm text-ink-soft">
          旅程：<strong className="text-rose-deeper">{goal.name}</strong>
        </p>
        <Field label="任務主題">
          <input
            className="field"
            maxLength={MAX_CARD_TITLE}
            placeholder="例如：迪士尼一日遊行程、行前證件與票券"
            value={title}
            autoFocus={!card}
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>
        <section className="space-y-3">
          <h3 className="text-sm font-medium text-ink-soft">任務細項</h3>
          <ul className="space-y-3">
            {items.map((item, index) => (
              <ItemEditor key={item.id} item={item} index={index} onChange={change} onRemove={() => setItems(items.filter(({ id }) => id !== item.id))} />
            ))}
          </ul>
          {items.length < MAX_TASK_ITEMS && (
            <button type="button" className="btn btn-secondary w-full border-dashed" onClick={() => setItems([...items, emptyItem()])}>
              <PlusIcon />
              新增細項
            </button>
          )}
        </section>
        <FormFooter error={error} busy={busy} submitLabel="儲存" onCancel={onClose} />
      </form>
    </Modal>
  )
}
