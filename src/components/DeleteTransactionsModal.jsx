import { useState } from 'react'
import { deleteTransactions, findReopenedGoals } from '../services/fund.js'
import { formatMoney } from '../lib/format.js'
import { summarize } from '../lib/fund.js'
import { useSubmit } from '../lib/useSubmit.js'
import { FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

// 找出刪除後會變成負數的目標（例如只刪存入、卻留下取出）。
function findShortages(goals, before, after) {
  const buckets = [
    ...goals.map((goal) => ({ name: goal.name, from: before.goalBalances[goal.id], to: after.goalBalances[goal.id] })),
    { name: '未指定目標', from: before.unassigned, to: after.unassigned },
  ]
  // 原本就是負數、且刪除後沒有更糟的不擋，才有辦法把帳清乾淨
  return buckets.filter(({ from, to }) => to < 0 && to < from)
}

export default function DeleteTransactionsModal({ ids, onDone, onClose, ...current }) {
  // 送出後即時資料會先變動，固定顯示送出當下的金額
  const [submitted, setSubmitted] = useState(null)
  const { goals, transactions } = submitted ?? current
  const { busy, error, run } = useSubmit(onDone)
  const before = summarize(goals, transactions)
  const after = summarize(
    goals,
    transactions.filter((item) => !ids.includes(item.id)),
  )
  const shortages = findShortages(goals, before, after)
  const blocked = shortages.length > 0
  const hasTrip = transactions.some((item) => item.type === 'trip' && ids.includes(item.id))
  const reopened = findReopenedGoals(ids, goals)

  function submit(event) {
    event.preventDefault()
    setSubmitted(current)
    run(() => deleteTransactions(ids, goals))
  }

  return (
    <Modal title={blocked ? '這樣刪除會讓金額變成負數' : `確定要刪除這 ${ids.length} 筆紀錄嗎？`} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        {blocked ? (
          <>
            <ul className="space-y-1 rounded-2xl bg-blush-50 px-4 py-3">
              {shortages.map(({ name, to }) => (
                <li key={name} className="flex flex-wrap justify-between gap-x-3">
                  <span className="min-w-0 break-words">{name}</span>
                  <span className="font-bold text-rose-deep tabular-nums">−{formatMoney(-to)}</span>
                </li>
              ))}
            </ul>
            <p className="leading-relaxed text-ink-soft">請一併選取上面目標的取出或出發紀錄，再刪除一次。</p>
          </>
        ) : (
          <>
            <p className="leading-relaxed text-ink-soft">刪除後將同步回推對應目標的累積金額，且無法復原。</p>
            {hasTrip && (
              <p role="alert" className="rounded-2xl border border-expense/30 px-4 py-3 leading-relaxed text-expense">
                <strong>注意：選取的紀錄包含「完成出發」的結算。</strong>刪除後旅費會加回總金額
                {reopened.length > 0 && `，${reopened.map((goal) => `「${goal.name}」`).join('、')}也會離開回憶區、恢復成未完成`}
                。如果只是想清理明細，請取消並改為不勾選它。
              </p>
            )}
            <p className="rounded-2xl bg-blush-50 px-4 py-3 tabular-nums">
              總金額：{formatMoney(before.total)} → <strong className="text-rose-deep">{formatMoney(after.total)}</strong>
            </p>
          </>
        )}
        <FormFooter error={error} busy={busy || blocked} submitLabel="刪除紀錄" onCancel={onClose} />
      </form>
    </Modal>
  )
}
