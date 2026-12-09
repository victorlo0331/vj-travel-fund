import { deleteGoal } from '../services/fund.js'
import { formatMoney } from '../lib/format.js'
import { useSubmit } from '../lib/useSubmit.js'
import { FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

export default function DeleteGoalModal({ goal, balance, onClose }) {
  const { busy, error, run } = useSubmit(onClose)

  function submit(event) {
    event.preventDefault()
    run(() => deleteGoal(goal.id))
  }

  return (
    <Modal title={`刪除「${goal.name}」？`} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <p className="leading-relaxed text-ink-soft">
          刪除後無法復原。存提款明細會保留
          {balance > 0 ? `，這個目標裡的 ${formatMoney(balance)} 會改為「未指定目標」，仍在共同基金裡。` : '。'}
        </p>
        <FormFooter error={error} busy={busy} submitLabel="刪除目標" onCancel={onClose} />
      </form>
    </Modal>
  )
}
