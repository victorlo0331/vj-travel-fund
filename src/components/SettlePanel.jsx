import { formatMoney } from '../lib/format.js'

// 主頁的旅費提醒：旅行回來後還沒補清的才列出（旅途中金額一直在變，先不提醒）。trips 為 [{ goal, settle }]
export default function SettlePanel({ trips, onOpen }) {
  if (!trips.length) return null
  return (
    <section aria-label="旅費還沒補清" className="mb-6 rounded-3xl border border-amber/50 bg-amber-soft/60 px-4 py-4 sm:px-5">
      <h2 className="font-bold text-amber-deep">旅費還沒補清 💵</h2>
      <ul className="mt-2 space-y-2">
        {trips.map(({ goal, settle: { debtor, creditor, amount } }) => (
          <li key={goal.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-2xl bg-white/85 px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm break-words text-ink-soft">{goal.name}</p>
              <p className="font-medium tabular-nums">
                {debtor} 還要補給 {creditor} <strong className="whitespace-nowrap text-rose-deep">{formatMoney(amount)}</strong>
              </p>
            </div>
            <button type="button" className="btn btn-secondary ml-auto px-4 text-sm whitespace-nowrap" onClick={() => onOpen(goal.id)}>
              去結清
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
