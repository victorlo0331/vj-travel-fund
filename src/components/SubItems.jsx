import { useState } from 'react'
import { formatMoney } from '../lib/format.js'
import { MAX_AMOUNT, MAX_SUB_ITEMS, sumSubItems, upsertSubItem } from '../lib/fund.js'
import { useSubmit } from '../lib/useSubmit.js'
import { AmountInput } from './FormParts.jsx'
import { PencilIcon, PlusIcon, TrashIcon } from './Icons.jsx'

const PRESETS = ['機票', '住宿', '伙食費', '交通', '門票/行程', '購物']

const smallIcon = 'btn-icon size-9 hover:bg-white [&_svg]:size-4'

function ErrorText({ children }) {
  return (
    <p role="alert" className="text-sm font-medium text-rose-deep empty:hidden">
      {children}
    </p>
  )
}

// 不使用 <form>，因為編輯目標的彈窗本身就是表單，不能巢狀。
function SubItemForm({ item, items, onSave, onClose }) {
  const [name, setName] = useState(item?.name ?? '')
  const [amount, setAmount] = useState(item ? String(item.amount) : '')
  const { busy, error, setError, run } = useSubmit(onClose)

  function save() {
    if (busy) return
    const next = { id: item?.id ?? crypto.randomUUID(), name: name.trim(), amount: Number(amount) }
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

// 預算內項清單，目標卡片與編輯彈窗共用。
// mode 是正在進行的動作：null、{ kind: 'add' }、{ kind: 'edit' | 'remove', id }。
// 沒有傳入 onSave 與 onRemove 時，代表沒有編輯權限，只顯示內容。
export default function SubItems({ items, mode, onModeChange, onSave, onRemove }) {
  const close = () => onModeChange(null)

  return (
    <div className="space-y-2 rounded-2xl bg-blush-50 p-3">
      {items.length === 0 && mode?.kind !== 'add' && <p className="px-1 text-sm text-ink-soft">還沒有內項，可以細分住宿、交通等預算。</p>}
      {items.length > 0 && (
        <ul className="divide-y divide-blush-100">
          {items.map((item) => {
            const active = onSave && mode?.id === item.id ? mode.kind : null
            return (
              <li key={item.id} className="py-1">
                {active === 'edit' && <SubItemForm item={item} items={items} onSave={onSave} onClose={close} />}
                {active === 'remove' && <RemoveSubItem item={item} onRemove={onRemove} onClose={close} />}
                {!active && (
                  <div className="flex min-h-9 items-center gap-2 pl-1">
                    <span className="min-w-0 flex-1 break-words">{item.name}</span>
                    <span className="font-medium text-rose-deep tabular-nums">{formatMoney(item.amount)}</span>
                    {onSave && (
                      <span className="flex">
                        <button type="button" className={smallIcon} aria-label={`編輯內項：${item.name}`} onClick={() => onModeChange({ kind: 'edit', id: item.id })}>
                          <PencilIcon />
                        </button>
                        <button type="button" className={smallIcon} aria-label={`刪除內項：${item.name}`} onClick={() => onModeChange({ kind: 'remove', id: item.id })}>
                          <TrashIcon />
                        </button>
                      </span>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {onSave && mode?.kind === 'add' && <SubItemForm items={items} onSave={onSave} onClose={close} />}
      {onSave && mode?.kind !== 'add' && items.length < MAX_SUB_ITEMS && (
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
