import { countdownLabel } from '../lib/departure.js'

export const CountdownTag = ({ date }) => (
  <span
    className="shrink-0 rounded-full border border-blush-200 bg-linear-to-r from-blush-50 to-blush-100 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-rose-deep tabular-nums"
    title={`預計 ${date.replaceAll('-', '/')} 出發`}
  >
    {countdownLabel(date)}
  </span>
)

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
