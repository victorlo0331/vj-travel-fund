import { useEffect, useMemo, useState } from 'react'
import { generateEntryGuide } from '../lib/aiPlanner.js'
import { ENTRY_KEY, ENTRY_TITLE, splitText } from '../lib/entryTasks.js'
import { countryOfAirport, flightOf } from '../lib/flights.js'
import { autoEngine, dayCountOf } from '../lib/itinerary.js'
import { newSuggestions, staleTasks, suggestTaskCards, suggestedCardId } from '../lib/taskSuggestions.js'
import { newTaskItemId } from '../lib/tripTasks.js'
import useAiStatus, { aiWaitLabel } from '../lib/useAiStatus.js'
import { useSubmit } from '../lib/useSubmit.js'
import { subscribeItinerary } from '../services/itinerary.js'
import { applyTaskSuggestions } from '../services/tripTasks.js'
import { FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

function Row({ checked, onChange, children }) {
  return (
    <li>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl px-1 py-2">
        <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-rose-deep" checked={checked} onChange={(event) => onChange(event.target.checked)} />
        <span className={`min-w-0 flex-1 ${checked ? '' : 'opacity-50'}`}>{children}</span>
      </label>
    </li>
  )
}

const TaskText = ({ item, old = false }) => (
  <>
    <span className={`block text-sm break-words ${old ? 'text-ink-soft line-through' : 'font-medium'}`}>{item.name}</span>
    {item.note && <span className={`mt-0.5 block text-xs leading-relaxed break-words text-ink-soft ${old ? 'line-through' : ''}`}>{item.note}</span>}
    {item.address && <span className={`mt-0.5 block text-xs break-words text-ink-soft ${old ? 'line-through' : ''}`}>📍 {item.address}</span>}
  </>
)

const SECTION = 'rounded-2xl border border-blush-100 bg-linear-to-br from-white to-blush-50 p-3'

// 依行程建立與更新行前任務：先列出建議，可取消不需要的，確認後才寫入
export default function SuggestTasksModal({ goal, cards, onClose }) {
  const [plan, setPlan] = useState(null) // 行程項目
  const [failed, setFailed] = useState(false)
  const [skipped, setSkipped] = useState(() => new Set())
  const [picks, setPicks] = useState({}) // 使用者改過勾選的舊任務 { id: 是否套用 }；沒改過的照預設
  const [aiEntry, setAiEntry] = useState(null) // AI 整理的入境提醒細項
  const [asking, setAsking] = useState(false)
  const [aiFailed, setAiFailed] = useState(false)
  const ai = useAiStatus()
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

  const all = useMemo(() => (plan ? suggestTaskCards(goal, plan) : []), [goal, plan])
  const stale = plan ? staleTasks(goal.id, all, cards, plan) : []
  const fresh = plan ? newSuggestions(goal.id, all, cards) : []
  const entrySaved = cards.find(({ id }) => id === suggestedCardId(goal.id, ENTRY_KEY))?.items ?? []
  // AI 整理好的取代內建提醒，已經有的同一句不重複
  const aiItems = (aiEntry ?? []).filter(({ name }) => !entrySaved.some((item) => item.name === name))
  const suggestions = aiItems.length ? [{ key: ENTRY_KEY, title: ENTRY_TITLE, items: aiItems }, ...fresh.filter(({ key }) => key !== ENTRY_KEY)] : fresh
  const accepted = ({ item, untouched }) => picks[item.id] ?? untouched
  const chosen = suggestions.map((card) => ({ ...card, items: card.items.filter(({ id }) => !skipped.has(id)) })).filter((card) => card.items.length > 0)
  const count = chosen.reduce((sum, card) => sum + card.items.length, 0)
  const changed = stale.filter(accepted).length
  const country = goal.countryCode || countryOfAirport(flightOf(plan ?? [], 'out')?.to)

  function skip(ids, off) {
    const next = new Set(skipped)
    ids.forEach((id) => (off ? next.add(id) : next.delete(id)))
    setSkipped(next)
  }

  async function askEntry() {
    if (asking || ai.locked) return
    setAsking(true)
    setAiFailed(false)
    try {
      const result = await generateEntryGuide(plan, { goal: { ...goal, countryCode: country }, engine: autoEngine(country) })
      if (result.source !== 'ai') return setAiFailed(true)
      const texts = [...new Set(result.sections.flatMap(({ items }) => items.map(({ text }) => text)))]
      setAiEntry(texts.map((text) => ({ id: newTaskItemId(), owner: 'shared', done: false, ...splitText(text) })))
    } finally {
      setAsking(false)
    }
  }

  function submit(event) {
    event.preventDefault()
    if (count > 0 || stale.length > 0)
      run(() =>
        applyTaskSuggestions(
          goal.id,
          chosen,
          stale.map((entry) => ({ ...entry, accepted: accepted(entry) })),
        ),
      )
  }

  const label = changed && count ? `更新 ${changed}・新增 ${count}` : changed ? `更新 ${changed} 項` : count || !stale.length ? `建立 ${count} 項` : '都保留原樣'
  const canAsk = plan && country && country !== 'TW' && !aiEntry
  const askButton = canAsk && (
    <div>
      <button type="button" className="btn btn-secondary min-h-10 w-full px-3 text-sm" disabled={asking || ai.locked || ai.wait > 0} onClick={askEntry}>
        {asking ? '✨ 整理中…' : aiWaitLabel(ai, '稍後再試') || '✨ 用 AI 依目的地整理入境提醒'}
      </button>
      {aiFailed && <p className="mt-1.5 text-xs text-amber-deep">AI 現在沒辦法整理，可以先用內建的提醒，稍後再試一次。</p>}
      <p className="mt-1.5 text-[11px] text-ink-soft">入境規定可能隨時變動，出發前請以官方公告為準。</p>
    </div>
  )
  const updates = stale.filter(({ next }) => next)
  const gone = stale.filter(({ next }) => !next)

  return (
    <Modal title="依行程整理任務 ✨" onClose={onClose}>
      {failed ? (
        <p className="py-6 text-center text-ink-soft">讀不到這趟旅程的行程，請重新整理再試一次。</p>
      ) : !plan ? (
        <p role="status" className="py-6 text-center text-ink-soft">
          讀取行程中…
        </p>
      ) : suggestions.length === 0 && stale.length === 0 ? (
        <>
          <p className="leading-relaxed text-ink-soft">行前任務已經和行程一致了。之後改了行程，再回來更新就好 💕</p>
          {canAsk && <div className="mt-4">{askButton}</div>}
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
          {stale.length > 0 && <p className="text-xs leading-relaxed text-ink-soft">可能是你們改過的項目不會先勾選；沒勾的會保留原樣，已經打勾的完成紀錄都不會變。</p>}
          {updates.length > 0 && (
            <section aria-label="行程改過，要更新的任務" className={SECTION}>
              <h3 className="pl-1 font-bold">🔄 行程改過，要更新的任務</h3>
              <ul>
                {updates.map((entry) => (
                  <Row key={entry.item.id} checked={accepted(entry)} onChange={(value) => setPicks({ ...picks, [entry.item.id]: value })}>
                    <TaskText item={entry.item} old />
                    <span className="mt-1 block">
                      <TaskText item={entry.next} />
                    </span>
                  </Row>
                ))}
              </ul>
            </section>
          )}
          {gone.length > 0 && (
            <section aria-label="行程裡已經沒有，要移除的任務" className={SECTION}>
              <h3 className="pl-1 font-bold">🗑️ 行程裡已經沒有，或重複的任務</h3>
              <p className="pl-1 text-xs text-ink-soft">勾選的會移除</p>
              <ul>
                {gone.map((entry) => (
                  <Row key={entry.item.id} checked={accepted(entry)} onChange={(value) => setPicks({ ...picks, [entry.item.id]: value })}>
                    <TaskText item={entry.item} />
                    {entry.item.done && <span className="mt-0.5 block text-xs font-medium text-rose-deep">已完成</span>}
                  </Row>
                ))}
              </ul>
            </section>
          )}
          {suggestions.map((card) => {
            const ids = card.items.map(({ id }) => id)
            const none = ids.every((id) => skipped.has(id))
            return (
              <section key={card.key} aria-label={card.title} className={SECTION}>
                <div className="flex items-center justify-between gap-2 pl-1">
                  <h3 className="min-w-0 font-bold">{card.title}</h3>
                  <button type="button" className="min-h-9 shrink-0 rounded-full px-3 text-xs font-medium text-gold hover:text-rose-deep" onClick={() => skip(ids, !none)}>
                    {none ? '全選' : '全部取消'}
                  </button>
                </div>
                <ul>
                  {card.items.map((item) => (
                    <Row key={item.id} checked={!skipped.has(item.id)} onChange={(value) => skip([item.id], !value)}>
                      <TaskText item={item} />
                    </Row>
                  ))}
                </ul>
              </section>
            )
          })}
          {askButton}
          <div className="sticky bottom-0 -mx-1 bg-white px-1 pb-1">
            <FormFooter error={error} busy={busy || (count === 0 && stale.length === 0)} submitLabel={busy ? '儲存中…' : label} onCancel={onClose} />
          </div>
        </form>
      )}
    </Modal>
  )
}
