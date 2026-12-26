import { useId, useState } from 'react'
import { formatDate, formatMoney } from '../lib/format.js'
import { isCompleted } from '../lib/fund.js'

// 主頁的代墊提示：哪一趟、誰欠誰、還差多少；還清後只留下可以展開的還款紀錄。
// 都由明細推算（summary.debts 與 type 為 repay 的明細），沒有代墊也沒有還款時不顯示
export default function AdvancePanel({ goals, transactions, debts, role, canRepay, onRepay, onOpenMemory }) {
  const [open, setOpen] = useState(false)
  const listId = useId()
  const nameOf = (id, fallback) => goals.find((goal) => goal.id === id)?.name ?? fallback ?? '已刪除的目標'
  const owing = Object.values(debts).filter(({ goalId, left }) => left > 0 && goals.some(({ id }) => id === goalId))
  // 明細由新到舊排列
  const records = transactions.filter(({ type }) => type === 'repay')
  if (!owing.length && !records.length) return null

  return (
    <section aria-label="代墊與還款" className={`mb-6 rounded-3xl border px-4 sm:px-5 ${owing.length ? 'border-amber/50 bg-amber-soft/60 py-4' : 'border-blush-100 bg-white py-1 shadow-soft'}`}>
      {owing.length > 0 && (
        <>
          <h2 className="font-bold text-amber-deep">還有代墊沒還清 🤝</h2>
          <ul className="mt-2 space-y-2">
            {owing.map(({ goalId, debtor, creditor, left }) => {
              const goal = goals.find(({ id }) => id === goalId)
              return (
                <li key={`${goalId}:${debtor}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-2xl bg-white/85 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm break-words text-ink-soft">{goal.name}</p>
                    <p className="font-medium tabular-nums">
                      {debtor} 還要還 {creditor} <strong className="whitespace-nowrap text-rose-deep">{formatMoney(left)}</strong>
                    </p>
                  </div>
                  <div className="ml-auto flex gap-2">
                    {isCompleted(goal) && (
                      <button type="button" className="btn btn-secondary px-4 text-sm whitespace-nowrap" onClick={() => onOpenMemory(goalId)}>
                        看明信片
                      </button>
                    )}
                    {debtor === role && canRepay && (
                      <button type="button" className="btn btn-primary px-4 text-sm whitespace-nowrap" onClick={() => onRepay(goalId)}>
                        還款 💸
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {records.length > 0 && (
        <>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            className={`flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm font-medium ${owing.length ? 'mt-2 -mb-2 text-amber-deep' : 'text-ink-soft'}`}
            onClick={() => setOpen(!open)}
          >
            <span>還款紀錄（{records.length} 筆）</span>
            <span aria-hidden="true">{open ? '收合 ▴' : '展開 ▾'}</span>
          </button>
          {open && (
            <ul id={listId} className="mb-2 max-h-80 divide-y divide-blush-100 overflow-y-auto rounded-2xl bg-white/85 px-4">
              {records.map(({ id, createdAt, by, creditor, amount, goalId, goalName, note }) => (
                <li key={id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {by} 還給 {creditor}
                    </p>
                    <p className="text-xs break-words text-ink-soft tabular-nums">
                      {formatDate(createdAt)} · {nameOf(goalId, goalName)}
                    </p>
                    {note && <p className="text-xs break-words text-ink-soft">{note}</p>}
                  </div>
                  <strong className="shrink-0 text-rose-deep tabular-nums">{formatMoney(amount)}</strong>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
