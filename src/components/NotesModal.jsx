import { useState } from 'react'
import { updateNotes } from '../services/fund.js'
import { useSubmit } from '../lib/useSubmit.js'
import { FormFooter, NotesInput } from './FormParts.jsx'
import Modal from './Modal.jsx'

function NotesForm({ goal, onDone, onCancel }) {
  // 記住開始編輯時的內容，儲存時才知道對方有沒有同時改過
  const [original] = useState(goal)
  const [notes, setNotes] = useState(goal.notes)
  const { busy, error, run } = useSubmit(onDone)

  function submit(event) {
    event.preventDefault()
    run(() => updateNotes(original, notes.trim()))
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      <NotesInput aria-label="旅遊小筆記" rows={9} autoFocus value={notes} onChange={setNotes} />
      <FormFooter error={error} busy={busy} submitLabel="儲存" onCancel={onCancel} />
    </form>
  )
}

// 已出發的目標只能查看，canEdit 為 false。
export default function NotesModal({ goal, canEdit, onClose }) {
  const [editing, setEditing] = useState(false)

  return (
    <Modal title={`${goal.name}的旅遊筆記 📝`} onClose={onClose}>
      {canEdit && editing ? (
        <NotesForm goal={goal} onDone={onClose} onCancel={() => setEditing(false)} />
      ) : (
        <>
          <p className="max-h-[55dvh] overflow-y-auto rounded-2xl border border-blush-200 bg-linear-to-br from-cream to-blush-50 px-4 py-4 leading-loose break-words whitespace-pre-wrap shadow-card">
            {goal.notes || '還沒有筆記。'}
          </p>
          <div className="mt-6 flex gap-3">
            {canEdit && (
              <button type="button" className="btn btn-secondary flex-1" onClick={() => setEditing(true)}>
                編輯筆記
              </button>
            )}
            <button type="button" className="btn btn-primary flex-1" onClick={onClose}>
              關閉
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}
