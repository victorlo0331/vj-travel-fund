import { useState } from 'react'
import { addGoal, updateGoal } from '../services/fund.js'
import { formatMoney } from '../lib/format.js'
import { removeSubItem, sumSubItems, upsertSubItem } from '../lib/fund.js'
import { useSubmit } from '../lib/useSubmit.js'
import { AmountInput, Field, FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'
import SubItems from './SubItems.jsx'

export default function GoalModal({ goal, onClose }) {
  const [name, setName] = useState(goal?.name ?? '')
  const [target, setTarget] = useState(goal ? String(goal.targetAmount) : '')
  // 內項先改在草稿，按下儲存才一起寫入
  const [subItems, setSubItems] = useState(goal?.subItems ?? [])
  const [mode, setMode] = useState(null)
  const { busy, error, setError, run } = useSubmit(onClose)
  const hasSubItems = subItems.length > 0

  function changeMode(next) {
    setError('')
    setMode(next)
  }

  function submit(event) {
    event.preventDefault()
    const values = { name: name.trim(), targetAmount: hasSubItems ? sumSubItems(subItems) : Number(target), subItems }
    if (!values.name) return setError('請輸入目標名稱。')
    if (mode) return setError('還有一個內項沒完成，請先確認或取消。')
    if (values.targetAmount <= 0) return setError('請輸入大於 0 的目標金額。')
    run(() => (goal ? updateGoal(goal, values) : addGoal(values)))
  }

  return (
    <Modal title={goal ? '編輯旅遊目標' : '新增旅遊目標'} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <Field label="想去哪裡">
          <input className="field" maxLength={30} autoFocus value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        {hasSubItems ? (
          <div>
            <p className="mb-1.5 text-sm font-medium text-ink-soft">目標金額（內項加總）</p>
            <p className="px-4 text-xl font-medium tabular-nums">{formatMoney(sumSubItems(subItems))}</p>
          </div>
        ) : (
          <Field label="目標金額">
            <AmountInput value={target} onChange={setTarget} />
          </Field>
        )}
        <div>
          <p className="mb-1.5 text-sm font-medium text-ink-soft">預算內項（選填）</p>
          <SubItems
            items={subItems}
            mode={mode}
            onModeChange={changeMode}
            onSave={(item) => setSubItems((items) => upsertSubItem(items, item))}
            onRemove={(id) => setSubItems((items) => removeSubItem(items, id))}
          />
        </div>
        <FormFooter error={error} busy={busy} submitLabel={goal ? '儲存' : '新增'} onCancel={onClose} />
      </form>
    </Modal>
  )
}
