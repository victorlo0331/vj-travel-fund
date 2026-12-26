import { useState } from 'react'
import { daysUntil, travelDay } from '../lib/departure.js'
import { isCompleted } from '../lib/fund.js'
import { useOffline } from '../lib/offline.js'
import { useSubmit } from '../lib/useSubmit.js'
import { finishTrip, resumeTrip } from '../services/tripTasks.js'
import { FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

function FinishModal({ goal, span, finished, onClose, onDone }) {
  const { busy, error, run } = useSubmit(onClose)
  const early = !finished && span && daysUntil(span.end) > 0

  function submit(event) {
    event.preventDefault()
    run(async () => {
      await (finished ? resumeTrip(goal.id) : finishTrip(goal.id))
      if (!finished) onDone()
    })
  }

  return (
    <Modal title={finished ? '改回正在旅行中？' : `完成「${goal.name}」？`} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        {early && <p className="rounded-2xl bg-amber-soft/60 px-4 py-3 text-sm leading-relaxed text-amber-deep">行程排到 {span.end.replaceAll('-', '/')} 才結束，確定要提早完成嗎？</p>}
        <p className="leading-relaxed">
          {finished
            ? '「出發回憶」會先收起這趟的行程與回顧，改顯示「正在旅行中」。行程、旅費和小語都不會刪除。'
            : '完成後，「出發回憶」就能回看整趟行程、花費和點亮的模型。之後想改，也可以復原。'}
        </p>
        <FormFooter error={error} busy={busy} submitLabel={finished ? '改回旅行中' : '完成旅行 🏁'} onCancel={onClose} />
      </form>
    </Modal>
  )
}

// 旅行頁最下方：按過「完成出發」的旅程才能「完成旅行」，按下後「出發回憶」才會顯示回看行程。
// finished 為 null 代表還沒讀到，先不顯示按鈕，避免誤按
export default function FinishTrip({ goal, span, finished, onOpenMemory }) {
  const { offline } = useOffline()
  const [asking, setAsking] = useState(false)
  if (!finished) return null
  const done = goal.id in finished

  if (!isCompleted(goal)) {
    const started = travelDay(span) > 0 || (span && daysUntil(span.end) < 0)
    return (
      <p className={`mx-2 rounded-2xl px-4 py-3 text-center text-sm leading-relaxed text-pretty ${started ? 'bg-amber-soft/70 text-amber-deep' : 'bg-blush-50 text-ink-soft'}`}>
        先在主頁按「完成出發 ✈️」，這裡就會出現「完成旅行」按鈕。
      </p>
    )
  }
  return (
    <section aria-label="完成旅行" className="mx-2 rounded-3xl border border-gold-light/70 bg-linear-to-br from-blush-100 to-amber-soft/60 px-5 py-5 text-center shadow-card">
      <p className="text-sm leading-relaxed text-pretty text-ink-soft">{done ? '這趟旅行已經完成，回憶都整理好了 💌' : '旅行回來了嗎？完成後就能在「出發回憶」回看整趟行程。'}</p>
      {done ? (
        <div className="mt-3 flex gap-2">
          <button type="button" className="btn btn-primary min-h-12 flex-1 px-3 whitespace-nowrap" onClick={onOpenMemory}>
            看出發回憶
          </button>
          <button type="button" className="btn btn-secondary min-h-12 px-4 whitespace-nowrap" disabled={offline} onClick={() => setAsking(true)}>
            復原
          </button>
        </div>
      ) : (
        <button type="button" className="btn btn-primary mt-3 min-h-12 w-full" disabled={offline} onClick={() => setAsking(true)}>
          完成旅行 🏁
        </button>
      )}
      {asking && <FinishModal goal={goal} span={span} finished={done} onClose={() => setAsking(false)} onDone={onOpenMemory} />}
    </section>
  )
}
