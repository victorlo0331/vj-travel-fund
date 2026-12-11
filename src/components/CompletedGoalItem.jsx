import { formatDate, formatMoney } from '../lib/format.js'
import { BudgetRows } from './GoalProgress.jsx'
import { NotesButton } from './GoalTags.jsx'
import { TrashIcon } from './Icons.jsx'

export default function CompletedGoalItem({ goal, settledAmount, repayments, onNotes, onDelete }) {
  return (
    <li className="relative overflow-hidden rounded-3xl border border-gold-light bg-linear-to-br from-blush-50 to-cream px-5 py-4 shadow-card">
      <div className="flex min-h-11 items-center">
        <h3 className="min-w-0 flex-1 truncate text-lg font-bold">{goal.name}</h3>
        {onDelete && (
          <button type="button" className="btn-icon -mr-3" aria-label={`刪除${goal.name}`} onClick={onDelete}>
            <TrashIcon />
          </button>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-4">
        <div className="text-sm text-ink-soft tabular-nums">
          {settledAmount != null && <p>旅費 {formatMoney(settledAmount)}</p>}
          <p>{formatDate(goal.completedAt)} 出發</p>
          {goal.notes && (
            <div className="mt-2">
              <NotesButton goal={goal} onClick={onNotes} />
            </div>
          )}
        </div>
        <p className="mr-1 mb-1 -rotate-6 rounded-xl border-2 border-gold px-3 py-1 font-bold whitespace-nowrap text-gold outline-1 outline-offset-2 outline-gold-light">
          已完成出發 ✈️
        </p>
      </div>
      <BudgetRows items={[]} repayments={repayments} />
    </li>
  )
}
