import { useState } from 'react'
import { daysUntil, travelDay } from '../lib/departure.js'
import { formatMoney } from '../lib/format.js'
import { isCompleted } from '../lib/fund.js'
import { useOffline } from '../lib/offline.js'
import { useSubmit } from '../lib/useSubmit.js'
import { useTripSettles } from '../lib/useTripSettles.js'
import { finishTrip, resumeTrip } from '../services/tripTasks.js'
import { FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

// 「完成旅行」與復原（在出發回憶按）共用的確認視窗
export function FinishModal({ goal, span, finished, onClose, onDone }) {
  const { busy, error, run } = useSubmit(onClose)
  const settle = useTripSettles()[goal.id]
  const early = !finished && span && daysUntil(span.end) > 0

  function submit(event) {
    event.preventDefault()
    run(async () => {
      await (finished ? resumeTrip(goal.id) : finishTrip(goal.id))
      onDone?.()
    })
  }

  return (
    <Modal title={finished ? '改回正在旅行中？' : `完成「${goal.name}」？`} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        {early && <p className="rounded-2xl bg-amber-soft/60 px-4 py-3 text-sm leading-relaxed text-amber-deep">行程排到 {span.end.replaceAll('-', '/')} 才結束，確定要提早完成嗎？</p>}
        {!finished && settle && (
          <p className="rounded-2xl bg-amber-soft/60 px-4 py-3 text-sm leading-relaxed text-amber-deep">
            旅費還沒補清：{settle.debtor} 還要補給 {settle.creditor} {formatMoney(settle.amount)}。可以先完成，之後在明信片的「當地花費」記為已結清。
          </p>
        )}
        <p className="leading-relaxed">
          {finished
            ? '這趟旅程會回到「旅行」頁，可以修改行程和任務；「出發回憶」的明信片會標示「旅行中」，先不能展開。資料都不會刪除，改好再按一次「完成旅行」就好。'
            : '完成後，「出發回憶」裡這趟的明信片就能展開，回看行程、花費和點亮的模型；旅程會從「旅行」頁收起來。之後想修改，可以在明信片裡改回旅行中。'}
        </p>
        <FormFooter error={error} busy={busy} submitLabel={finished ? '改回旅行中' : '完成旅行 🏁'} onCancel={onClose} />
      </form>
    </Modal>
  )
}

// 旅行頁最下方：按過「完成出發」的旅程才能「完成旅行」，按下後旅程從旅行頁消失，只留在「出發回憶」。
// finished 為 null 代表還沒讀到，先不顯示按鈕，避免誤按
export default function FinishTrip({ goal, span, finished, onOpenMemory }) {
  const { offline } = useOffline()
  const [asking, setAsking] = useState(false)
  if (!finished) return null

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
      <p className="text-sm leading-relaxed text-pretty text-ink-soft">旅行回來了嗎？「出發回憶」已經有這趟的明信片，完成旅行後就能展開回憶。</p>
      <button type="button" className="btn btn-primary mt-3 min-h-12 w-full" disabled={offline} onClick={() => setAsking(true)}>
        完成旅行 🏁
      </button>
      {asking && <FinishModal goal={goal} span={span} finished={false} onClose={() => setAsking(false)} onDone={onOpenMemory} />}
    </section>
  )
}
