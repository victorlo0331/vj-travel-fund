import { countdownLabel, travelDay } from '../lib/departure.js'
import { isCompleted } from '../lib/fund.js'

// 出發倒數、旅行中第幾天或旅程已結束；沒有日期時不顯示
export function CountdownTag({ goal, span }) {
  const label = countdownLabel({ departureDate: goal.departureDate, span, completed: isCompleted(goal) })
  if (!label) return null
  const traveling = travelDay(span) > 0
  const date = goal.departureDate || span?.start
  return (
    <span
      className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap tabular-nums ${
        traveling ? 'border-rose-deep bg-rose-deep text-white' : 'border-blush-200 bg-linear-to-r from-blush-50 to-blush-100 text-rose-deep'
      }`}
      title={date && `${date.replaceAll('-', '/')} 出發`}
    >
      {label}
    </span>
  )
}

export const NotesButton = ({ goal, onClick }) => (
  <button
    type="button"
    aria-label={`查看${goal.name}的旅遊筆記`}
    className="inline-flex min-h-8 items-center rounded-full border border-gold-light bg-white px-2.5 text-xs font-medium whitespace-nowrap text-gold transition-colors hover:bg-blush-50"
    onClick={onClick}
  >
    旅遊筆記 📝
  </button>
)
