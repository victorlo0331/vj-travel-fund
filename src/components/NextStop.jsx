import { useState } from 'react'
import { STOP_KINDS, TRAVEL_MODES, formatKm, formatMinutes, isSamePlace, navigateUrl } from '../lib/itinerary.js'
import { timeToMinutes } from '../lib/flights.js'
import { nextIndexAt, readNextPick, resolveNext, saveNextPick } from '../lib/nextStop.js'
import { RIDE_TYPES, rideBetween, rideText } from '../lib/rides.js'

const toClock = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

// 旅行當天最上面的「下一站」：幾點、去哪、怎麼去。
// stops：今天依序的站 [{ id, place, from, leg, time, note }]，leg 為從上一站過來的 estimateLeg；最後可以是今晚住宿或機場（fixed: true，不拿時間來推算）
export default function NextStop({ goalId, date, now, stops, mode, engine, onOpen }) {
  const [pick, setPick] = useState(() => readNextPick(goalId))
  const ids = stops.map(({ id }) => id)
  const auto = nextIndexAt(
    stops.map(({ time, fixed }) => (fixed ? '' : time)),
    now,
  )
  const { index, manual } = resolveNext(ids, auto, pick, date)
  const stop = stops[index]

  function choose(target) {
    const next = target === null ? null : { date, id: ids[target] ?? 'done', auto }
    setPick(next)
    saveNextPick(goalId, next)
  }

  const { place, from, leg } = stop ?? {}
  const ride = stop && rideBetween(from, place)
  const travelMode = ride ? RIDE_TYPES[ride.type].mode : leg?.walk ? 'walking' : mode
  const icon = ride ? RIDE_TYPES[ride.type].icon : TRAVEL_MODES[travelMode].icon
  const target = stop && !stop.fixed ? timeToMinutes(stop.time) : null
  const leave = ride?.depart ? timeToMinutes(ride.depart) : target !== null && leg && !leg.same ? (target - leg.minutes + 1440) % 1440 : null
  // 已經過了該出發的時間：改說現在出發幾點到
  const late = target !== null && leg && target >= leg.minutes && target - leg.minutes < now
  const pill = 'inline-flex min-h-11 items-center justify-center rounded-full px-3 text-sm font-medium whitespace-nowrap'

  return (
    <section aria-label="下一站" className="rounded-3xl border border-gold-light/60 bg-linear-to-br from-blush-100 to-blush-50 px-4 py-3 shadow-card">
      <div className="flex min-h-6 items-center justify-between gap-2 text-xs text-ink-soft">
        <p className="font-bold text-rose-deeper">{stop ? '下一站' : '今天'}</p>
        {manual ? (
          <button type="button" className="-my-2 min-h-10 text-rose-deep underline underline-offset-2" onClick={() => choose(null)}>
            已手動調整，改回依時間
          </button>
        ) : (
          <p>依行程時間推算</p>
        )}
      </div>
      {stop ? (
        <>
          <button type="button" className="mt-0.5 block w-full text-left" onClick={() => onOpen(stop)}>
            <span className="flex items-baseline gap-2">
              {stop.time && <span className="shrink-0 text-2xl font-bold text-rose-deeper tabular-nums">{stop.time}</span>}
              <span className="min-w-0 text-lg font-bold break-words text-ink">
                {STOP_KINDS[place.kind]?.icon ?? '✈️'} {place.name}
              </span>
            </span>
            {stop.note && <span className="block text-sm text-ink-soft">{stop.note}</span>}
            <span className="mt-0.5 block text-sm text-ink-soft tabular-nums">
              {!from ? (
                '今天的第一站'
              ) : leg?.same || isSamePlace(from, place) ? (
                '就在上一站旁邊，不需移動'
              ) : (
                <>
                  {icon} 從 {from.name}
                  {leg ? ` ${leg.walk ? '步行' : ''}${formatMinutes(leg.minutes)}${leg.km !== null ? `（${formatKm(leg.km)}）` : ''}` : ' 出發'}
                  {leave !== null && <strong className="text-ink">，{ride?.depart ? `${toClock(leave)} 發車` : late ? `現在出發約 ${toClock((now + leg.minutes) % 1440)} 到` : `${toClock(leave)} 前出發`}</strong>}
                </>
              )}
            </span>
            {ride?.line && <span className="block text-sm text-ink-soft">{rideText(ride)}</span>}
          </button>
          <div className="mt-2 flex gap-2">
            <button type="button" aria-label="回到上一站" className={`${pill} w-11 border border-blush-200 bg-white text-rose-deep disabled:opacity-40`} disabled={index === 0} onClick={() => choose(index - 1)}>
              ‹
            </button>
            <a href={navigateUrl(engine, place, travelMode)} target="_blank" rel="noreferrer" className={`${pill} flex-1 border border-blush-200 bg-white text-rose-deep`}>
              導航 ↗
            </a>
            <button type="button" className={`${pill} flex-1 bg-rose-deep text-white`} onClick={() => choose(index + 1)}>
              到了，看下一站 ›
            </button>
          </div>
        </>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <p className="font-bold text-ink">今天的行程都走完了 🌙</p>
          <button type="button" className={`${pill} border border-blush-200 bg-white text-rose-deep`} onClick={() => choose(index - 1)}>
            ‹ 上一站
          </button>
        </div>
      )}
    </section>
  )
}
