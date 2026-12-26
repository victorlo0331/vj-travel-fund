import { travelDay } from '../lib/departure.js'
import { formatMinutes, STOP_KINDS } from '../lib/itinerary.js'
import { timeToMinutes } from '../lib/flights.js'
import { nextStopOf, readNextPick, stopsOfToday } from '../lib/nextStop.js'
import { readCopy, useCopyVersion } from '../lib/offline.js'
import { useNowClock } from '../lib/useNowClock.js'

// 旅行期間主頁最上面的入口：今天第幾天、下一站是哪裡，點一下打開那趟旅程。
// 和旅行頁的「下一站」同一套推算與手動切換紀錄；旅程期間以外、或已經按過「完成旅行」時不顯示。
// finished 為 null 代表還沒讀到，先不顯示，避免閃一下又消失
export default function TravelNow({ goals, spans, finished, onOpen }) {
  const { date, minutes } = useNowClock()
  useCopyVersion() // 行程副本更新時重新計算
  const trips = finished ? goals.filter(({ id }) => travelDay(spans[id]) > 0 && !(id in finished)) : []

  return trips.map((goal) => {
    const day = travelDay(spans[goal.id])
    const stops = stopsOfToday(readCopy(`trip_${goal.id}`)?.data.items ?? [], day)
    const { stop } = nextStopOf(stops, minutes, readNextPick(goal.id), date)
    const left = stop && !stop.fixed && timeToMinutes(stop.time) !== null ? timeToMinutes(stop.time) - minutes : 0
    return (
      <button
        key={goal.id}
        type="button"
        className="mb-4 flex w-full items-center gap-3 rounded-3xl border border-gold-light bg-linear-to-br from-amber-soft/70 to-blush-100 px-5 py-4 text-left shadow-card transition-shadow hover:shadow-lift"
        onClick={() => onOpen(goal.id)}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold break-words text-rose-deeper tabular-nums">
            🧳 旅行中 · Day {day}　<span className="font-medium text-ink-soft">{goal.name}</span>
          </span>
          {stop ? (
            <>
              <span className="mt-1 block text-lg leading-snug font-bold break-words text-ink tabular-nums">
                下一站 {stop.time && !stop.fixed && <span className="text-rose-deep">{stop.time} </span>}
                {STOP_KINDS[stop.place.kind]?.icon ?? '✈️'} {stop.place.name}
              </span>
              {left > 0 && <span className="block text-sm text-ink-soft">還有 {formatMinutes(left)}</span>}
            </>
          ) : (
            <span className="mt-1 block text-ink">{stops.length > 0 ? '今天的行程都走完了 🌙' : '今天沒有排行程'}</span>
          )}
        </span>
        <span className="shrink-0 text-sm font-medium whitespace-nowrap text-rose-deep">看行程 ›</span>
      </button>
    )
  })
}
