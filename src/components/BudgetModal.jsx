import { useState } from 'react'
import { updateSubItems } from '../services/fund.js'
import { formatMoney } from '../lib/format.js'
import { sumSubItems } from '../lib/fund.js'
import { useSubmit } from '../lib/useSubmit.js'
import { FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'
import SubItems, { UNFINISHED_ITEM } from './SubItems.jsx'

export default function BudgetModal({ goal, repayments, onClose }) {
  // 先改在草稿，按下儲存才一起寫入
  const [subItems, setSubItems] = useState(goal.subItems)
  const [mode, setMode] = useState(null)
  const { busy, error, setError, run } = useSubmit(onClose)

  function changeMode(next) {
    setError('')
    setMode(next)
  }

  function submit(event) {
    event.preventDefault()
    if (mode) return setError(UNFINISHED_ITEM)
    run(() => updateSubItems(goal, subItems))
  }

  return (
    <Modal title="預算明細設定" onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <div className="flex items-baseline justify-between gap-3">
          <p className="min-w-0 font-medium break-words">{goal.name}</p>
          {subItems.length > 0 && (
            <p className="shrink-0 text-sm text-ink-soft">
              合計 <strong className="text-base text-rose-deep tabular-nums">{formatMoney(sumSubItems(subItems))}</strong>
            </p>
          )}
        </div>
        <SubItems items={subItems} repayments={repayments} onChange={setSubItems} mode={mode} onModeChange={changeMode} />
        <FormFooter error={error} busy={busy} submitLabel="儲存" onCancel={onClose} />
      </form>
    </Modal>
  )
}
