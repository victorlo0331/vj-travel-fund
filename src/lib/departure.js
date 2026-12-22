import { flightOf, splitDateTime, tripDateOf } from './flights.js'
import { dayCountOf } from './itinerary.js'

// departureDate 是 'YYYY-MM-DD' 字串，一律以使用者當地的日期計算。
export function daysUntil(departureDate, now = new Date()) {
  const [year, month, day] = departureDate.split('-').map(Number)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  // 有日光節約的地區，一天不一定剛好 24 小時，所以用四捨五入
  return Math.round((new Date(year, month - 1, day) - today) / 86_400_000)
}

// 旅程的第一天與最後一天 { start, end }（YYYY-MM-DD）：依行程天數與回程航班；沒有日期或還沒排天數時為 null
export function tripSpan(items, departureDate) {
  const start = tripDateOf(items, 1, departureDate)
  const last = tripDateOf(items, dayCountOf(items), departureDate)
  const back = splitDateTime(flightOf(items, 'back')?.depart).date
  const end = [last, back].filter(Boolean).sort().at(-1)
  return start && end && end >= start ? { start, end } : null
}

// 旅行中的第幾天；不在旅程期間時為 0
export function travelDay(span, now) {
  if (!span || daysUntil(span.start, now) > 0 || daysUntil(span.end, now) < 0) return 0
  return 1 - daysUntil(span.start, now)
}

// 沒有可顯示的內容時回傳空字串
export function countdownLabel({ departureDate, span, completed = false }, now) {
  const day = travelDay(span, now)
  if (day) return `旅行中 · Day ${day} 🧳`
  if (span && daysUntil(span.end, now) < 0) return completed ? '旅程回憶 💌' : '旅程已結束 💌'
  const date = departureDate || span?.start
  const days = date ? daysUntil(date, now) : null
  if (days > 0) return `距離出發還有 ${days} 天 🗓️`
  if (days === 0) return '就是今天！準備出發 ✈️'
  if (completed) return '已出發 ✈️'
  return date ? `預計出發日已過 ${-days} 天 🗓️` : ''
}
