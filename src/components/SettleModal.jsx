import { useState } from 'react'
import { MAX_EXPENSE_NOTE, other } from '../lib/expenses.js'
import { formatMoney } from '../lib/format.js'
import { useSubmit } from '../lib/useSubmit.js'
import { addExpense, updateExpense } from '../services/expenses.js'
import { AmountInput, Field, FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

// 記下其中一人已經把錢補給對方。record 為 undefined 時是新增；settle 是目前（不含這筆）誰該補給誰多少，即時更新
export default function SettleModal({ goal, role, record, settle, onClose }) {
  const [before] = useState(record)
  // 送出後即時資料會先變動，固定用打開當下的內容
  const [{ debtor, amount: owed }] = useState(() => (record ? { debtor: record.paidBy, amount: record.amount } : settle))
  const creditor = other(debtor)
  const [amount, setAmount] = useState(String(owed))
  const [note, setNote] = useState(before?.note ?? '')
  const { busy, error, setError, run } = useSubmit(onClose)

  function submit(event) {
    event.preventDefault()
    const value = Number(amount)
    if (!(value > 0)) return setError('請輸入金額。')
    // 對方可能剛好也記了一筆，超過還欠的金額就不存，避免重複
    const limit = settle?.debtor === debtor ? settle.amount : 0
    if (value > limit && value !== before?.amount)
      return setError(limit > 0 ? `${debtor} 只需要補 ${formatMoney(limit)}。` : '已經結清了，不用再記一次。')
    const next = { kind: 'settle', amount: value, currency: 'TWD', rate: 1, paidBy: debtor, note: note.trim() }
    run(() => (before ? updateExpense(before, next) : addExpense(goal.id, role, next)))
  }

  return (
    <Modal title={before ? '修改結清紀錄' : `${debtor} 已經補給 ${creditor} 了嗎？`} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <Field label={`${debtor} 補給 ${creditor} 的金額`}>
          <AmountInput value={amount} onChange={setAmount} />
        </Field>
        <Field label="備註（選填）">
          <input className="field" maxLength={MAX_EXPENSE_NOTE} placeholder="例如：轉帳" value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
        <p className="text-sm leading-relaxed text-ink-soft">這裡只做紀錄，不會真的轉帳，也不會改變現金還剩多少。只補了一部分時，改成實際的金額就好。</p>
        <FormFooter error={error} busy={busy} submitLabel={before ? '儲存' : '記為已結清'} onCancel={onClose} />
      </form>
    </Modal>
  )
}
