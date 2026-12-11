import { useState } from 'react'
import { addTransaction } from '../services/fund.js'
import { formatMoney } from '../lib/format.js'
import { isCompleted, partnerOf } from '../lib/fund.js'
import { useSubmit } from '../lib/useSubmit.js'
import { AmountInput, Field, FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

// 選了目標才會出現：一般存入、幫對方代墊，以及有欠款時的還款。
function ModePicker({ modes, value, onChange }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1.5 text-sm font-medium text-ink-soft">這筆是</legend>
      {modes.map(({ key, label }) => (
        <label
          key={key}
          className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl border border-blush-200 bg-white px-4 py-2 font-medium transition-colors hover:bg-blush-50 has-checked:border-rose-deep has-checked:bg-linear-to-r has-checked:from-blush-50 has-checked:to-blush-100"
        >
          <input type="radio" name="mode" className="size-4 shrink-0 accent-rose-deep" checked={value === key} onChange={() => onChange(key)} />
          {label}
        </label>
      ))}
    </fieldset>
  )
}

export default function TransactionModal({ type, role, goals, summary, onSaved, onClose }) {
  const isDeposit = type === 'deposit'
  const partner = partnerOf(role)
  const [goalId, setGoalId] = useState('')
  const [chosenMode, setChosenMode] = useState('normal')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const { busy, error, setError, run } = useSubmit(onClose)

  const owedOf = (goal) => Math.max(summary.debts[`${goal.id}:${role}`]?.left ?? 0, 0)
  const active = goals.filter((item) => !isCompleted(item))
  // 已出發的目標不能再存取，但還沒還清的代墊仍可還款
  const departed = isDeposit ? goals.filter((item) => isCompleted(item) && owedOf(item) > 0) : []
  const goal = [...active, ...departed].find((item) => item.id === goalId)
  const available = Math.max(goal ? summary.goalBalances[goal.id] : summary.unassigned, 0)
  const owed = goal ? owedOf(goal) : 0

  const modes = [
    { key: 'normal', label: '一般存入', show: goal && !isCompleted(goal) },
    { key: 'advance', label: `幫 ${partner} 代墊付款 🤝`, show: goal && !isCompleted(goal) },
    { key: 'repay', label: `還款給 ${partner} 💸`, show: owed > 0 },
  ].filter((mode) => mode.show)
  // 換了目標或對方剛更新時，原本選的模式可能已經不適用
  const mode = isDeposit ? (modes.find(({ key }) => key === chosenMode) ?? modes[0])?.key : undefined
  const isRepay = mode === 'repay'
  const isAdvance = mode === 'advance'

  function chooseGoal(id) {
    setGoalId(id)
    setChosenMode('normal')
    setError('')
  }

  function submit(event) {
    event.preventDefault()
    const value = Number(amount)
    if (value <= 0) return setError('請輸入大於 0 的金額。')
    if (!isDeposit && value > available) return setError(`這裡最多可以取出 ${formatMoney(available)}。`)
    if (isRepay && value > owed) return setError(`還沒還的代墊是 ${formatMoney(owed)}，不能還超過這個金額。`)
    run(async () => {
      const record = {
        type: isRepay ? 'repay' : type,
        by: role,
        amount: value,
        goalId: goal?.id ?? null,
        goalName: goal?.name ?? null,
        note: note.trim(),
        advanceFor: isAdvance ? partner : undefined,
        creditor: isRepay ? partner : undefined,
      }
      await addTransaction(record)
      onSaved(record)
    })
  }

  return (
    <Modal title={isDeposit ? '存入基金' : '從基金取出'} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <p className="text-sm text-ink-soft">
          這筆會記錄為 <strong className="text-ink">{role}</strong> {isRepay ? `還款給 ${partner}` : isDeposit ? '存入' : '取出'}。
        </p>
        <Field label="金額">
          <AmountInput value={amount} onChange={setAmount} autoFocus />
        </Field>
        {isRepay && (
          <p className="-mt-2 rounded-2xl border border-amber/40 bg-amber-soft/50 px-4 py-2.5 text-sm leading-relaxed text-amber-deep">
            💡 溫馨提醒：這裡只會更新網站上的還款進度，別忘了也要實際轉帳或拿現金給對方喔！
          </p>
        )}
        <Field label="目標">
          <select className="field" value={goal?.id ?? ''} onChange={(event) => chooseGoal(event.target.value)}>
            <option value="">未指定目標</option>
            {active.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
            {departed.length > 0 && (
              <optgroup label="已出發，只能還款">
                {departed.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </Field>
        {mode && <ModePicker modes={modes} value={mode} onChange={setChosenMode} />}
        {isAdvance && (
          <p className="rounded-2xl bg-amber-soft/60 px-4 py-3 text-sm leading-relaxed text-amber-deep">
            由你先出錢，優先推進 {partner} 負責的內項。目標卡片最下方會記下 {partner} 要還給你的金額。
          </p>
        )}
        {isRepay && (
          <div className="rounded-2xl bg-amber-soft/60 px-4 py-3 text-sm leading-relaxed text-amber-deep">
            <p className="flex items-center justify-between gap-2">
              <span>
                還沒還的代墊 <strong className="tabular-nums">{formatMoney(owed)}</strong>
              </span>
              <button type="button" className="min-h-9 shrink-0 rounded-full bg-white px-3 font-medium transition-colors hover:bg-blush-50" onClick={() => setAmount(String(owed))}>
                全部還清
              </button>
            </p>
            <p className="mt-1">只調整兩人的累積存入，不會重複增加總金額。</p>
          </div>
        )}
        {!isDeposit && <p className="text-sm text-ink-soft">可取出 {formatMoney(available)}</p>}
        <Field label="備註（選填）">
          <input className="field" maxLength={60} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
        <FormFooter error={error} busy={busy} submitLabel={isRepay ? '確認還款' : isDeposit ? '存入' : '取出'} onCancel={onClose} />
      </form>
    </Modal>
  )
}
