import { useState } from 'react'
import { addGoal, updateGoal } from '../services/fund.js'
import { useSubmit } from '../lib/useSubmit.js'
import { AmountInput, Field, FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

export default function GoalModal({ goal, onClose }) {
  const [name, setName] = useState(goal?.name ?? '')
  const [target, setTarget] = useState(goal ? String(goal.targetAmount) : '')
  const { busy, error, setError, run } = useSubmit(onClose)

  function submit(event) {
    event.preventDefault()
    const values = { name: name.trim(), targetAmount: Number(target) }
    if (!values.name) return setError('請輸入目標名稱。')
    if (values.targetAmount <= 0) return setError('請輸入大於 0 的目標金額。')
    run(() => (goal ? updateGoal(goal.id, values) : addGoal(values)))
  }

  return (
    <Modal title={goal ? '編輯旅遊目標' : '新增旅遊目標'} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <Field label="想去哪裡">
          <input className="field" maxLength={30} autoFocus value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="目標金額">
          <AmountInput value={target} onChange={setTarget} />
        </Field>
        <FormFooter error={error} busy={busy} submitLabel={goal ? '儲存' : '新增'} onCancel={onClose} />
      </form>
    </Modal>
  )
}
