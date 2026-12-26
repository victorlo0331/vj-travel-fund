// 某趟旅程某一天的微縮導覽站點與路線地圖標記：行程頁、出發回憶與收藏櫃共用，看到的才會一致
import { airportLabel, airportQuery, countryOfAirport, flightOf, splitDateTime } from './flights.js'
import { hotelStyleOf } from './hotelStyles.js'
import { dayCountOf, hasPoint, isSameStay, luggageHome, placesOfDay, resolvePlace, startStayOf, stayOfDay, styleStayOf } from './itinerary.js'
import { stationsOf } from './miniature.js'
import { stationStyleOf } from './stationStyles.js'

// 當天最後一張卡片已經是今晚的飯店（到飯店辦理入住／寄放行李，或名稱就是這家飯店）：不再重複畫一次回飯店
export function endsAtStayOn(items, places, stay) {
  const last = places.at(-1)
  return Boolean(stay && last && (isSameStay(luggageHome(items, last), stay) || last.name?.trim() === stay.name?.trim()))
}

// 起點為 Day 1 的抵達機場，否則是前一晚的住宿；終點為當晚住宿（回程搭飛機的最後一天沒有）
export function stationsOfTripDay(items, day, goal) {
  const out = flightOf(items, 'out')
  const places = placesOfDay(items, day)
  const { stay } = stayOfDay(items, day)
  const country = goal.countryCode || countryOfAirport(out?.to) || ''
  const origin =
    day === 1 && out?.to
      ? { id: out.id, name: airportLabel(out.to, out.toTerminal), air: 'out', time: splitDateTime(out.arrive).time }
      : startStayOf(items, day)
  const flyingHome = day === dayCountOf(items) && flightOf(items, 'back')
  const end = !flyingHome && !endsAtStayOn(items, places, stay) ? stay : null
  return stationsOf(origin, places, (item) => hotelStyleOf(styleStayOf(items, item), country), end, (item) => styleStayOf(items, item)?.id, (item) => stationStyleOf(items, item))
}

// Day 1 抵達的機場與最後一天出發的機場，沒有航班時為 null；airportPoints 見 useAirportPoints.js
export function airportsOfTripDay(items, day, airportPoints) {
  const out = flightOf(items, 'out')
  const back = flightOf(items, 'back')
  const outQuery = airportQuery(out?.to)
  const backQuery = airportQuery(back?.from)
  return {
    airportOut:
      day === 1 && outQuery
        ? { id: out.id, name: airportLabel(out.to, out.toTerminal), at: outQuery, air: 'out', time: splitDateTime(out.arrive).time, ...airportPoints[outQuery] }
        : null,
    airportBack:
      day > 0 && day === dayCountOf(items) && backQuery ? { id: back.id, name: airportLabel(back.from, back.fromTerminal), at: backQuery, air: 'back', ...airportPoints[backQuery] } : null,
  }
}

// 路線地圖：去程機場（Day 1）或前一晚住宿 → 各站 → 當晚住宿或回程機場（最後一天）
// 住宿標記的 stay：'start' 早上出發（前一晚住宿）、'end' 晚上回去（當晚住宿）、'both' 同一家
export function mapStopsOfTripDay(items, day, { airportOut, airportBack }) {
  const point = (stop) => ({ id: stop.id, name: stop.name, at: stop.at, address: stop.address, lat: stop.lat, lng: stop.lng })
  const list = placesOfDay(items, day)
    .map((place) => resolvePlace(items, place))
    .map((place, index) => ({ ...point(place), label: String(index + 1), time: place.time, duration: place.duration }))
    .filter(hasPoint)
  const startStay = startStayOf(items, day)
  const { stay } = stayOfDay(items, day)
  const morning = !airportOut && startStay && !startStay.pending && hasPoint(startStay) ? startStay : null
  const night = stay && hasPoint(stay) ? stay : null
  const stays = isSameStay(morning, night)
    ? [{ ...point(night), label: '🏨', stay: 'both' }]
    : [...(morning ? [{ ...point(morning), label: '🏨', stay: 'start' }] : []), ...(night ? [{ ...point(night), label: '🏨', stay: 'end' }] : [])]
  return [
    ...(hasPoint(airportOut) ? [{ ...point(airportOut), label: '✈️', air: 'out' }] : []),
    ...stays,
    ...list,
    ...(hasPoint(airportBack) ? [{ ...point(airportBack), label: '✈️', air: 'back' }] : []),
  ]
}
