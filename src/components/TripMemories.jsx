// 出發回憶：按過「完成出發」的旅程都在這裡，每趟一張明信片。還沒按「完成旅行」時只標示「旅行中」、不能展開，
// 按了才能在卡片裡展開小語、明細、回看行程、花費、模型與分享圖（lib/tripRecap.js 即時計算），平常收合
import { useEffect, useMemo, useState } from 'react'
import { imageOf } from '../lib/collectionImages.js'
import { byStartDate, isTripOver, startDateOf, tripPhase } from '../lib/departure.js'
import { EXPENSE_CATEGORIES, dayLabel, twdOf } from '../lib/expenses.js'
import { formatMoney } from '../lib/format.js'
import { budgetProgress, earmarksOf, goalShares, isCompleted, repaymentsOf, tripIdOf } from '../lib/fund.js'
import { STOP_KINDS } from '../lib/itinerary.js'
import { readCopy, useCopyVersion, useOffline } from '../lib/offline.js'
import { isAdmin } from '../lib/permissions.js'
import { recapOf, recapStats } from '../lib/tripRecap.js'
import { useTripSettles } from '../lib/useTripSettles.js'
import { updateItem } from '../services/itinerary.js'
import CountryModal from './CountryModal.jsx'
import DeleteGoalModal from './DeleteGoalModal.jsx'
import ExpenseBook from './ExpenseBook.jsx'
import { FinishModal } from './FinishTrip.jsx'
import Fold from './Fold.jsx'
import { BudgetRows } from './GoalProgress.jsx'
import JourneyGuide from './JourneyGuide.jsx'
import NotesModal from './NotesModal.jsx'
import PostcardItem from './PostcardItem.jsx'
import SettleModal from './SettleModal.jsx'
import ShareRecapModal from './ShareRecapModal.jsx'

const slashed = (date) => date.replaceAll('-', '/')

function Hero({ recap, onShare }) {
  const stats = recapStats(recap)
  const { dates, length } = recap
  return (
    <section aria-label="這趟旅行的回顧" className="mt-5 text-center">
      <p className="text-sm text-ink-soft tabular-nums">{[dates, length].filter(Boolean).join('　')}</p>
      {stats.length > 0 && (
        <dl className="mt-3 flex gap-2">
          {stats.map(({ icon, value, label }) => (
            <div key={label} className="flex min-w-0 flex-1 flex-col-reverse justify-end rounded-2xl border border-blush-100 bg-white/85 px-1 py-2">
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
      <button type="button" className="btn btn-primary mt-3 min-h-11 w-full" onClick={onShare}>
        📤 做成分享圖
      </button>
    </section>
  )
}

const iconOf = ({ kind }) => (kind === 'flight' ? '✈️' : STOP_KINDS[kind].icon)
const toneOf = ({ kind }) => (kind === 'flight' ? 'text-ride' : STOP_KINDS[kind].text)

// 回看行程的一站：沒去成的可以標「沒去」，數字、點亮的模型與分享圖就不算這一站；行程本身不會刪掉
function Stop({ goalId, stop, offline }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(null) // 剛存好、新內容還沒回來之前先套用
  useEffect(() => setSaved(null), [stop.skipped])
  const skipped = saved ?? Boolean(stop.skipped)

  async function toggle() {
    setBusy(true)
    setError('')
    try {
      await updateItem(goalId, stop.id, { skipped: skipped ? undefined : true })
      setSaved(!skipped)
    } catch (cause) {
      console.error(cause)
      setError(cause.userMessage ?? '沒有儲存成功，請確認網路後再試一次。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="py-1.5 text-sm">
      <div className={`flex gap-3 ${skipped ? 'text-ink-soft' : ''}`}>
        <span className={`w-11 shrink-0 font-bold tabular-nums ${skipped ? '' : toneOf(stop)}`}>{stop.time}</span>
        <span aria-hidden="true" className={`shrink-0 ${skipped ? 'opacity-50' : ''}`}>
          {iconOf(stop)}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block font-medium break-words ${skipped ? 'line-through decoration-blush-300 decoration-2' : ''}`}>{stop.name}</span>
          {stop.note && <span className="block text-xs leading-relaxed break-words text-ink-soft">{stop.note}</span>}
        </span>
        {stop.kind !== 'flight' && (
          <button
            type="button"
            aria-pressed={skipped}
            aria-label={`${stop.name}：沒去`}
            className={`-my-1 min-h-9 shrink-0 self-start rounded-full border px-3 text-xs whitespace-nowrap transition-colors disabled:opacity-50 ${
              skipped ? 'border-rose-deep bg-blush-100 font-bold text-rose-deep' : 'border-blush-200 bg-white text-ink-soft hover:text-rose-deep'
            }`}
            disabled={busy || offline}
            onClick={toggle}
          >
            沒去{skipped && ' ✓'}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs font-medium text-rose-deep">
          {error}
        </p>
      )}
    </li>
  )
}

// 回看行程：除了標「沒去」以外只能看，每天一列、點了才看那天去了哪裡；要修改就先改回旅行中
function Journey({ goal, plan, days, onResume, offline }) {
  // 模型與路線地圖不畫沒去的地方
  const went = useMemo(() => plan.items.filter(({ skipped }) => !skipped), [plan])
  return (
    <Fold icon="🗺️" title="回看行程" summary={days.length > 0 ? `${days.length} 天` : '沒有排行程'}>
      <JourneyGuide goal={goal} items={went} mode={plan.mode} />
      {days.length === 0 ? (
        <p className="text-sm text-pretty text-ink-soft">這趟旅行沒有排行程。想補上去過的地方，可以先改回旅行中。</p>
      ) : (
        <>
          <p className="mb-2 text-xs text-pretty text-ink-soft">點開每一天，沒去成的地方可以標「沒去」，回顧和分享圖就不會算進去。</p>
          <div className="divide-y divide-blush-100 border-y border-blush-100">
            {days.map(({ day, date, city, stops, stay }) => (
              <Fold key={day} compact title={`Day ${day}`} summary={[city, slashed(date).slice(5), stops.length > 0 && `${stops.length} 站`].filter(Boolean).join(' · ')}>
                <ul>
                  {stops.map((stop) => (
                    <Stop key={stop.id} goalId={goal.id} stop={stop} offline={offline} />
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
              </Fold>
            ))}
          </div>
        </>
      )}
      <button type="button" className="btn mt-2 w-full px-4 text-sm text-rose-deep hover:bg-blush-50" disabled={offline} onClick={onResume}>
        要修改行程？改回旅行中
      </button>
    </Fold>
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

function Spending({ spending, span, onSettle, children }) {
  const empty = !spending ? '目前讀不到旅費，連上網路後再打開一次。' : spending.count === 0 ? '這趟旅行沒有記下當地花費，想起來的話可以在這裡補記。' : ''
  if (empty)
    return (
      <Fold icon="💵" title="當地花費" summary={spending ? '沒有記' : '讀不到'}>
        <p className="text-sm text-pretty text-ink-soft">{empty}</p>
        {children}
      </Fold>
    )
  const { count, total, paid, settle, categories, biggest, topDay } = spending
  const { day, text } = dayLabel(topDay.date, span)
  return (
    <Fold
      icon="💵"
      title="當地花費"
      summary={`${formatMoney(total)} · ${count} 筆`}
      hint={
        settle && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl bg-amber-soft/60 py-1.5 pr-1.5 pl-3 text-sm text-amber-deep">
            <p>
              {settle.debtor} 還要補給 {settle.creditor} {formatMoney(settle.amount)}
            </p>
            <button type="button" className="btn min-h-10 shrink-0 bg-white px-3 text-sm whitespace-nowrap text-amber-deep" disabled={!onSettle} onClick={onSettle}>
              已結清 ✓
            </button>
          </div>
        )
      }
    >
      <ul className="space-y-3">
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
      {children}
    </Fold>
  )
}

// 為這趟旅行存的錢與出發當時的內項進度
function Saving({ saving, items, repayments }) {
  const { total, deposits, count } = saving
  return (
    <Fold icon="💰" title="存款與預算" summary={`${formatMoney(total)} · 存 ${count} 次`}>
      <dl className="divide-y divide-blush-100 text-sm">
        <Fact label="V 存入">{formatMoney(deposits.V)}</Fact>
        <Fact label="J 存入">{formatMoney(deposits.J)}</Fact>
      </dl>
      <BudgetRows items={items} repayments={repayments} />
    </Fold>
  )
}

function Models({ models }) {
  return (
    <Fold icon="🧸" title="點亮的模型" summary={`${models.length} 款`}>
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
    </Fold>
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

// 一打開只有數字與分享圖，其他每項一列，點了才展開
function Recap({ goal, span, transactions, items, repayments, role, can }) {
  const { offline } = useOffline()
  const version = useCopyVersion()
  const [sharing, setSharing] = useState(false)
  const [resuming, setResuming] = useState(false)
  const [settling, setSettling] = useState(false)
  // version 改變代表這台裝置存的行程或旅費有更新
  const plan = useMemo(() => readCopy(`trip_${goal.id}`)?.data ?? { items: [] }, [goal.id, version])
  const recap = useMemo(
    () => recapOf({ goal, span, transactions, items: plan.items, expenses: readCopy('expenses')?.data ?? null }),
    [goal, span, transactions, plan, version],
  )
  return (
    <>
      <Hero recap={recap} onShare={() => setSharing(true)} />
      <div className="mt-4 divide-y divide-dashed divide-gold-light border-y border-dashed border-gold-light">
        <Journey goal={goal} plan={plan} days={recap.days} offline={offline} onResume={() => setResuming(true)} />
        <Spending spending={recap.spending} span={span} onSettle={offline ? undefined : () => setSettling(true)}>
          <ExpenseDetails goal={goal} span={span} role={role} can={can} />
        </Spending>
        {(recap.saving.total > 0 || recap.saving.count > 0 || items.length > 0 || repayments.length > 0) && <Saving saving={recap.saving} items={items} repayments={repayments} />}
        {recap.models.length > 0 && <Models models={recap.models} />}
        {goal.notes && (
          <Fold icon="📝" title="旅遊筆記" summary={goal.notes}>
            <p className="text-sm leading-loose break-words whitespace-pre-wrap">{goal.notes}</p>
          </Fold>
        )}
      </div>
      {resuming && <FinishModal goal={goal} span={span} finished onClose={() => setResuming(false)} />}
      {settling && <SettleModal goal={goal} role={role} settle={recap.spending?.settle} onClose={() => setSettling(false)} />}
      {sharing && <ShareRecapModal recap={recap} onClose={() => setSharing(false)} />}
    </>
  )
}

// finished：按過「完成旅行」的旅程，還沒讀到時為 null；focus：從主頁或旅行頁指定要看的 { goalId, count }
export default function TripMemories({ goals, transactions, summary, spans, finished, role, can, focus, onOpenTrip, onGoHome }) {
  const [modal, setModal] = useState(null) // { kind: 'delete' | 'country' | 'notes' | 'finish', goal }
  const close = () => setModal(null)
  const trips = goals.filter(isCompleted).sort(byStartDate(spans))
  const settles = useTripSettles()
  // 依實際出發的年份分組，只有一個年份時不顯示標題
  const years = []
  for (const goal of trips) {
    const year = startDateOf(goal, spans[goal.id]).slice(0, 4)
    if (years.at(-1)?.year !== year) years.push({ year, trips: [] })
    years.at(-1).trips.push(goal)
  }
  // 旅途中金額一直在變，回來後才提醒還沒補清的旅費
  const isOver = ({ id }) => isTripOver(spans[id], finished && id in finished)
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
      <div className="space-y-6">
        {years.map(({ year, trips: list }) => (
          <section key={year} aria-label={year ? `${year} 年的旅程` : '沒有日期的旅程'}>
            {years.length > 1 && (
              <h2 className="mb-2 flex items-baseline gap-2 px-2 tabular-nums">
                <span className="font-display text-xl text-rose-deeper">{year ? `${year} 年` : '沒有日期'}</span>
                <span className="text-sm text-ink-soft">{list.length} 趟</span>
              </h2>
            )}
            <div className="space-y-3">
              {list.map((goal) => (
                <PostcardItem
                  key={goal.id}
                  goal={goal}
                  role={role}
                  settledAmount={transactions.find(({ id }) => id === tripIdOf(goal.id))?.amount}
                  debts={debtsOf(goal)}
                  finished={finished && goal.id in finished}
                  date={startDateOf(goal, spans[goal.id])}
                  phase={tripPhase(goal, spans[goal.id])}
                  settle={isOver(goal) ? settles[goal.id] : undefined}
                  focus={focus?.goalId === goal.id ? focus.count : 0}
                  onOpenTrip={() => onOpenTrip(goal.id)}
                  onFinish={() => setModal({ kind: 'finish', goal })}
                  onNotes={() => setModal({ kind: 'notes', goal })}
                  onDelete={can.deleteGoals ? () => setModal({ kind: 'delete', goal }) : undefined}
                  onCountry={can.editGoals ? () => setModal({ kind: 'country', goal }) : undefined}
                >
                  <Recap
                    goal={goal}
                    span={spans[goal.id]}
                    transactions={transactions}
                    items={departedItems(goal)}
                    repayments={repaymentsOf(goal.id, transactions)}
                    role={role}
                    can={can}
                  />
                </PostcardItem>
              ))}
            </div>
          </section>
        ))}
      </div>
      {modal?.kind === 'finish' && <FinishModal goal={modal.goal} span={spans[modal.goal.id]} finished={false} onClose={close} />}
      {modal?.kind === 'notes' && <NotesModal goal={modal.goal} canEdit={false} onClose={close} />}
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
