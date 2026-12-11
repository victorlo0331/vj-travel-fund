import { useState } from 'react'
import { moveTransactions } from '../services/fund.js'
import { formatMoney } from '../lib/format.js'
import { MAX_MOVE, OWNERS, findShortages, isCompleted, isSettled, ownerOf, summarize } from '../lib/fund.js'
import { useSubmit } from '../lib/useSubmit.js'
import { Field, FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

const isMoved = (item, goalId, subItemId) => item.goalId !== goalId || (item.subItemId ?? '') !== subItemId

export default function MoveTransactionsModal({ ids, onDone, onClose, ...current }) {
  // 送出後即時資料會先變動，固定顯示送出當下的金額
  const [submitted, setSubmitted] = useState(null)
  const { goals, transactions } = submitted ?? current
  const [goalId, setGoalId] = useState('')
  const [subItemId, setSubItemId] = useState('')
  const { busy, error, run } = useSubmit(onDone)

  const active = goals.filter((goal) => !isCompleted(goal))
  const goal = active.find((item) => item.id === goalId)
  // 對方可能剛好刪掉了選到的內項
  const subItem = goal?.subItems.find((item) => item.id === subItemId)
  const selected = transactions.filter((item) => ids.includes(item.id))
  const movable = selected.filter((item) => !isSettled(item, transactions))
  const locked = selected.length - movable.length
  const moving = goal ? movable.filter((item) => isMoved(item, goal.id, subItem?.id ?? '')) : movable

  const movingIds = new Set(moving.map((item) => item.id))
  const before = summarize(goals, transactions)
  const after = goal && summarize(goals, transactions.map((item) => (movingIds.has(item.id) ? { ...item, goalId: goal.id } : item)))
  const shortages = after ? findShortages(goals, before, after) : []
  const tooMany = moving.length > MAX_MOVE
  const disabled = !goal || moving.length === 0 || tooMany || shortages.length > 0

  function chooseGoal(id) {
    setGoalId(id)
    setSubItemId('')
  }

  function submit(event) {
    event.preventDefault()
    if (disabled) return
    setSubmitted(current)
    run(() => moveTransactions([...movingIds], goal, subItem?.id))
  }

  return (
    <Modal title="移動至哪個目標？" onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <p className="text-sm leading-relaxed text-ink-soft">
          已選取 {movable.length} 筆紀錄。只會改變歸屬的目標，操作人、金額和時間都維持原樣。
          {locked > 0 && `另有 ${locked} 筆屬於已出發的旅程，不會移動。`}
        </p>
        {active.length === 0 ? (
          <p className="rounded-2xl bg-blush-50 px-4 py-3">還沒有進行中的目標，請先新增一個。</p>
        ) : (
          <fieldset className="space-y-2">
            <legend className="sr-only">選擇目標</legend>
            {active.map((item) => (
              <label
                key={item.id}
                className="flex min-h-13 cursor-pointer items-center gap-3 rounded-2xl border border-blush-200 bg-white px-4 py-2 transition-colors hover:bg-blush-50 has-checked:border-rose-deep has-checked:bg-linear-to-r has-checked:from-blush-50 has-checked:to-blush-100"
              >
                <input type="radio" name="goal" className="size-4 shrink-0 accent-rose-deep" checked={goalId === item.id} onChange={() => chooseGoal(item.id)} />
                <span className="min-w-0 flex-1 font-medium break-words">{item.name}</span>
                <span className="shrink-0 text-sm text-ink-soft tabular-nums">{formatMoney(before.goalBalances[item.id])}</span>
              </label>
            ))}
          </fieldset>
        )}
        {goal?.subItems.length > 0 && (
          <Field label="歸入內項（選填）">
            <select className="field" value={subItem?.id ?? ''} onChange={(event) => setSubItemId(event.target.value)}>
              <option value="">不指定，自動分配</option>
              {goal.subItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {OWNERS[ownerOf(item)]}・{item.name}（{formatMoney(item.amount)}）
                </option>
              ))}
            </select>
          </Field>
        )}
        {goal && moving.length === 0 && movable.length > 0 && <p className="text-sm text-ink-soft">選取的紀錄已經在這裡了。</p>}
        {tooMany && <p className="text-sm font-medium text-rose-deep">一次最多移動 {MAX_MOVE} 筆，請分批進行。</p>}
        {shortages.length > 0 && (
          <div className="rounded-2xl bg-blush-50 px-4 py-3">
            <p className="font-medium text-rose-deep">這樣移動會讓金額變成負數：</p>
            <ul className="mt-1">
              {shortages.map(({ name, to }) => (
                <li key={name} className="flex flex-wrap justify-between gap-x-3">
                  <span className="min-w-0 break-words">{name}</span>
                  <span className="font-bold text-rose-deep tabular-nums">−{formatMoney(-to)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-ink-soft">請把同一個目標的存入、取出與還款紀錄一起選取，再移動一次。</p>
          </div>
        )}
        {goal && !disabled && (
          <div className="space-y-1 rounded-2xl bg-blush-50 px-4 py-3 tabular-nums">
            <p className="break-words">
              {goal.name}：{formatMoney(before.goalBalances[goal.id])} → <strong className="text-rose-deep">{formatMoney(after.goalBalances[goal.id])}</strong>
            </p>
            <p className="text-sm text-ink-soft">總金額與 V、J 的累積存入金額都不變。</p>
          </div>
        )}
        <FormFooter error={error} busy={busy || disabled} submitLabel="確認移動" onCancel={onClose} />
      </form>
    </Modal>
  )
}
