import { useState } from 'react'
import { formatMoney } from '../lib/format.js'
import { MAX_AMOUNT, MAX_SUB_ITEMS, removeSubItem, sumSubItems, upsertSubItem } from '../lib/fund.js'
import { useSubmit } from '../lib/useSubmit.js'
import { AmountInput } from './FormParts.jsx'
import { PencilIcon, PlusIcon, TrashIcon } from './Icons.jsx'
import SortableList, { useSortableItem } from './SortableList.jsx'

export const UNFINISHED_ITEM = '還有一個內項沒完成，請先確認或取消。'

const PRESETS = ['機票', '住宿', '伙食費', '交通', '門票/行程', '購物']

const smallIcon = 'btn-icon size-9 hover:bg-white [&_svg]:size-4'

function ErrorText({ children }) {
  return (
    <p role="alert" className="text-sm font-medium text-rose-deep empty:hidden">
      {children}
    </p>
  )
}

// 不使用 <form>，因為外層彈窗本身就是表單，不能巢狀。
function SubItemForm({ item, items, onSave, onClose }) {
  const [name, setName] = useState(item?.name ?? '')
  const [amount, setAmount] = useState(item ? String(item.amount) : '')
  const { busy, error, setError, run } = useSubmit(onClose)

  function save() {
    if (busy) return
    const next = { isPaid: false, ...item, id: item?.id ?? crypto.randomUUID(), name: name.trim(), amount: Number(amount) }
    if (!next.name) return setError('請輸入內項名稱。')
    if (next.amount <= 0) return setError('請輸入大於 0 的金額。')
    if (sumSubItems(upsertSubItem(items, next)) > MAX_AMOUNT) return setError(`內項加總不能超過 ${formatMoney(MAX_AMOUNT)}。`)
    run(() => onSave(next))
  }

  function handleKeyDown(event) {
    // 用注音等輸入法選字時按的 Enter 不算送出（Safari 以 keyCode 229 表示）
    if (event.key !== 'Enter' || event.target.tagName !== 'INPUT' || event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    save()
  }

  return (
    <div role="group" aria-label={item ? `編輯內項：${item.name}` : '新增內項'} className="space-y-3 rounded-2xl bg-white p-3" onKeyDown={handleKeyDown}>
      {!item && (
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              aria-pressed={name === preset}
              className={`min-h-9 rounded-full border px-3 text-sm transition-colors ${
                name === preset ? 'border-rose-deep bg-rose-deep text-white' : 'border-blush-200 bg-blush-50 text-rose-deep hover:bg-blush-100'
              }`}
              onClick={() => setName(preset)}
            >
              {preset}
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          className="field"
          aria-label="內項名稱"
          placeholder="名稱，可自行輸入"
          maxLength={30}
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <AmountInput aria-label="內項金額" value={amount} onChange={setAmount} />
      </div>
      {items.length === 0 && <p className="text-sm text-ink-soft">加入後，目標金額會改為內項的加總。</p>}
      <ErrorText>{error}</ErrorText>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-secondary min-h-10 px-4 text-sm" onClick={onClose}>
          取消
        </button>
        <button type="button" className="btn btn-primary min-h-10 px-4 text-sm" disabled={busy} onClick={save}>
          {item ? '更新內項' : '加入內項'}
        </button>
      </div>
    </div>
  )
}

function RemoveSubItem({ item, onRemove, onClose }) {
  const { busy, error, run } = useSubmit(onClose)

  return (
    <div role="group" aria-label={`刪除內項：${item.name}`} className="space-y-2 rounded-2xl bg-white p-3">
      <p className="text-sm break-words">
        要刪除「{item.name}」（{formatMoney(item.amount)}）嗎？
      </p>
      <ErrorText>{error}</ErrorText>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-secondary min-h-10 px-4 text-sm" autoFocus onClick={onClose}>
          取消
        </button>
        <button type="button" className="btn btn-primary min-h-10 px-4 text-sm" disabled={busy} onClick={() => run(() => onRemove(item.id))}>
          刪除
        </button>
      </div>
    </div>
  )
}

function SubItemRow({ item, onTogglePaid, onEdit, onRemove }) {
  const { itemProps, handle, isDragging } = useSortableItem({ id: item.id, name: item.name, handleClassName: 'h-9 w-7 hover:bg-white [&_svg]:size-4' })

  return (
    <li {...itemProps} className={`flex min-h-11 items-center gap-1 rounded-2xl ${isDragging ? 'relative z-10 bg-white shadow-lift' : ''}`}>
      {handle}
      <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-2">
        <span className="min-w-0 flex-1 break-words">{item.name}</span>
        <span className="text-sm font-medium text-rose-deep tabular-nums sm:text-base">{formatMoney(item.amount)}</span>
      </span>
      <button
        type="button"
        aria-pressed={Boolean(item.isPaid)}
        aria-label={`${item.name}已預訂或付清`}
        className={`min-h-8 shrink-0 rounded-full border px-2 text-xs font-medium whitespace-nowrap transition-colors ${
          item.isPaid ? 'border-gold bg-gold text-white' : 'border-dashed border-blush-300 text-ink-soft hover:bg-white hover:text-rose-deep'
        }`}
        onClick={onTogglePaid}
      >
        {item.isPaid ? '已訂 ✓' : '未訂'}
      </button>
      <span className="flex">
        <button type="button" className={smallIcon} aria-label={`編輯內項：${item.name}`} onClick={onEdit}>
          <PencilIcon />
        </button>
        <button type="button" className={smallIcon} aria-label={`刪除內項：${item.name}`} onClick={onRemove}>
          <TrashIcon />
        </button>
      </span>
    </li>
  )
}

// 預算內項編輯器，「預算明細設定」與編輯目標的彈窗共用；只修改草稿，由彈窗負責儲存。
// mode 是正在進行的動作：null、{ kind: 'add' }、{ kind: 'edit' | 'remove', id }。
export default function SubItems({ items, onChange, mode, onModeChange }) {
  const close = () => onModeChange(null)
  const save = (item) => onChange(upsertSubItem(items, item))

  return (
    <div className="space-y-2 rounded-2xl bg-blush-50 p-3">
      {items.length === 0 && mode?.kind !== 'add' && <p className="px-1 text-sm text-ink-soft">還沒有內項，可以細分住宿、交通等預算。</p>}
      {items.length > 0 && <p className="px-1 text-sm text-ink-soft">點「未訂」可標記為已預訂或付清，記得按儲存。</p>}
      {items.length > 1 && <p className="px-1 text-sm text-ink-soft">存款會依順序填滿每一項，拖曳可調整順序。</p>}
      {items.length > 0 && (
        <SortableList ids={items.map((item) => item.id)} onReorder={(ids) => onChange(ids.map((id) => items.find((item) => item.id === id)))} className="space-y-1">
          {items.map((item) => {
            const active = mode?.id === item.id ? mode.kind : null
            if (!active) {
              return (
                <SubItemRow
                  key={item.id}
                  item={item}
                  onTogglePaid={() => save({ ...item, isPaid: !item.isPaid })}
                  onEdit={() => onModeChange({ kind: 'edit', id: item.id })}
                  onRemove={() => onModeChange({ kind: 'remove', id: item.id })}
                />
              )
            }
            return (
              <li key={item.id}>
                {active === 'edit' && <SubItemForm item={item} items={items} onSave={save} onClose={close} />}
                {active === 'remove' && <RemoveSubItem item={item} onRemove={(id) => onChange(removeSubItem(items, id))} onClose={close} />}
              </li>
            )
          })}
        </SortableList>
      )}
      {mode?.kind === 'add' && <SubItemForm items={items} onSave={save} onClose={close} />}
      {mode?.kind !== 'add' && items.length < MAX_SUB_ITEMS && (
        <button
          type="button"
          className="flex min-h-10 w-full items-center justify-center gap-1 rounded-2xl border border-dashed border-blush-300 text-sm font-medium text-rose-deep transition-colors hover:bg-white [&_svg]:size-4"
          onClick={() => onModeChange({ kind: 'add' })}
        >
          <PlusIcon />
          新增內項
        </button>
      )}
    </div>
  )
}
