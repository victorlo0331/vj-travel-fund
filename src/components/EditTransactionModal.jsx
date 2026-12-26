import { useState } from 'react'
import { editTransaction } from '../services/fund.js'
import { formatMoney } from '../lib/format.js'
import { TRANSACTION_TYPES, findShortages, summarize } from '../lib/fund.js'
import { useSubmit } from '../lib/useSubmit.js'
import { AmountInput, Field, FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

// 修改自己那筆紀錄的金額與備註；目標、類型與時間不變
export default function EditTransactionModal({ item, goals, transactions, onClose }) {
  const [amount, setAmount] = useState(String(item.amount))
  const [note, setNote] = useState(item.note)
  const { busy, error, setError, run } = useSubmit(onClose)

  function submit(event) {
    event.preventDefault()
    const value = Number(amount)
    const text = note.trim()
    if (value <= 0) return setError('請輸入大於 0 的金額。')
    if (value === item.amount && text === item.note) return onClose()
    const after = transactions.map((record) => (record.id === item.id ? { ...record, amount: value } : record))
    const [shortage] = findShortages(goals, summarize(goals, transactions), summarize(goals, after))
    if (shortage) return setError(`改成這個金額，「${shortage.name}」會少 ${formatMoney(-shortage.to)}，請換一個金額。`)
    run(() => editTransaction(item.id, { amount: value, note: text }))
  }

  return (
    <Modal title={`修改這筆${TRANSACTION_TYPES[item.type]}`} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <p className="text-sm text-ink-soft">只會改金額和備註，目標與日期不變。</p>
        <Field label="金額">
          <AmountInput value={amount} onChange={setAmount} autoFocus />
        </Field>
        <Field label="備註（選填）">
          <input className="field" maxLength={60} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
        <FormFooter error={error} busy={busy} submitLabel="儲存" onCancel={onClose} />
      </form>
    </Modal>
  )
}
