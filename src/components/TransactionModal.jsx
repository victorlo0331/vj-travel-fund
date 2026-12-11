import { useState } from 'react'
import { addTransaction } from '../services/fund.js'
import { formatMoney } from '../lib/format.js'
import { useSubmit } from '../lib/useSubmit.js'
import { AmountInput, Field, FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

export default function TransactionModal({ type, role, goals, summary, onDeposited, onClose }) {
  const isDeposit = type === 'deposit'
  const [goalId, setGoalId] = useState('')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const { busy, error, setError, run } = useSubmit(onClose)

  const goal = goals.find((item) => item.id === goalId)
  const available = Math.max(goal ? summary.goalBalances[goal.id] : summary.unassigned, 0)

  function submit(event) {
    event.preventDefault()
    const value = Number(amount)
    if (value <= 0) return setError('請輸入大於 0 的金額。')
    if (!isDeposit && value > available) return setError(`這裡最多可以取出 ${formatMoney(available)}。`)
    run(async () => {
      await addTransaction({
        type,
        by: role,
        amount: value,
        goalId: goal?.id ?? null,
        goalName: goal?.name ?? null,
        note: note.trim(),
      })
      if (isDeposit) onDeposited(value)
    })
  }

  return (
    <Modal title={isDeposit ? '存入基金' : '從基金取出'} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <p className="text-sm text-ink-soft">
          這筆會記錄為 <strong className="text-ink">{role}</strong> {isDeposit ? '存入' : '取出'}。
        </p>
        <Field label="金額">
          <AmountInput value={amount} onChange={setAmount} autoFocus />
        </Field>
        <Field label="目標">
          <select className="field" value={goalId} onChange={(event) => setGoalId(event.target.value)}>
            <option value="">未指定目標</option>
            {goals.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        {!isDeposit && <p className="text-sm text-ink-soft">可取出 {formatMoney(available)}</p>}
        <Field label="備註（選填）">
          <input className="field" maxLength={60} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
        <FormFooter error={error} busy={busy} submitLabel={isDeposit ? '存入' : '取出'} onCancel={onClose} />
      </form>
    </Modal>
  )
}
