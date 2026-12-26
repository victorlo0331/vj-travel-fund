import { deleteGoal } from '../services/fund.js'
import { formatMoney } from '../lib/format.js'
import { isCompleted } from '../lib/fund.js'
import { readCopy } from '../lib/offline.js'
import { useSubmit } from '../lib/useSubmit.js'
import { FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

export default function DeleteGoalModal({ goal, balance, debts, linkedCount, canMove, onClose }) {
  const { busy, error, run } = useSubmit(onClose)
  const expenseCount = (readCopy('expenses')?.data ?? []).filter(({ goalId }) => goalId === goal.id).length

  function submit(event) {
    event.preventDefault()
    run(() => deleteGoal(goal.id))
  }

  return (
    <Modal title={`刪除「${goal.name}」？`} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        {debts.map(({ debtor, creditor, left }) => (
          <p key={debtor} role="alert" className="rounded-2xl bg-amber-soft/60 px-4 py-3 leading-relaxed text-amber-deep">
            <strong>
              {debtor} 還有 {formatMoney(left)} 代墊款沒還給 {creditor}。
            </strong>
            刪除目標會一起遺失這筆欠款，請先還清{canMove && !isCompleted(goal) && '，或把紀錄移動到其他目標'}。
          </p>
        ))}
        {(goal.memoryNotes.V || goal.memoryNotes.J) && (
          <p className="rounded-2xl bg-blush-100 px-4 py-3 leading-relaxed text-rose-deeper">這張明信片上寫下的旅行小語，也會一起刪除。</p>
        )}
        {expenseCount > 0 && (
          <p className="rounded-2xl bg-blush-100 px-4 py-3 leading-relaxed text-rose-deeper">這趟旅程記了 {expenseCount} 筆旅途花費，刪除目標後就看不到了。</p>
        )}
        {linkedCount === 0 ? (
          <p className="rounded-2xl bg-blush-50 px-4 py-3 leading-relaxed">
            <strong className="text-rose-deep">這個目標下已經沒有任何存提款紀錄</strong>，可以放心刪除 🌷
          </p>
        ) : (
          <div className="space-y-1 rounded-2xl border border-gold-light bg-blush-50 px-4 py-3 leading-relaxed">
            <p>
              <strong className="text-rose-deep">這個目標還有 {linkedCount} 筆存提款紀錄。</strong>
            </p>
            <p className="text-sm text-ink-soft">
              刪除後明細會保留
              {balance > 0 ? `，裡面的 ${formatMoney(balance)} 會改為「未指定目標」，仍在共同基金裡。` : '。'}
              {canMove && !isCompleted(goal) && '想整併到其他目標的話，請先到「管理明細」選取後按「移動至目標」。'}
            </p>
          </div>
        )}
        <p className="text-sm text-ink-soft">目標刪除後無法復原。</p>
        <FormFooter error={error} busy={busy || debts.length > 0} submitLabel="刪除目標" onCancel={onClose} />
      </form>
    </Modal>
  )
}
