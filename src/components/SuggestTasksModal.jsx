import { useEffect, useState } from 'react'
import { dayCountOf } from '../lib/itinerary.js'
import { newSuggestions, suggestTaskCards } from '../lib/taskSuggestions.js'
import { useSubmit } from '../lib/useSubmit.js'
import { subscribeItinerary } from '../services/itinerary.js'
import { addSuggestedCards } from '../services/tripTasks.js'
import { FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

// 依行程一鍵建立行前任務：先列出建議，可取消不需要的，確認後才寫入
export default function SuggestTasksModal({ goal, cards, onClose }) {
  const [plan, setPlan] = useState(null) // 行程項目
  const [failed, setFailed] = useState(false)
  const [skipped, setSkipped] = useState(() => new Set())
  const { busy, error, run } = useSubmit(onClose)

  useEffect(
    () =>
      subscribeItinerary(
        goal.id,
        ({ items }) => setPlan(items),
        (cause) => {
          console.error('[依行程建立任務]', cause.code, cause.message)
          setFailed(true)
        },
      ),
    [goal.id],
  )

  const suggestions = plan ? newSuggestions(goal.id, suggestTaskCards(goal, plan), cards) : []
  const chosen = suggestions.map((card) => ({ ...card, items: card.items.filter(({ id }) => !skipped.has(id)) })).filter((card) => card.items.length > 0)
  const count = chosen.reduce((sum, card) => sum + card.items.length, 0)

  function skip(ids, off) {
    const next = new Set(skipped)
    ids.forEach((id) => (off ? next.add(id) : next.delete(id)))
    setSkipped(next)
  }

  function submit(event) {
    event.preventDefault()
    if (count > 0) run(() => addSuggestedCards(goal.id, chosen))
  }

  return (
    <Modal title="依行程建立任務 ✨" onClose={onClose}>
      {failed ? (
        <p className="py-6 text-center text-ink-soft">讀不到這趟旅程的行程，請重新整理再試一次。</p>
      ) : !plan ? (
        <p role="status" className="py-6 text-center text-ink-soft">
          讀取行程中…
        </p>
      ) : suggestions.length === 0 ? (
        <>
          <p className="leading-relaxed text-ink-soft">行程裡的項目都已經在任務卡片裡了。之後改了行程，再回來補上就好 💕</p>
          <button type="button" className="btn btn-primary mt-6 w-full" onClick={onClose}>
            知道了
          </button>
        </>
      ) : (
        <form className="space-y-4" onSubmit={submit}>
          <p className="text-sm leading-relaxed text-ink-soft">
            {dayCountOf(plan) > 0 ? (
              <>
                依「<strong className="text-rose-deeper">{goal.name}</strong>」的行程整理，點一下可以取消不需要的項目。
              </>
            ) : (
              '還沒有排好的行程，先列出基本項目。排好後再回來，就能補上訂房、門票與必吃清單。'
            )}
          </p>
          {suggestions.map((card) => {
            const ids = card.items.map(({ id }) => id)
            const none = ids.every((id) => skipped.has(id))
            return (
              <section key={card.key} aria-label={card.title} className="rounded-2xl border border-blush-100 bg-linear-to-br from-white to-blush-50 p-3">
                <div className="flex items-center justify-between gap-2 pl-1">
                  <h3 className="min-w-0 font-bold">{card.title}</h3>
                  <button type="button" className="min-h-9 shrink-0 rounded-full px-3 text-xs font-medium text-gold hover:text-rose-deep" onClick={() => skip(ids, !none)}>
                    {none ? '全選' : '全部取消'}
                  </button>
                </div>
                <ul>
                  {card.items.map((item) => (
                    <li key={item.id}>
                      <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl px-1 py-2">
                        <input
                          type="checkbox"
                          className="mt-0.5 size-5 shrink-0 accent-rose-deep"
                          checked={!skipped.has(item.id)}
                          onChange={(event) => skip([item.id], !event.target.checked)}
                        />
                        <span className={`min-w-0 flex-1 ${skipped.has(item.id) ? 'opacity-50' : ''}`}>
                          <span className="block text-sm font-medium break-words">{item.name}</span>
                          {item.note && <span className="mt-0.5 block text-xs leading-relaxed break-words text-ink-soft">{item.note}</span>}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
          <div className="sticky bottom-0 -mx-1 bg-white px-1 pb-1">
            <FormFooter error={error} busy={busy || count === 0} submitLabel={busy ? '建立中…' : `建立 ${count} 項`} onCancel={onClose} />
          </div>
        </form>
      )}
    </Modal>
  )
}
