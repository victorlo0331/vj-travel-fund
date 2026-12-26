import { DEPARTURE_BUFFER, airportLabel, airportQuery, departurePlan, flightOf, timeToMinutes } from './flights.js'
import { dayCountOf, endsAtStayOn, isAirportStop, placesOfDay, resolvePlace, startStayOf, stayOfDay } from './itinerary.js'

// 旅行當天的「下一站」：不抓定位，只用現在的時間對照行程上填的時間推算，使用者可以手動前後切換。

// 依時間推算下一站是第幾站：最後一個「時間已經到了」的站的下一站；都還沒到時為第一站（0）。
// 沒填時間的站照順序排在前一站後面。times 為各站的 HH:MM，now 為從午夜起算的分鐘數；全部走完時回傳 times.length
export function nextIndexAt(times, now) {
  let next = 0
  let last = null
  times.forEach((time, index) => {
    const clock = timeToMinutes(time)
    if (clock === null) return
    // 晚上排到凌晨（例如 22:00 之後的 00:30）算隔天
    const start = last !== null && last - clock > 720 ? clock + 1440 : clock
    last = start
    if (start <= now) next = index + 1
  })
  return next
}

// 手動切換過的紀錄 pick：{ date, id, auto }，id 為選的那一站（'done' 為走完了），auto 為切換當下推算的位置。
// 提早到（切到後面）：停在選的那一站，直到時間追上；延誤（切回前面）：之後時間每過一站就跟著往後一站。
// 回傳 { index, manual }；不是今天、或那一站已經不在行程上時不採用
export function resolveNext(ids, auto, pick, date) {
  if (!pick || pick.date !== date) return { index: auto, manual: false }
  const picked = pick.id === 'done' ? ids.length : ids.indexOf(pick.id)
  if (picked < 0) return { index: auto, manual: false }
  const index = picked < pick.auto ? picked + Math.max(0, auto - pick.auto) : Math.max(picked, auto)
  return { index: Math.min(index, ids.length), manual: index !== auto }
}

// 記在這台裝置，關掉再打開仍然有效
const KEY = 'vj_next_stop'
export function readNextPick(goalId) {
  try {
    return JSON.parse(localStorage.getItem(KEY))?.[goalId] ?? null
  } catch {
    return null
  }
}
export function saveNextPick(goalId, pick) {
  try {
    const { [goalId]: _, ...rest } = JSON.parse(localStorage.getItem(KEY)) ?? {}
    localStorage.setItem(KEY, JSON.stringify(pick ? { ...rest, [goalId]: pick } : rest))
  } catch {
    // 無法寫入時，只在這次開啟期間有效
  }
}

// 今天依序的站 [{ id, place, from, leg, time, fixed?, note? }]，旅行頁的「下一站」與主頁的「旅行中」共用。
// 最後可以是今晚住宿或回程機場（fixed，不拿時間來推算）；airportPoints 見 useAirportPoints.js，legOf(從, 到) 為這段路的 estimateLeg，主頁不需要就不給
export function stopsOfToday(items, day, { airportPoints = {}, legOf = () => null } = {}) {
  const list = placesOfDay(items, day)
  if (!list.length) return []
  const out = flightOf(items, 'out')
  const back = flightOf(items, 'back')
  const dayCount = dayCountOf(items)
  const places = list.map((place) => resolvePlace(items, place))
  const airport = (flight, name, terminal, air) => ({ id: flight.id, name: airportLabel(name, terminal), at: airportQuery(name), air, ...airportPoints[airportQuery(name)] })
  const start = day === 1 && out?.to ? airport(out, out.to, out.toTerminal, 'out') : [startStayOf(items, day)].find((item) => item && !item.pending)
  const stops = places.map((place, index) => {
    const from = index ? places[index - 1] : start
    return { id: place.id, place, from, leg: legOf(from, place), time: place.time }
  })
  const last = places.at(-1)
  const tonight = stayOfDay(items, day).stay
  if (day === dayCount && back?.from) {
    // 最後一站已經是機場時不再加一次
    if (!isAirportStop(last)) {
      const place = airport(back, back.from, back.fromTerminal, 'back')
      const leg = legOf(last, place)
      const leave = departurePlan(back, leg?.minutes ?? DEPARTURE_BUFFER.transfer)?.leaveText
      stops.push({ id: place.id, place, from: last, leg, fixed: true, note: leave && `最晚 ${leave} 出發往機場` })
    }
  } else if (tonight && !tonight.pending && !endsAtStayOn(items, list, tonight))
    stops.push({ id: `${tonight.id}#end`, place: tonight, from: last, leg: legOf(last, tonight), fixed: true, note: '回今晚的住宿' })
  // 隔天凌晨起飛：今晚就要去機場
  if (day === dayCount - 1 && back?.from) {
    const place = airport(back, back.from, back.fromTerminal, 'back')
    const from = stops.at(-1).place
    const leg = legOf(from, place)
    const plan = departurePlan(back, leg?.minutes ?? DEPARTURE_BUFFER.transfer)
    if (plan?.previousDay && !isAirportStop(last)) stops.push({ id: place.id, place, from, leg, fixed: true, note: `今晚 ${plan.leave} 前出發往機場，${plan.depart} 起飛` })
  }
  return stops
}

// 現在該去的那一站：依時間推算，加上手動切換過的紀錄；stop 為 undefined 代表今天都走完了
export function nextStopOf(stops, now, pick, date) {
  const auto = nextIndexAt(
    stops.map(({ time, fixed }) => (fixed ? '' : time)),
    now,
  )
  const { index, manual } = resolveNext(
    stops.map(({ id }) => id),
    auto,
    pick,
    date,
  )
  return { auto, index, manual, stop: stops[index] }
}
