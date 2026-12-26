import { useEffect, useId, useRef, useState } from 'react'
import { formatMoney } from '../lib/format.js'
import CountryFlagBadge, { CountryTag } from './CountryFlagBadge.jsx'
import { TrashIcon } from './Icons.jsx'
import MemoryNote from './MemoryNote.jsx'
import Postmark from './Postmark.jsx'

// finished：按過「完成旅行」才能展開；還沒按時同一個位置依 phase（tripPhase）顯示還有幾天出發、旅行中或旅行結束了，null 代表還沒讀到。
// date 為實際出發日（startDateOf），蓋在郵戳上；settle 為旅費還沒補清的 { debtor, creditor, amount }。
// onOpenTrip 打開旅行頁的這趟旅程，onFinish 打開「完成旅行」的確認視窗；筆記只有這裡看得到，所以還沒完成時另外放按鈕。
// 已出發的旅程：旅遊紀念明信片，預設收合（只留名稱、地點、總基金、郵戳與還沒還清的錢），點開才在卡片裡看小語與 children（回顧，細節再各自點開），
// 旅程再多頁面也不會變長。focus 改變代表從別的地方指定看這一張：直接展開並捲到這裡
export default function PostcardItem({ goal, role, date, settledAmount, debts, settle, finished, phase, focus, onOpenTrip, onFinish, onNotes, onDelete, onCountry, children }) {
  const [expanded, setOpen] = useState(false)
  const open = expanded && finished === true
  // 完成旅行後地點就定下來，不能再更換；從沒標記過國家的才可以補上
  const canSetPlace = Boolean(onCountry) && (finished === false || (finished === true && !goal.countryCode))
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
    <section ref={cardRef} aria-label={`${goal.name}的明信片`} className="scroll-mt-4 rounded-3xl border border-gold-light bg-linear-to-br from-white via-cream to-blush-100 p-1.5 shadow-card">
      <div className="rounded-2xl border border-dashed border-gold-light px-3 pt-2 sm:px-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-xl leading-snug break-words text-rose-deeper">{goal.name}</h2>
            {(goal.countryCode || canSetPlace) && (
              <div className="mt-1 flex flex-wrap items-center gap-1">
                <CountryTag code={goal.countryCode} cities={goal.cities} />
                {canSetPlace && (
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
            {!finished && settledAmount != null && (
              <p className="mt-0.5 text-sm text-ink-soft tabular-nums">
                總基金 <strong className="font-bold whitespace-nowrap text-rose-deep">{formatMoney(settledAmount)}</strong>
              </p>
            )}
          </div>
          <Postmark date={date.replaceAll('-', '.')} stamp={goal.countryCode && <CountryFlagBadge code={goal.countryCode} size="stamp" />} />
        </div>

        {debts.map(({ debtor, creditor, left }) => (
          <p key={debtor} className="mt-2 rounded-2xl bg-amber-soft/60 px-3 py-2 text-sm text-amber-deep">
            {debtor} 還有 {formatMoney(left)} 代墊款沒還給 {creditor}
          </p>
        ))}

        {settle && (
          <p className="mt-2 rounded-2xl bg-amber-soft/60 px-3 py-2 text-sm text-amber-deep">
            旅費：{settle.debtor} 還要補給 {settle.creditor} {formatMoney(settle.amount)}
          </p>
        )}
        {finished === false && phase.key === 'after' && (
          <div className="mt-2 flex items-center justify-between gap-2 rounded-2xl bg-white/80 py-1.5 pr-1.5 pl-3 text-sm">
            <p className="min-w-0 text-pretty">按「完成旅行」，就能展開這趟的回憶</p>
            <button type="button" className="btn btn-primary min-h-10 shrink-0 px-3 text-sm whitespace-nowrap" onClick={onFinish}>
              完成旅行 🏁
            </button>
          </div>
        )}

        <div className="mt-1 flex min-h-11 items-center gap-1">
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
              <p
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-sm font-bold whitespace-nowrap tabular-nums ${
                  phase.key === 'during' ? 'bg-rose-deep text-white' : 'bg-blush-100 text-rose-deeper'
                }`}
              >
                {phase.key === 'before' ? (
                  `🗓️ 還有 ${phase.days} 天出發`
                ) : phase.key === 'after' ? (
                  '🏠 旅行結束了'
                ) : (
                  <>
                    <span aria-hidden="true">🧳</span>
                    旅行中{phase.day > 0 && ` · Day ${phase.day}`}
                  </>
                )}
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
          {finished && settledAmount != null && (
            <p className="ml-auto text-sm text-ink-soft tabular-nums">
              總基金 <strong className="font-bold whitespace-nowrap text-rose-deep">{formatMoney(settledAmount)}</strong>
            </p>
          )}
          {onDelete && (
            <button type="button" className={`btn-icon -mr-2 ${finished && settledAmount != null ? '' : 'ml-auto'} [&_svg]:size-4`} aria-label={`刪除${goal.name}`} onClick={onDelete}>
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
            {children}
            <button type="button" className="btn mt-1 w-full text-sm text-gold hover:bg-blush-50" onClick={close}>
              收合 ▴
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
