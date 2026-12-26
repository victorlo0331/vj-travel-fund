import { useState } from 'react'
import { EXPENSE_CATEGORIES, formatForeign, isCash, isSettle, other } from '../lib/expenses.js'
import { useSubmit } from '../lib/useSubmit.js'
import { deleteExpenses } from '../services/expenses.js'
import { FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

const nameOf = (item) =>
  isSettle(item) ? `${item.paidBy} 已補給 ${other(item.paidBy)}` : item.note || (isCash(item) ? `${item.paidBy} 帶的現金` : EXPENSE_CATEGORIES[item.category].label)

export default function DeleteExpensesModal({ expenses: current, onDone, onClose }) {
  // 送出後即時資料會先變動，固定顯示打開當下的內容
  const [expenses] = useState(current)
  const { busy, error, run } = useSubmit(onDone)

  function submit(event) {
    event.preventDefault()
    run(() => deleteExpenses(expenses.map(({ id }) => id)))
  }

  return (
    <Modal title={`確定要刪除這 ${expenses.length} 筆旅費嗎？`} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <ul className="max-h-56 space-y-1.5 overflow-y-auto rounded-2xl bg-blush-50 px-4 py-3">
          {expenses.map((item) => (
            <li key={item.id} className="flex items-baseline justify-between gap-4">
              <span className="min-w-0 break-words">{nameOf(item)}</span>
              <strong className="shrink-0 text-rose-deep tabular-nums">{formatForeign(item)}</strong>
            </li>
          ))}
        </ul>
        <p className="leading-relaxed text-ink-soft">剩下的現金、花費合計與誰該補給誰會跟著重算，刪除後無法復原。</p>
        <FormFooter error={error} busy={busy} submitLabel="刪除紀錄" onCancel={onClose} />
      </form>
    </Modal>
  )
}
