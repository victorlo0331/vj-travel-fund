// 出發回憶的「回看行程」上方：完成的旅程不在旅行頁了，微縮模型與路線地圖改在這裡看（只能看）。
// 平常收合，點了才載入 3D 或地圖，再點一次就卸載，不佔手機資源
import { lazy, Suspense, useMemo, useState } from 'react'
import { DEFAULT_MODE, TRAVEL_MODES, autoEngine, dayCountOf, hasPoint, placesOfDay, resolvePlace } from '../lib/itinerary.js'
import { airportsOfTripDay, mapStopsOfTripDay, stationsOfTripDay } from '../lib/tripStations.js'
import { isPlaceholderStop } from '../lib/requests.js'
import { useAirportPoints } from '../lib/useAirportPoints.js'

const MiniatureGuide = lazy(() => import('./MiniatureGuide.jsx'))
const DayMap = lazy(() => import('./DayMap.jsx'))

const VIEWS = [
  { key: 'model', text: '🧸 微縮模型' },
  { key: 'map', text: '🗺️ 路線地圖' },
]
const HEIGHT = 'h-[calc(18rem+2px)] sm:h-[calc(24rem+2px)]'
const FRAME = `${HEIGHT} rounded-3xl bg-linear-to-b from-[#FFF5F7] to-[#FCE4EC]`

function Guide({ goal, items, mode, view, days }) {
  const [day, setDay] = useState(days[0])
  const [activeId, setActiveId] = useState(null)
  const airportPoints = useAirportPoints(items)
  const stations = useMemo(() => stationsOfTripDay(items, day, goal), [items, day, goal])
  const stops = useMemo(() => mapStopsOfTripDay(items, day, airportsOfTripDay(items, day, airportPoints)), [items, day, airportPoints])
  const missing = placesOfDay(items, day).filter((place) => !isPlaceholderStop(place) && !hasPoint(resolvePlace(items, place))).length

  return (
    <div className="mt-3 space-y-2">
      {days.length > 1 && (
        <div role="group" aria-label="選擇天數" className="-mx-3 flex gap-2 overflow-x-auto px-3 py-2 [scrollbar-width:none] sm:-mx-4 sm:px-4">
          {days.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={item === day}
              className={`min-h-10 shrink-0 rounded-full border px-4 text-sm font-bold tabular-nums transition-colors ${
                item === day ? 'border-rose-deep bg-rose-deep text-white shadow-glow' : 'border-blush-200 bg-white text-ink-soft shadow-soft hover:text-rose-deep'
              }`}
              onClick={() => {
                setDay(item)
                setActiveId(null)
              }}
            >
              Day {item}
            </button>
          ))}
        </div>
      )}
      <Suspense fallback={<div role="status" aria-label="讀取中" className={`${FRAME} animate-pulse`} />}>
        {view === 'model' ? (
          <MiniatureGuide stations={stations} activeId={activeId} onActive={setActiveId} resetKey={`${goal.id}|${day}`} />
        ) : stops.length === 0 ? (
          <p className={`${FRAME} flex items-center justify-center px-6 text-center text-sm text-ink-soft`}>這天的地點沒有定位，畫不出路線。</p>
        ) : (
          <>
            <DayMap stops={stops} activeId={activeId} onActive={setActiveId} engine={autoEngine(goal.countryCode)} mode={TRAVEL_MODES[mode] ? mode : DEFAULT_MODE} />
            {missing > 0 && <p className="text-xs text-ink-soft">有 {missing} 個地點沒有定位，沒畫在地圖上。</p>}
          </>
        )}
      </Suspense>
    </div>
  )
}

export default function JourneyGuide({ goal, items, mode }) {
  const [view, setView] = useState(null)
  const days = Array.from({ length: dayCountOf(items) }, (_, index) => index + 1).filter((day) => placesOfDay(items, day).length > 0)
  if (days.length === 0) return null
  return (
    <div className="mb-5">
      <div role="group" aria-label="用模型或地圖回看" className="flex gap-2">
        {VIEWS.map(({ key, text }) => (
          <button
            key={key}
            type="button"
            aria-expanded={view === key}
            className={`btn min-h-11 flex-1 px-2 text-sm whitespace-nowrap ${view === key ? 'bg-blush-200 text-rose-deeper' : 'btn-secondary'}`}
            onClick={() => setView(view === key ? null : key)}
          >
            {text} {view === key ? '▴' : '▾'}
          </button>
        ))}
      </div>
      {view && <Guide goal={goal} items={items} mode={mode} view={view} days={days} />}
    </div>
  )
}
