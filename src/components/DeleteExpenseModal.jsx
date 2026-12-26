import { useState } from 'react'
import { EXPENSE_CATEGORIES, formatForeign, isCash } from '../lib/expenses.js'
import { useSubmit } from '../lib/useSubmit.js'
import { deleteExpense } from '../services/expenses.js'
import { FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

export default function DeleteExpenseModal({ expense: current, onClose }) {
  // 固定顯示打開當下的內容
  const [expense] = useState(current)
  const { busy, error, run } = useSubmit(onClose)
  const cash = isCash(expense)

  function submit(event) {
    event.preventDefault()
    run(() => deleteExpense(expense.id))
  }

  return (
    <Modal title={cash ? '刪除這筆現金？' : '刪除這筆花費？'} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <p className="flex items-baseline justify-between gap-4 rounded-2xl bg-blush-50 px-4 py-3">
          <span className="min-w-0 break-words">{expense.note || (cash ? `${expense.paidBy} 帶的` : EXPENSE_CATEGORIES[expense.category].label)}</span>
          <strong className="shrink-0 text-rose-deep tabular-nums">{formatForeign(expense)}</strong>
        </p>
        <p className="leading-relaxed text-ink-soft">剩下的現金與花費合計會跟著重算，刪除後無法復原。</p>
        <FormFooter error={error} busy={busy} submitLabel="刪除" onCancel={onClose} />
      </form>
    </Modal>
  )
}
