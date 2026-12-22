import { useId, useState } from 'react'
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

// 已出發的旅程：旅遊紀念明信片。items 是出發當時的內項進度。
export default function PostcardItem({ goal, role, settledAmount, items, repayments, debts, onOpenTrip, onDelete, onCountry }) {
  const [open, setOpen] = useState(false)
  const detailsId = useId()
  const hasDetails = items.length > 0 || repayments.length > 0 || goal.notes

  return (
    <li className="rounded-3xl border border-gold-light bg-linear-to-br from-white via-cream to-blush-100 p-2 shadow-card">
      <div className="rounded-2xl border border-dashed border-gold-light px-3 pt-3 pb-1 sm:px-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 pt-2">
            <p className="text-xs tracking-widest text-gold">POSTCARD</p>
            <h3 className="mt-1 font-display text-2xl break-words text-rose-deeper">{goal.name}</h3>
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

        <div className="mt-4 grid items-start gap-3 sm:grid-cols-2">
          {['V', 'J'].map((person) => (
            <MemoryNote key={person} goal={goal} person={person} editable={person === role} />
          ))}
        </div>

        {debts.map(({ debtor, creditor, left }) => (
          <p key={debtor} className="mt-3 rounded-2xl bg-amber-soft/60 px-3 py-2 text-sm text-amber-deep">
            {debtor} 還有 {formatMoney(left)} 代墊款沒還給 {creditor}
          </p>
        ))}

        {open && (
          <div id={detailsId} className="mt-3">
            <BudgetRows items={items} repayments={repayments} />
            {goal.notes && (
              <section className="mt-3 rounded-2xl bg-blush-50/80 px-4 py-3">
                <h4 className="text-sm font-medium text-gold">旅遊小筆記 📝</h4>
                <p className="mt-1 text-sm leading-loose break-words whitespace-pre-wrap">{goal.notes}</p>
              </section>
            )}
          </div>
        )}

        <button type="button" className="btn btn-secondary mt-3 w-full text-sm" onClick={onOpenTrip}>
          🗺️ 回看行程
        </button>

        <div className="mt-1 flex min-h-11 items-center justify-between">
          {hasDetails ? (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={open ? detailsId : undefined}
              className="-ml-2 min-h-9 rounded-full px-2 text-xs font-medium text-gold transition-colors hover:bg-blush-50 sm:text-sm"
              onClick={() => setOpen(!open)}
            >
              {open ? '收合旅程明細與筆記 ▴' : '展開旅程明細與筆記 ▾'}
            </button>
          ) : (
            <span />
          )}
          {onDelete && (
            <button type="button" className="btn-icon -mr-2 [&_svg]:size-4" aria-label={`刪除${goal.name}`} onClick={onDelete}>
              <TrashIcon />
            </button>
          )}
        </div>
      </div>
    </li>
  )
}
