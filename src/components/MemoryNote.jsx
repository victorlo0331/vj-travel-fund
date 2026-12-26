import { useState } from 'react'
import { saveMemoryNote } from '../services/fund.js'
import { useSubmit } from '../lib/useSubmit.js'
import Avatar from './Avatar.jsx'
import { PencilIcon } from './Icons.jsx'

// 上限需與 firestore.rules 一致
const MAX_MEMORY = 500
// 手機上超過約 4 行就先收起來
const isLong = (note) => note.length > 70 || note.split('\n').length > 4

// 便籤的橫線，間距與 leading-8 相同
const paper = 'bg-[repeating-linear-gradient(transparent_0_calc(2rem-1px),var(--color-blush-100)_calc(2rem-1px)_2rem)] bg-local font-hand text-[1.0625rem] leading-8'

function MemoryForm({ goal, role, onClose }) {
  const [text, setText] = useState(goal.memoryNotes[role])
  const { busy, error, run } = useSubmit(onClose)

  function submit(event) {
    event.preventDefault()
    run(() => saveMemoryNote(goal.id, role, text.trim()))
  }

  return (
    <form onSubmit={submit}>
      <textarea
        aria-label={`${role} 的旅行小語`}
        className={`${paper} block w-full resize-none rounded-lg px-1 text-base`}
        rows={5}
        maxLength={MAX_MEMORY}
        autoFocus
        placeholder="這趟旅行最難忘的事..."
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <p role="alert" className="mt-2 text-sm font-medium text-rose-deep empty:hidden">
        {error}
      </p>
      <div className="mt-2 flex justify-end gap-2">
        <button type="button" className="btn btn-secondary min-h-9 px-3 text-sm" onClick={onClose}>
          取消
        </button>
        <button type="submit" className="btn btn-primary min-h-9 px-3 text-sm" disabled={busy}>
          儲存
        </button>
      </div>
    </form>
  )
}

// 明信片上的手寫便籤。只有本人可以寫自己那一格。
export default function MemoryNote({ goal, person, editable }) {
  const [editing, setEditing] = useState(false)
  const [full, setFull] = useState(false)
  const note = goal.memoryNotes[person]
  const Box = editable ? 'button' : 'div'

  return (
    <section className={`rounded-2xl border border-blush-200 bg-white/80 p-3 shadow-card ${person === 'V' ? 'sm:-rotate-[0.6deg]' : 'sm:rotate-[0.6deg]'}`}>
      <h4 className="mb-1 flex items-center gap-2 text-sm font-medium text-gold">
        <Avatar role={person} className="size-6 text-xs" />
        {person} 的旅行小語
      </h4>
      {editable && editing ? (
        <MemoryForm goal={goal} role={person} onClose={() => setEditing(false)} />
      ) : (
        <>
          <Box
            {...(editable && { type: 'button', onClick: () => setEditing(true), 'aria-label': `${note ? '修改' : '寫下'}我的旅行小語${note ? `：${note}` : ''}` })}
            className={`relative block w-full rounded-lg text-left ${editable ? 'transition-colors hover:bg-blush-50' : ''}`}
          >
            <span className={`${paper} ${isLong(note) && !full ? 'line-clamp-4' : 'block'} min-h-8 px-1 break-words whitespace-pre-wrap ${editable ? 'pr-6' : ''} ${note ? '' : 'text-ink-soft/80'}`}>
              {note || (editable ? '點擊寫下這趟旅行最難忘的事...' : `等 ${person} 寫下這趟旅行最難忘的事...`)}
            </span>
            {editable && (
              <span className="absolute right-0 bottom-1 text-gold [&_svg]:size-4">
                <PencilIcon />
              </span>
            )}
          </Box>
          {isLong(note) && (
            <button type="button" aria-expanded={full} className="min-h-9 rounded-full px-1 text-sm font-medium text-gold hover:text-rose-deep" onClick={() => setFull(!full)}>
              {full ? '收起 ▴' : '看全文 ▾'}
            </button>
          )}
        </>
      )}
    </section>
  )
}
