import { useEffect, useState } from 'react'
import { EXPENSE_CATEGORIES, EXPENSE_CURRENCIES, cashWallets, dayLabel, formatForeign, groupByDay, isCash, localCurrencyOf, summarizeExpenses, twdOf } from '../lib/expenses.js'
import { formatMoney } from '../lib/format.js'
import { useOffline } from '../lib/offline.js'
import { subscribeExpenses } from '../services/expenses.js'
import DeleteExpenseModal from './DeleteExpenseModal.jsx'
import ExpenseModal from './ExpenseModal.jsx'
import { PencilIcon, PlusIcon, TrashIcon } from './Icons.jsx'

const splitLabel = ({ split }) => (split === 'shared' ? '平分' : `算 ${split} 的`)

const nameOf = (currency) => EXPENSE_CURRENCIES.find(({ code }) => code === currency).name

// 一種幣別的現金：還剩多少、花了幾成、誰身上剩多少
function Wallet({ wallet }) {
  const { currency, brought, spent, total, left, rate } = wallet
  const percent = brought > 0 ? Math.min(100, Math.round((spent / brought) * 100)) : 100
  const money = (amount) => formatForeign({ amount, currency })
  return (
    <li>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 tabular-nums">
        <div>
          <p className="text-sm text-ink-soft">{total < 0 ? `${nameOf(currency)}現金多花了` : `${nameOf(currency)}現金還剩`}</p>
          <p className={`text-3xl font-bold tracking-tight ${total < 0 ? 'text-expense' : 'text-rose-deeper'}`}>{money(Math.abs(total))}</p>
        </div>
        {currency !== 'TWD' && rate && total > 0 && <p className="text-sm text-ink-soft">約 {formatMoney(twdOf({ amount: total, rate }))}</p>}
      </div>
      <div
        role="progressbar"
        aria-label={`${nameOf(currency)}現金已花比例`}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-3 h-3 overflow-hidden rounded-full bg-white"
      >
        <div
          className={`h-full rounded-full transition-[width] duration-500 ${total < 0 ? 'bg-expense' : 'bg-linear-to-r from-blush-300 to-gold'}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="mt-1.5 text-xs text-ink-soft tabular-nums">
        帶了 {money(brought)}，已花 {money(spent)}
      </p>
      {total < 0 ? (
        <p className="mt-1 text-xs text-expense">花的比帶的多，是不是有現金忘了記？</p>
      ) : (
        <p className="mt-1 text-xs text-ink-soft tabular-nums">
          V 剩 {money(left.V)}・J 剩 {money(left.J)}
        </p>
      )}
    </li>
  )
}

// onEdit、onDelete 為 undefined 時，代表沒有該權限，不顯示對應按鈕
function RowActions({ name, item, disabled, onEdit, onDelete }) {
  if (!onEdit && !onDelete) return null
  const style = 'inline-flex min-h-10 items-center gap-1 rounded-full px-3 text-sm font-medium transition-colors enabled:hover:bg-blush-100 disabled:opacity-50 [&_svg]:size-4'
  return (
    <div className="-mr-2 flex justify-end gap-1">
      {onEdit && (
        <button type="button" aria-label={`修改${name}`} className={`${style} text-rose-deeper`} disabled={disabled} onClick={() => onEdit(item)}>
          <PencilIcon />
          修改
        </button>
      )}
      {onDelete && (
        <button type="button" aria-label={`刪除${name}`} className={`${style} text-expense`} disabled={disabled} onClick={() => onDelete(item)}>
          <TrashIcon />
          刪除
        </button>
      )}
    </div>
  )
}

function CashCard({ goal, wallets, cash, offline, actions, onAdd }) {
  return (
    <section aria-label={`${goal.name}的現金`} className="rounded-3xl border border-gold-light/60 bg-linear-to-br from-blush-100 to-blush-50 px-5 py-5 shadow-card sm:px-7">
      {wallets.length === 0 ? (
        <div className="text-center">
          <h3 className="font-bold text-rose-deeper">準備帶多少現金？</h3>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">先記下帶去的現金，到當地花錢時會自動扣掉，隨時知道還剩多少。</p>
        </div>
      ) : (
        <ul className="space-y-5">
          {wallets.map((wallet) => (
            <Wallet key={wallet.currency} wallet={wallet} />
          ))}
        </ul>
      )}
      {cash.length > 0 && (
        <ul aria-label="帶去的現金" className="mt-4 divide-y divide-blush-100 rounded-2xl bg-white/80 px-2 py-1">
          {cash.map((item) => (
            <li key={item.id} className="px-2 py-2">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 break-words">
                  {item.paidBy} 帶的{item.note && `・${item.note}`}
                </span>
                <span className="shrink-0 font-bold tabular-nums">{formatForeign(item)}</span>
              </div>
              <RowActions name={item.note || `${item.paidBy} 帶的現金`} item={item} {...actions} />
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn btn-secondary mt-4 w-full" disabled={offline} onClick={onAdd}>
        <PlusIcon />
        加入帶去的現金
      </button>
    </section>
  )
}

function SpendSummary({ spending }) {
  const { total, paid, settle } = summarizeExpenses(spending)
  return (
    <section aria-label="當地花費總覽" className="card px-5 py-4 tabular-nums">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-bold">當地花費</h3>
        <p className="text-xl font-bold text-rose-deeper">{formatMoney(total)}</p>
      </div>
      <p className="mt-1 font-medium text-rose-deeper">{settle ? `${settle.debtor} 該補給 ${settle.creditor} ${formatMoney(settle.amount)}` : '目前互不相欠 💕'}</p>
      <p className="mt-0.5 text-xs text-ink-soft">
        V 付了 {formatMoney(paid.V)}・J 付了 {formatMoney(paid.J)}
      </p>
    </section>
  )
}

function ExpenseRow({ expense, actions }) {
  const { icon, label } = EXPENSE_CATEGORIES[expense.category]
  return (
    <li className="px-2 py-2.5">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-blush-50 text-lg">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium break-words">{expense.note || label}</span>
          <span className="block text-xs text-ink-soft">
            {expense.note && `${label}・`}
            {expense.paidBy} 付{expense.method === 'cash' ? '現金' : '（刷卡）'}・{splitLabel(expense)}
          </span>
        </span>
        <span className="shrink-0 text-right tabular-nums">
          <span className="block font-bold">{formatMoney(twdOf(expense))}</span>
          {expense.currency !== 'TWD' && <span className="block text-xs text-ink-soft">{formatForeign(expense)}</span>}
        </span>
      </div>
      <RowActions name={expense.note || label} item={expense} {...actions} />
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

// 旅費：帶多少現金去、在當地花了多少。和共同基金分開，不影響存款金額。
export default function ExpenseBook({ goal, span, role, can }) {
  const { offline } = useOffline()
  const [all, setAll] = useState(null)
  const [failure, setFailure] = useState(null) // 讀取失敗的錯誤代碼
  const [attempt, setAttempt] = useState(0)
  const [modal, setModal] = useState(null) // { kind, id?, deleting? }，沒有 id 時是新增

  // 監聽出錯後不會自己恢復，按「再試一次」重新監聽
  useEffect(() => {
    setFailure(null)
    return subscribeExpenses(setAll, (cause) => {
      console.error('[旅費]', cause.code, cause.message)
      setFailure(cause.code ?? 'unknown')
    })
  }, [attempt])

  if (failure)
    return (
      <Notice icon="🔧">
        <p className="mt-2 leading-relaxed text-ink-soft">
          {failure === 'permission-denied'
            ? '旅費還沒開通：請 V 先到 Firebase 後台發布新的安全規則。其他功能都可以照常使用。'
            : '讀不到旅費紀錄，請確認網路後再試一次。'}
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
        {offline ? '目前離線，這台裝置還沒有存下旅費。' : '讀取中…'}
      </p>
    )

  // 先記的在前，幣別的順序才不會一直變
  const records = all.filter(({ goalId }) => goalId === goal.id).sort((a, b) => a.createdAt - b.createdAt)
  const cash = records.filter(isCash)
  const spending = records.filter((item) => !isCash(item))
  const wallets = cashWallets(records)
  const days = groupByDay(spending)
  // 處理中的紀錄被對方刪掉時自動關閉
  const target = modal?.id && records.find(({ id }) => id === modal.id)
  // 花費沿用自己上一筆的幣別，第一筆用帶去的現金或當地幣別
  const latest = spending.filter(({ createdBy }) => createdBy === role).sort((a, b) => b.createdAt - a.createdAt)[0]
  const local = localCurrencyOf(goal.countryCode)
  const currency = modal?.kind === 'cash' ? local : (latest?.currency ?? wallets[0]?.currency ?? local)
  const actions = {
    disabled: offline,
    onEdit: can.editExpenses ? ({ kind, id }) => setModal({ kind, id }) : undefined,
    onDelete: can.deleteExpenses ? ({ kind, id }) => setModal({ kind, id, deleting: true }) : undefined,
  }

  return (
    <div className="space-y-5">
      <CashCard goal={goal} wallets={wallets} cash={cash} offline={offline} actions={actions} onAdd={() => setModal({ kind: 'cash' })} />
      <button type="button" className="btn btn-primary min-h-12 w-full" disabled={offline} onClick={() => setModal({ kind: 'spend' })}>
        <PlusIcon />
        {offline ? '離線時不能記' : '記一筆當地花費'}
      </button>
      {spending.length > 0 && <SpendSummary spending={spending} />}

      {days.length === 0 ? (
        <Notice icon="🧾">
          <p className="mt-2 leading-relaxed text-ink-soft">到當地花錢時再記。機票、住宿這些出發前付的，記在主頁的預算明細就好。</p>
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
              <ul className="mt-2 divide-y divide-blush-100">
                {items.map((expense) => (
                  <ExpenseRow key={expense.id} expense={expense} actions={actions} />
                ))}
              </ul>
            </section>
          )
        })
      )}
      <p className="px-2 text-center text-xs leading-relaxed text-ink-soft">旅費和共同基金分開計算，不會動到你們的存款。</p>

      {modal?.deleting && target && <DeleteExpenseModal expense={target} onClose={() => setModal(null)} />}
      {modal && !modal.deleting && (!modal.id || target) && (
        <ExpenseModal
          goal={goal}
          role={role}
          kind={modal.kind}
          expense={target || undefined}
          currency={currency}
          wallets={wallets}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  )
}
