import { deleteGoal } from '../services/fund.js'
import { formatMoney } from '../lib/format.js'
import { isCompleted } from '../lib/fund.js'
import { useSubmit } from '../lib/useSubmit.js'
import { FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

export default function DeleteGoalModal({ goal, balance, linkedCount, canMove, onClose }) {
  const { busy, error, run } = useSubmit(onClose)

  function submit(event) {
    event.preventDefault()
    run(() => deleteGoal(goal.id))
  }

  return (
    <Modal title={`刪除「${goal.name}」？`} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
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
        <FormFooter error={error} busy={busy} submitLabel="刪除目標" onCancel={onClose} />
      </form>
    </Modal>
  )
}
