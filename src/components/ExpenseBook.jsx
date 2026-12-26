import { useEffect, useState } from 'react'
import { EXPENSE_CATEGORIES, dayLabel, formatForeign, groupByDay, localCurrencyOf, summarizeExpenses, twdOf } from '../lib/expenses.js'
import { formatMoney } from '../lib/format.js'
import { useOffline } from '../lib/offline.js'
import { subscribeExpenses } from '../services/expenses.js'
import ExpenseModal from './ExpenseModal.jsx'
import { PlusIcon } from './Icons.jsx'

const splitLabel = ({ split }) => (split === 'shared' ? '平分' : `算 ${split} 的`)

function Summary({ goal, expenses }) {
  const { total, paid, settle } = summarizeExpenses(expenses)
  const budget = goal.targetAmount
  const left = budget - total
  const percent = Math.round((total / budget) * 100)

  return (
    <section aria-label={`${goal.name}花費總覽`} className="rounded-3xl border border-gold-light/60 bg-linear-to-br from-blush-100 to-blush-50 px-5 py-5 shadow-card sm:px-7">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 tabular-nums">
        <div>
          <p className="text-sm text-ink-soft">總花費</p>
          <p className="text-3xl font-bold tracking-tight text-rose-deeper">{formatMoney(total)}</p>
        </div>
        <p className={`text-sm font-medium ${left < 0 ? 'text-expense' : 'text-ink-soft'}`}>
          {left < 0 ? '超出預算' : '剩餘預算'} <strong className="text-base">{formatMoney(Math.abs(left))}</strong>
        </p>
      </div>
      <div
        role="progressbar"
        aria-label="預算使用進度"
        aria-valuenow={Math.min(percent, 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={`已用 ${percent}%`}
        className="mt-3 h-3 overflow-hidden rounded-full bg-white"
      >
        <div
          className={`h-full rounded-full transition-[width] duration-500 ${left < 0 ? 'bg-expense' : 'bg-linear-to-r from-blush-300 to-gold'}`}
          style={{ width: `${Math.min(percent, 100)}%` }}
        />
      </div>
      <p className="mt-1.5 text-xs text-ink-soft tabular-nums">
        預算 {formatMoney(budget)}，已用 {percent}%
      </p>
      {expenses.length > 0 && (
        <div className="mt-4 rounded-2xl bg-white/80 px-4 py-3 tabular-nums">
          <p className="font-bold text-rose-deeper">{settle ? `${settle.debtor} 該補給 ${settle.creditor} ${formatMoney(settle.amount)}` : '目前互不相欠 💕'}</p>
          <p className="mt-0.5 text-xs text-ink-soft">
            V 付了 {formatMoney(paid.V)}・J 付了 {formatMoney(paid.J)}
          </p>
        </div>
      )}
    </section>
  )
}

function ExpenseRow({ expense, disabled, onEdit }) {
  const { icon, label } = EXPENSE_CATEGORIES[expense.category]
  return (
    <li>
      <button
        type="button"
        className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition-colors enabled:hover:bg-blush-50"
        disabled={disabled}
        onClick={onEdit}
      >
        <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-blush-50 text-lg">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium break-words">{expense.note || label}</span>
          <span className="block text-xs text-ink-soft">
            {expense.note && `${label}・`}
            {expense.paidBy} 付・{splitLabel(expense)}
          </span>
        </span>
        <span className="shrink-0 text-right tabular-nums">
          <span className="block font-bold">{formatMoney(twdOf(expense))}</span>
          {expense.currency !== 'TWD' && (
            <span className="block text-xs text-ink-soft">{formatForeign(expense)}</span>
          )}
        </span>
      </button>
    </li>
  )
}

function Notice({ icon, children }) {
  return (
    <div className="card px-6 py-9 text-center">
      <span aria-hidden="true" className="block text-3xl">
        {icon}
      </span>
      {children}
    </div>
  )
}

// 旅途記帳：一趟旅程實際花了多少。和共同基金分開，不影響存款金額。
export default function ExpenseBook({ goal, span, role }) {
  const { offline } = useOffline()
  const [all, setAll] = useState(null)
  const [failure, setFailure] = useState(null) // 讀取失敗的錯誤代碼
  const [attempt, setAttempt] = useState(0)
  const [modal, setModal] = useState(null) // { id? }，沒有 id 時是新增

  // 監聽出錯後不會自己恢復，按「再試一次」重新監聽
  useEffect(() => {
    setFailure(null)
    return subscribeExpenses(setAll, (cause) => {
      console.error('[旅途記帳]', cause.code, cause.message)
      setFailure(cause.code ?? 'unknown')
    })
  }, [attempt])

  if (failure)
    return (
      <Notice icon="🔧">
        <p className="mt-2 leading-relaxed text-ink-soft">
          {failure === 'permission-denied'
            ? '記帳還沒開通：請 V 先到 Firebase 後台發布新的安全規則。其他功能都可以照常使用。'
            : '讀不到花費紀錄，請確認網路後再試一次。'}
        </p>
        <p className="mt-1 text-xs text-ink-soft">{failure}</p>
        <button type="button" className="btn btn-primary mt-5" onClick={() => setAttempt((count) => count + 1)}>
          再試一次
        </button>
      </Notice>
    )
  if (!all)
    return (
      <p role="status" className="py-10 text-center text-ink-soft">
        {offline ? '目前離線，這台裝置還沒有存下花費。' : '讀取中…'}
      </p>
    )

  const expenses = all.filter(({ goalId }) => goalId === goal.id)
  const days = groupByDay(expenses)
  // 編輯中的花費被對方刪掉時自動關閉
  const editing = modal?.id && expenses.find(({ id }) => id === modal.id)
  // 沿用自己上一筆的幣別，第一筆用當地幣別
  const latest = expenses.filter(({ createdBy }) => createdBy === role).sort((a, b) => b.createdAt - a.createdAt)[0]

  return (
    <div className="space-y-5">
      <Summary goal={goal} expenses={expenses} />
      <button type="button" className="btn btn-primary min-h-12 w-full" disabled={offline} onClick={() => setModal({})}>
        <PlusIcon />
        {offline ? '離線時不能記帳' : '記一筆花費'}
      </button>

      {days.length === 0 ? (
        <Notice icon="🧾">
          <p className="mt-2 leading-relaxed text-ink-soft">還沒有花費。機票、住宿這些出發前付的也可以先記進來，剩餘預算會更準。</p>
        </Notice>
      ) : (
        days.map(({ date, items, total }) => {
          const { day, text } = dayLabel(date, span)
          return (
            <section key={date} aria-label={`${day} ${text}的花費`} className="card px-3 py-4 sm:px-5">
              <div className="flex items-baseline justify-between gap-3 px-2">
                <h3 className="font-bold">
                  {day && <span className="mr-2 text-rose-deeper">{day}</span>}
                  <span className={day ? 'text-sm font-medium text-ink-soft' : ''}>{text}</span>
                </h3>
                <p className="font-bold text-rose-deeper tabular-nums">{formatMoney(total)}</p>
              </div>
              <ul className="mt-2">
                {items.map((expense) => (
                  <ExpenseRow key={expense.id} expense={expense} disabled={offline} onEdit={() => setModal({ id: expense.id })} />
                ))}
              </ul>
            </section>
          )
        })
      )}
      <p className="px-2 text-center text-xs leading-relaxed text-ink-soft">旅途記帳和共同基金分開計算，不會動到你們的存款。</p>

      {modal && (!modal.id || editing) && (
        <ExpenseModal goal={goal} role={role} expense={editing || undefined} currency={latest?.currency ?? localCurrencyOf(goal.countryCode)} onClose={() => setModal(null)} />
      )}
    </div>
  )
}
