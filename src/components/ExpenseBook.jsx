import { useEffect, useState } from 'react'
import { EXPENSE_CATEGORIES, cashWallets, currencyName as nameOf, dayLabel, formatForeign, groupByDay, isCash, isSettle, isSpend, localCurrencyOf, other, summarizeExpenses, toDay, twdOf } from '../lib/expenses.js'
import { formatMoney } from '../lib/format.js'
import { useOffline } from '../lib/offline.js'
import { subscribeExpenses } from '../services/expenses.js'
import Checkbox from './Checkbox.jsx'
import DeleteExpensesModal from './DeleteExpensesModal.jsx'
import ExpenseModal from './ExpenseModal.jsx'
import SettleModal from './SettleModal.jsx'
import { PencilIcon, PlusIcon, TrashIcon } from './Icons.jsx'

const splitLabel = ({ split }) => (split === 'shared' ? '平分' : `算 ${split} 的`)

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

// 一筆紀錄：平常點一下直接修改（onEdit），管理模式下（selection）整列用來勾選
function Row({ item, selection, onEdit, className, children }) {
  const checked = selection?.ids.includes(item.id)
  const layout = `flex w-full items-center gap-3 rounded-2xl px-2 text-left ${className}`
  return (
    <li>
      {selection ? (
        <label className={`${layout} cursor-pointer transition-colors hover:bg-blush-50 ${checked ? 'bg-blush-50' : ''}`}>
          <Checkbox checked={checked} onChange={() => selection.toggle(item.id)} />
          {children}
        </label>
      ) : onEdit ? (
        <button type="button" className={`${layout} transition-colors hover:bg-blush-50`} onClick={() => onEdit(item)}>
          {children}
        </button>
      ) : (
        <div className={layout}>{children}</div>
      )}
    </li>
  )
}

function ManageBar({ selection, total, canEdit, canDelete, onSelectAll, onEdit, onDelete, onExit }) {
  const count = selection.ids.length
  return (
    <div role="toolbar" aria-label="管理旅費" className="sticky top-2 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-3xl border border-gold-light bg-white p-2 shadow-lift">
      {canDelete && (
        <button type="button" className="btn px-4 text-sm text-rose-deep hover:bg-blush-50" onClick={onSelectAll}>
          {count === total ? '取消全選' : '全選'}
        </button>
      )}
      <p role="status" className="flex-1 pl-2 text-sm whitespace-nowrap text-ink-soft tabular-nums">
        {count === 0 ? '勾選要處理的紀錄' : `已選取 ${count} 筆`}
      </p>
      <button type="button" className="btn btn-secondary px-4 text-sm" onClick={onExit}>
        完成
      </button>
      <div className="flex w-full gap-2">
        {canEdit && (
          <button type="button" className="btn btn-secondary flex-1 gap-1.5 px-2 text-sm whitespace-nowrap" disabled={count !== 1} onClick={onEdit}>
            <PencilIcon />
            {count > 1 ? '一次修改一筆' : '修改'}
          </button>
        )}
        {canDelete && (
          <button type="button" className="btn btn-primary flex-1 gap-1.5 px-2 text-sm whitespace-nowrap" disabled={count === 0} onClick={onDelete}>
            <TrashIcon />
            刪除選取項目
          </button>
        )}
      </div>
    </div>
  )
}

// 最上面的總覽：現金還剩多少、花了多少、誰該補給誰
function Overview({ goal, wallets, summary, spending, settled, onSettle }) {
  const { total, paid, settle } = summary
  return (
    <section aria-label={`${goal.name}的旅費總覽`} className="rounded-3xl border border-gold-light/60 bg-linear-to-br from-blush-100 to-blush-50 px-5 py-5 shadow-card sm:px-7">
      {wallets.length > 0 && (
        <ul className="space-y-5">
          {wallets.map((wallet) => (
            <Wallet key={wallet.currency} wallet={wallet} />
          ))}
        </ul>
      )}
      {(spending || settle || settled) && (
        <div className={`tabular-nums ${wallets.length > 0 ? 'mt-4 border-t border-blush-200 pt-4' : ''}`}>
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-sm text-ink-soft">當地總共花了</h3>
            <p className="text-xl font-bold text-rose-deeper">{formatMoney(total)}</p>
          </div>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <div>
              <p className="font-medium text-rose-deeper">
                {settle ? `${settle.debtor} 該補給 ${settle.creditor} ${formatMoney(settle.amount)}` : settled ? '已經結清，互不相欠 💕' : '目前互不相欠 💕'}
              </p>
              <p className="mt-0.5 text-xs text-ink-soft">
                V 付了 {formatMoney(paid.V)}・J 付了 {formatMoney(paid.J)}
              </p>
            </div>
            {settle && onSettle && (
              <button type="button" className="btn btn-secondary min-h-10 px-4 text-sm whitespace-nowrap" onClick={onSettle}>
                已結清 ✓
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

function ExpenseRow({ expense, selection, onEdit }) {
  const { icon, label } = EXPENSE_CATEGORIES[expense.category]
  return (
    <Row item={expense} selection={selection} onEdit={onEdit} className="py-2.5">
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
    </Row>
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
  const [modal, setModal] = useState(null) // { kind, id? }，沒有 id 時是新增
  const [manageMode, setManageMode] = useState(false)
  const [checkedIds, setCheckedIds] = useState([])
  const [deleting, setDeleting] = useState(null) // 確認刪除中的紀錄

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
  const spending = records.filter(isSpend)
  const settles = records.filter(isSettle)
  const summary = summarizeExpenses(records)
  const wallets = cashWallets(records)
  const days = groupByDay(spending)
  // 修改中的紀錄被對方刪掉時自動關閉
  const target = modal?.id && records.find(({ id }) => id === modal.id)
  // 花費沿用自己上一筆的幣別，第一筆用帶去的現金或當地幣別
  const latest = spending.filter(({ createdBy }) => createdBy === role).sort((a, b) => b.createdAt - a.createdAt)[0]
  const local = localCurrencyOf(goal.countryCode)
  const currency = modal?.kind === 'cash' ? local : (latest?.currency ?? wallets[0]?.currency ?? local)
  // 權限可能在管理途中被 V 關閉；對方剛刪掉的紀錄自動排除
  const canManage = can.editExpenses || can.deleteExpenses
  const managing = manageMode && canManage && !offline && records.length > 0
  const selected = records.filter(({ id }) => checkedIds.includes(id))
  const selection = managing
    ? {
        ids: selected.map(({ id }) => id),
        toggle: (id) => setCheckedIds((ids) => (ids.includes(id) ? ids.filter((checked) => checked !== id) : [...ids, id])),
      }
    : undefined

  function exit() {
    setManageMode(false)
    setCheckedIds([])
  }

  function closeModal() {
    if (modal.id) setCheckedIds([])
    setModal(null)
  }

  function handleDeleted() {
    setDeleting(null)
    if (deleting.length === records.length) setManageMode(false)
    setCheckedIds([])
  }

  const onEdit = can.editExpenses && !offline ? ({ id, kind }) => setModal({ kind, id }) : undefined

  return (
    <div className="space-y-4">
      {records.length === 0 ? (
        <Notice icon="💵">
          <h3 className="mt-2 font-bold text-rose-deeper">這趟準備帶多少現金？</h3>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">先記下帶去的現金，到當地花錢時會自動扣掉，隨時知道還剩多少。</p>
          <button type="button" className="btn btn-primary mt-5 min-h-12 w-full" disabled={offline} onClick={() => setModal({ kind: 'cash' })}>
            <PlusIcon />
            {offline ? '離線時不能記' : '記下帶去的現金'}
          </button>
          <button type="button" className="btn mt-1 w-full text-sm text-rose-deep hover:bg-blush-50" disabled={offline} onClick={() => setModal({ kind: 'spend' })}>
            沒帶現金，直接記花費
          </button>
        </Notice>
      ) : (
        <>
          <Overview
            goal={goal}
            wallets={wallets}
            summary={summary}
            spending={spending.length > 0}
            settled={settles.length > 0}
            onSettle={offline ? undefined : () => setModal({ kind: 'settle' })}
          />
          <div className="flex gap-2">
            <button type="button" className="btn btn-primary min-h-12 flex-[2] px-3 whitespace-nowrap" disabled={offline} onClick={() => setModal({ kind: 'spend' })}>
              <PlusIcon />
              {offline ? '離線時不能記' : '記一筆花費'}
            </button>
            <button type="button" className="btn btn-secondary min-h-12 flex-1 px-3 whitespace-nowrap" disabled={offline} onClick={() => setModal({ kind: 'cash' })}>
              <PlusIcon />
              現金
            </button>
          </div>

          <section aria-labelledby="expenses-title">
            <div className="mb-2 flex min-h-11 items-center justify-between">
              <h3 id="expenses-title" className="text-xl font-bold">
                旅費明細
              </h3>
              {canManage && !managing && (
                <button type="button" className="btn -mr-2 px-3 text-sm text-rose-deep hover:bg-blush-50" disabled={offline} onClick={() => setManageMode(true)}>
                  管理旅費
                </button>
              )}
            </div>
            {managing && (
              <ManageBar
                selection={selection}
                total={records.length}
                canEdit={can.editExpenses}
                canDelete={can.deleteExpenses}
                onSelectAll={() => setCheckedIds(selected.length === records.length ? [] : records.map(({ id }) => id))}
                onEdit={() => onEdit(selected[0])}
                onDelete={() => setDeleting(selected)}
                onExit={exit}
              />
            )}
            {onEdit && !managing && <p className="-mt-2 mb-3 text-xs text-ink-soft">點一筆就能修改</p>}
            <div className="space-y-3">
              {days.map(({ date, items, total }) => {
                const { day, text } = dayLabel(date, span)
                return (
                  <section key={date} aria-label={`${day} ${text}的花費`} className="card px-3 py-4 sm:px-5">
                    <div className="flex items-baseline justify-between gap-3 px-2">
                      <h4 className="font-bold">
                        {day && <span className="mr-2 text-rose-deeper">{day}</span>}
                        <span className={day ? 'text-sm font-medium text-ink-soft' : ''}>{text}</span>
                      </h4>
                      <p className="font-bold text-rose-deeper tabular-nums">{formatMoney(total)}</p>
                    </div>
                    <ul className="mt-2 divide-y divide-blush-100">
                      {items.map((expense) => (
                        <ExpenseRow key={expense.id} expense={expense} selection={selection} onEdit={onEdit} />
                      ))}
                    </ul>
                  </section>
                )
              })}
              {settles.length > 0 && (
                <section aria-label="結清紀錄" className="card px-3 py-4 sm:px-5">
                  <h4 className="px-2 font-bold">結清紀錄</h4>
                  <ul className="mt-2 divide-y divide-blush-100">
                    {settles.map((item) => (
                      <Row key={item.id} item={item} selection={selection} onEdit={onEdit} className="min-h-12 py-2">
                        <span className="min-w-0 flex-1 break-words">
                          {item.paidBy} 已補給 {other(item.paidBy)}
                          <span className="block text-xs text-ink-soft">
                            {dayLabel(toDay(new Date(item.createdAt))).text}
                            {item.note && `・${item.note}`}
                          </span>
                        </span>
                        <span className="shrink-0 font-bold tabular-nums">{formatMoney(item.amount)}</span>
                      </Row>
                    ))}
                  </ul>
                </section>
              )}
              {cash.length > 0 && (
                <section aria-label="帶去的現金" className="card px-3 py-4 sm:px-5">
                  <h4 className="px-2 font-bold">帶去的現金</h4>
                  <ul className="mt-2 divide-y divide-blush-100">
                    {cash.map((item) => (
                      <Row key={item.id} item={item} selection={selection} onEdit={onEdit} className="min-h-12 py-2">
                        <span className="min-w-0 flex-1 break-words">
                          {item.paidBy} 帶的{item.note && `・${item.note}`}
                        </span>
                        <span className="shrink-0 font-bold tabular-nums">{formatForeign(item)}</span>
                      </Row>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </section>
        </>
      )}
      <p className="px-2 text-center text-xs leading-relaxed text-ink-soft">機票、住宿等出發前付的記在主頁就好；旅費分開計算，不會動到你們的存款。</p>

      {can.deleteExpenses && deleting && <DeleteExpensesModal expenses={deleting} onDone={handleDeleted} onClose={() => setDeleting(null)} />}
      {modal?.kind === 'settle' && (!modal.id || (target && can.editExpenses)) && (
        <SettleModal
          goal={goal}
          role={role}
          record={target || undefined}
          settle={target ? summarizeExpenses(records.filter(({ id }) => id !== target.id)).settle : summary.settle}
          onClose={closeModal}
        />
      )}
      {modal && modal.kind !== 'settle' && (!modal.id || (target && can.editExpenses)) && (
        <ExpenseModal
          goal={goal}
          role={role}
          kind={modal.kind}
          expense={target || undefined}
          currency={currency}
          wallets={wallets}
          onClose={closeModal}
        />
      )}
    </div>
  )
}
