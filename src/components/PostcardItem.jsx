import { useEffect, useId, useRef, useState } from 'react'
import { formatDate, formatMoney } from '../lib/format.js'
import CountryFlagBadge, { CountryTag } from './CountryFlagBadge.jsx'
import { BudgetRows } from './GoalProgress.jsx'
import { TrashIcon } from './Icons.jsx'
import MemoryNote from './MemoryNote.jsx'
import Postmark from './Postmark.jsx'

// 完成時間優先；舊資料沒有時用預計出發日期，兩者都沒有就不顯示。
function postmarkDate({ completedAt, departureDate }) {
  if (completedAt) return formatDate(completedAt).replaceAll('/', '.')
  return departureDate.replaceAll('-', '.')
}

// finished：按過「完成旅行」才能展開；還沒按時同一個位置顯示「旅行中」（day 為旅行第幾天，不在旅程期間為 0），null 代表還沒讀到。
// onOpenTrip 打開旅行頁的這趟旅程；筆記只有這裡看得到，所以旅行中另外放按鈕。
// 已出發的旅程：旅遊紀念明信片，預設收合（只留名稱、地點、總基金、郵戳與未還的代墊），點開才在卡片裡看小語、明細與 children（回看行程與回顧），
// 旅程再多頁面也不會變長。items 是出發當時的內項進度；focus 改變代表從別的地方指定看這一張：直接展開並捲到這裡
export default function PostcardItem({ goal, role, settledAmount, items, repayments, debts, finished, day, focus, onOpenTrip, onNotes, onDelete, onCountry, children }) {
  const [expanded, setOpen] = useState(false)
  const open = expanded && finished === true
  const detailsId = useId()
  const cardRef = useRef(null)

  useEffect(() => {
    if (!focus) return
    setOpen(true)
    // 等分頁滑進來、平滑捲回頂端之後再捲到這張
    const timer = setTimeout(() => cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 900)
    return () => clearTimeout(timer)
  }, [focus])

  // 內容很長，從最下面收合時回到這張卡片的開頭
  function close() {
    setOpen(false)
    cardRef.current?.scrollIntoView({ block: 'start' })
  }

  return (
    <section ref={cardRef} aria-label={`${goal.name}的明信片`} className="scroll-mt-4 rounded-3xl border border-gold-light bg-linear-to-br from-white via-cream to-blush-100 p-2 shadow-card">
      <div className="rounded-2xl border border-dashed border-gold-light px-3 pt-3 pb-1 sm:px-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 pt-2">
            <p className="text-xs tracking-widest text-gold">POSTCARD</p>
            <h2 className="mt-1 font-display text-2xl break-words text-rose-deeper">{goal.name}</h2>
            {(goal.countryCode || onCountry) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                <CountryTag code={goal.countryCode} cities={goal.cities} />
                {onCountry && (
                  <button
                    type="button"
                    className="min-h-8 rounded-full px-2 text-xs text-ink-soft transition-colors hover:bg-blush-50 hover:text-rose-deep"
                    onClick={onCountry}
                  >
                    {goal.countryCode ? '更換地點' : '＋ 標記國家'}
                  </button>
                )}
              </div>
            )}
            {settledAmount != null && (
              <p className="mt-1 text-sm text-ink-soft tabular-nums">
                總基金 <strong className="font-bold whitespace-nowrap text-rose-deep">{formatMoney(settledAmount)}</strong>
              </p>
            )}
          </div>
          <Postmark date={postmarkDate(goal)} stamp={goal.countryCode && <CountryFlagBadge code={goal.countryCode} size="stamp" />} />
        </div>

        {debts.map(({ debtor, creditor, left }) => (
          <p key={debtor} className="mt-3 rounded-2xl bg-amber-soft/60 px-3 py-2 text-sm text-amber-deep">
            {debtor} 還有 {formatMoney(left)} 代墊款沒還給 {creditor}
          </p>
        ))}

        <div className="mt-2 flex min-h-11 items-center gap-1">
          {finished ? (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={open ? detailsId : undefined}
              className="-ml-2 min-h-11 rounded-full px-2 text-sm font-medium text-gold transition-colors hover:bg-blush-50"
              onClick={() => setOpen(!open)}
            >
              {open ? '收合 ▴' : '展開回憶 ▾'}
            </button>
          ) : finished === null ? (
            <p role="status" className="text-sm text-ink-soft">
              讀取中…
            </p>
          ) : (
            <>
              <p className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-rose-deep px-3 text-sm font-bold whitespace-nowrap text-white tabular-nums">
                <span aria-hidden="true">🧳</span>
                旅行中{day > 0 && ` · Day ${day}`}
              </p>
              <button type="button" className="min-h-11 rounded-full px-2 text-sm font-medium whitespace-nowrap text-rose-deep transition-colors hover:bg-blush-50" onClick={onOpenTrip}>
                看行程 ›
              </button>
              {goal.notes && (
                <button type="button" className="min-h-11 rounded-full px-2 text-sm font-medium whitespace-nowrap text-gold transition-colors hover:bg-blush-50" onClick={onNotes}>
                  筆記 📝
                </button>
              )}
            </>
          )}
          {onDelete && (
            <button type="button" className="btn-icon -mr-2 ml-auto [&_svg]:size-4" aria-label={`刪除${goal.name}`} onClick={onDelete}>
              <TrashIcon />
            </button>
          )}
        </div>

        {open && (
          <div id={detailsId} className="border-t border-dashed border-gold-light pt-4 pb-2">
            <div className="grid items-start gap-3 sm:grid-cols-2">
              {['V', 'J'].map((person) => (
                <MemoryNote key={person} goal={goal} person={person} editable={person === role} />
              ))}
            </div>
            <BudgetRows items={items} repayments={repayments} />
            {goal.notes && (
              <section className="mt-3 rounded-2xl bg-blush-50/80 px-4 py-3">
                <h4 className="text-sm font-medium text-gold">旅遊小筆記 📝</h4>
                <p className="mt-1 text-sm leading-loose break-words whitespace-pre-wrap">{goal.notes}</p>
              </section>
            )}
            {children}
            <button type="button" className="btn mt-4 w-full text-sm text-gold hover:bg-blush-50" onClick={close}>
              收合 ▴
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
