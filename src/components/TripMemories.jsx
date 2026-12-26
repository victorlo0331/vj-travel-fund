// 出發回憶：按過「完成出發」的旅程都在這裡，每趟一張明信片，平常收合，點開才在卡片裡看小語、明細與回顧。
// 還沒按「完成旅行」時明信片上標示「正在旅行中」，按了才出現回看行程、花費、模型與分享圖（lib/tripRecap.js 即時計算）
import { useMemo, useState } from 'react'
import { imageOf } from '../lib/collectionImages.js'
import { travelDay } from '../lib/departure.js'
import { EXPENSE_CATEGORIES, dayLabel, twdOf } from '../lib/expenses.js'
import { formatMoney } from '../lib/format.js'
import { budgetProgress, earmarksOf, goalShares, isCompleted, repaymentsOf, tripIdOf } from '../lib/fund.js'
import { STOP_KINDS } from '../lib/itinerary.js'
import { readCopy, useCopyVersion, useOffline } from '../lib/offline.js'
import { isAdmin } from '../lib/permissions.js'
import { recapOf, recapStats } from '../lib/tripRecap.js'
import CountryModal from './CountryModal.jsx'
import DeleteGoalModal from './DeleteGoalModal.jsx'
import ExpenseBook from './ExpenseBook.jsx'
import { FinishModal } from './FinishTrip.jsx'
import JourneyGuide from './JourneyGuide.jsx'
import PostcardItem from './PostcardItem.jsx'
import ShareRecapModal from './ShareRecapModal.jsx'

const slashed = (date) => date.replaceAll('-', '/')

function Section({ title, aside, children }) {
  return (
    <section className="mt-6 border-t border-dashed border-gold-light pt-5">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h3 className="font-display text-lg font-bold text-rose-deeper">{title}</h3>
        {aside && <span className="shrink-0 text-sm text-ink-soft tabular-nums">{aside}</span>}
      </div>
      {children}
    </section>
  )
}

function Hero({ recap, onShare }) {
  const stats = recapStats(recap)
  const { dates, length } = recap
  return (
    <section aria-label="這趟旅行的回顧" className="mt-5 text-center">
      <p className="text-sm text-ink-soft tabular-nums">{[dates, length].filter(Boolean).join('　')}</p>
      {stats.length > 0 && (
        <dl className="mt-3 flex gap-2">
          {stats.map(({ icon, value, label }) => (
            <div key={label} className="flex min-w-0 flex-1 flex-col-reverse justify-end rounded-2xl border border-blush-100 bg-white/85 px-1 py-3">
              <dt className="text-xs text-balance text-ink-soft">
                <span aria-hidden="true" className="block sm:inline">
                  {icon}{' '}
                </span>
                {label}
              </dt>
              <dd className="text-2xl font-bold text-rose-deep tabular-nums sm:text-3xl">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <button type="button" className="btn btn-primary mt-4 min-h-12 w-full" onClick={onShare}>
        📤 做成分享圖
      </button>
    </section>
  )
}

const iconOf = ({ kind }) => (kind === 'flight' ? '✈️' : STOP_KINDS[kind].icon)
const toneOf = ({ kind }) => (kind === 'flight' ? 'text-ride' : STOP_KINDS[kind].text)

// 回看行程：只能看，要修改就先改回旅行中
function Journey({ goal, plan, days }) {
  return (
    <Section title="回看行程">
      <JourneyGuide goal={goal} items={plan.items} mode={plan.mode} />
      {days.length === 0 ? (
        <p className="text-sm text-pretty text-ink-soft">這趟旅行沒有排行程。想補上去過的地方，可以按最下方的「改回旅行中」。</p>
      ) : (
        <ol className="space-y-6">
          {days.map(({ day, date, city, stops, stay }) => (
            <li key={day}>
              <h4 className="flex flex-wrap items-baseline gap-x-2 border-b border-blush-100 pb-1.5">
                <span className="font-bold text-rose-deep">Day {day}</span>
                <span className="text-sm text-ink-soft tabular-nums">{[city, slashed(date)].filter(Boolean).join(' · ')}</span>
              </h4>
              <ul className="mt-1">
                {stops.map((stop) => (
                  <li key={stop.id} className="flex gap-3 py-1.5 text-sm">
                    <span className={`w-11 shrink-0 font-bold tabular-nums ${toneOf(stop)}`}>{stop.time}</span>
                    <span aria-hidden="true" className="shrink-0">
                      {iconOf(stop)}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-medium break-words">{stop.name}</span>
                      {stop.note && <span className="block text-xs leading-relaxed break-words text-ink-soft">{stop.note}</span>}
                    </span>
                  </li>
                ))}
                {stay && (
                  <li className="flex gap-3 py-1.5 text-sm">
                    <span className="w-11 shrink-0 font-bold text-stay">晚上</span>
                    <span aria-hidden="true" className="shrink-0">
                      🏨
                    </span>
                    <span className="min-w-0 font-medium break-words">{stay}</span>
                  </li>
                )}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </Section>
  )
}

const Fact = ({ label, children }) => (
  <div className="flex items-baseline justify-between gap-4 py-2">
    <dt className="shrink-0 text-ink-soft">{label}</dt>
    <dd className="min-w-0 text-right font-medium break-words tabular-nums">{children}</dd>
  </div>
)

// 旅費明細：完成後仍可補記、修改與結清，和旅行頁的旅費是同一份
function ExpenseDetails({ goal, span, role, can }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" aria-expanded={open} className="btn btn-secondary mt-4 w-full text-sm" onClick={() => setOpen(!open)}>
        {open ? '收合旅費明細 ▴' : '旅費明細・補記・結清 ▾'}
      </button>
      {open && (
        <div className="mt-4">
          <ExpenseBook goal={goal} span={span} role={role} can={can} />
        </div>
      )}
    </>
  )
}

function Spending({ spending, span, children }) {
  const empty = !spending ? '目前讀不到旅費，連上網路後再打開一次。' : spending.count === 0 ? '這趟旅行沒有記下當地花費，想起來的話可以在這裡補記。' : ''
  if (empty)
    return (
      <Section title="當地花費">
        <p className="text-sm text-pretty text-ink-soft">{empty}</p>
        {children}
      </Section>
    )
  const { count, total, paid, settle, categories, biggest, topDay } = spending
  const { day, text } = dayLabel(topDay.date, span)
  return (
    <Section title="當地花費" aside={`${count} 筆`}>
      <p className="text-3xl font-bold tracking-tight text-rose-deeper tabular-nums">{formatMoney(total)}</p>
      <ul className="mt-4 space-y-3">
        {categories.map(({ key, icon, label, amount }) => (
          <li key={key}>
            <div className="flex justify-between gap-3 text-sm tabular-nums">
              <span>
                <span aria-hidden="true">{icon} </span>
                {label}
              </span>
              <span className="font-medium">{formatMoney(amount)}</span>
            </div>
            <div aria-hidden="true" className="mt-1 h-2 overflow-hidden rounded-full bg-blush-100">
              <div className="h-full rounded-full bg-linear-to-r from-blush-300 to-gold" style={{ width: `${(amount / total) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <dl className="mt-4 divide-y divide-blush-100 border-t border-blush-100 text-sm">
        <Fact label="最大一筆">
          {biggest.note || EXPENSE_CATEGORIES[biggest.category]?.label || '其他'} {formatMoney(twdOf(biggest))}
        </Fact>
        <Fact label="花最多的一天">
          {[day, text].filter(Boolean).join(' · ')} {formatMoney(topDay.total)}
        </Fact>
        <Fact label="各付了">
          V {formatMoney(paid.V)}・J {formatMoney(paid.J)}
        </Fact>
      </dl>
      {settle && (
        <p className="mt-2 rounded-2xl bg-amber-soft/60 px-3 py-2 text-sm text-amber-deep">
          {settle.debtor} 還要補給 {settle.creditor} {formatMoney(settle.amount)}
        </p>
      )}
      {children}
    </Section>
  )
}

function Saving({ saving }) {
  const { total, deposits, count } = saving
  return (
    <Section title="為這趟旅行存的錢" aside={`存了 ${count} 次`}>
      <p className="text-3xl font-bold tracking-tight text-rose-deeper tabular-nums">{formatMoney(total)}</p>
      <dl className="mt-3 divide-y divide-blush-100 border-t border-blush-100 text-sm">
        <Fact label="V 存入">{formatMoney(deposits.V)}</Fact>
        <Fact label="J 存入">{formatMoney(deposits.J)}</Fact>
      </dl>
    </Section>
  )
}

function Models({ models }) {
  return (
    <Section title="點亮的微縮模型" aside={`${models.length} 款`}>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {models.map(({ key, title, icon }) => (
          <li key={key} className="min-w-0 rounded-2xl border border-blush-100 bg-blush-50/60 px-1.5 pt-1.5 pb-2.5 text-center">
            {imageOf(key) ? (
              <img src={imageOf(key)} alt="" width="440" height="440" loading="lazy" decoding="async" draggable="false" className="aspect-square w-full object-contain" />
            ) : (
              <span aria-hidden="true" className="flex aspect-square items-center justify-center text-4xl">
                {icon}
              </span>
            )}
            <p className="mt-1 text-xs text-balance font-medium">{title}</p>
          </li>
        ))}
      </ul>
    </Section>
  )
}

// 還沒有旅程出發時的插畫：夾著照片與郵戳的旅行小冊子
function AlbumIllustration() {
  return (
    <svg viewBox="0 0 240 180" className="mx-auto w-full max-w-64" role="img" aria-label="夾著照片與郵戳的旅行小冊子">
      <ellipse cx="120" cy="164" rx="88" ry="8" fill="#f6ccd1" opacity="0.6" />
      <g transform="rotate(-9 86 60)">
        <rect x="52" y="18" width="66" height="76" rx="6" fill="#fff" stroke="#f6ccd1" strokeWidth="2" />
        <rect x="59" y="25" width="52" height="46" rx="3" fill="#fbe3e5" />
        <circle cx="98" cy="38" r="6" fill="#f3c27a" />
        <path d="M59 71V60l15-14 13 13 8-7 16 14v5z" fill="#e0718a" />
      </g>
      <g transform="rotate(8 156 58)">
        <rect x="124" y="16" width="66" height="76" rx="6" fill="#fff" stroke="#f6ccd1" strokeWidth="2" />
        <rect x="131" y="23" width="52" height="46" rx="3" fill="#fbe6d2" />
        <path d="M157 59c-12-8-15-13-13-19 2-5 9-6 13 0 4-6 11-5 13 0 2 6-1 11-13 19z" fill="#e0718a" />
      </g>
      <path d="M120 82C96 68 60 68 34 76v78c26-8 62-8 86 6z" fill="#fff9f5" stroke="#e3b7ae" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M120 82c24-14 60-14 86-6v78c-26-8-62-8-86 6z" fill="#fff9f5" stroke="#e3b7ae" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M48 94c18-4 38-4 56 2M48 108c18-4 38-4 56 2M48 122c12-2.6 24-2.8 36-1" fill="none" stroke="#f6ccd1" strokeWidth="4" strokeLinecap="round" />
      <circle cx="164" cy="112" r="21" fill="none" stroke="#b14660" strokeWidth="2.5" strokeDasharray="4 3" />
      <path d="m153 113 22-10-7 20-5-8z" fill="#b14660" />
    </svg>
  )
}

function Empty({ onGoHome }) {
  return (
    <section className="card overflow-hidden text-center">
      <div className="bg-linear-to-br from-blush-100 via-blush-50 to-amber-soft/60 px-6 pt-7 pb-5">
        <AlbumIllustration />
      </div>
      <div className="px-5 pt-5 pb-6">
        <h2 className="text-xl font-bold text-balance text-rose-deeper">第一張明信片，等你們出發</h2>
        <p className="mt-2 text-sm leading-relaxed text-pretty text-ink-soft">在主頁按「完成出發 ✈️」後，那趟旅程會變成明信片放在這裡。回來後再按「完成旅行」，就能回看行程、花費和點亮的模型。</p>
        <button type="button" className="btn btn-primary mt-6 min-h-12 w-full" onClick={onGoHome}>
          回主頁看旅遊目標
        </button>
      </div>
    </section>
  )
}

function Recap({ goal, span, transactions, role, can }) {
  const { offline } = useOffline()
  const version = useCopyVersion()
  const [sharing, setSharing] = useState(false)
  const [resuming, setResuming] = useState(false)
  // version 改變代表這台裝置存的行程或旅費有更新
  const plan = useMemo(() => readCopy(`trip_${goal.id}`)?.data ?? { items: [] }, [goal.id, version])
  const recap = useMemo(
    () => recapOf({ goal, span, transactions, items: plan.items, expenses: readCopy('expenses')?.data ?? null }),
    [goal, span, transactions, plan, version],
  )
  return (
    <>
      <Hero recap={recap} onShare={() => setSharing(true)} />
      <Journey goal={goal} plan={plan} days={recap.days} />
      <Spending spending={recap.spending} span={span}>
        <ExpenseDetails goal={goal} span={span} role={role} can={can} />
      </Spending>
      {(recap.saving.total > 0 || recap.saving.count > 0) && <Saving saving={recap.saving} />}
      {recap.models.length > 0 && <Models models={recap.models} />}
      <div className="mt-6 text-center">
        <p className="text-xs text-pretty text-ink-soft">依你們排的行程與記下的帳整理。</p>
        <button type="button" className="btn mt-1 px-4 text-sm text-rose-deep hover:bg-blush-50" disabled={offline} onClick={() => setResuming(true)}>
          要修改行程？改回旅行中
        </button>
      </div>
      {resuming && <FinishModal goal={goal} span={span} finished onClose={() => setResuming(false)} />}
      {sharing && <ShareRecapModal recap={recap} onClose={() => setSharing(false)} />}
    </>
  )
}

// finished：按過「完成旅行」的旅程，還沒讀到時為 null；focus：從主頁或旅行頁指定要看的 { goalId, count }
export default function TripMemories({ goals, transactions, summary, spans, finished, role, can, focus, onOpenTrip, onGoHome }) {
  const [modal, setModal] = useState(null) // { kind: 'delete' | 'country', goal }
  const close = () => setModal(null)
  const trips = goals.filter(isCompleted).sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))
  const debtsOf = ({ id }) => Object.values(summary.debts).filter(({ goalId, left }) => goalId === id && left > 0)
  // 出發當時的內項進度：先不計結算，否則累積金額會是 0
  function departedItems({ id, subItems }) {
    const saved = transactions.filter((item) => item.type !== 'trip')
    return budgetProgress(subItems, goalShares(id, saved), earmarksOf(id, saved)).items
  }

  return (
    <div className="mx-auto max-w-2xl">
      <header className="px-2 pt-4 pb-5 text-center">
        <h1 className="font-display text-3xl text-rose-deeper sm:text-4xl">出發回憶</h1>
        {trips.length > 0 && <p className="mt-2 text-sm text-ink-soft tabular-nums">一起出發的 {trips.length} 趟旅程</p>}
      </header>
      {trips.length === 0 && <Empty onGoHome={onGoHome} />}
      <div className="space-y-4">
        {trips.map((goal) => {
          const traveling = finished && !(goal.id in finished)
          return (
            <PostcardItem
              key={goal.id}
              goal={goal}
              role={role}
              settledAmount={transactions.find(({ id }) => id === tripIdOf(goal.id))?.amount}
              items={departedItems(goal)}
              repayments={repaymentsOf(goal.id, transactions)}
              debts={debtsOf(goal)}
              traveling={traveling ? { day: travelDay(spans[goal.id]) } : undefined}
              focus={focus?.goalId === goal.id ? focus.count : 0}
              onOpenTrip={() => onOpenTrip(goal.id)}
              onDelete={can.deleteGoals ? () => setModal({ kind: 'delete', goal }) : undefined}
              onCountry={can.editGoals ? () => setModal({ kind: 'country', goal }) : undefined}
            >
              {!finished ? (
                <p role="status" className="py-6 text-center text-sm text-ink-soft">
                  讀取中…
                </p>
              ) : traveling ? (
                <p className="mt-4 text-center text-sm text-pretty text-ink-soft">回來後，到「旅行」最下方按「完成旅行」，就能在這裡回看行程。</p>
              ) : (
                <Recap goal={goal} span={spans[goal.id]} transactions={transactions} role={role} can={can} />
              )}
            </PostcardItem>
          )
        })}
      </div>
      {can.editGoals && modal?.kind === 'country' && <CountryModal goal={modal.goal} onClose={close} />}
      {can.deleteGoals && modal?.kind === 'delete' && (
        <DeleteGoalModal
          goal={modal.goal}
          balance={summary.goalBalances[modal.goal.id] ?? 0}
          debts={debtsOf(modal.goal)}
          linkedCount={transactions.filter((item) => item.goalId === modal.goal.id).length}
          canMove={isAdmin(role)}
          onClose={close}
        />
      )}
    </div>
  )
}
