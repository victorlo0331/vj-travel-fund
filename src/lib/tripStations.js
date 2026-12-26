// 某趟旅程某一天的微縮導覽站點：行程頁與收藏櫃共用，兩邊看到的模型才會一致
import { airportLabel, countryOfAirport, flightOf, splitDateTime } from './flights.js'
import { hotelStyleOf } from './hotelStyles.js'
import { dayCountOf, isSameStay, luggageHome, placesOfDay, startStayOf, stayOfDay, styleStayOf } from './itinerary.js'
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
