import { useState } from 'react'
import { completeGoal } from '../services/fund.js'
import { formatMoney } from '../lib/format.js'
import { useSubmit } from '../lib/useSubmit.js'
import { FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

export default function CompleteGoalModal({ goal, role, debts, onClose, ...current }) {
  // 送出後即時資料會先變動，固定顯示送出當下的金額
  const [submitted, setSubmitted] = useState(null)
  const { balance, total } = submitted ?? current
  const { busy, error, run } = useSubmit(onClose)
  const extra = balance - goal.targetAmount

  function submit(event) {
    event.preventDefault()
    setSubmitted(current)
    run(() => completeGoal({ goal, amount: balance, by: role }))
  }

  return (
    <Modal title={`恭喜達成「${goal.name}」！`} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <p className="leading-relaxed">
          確定要完成出發，並從總金額扣除 <strong className="text-rose-deep tabular-nums">{formatMoney(balance)}</strong> 嗎？
          {extra > 0 && `這包含多存的 ${formatMoney(extra)}。`}
        </p>
        <p className="rounded-2xl bg-blush-50 px-4 py-3 tabular-nums">
          總金額：{formatMoney(total)} → <strong className="text-rose-deep">{formatMoney(total - balance)}</strong>
        </p>
        <p className="text-sm leading-relaxed text-ink-soft">完成後會變成明信片，移到「出發回憶」分頁，目標會鎖定，不能再存入或取出。如果誤按，刪除這筆出發明細就能復原。</p>
        {debts.map(({ debtor, creditor, left }) => (
          <p key={debtor} className="rounded-2xl bg-amber-soft/60 px-4 py-3 text-sm leading-relaxed text-amber-deep">
            {debtor} 還有 {formatMoney(left)} 代墊款沒還給 {creditor}，出發後仍可從「存入」繼續還款。
          </p>
        ))}
        <FormFooter error={error} busy={busy || extra < 0} submitLabel="完成出發 ✈️" onCancel={onClose} />
      </form>
    </Modal>
  )
}
