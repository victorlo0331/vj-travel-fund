import { useEffect, useRef, useState } from 'react'
import { airportQuery, countryOfAirport, flightOf } from './flights.js'
import { geocode } from './geocode.js'

// 去程抵達與回程出發的機場位置 { [airportQuery]: { lat, lng } }：用名稱定位，結果快取在這台裝置。
// 行程頁與出發回憶共用
export function useAirportPoints(items) {
  const [points, setPoints] = useState({})
  const asked = useRef(new Set())
  const out = flightOf(items, 'out')?.to
  const back = flightOf(items, 'back')?.from
  useEffect(() => {
    for (const name of [out, back]) {
      const query = airportQuery(name)
      if (!query || asked.current.has(query)) continue
      asked.current.add(query)
      geocode({ name: query, countryCode: countryOfAirport(name) || undefined })
        .then((point) => setPoints((current) => ({ ...current, [query]: point })))
        .catch((cause) => console.error('[機場定位]', cause))
    }
  }, [out, back])
  return points
}
