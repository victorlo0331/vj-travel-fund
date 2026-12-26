import { useEffect, useMemo, useState } from 'react'
import { useOffline } from '../lib/offline.js'
import {
  RAIN_ALERT,
  WEATHER_SOURCE,
  cachedForecast,
  dayForecast,
  daysBetween,
  FORECAST_DAYS,
  forecastFrom,
  isFresh,
  loadForecast,
  rainAlerts,
  weatherOf,
  weatherPoint,
} from '../lib/weather.js'

const shortDate = (date) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`
const degree = (value) => `${Math.round(value)}°`
const HOURS_FROM = 6 // 每小時預報從早上 6 點列到晚上 11 點

function Note({ children }) {
  return <p className="px-1 text-xs text-ink-soft">{children}</p>
}

function Source() {
  return (
    <a href={WEATHER_SOURCE} target="_blank" rel="noreferrer" className="shrink-0 px-1 py-2 text-[11px] text-ink-soft underline decoration-dotted underline-offset-2 hover:text-rose-deep">
      Open-Meteo
    </a>
  )
}

// 當天標題下方的天氣：平常一行（圖示、高低溫、降雨機率），點開看每小時；戶外行程可能遇到雨時多一行提醒
// date 為當天日期（沒有時為空字串），now 為這台裝置的時間 { date, minutes }
export default function DayWeather({ date, now, city, places, stays, countryCode }) {
  const { offline } = useOffline()
  const [open, setOpen] = useState(false)
  const [state, setState] = useState({ key: '', entry: null, failed: false })
  const [attempt, setAttempt] = useState(0)
  const spot = useMemo(() => weatherPoint({ places, stays, city, countryCode }), [places, stays, city, countryCode])
  const key = spot ? `${spot.lat},${spot.lng}` : ''
  const ahead = date ? daysBetween(now.date, date) : null
  const wanted = Boolean(spot) && ahead !== null && ahead >= 0 && ahead < FORECAST_DAYS
  // 開著不關時每小時看一次，超過 3 小時才真的重新查詢
  const tick = `${now.date}-${Math.floor(now.minutes / 60)}`

  useEffect(() => {
    if (!wanted) return
    let cancelled = false
    const saved = cachedForecast(spot)
    setState({ key, entry: saved, failed: false })
    if (offline || isFresh(saved)) return
    loadForecast(spot)
      .then((entry) => !cancelled && setState({ key, entry, failed: false }))
      .catch((cause) => {
        console.error('[天氣]', cause)
        if (!cancelled) setState({ key, entry: saved, failed: true })
      })
    return () => {
      cancelled = true
    }
    // key 已涵蓋 spot 的座標
  }, [key, wanted, offline, tick, attempt])

  const entry = state.key === key ? state.entry : null
  const forecast = useMemo(() => dayForecast(entry, date), [entry, date])
  const alerts = useMemo(() => rainAlerts(places, forecast), [places, forecast])

  if (!date) return <Note>🌤️ 設定出發日期或航班後，這裡會顯示天氣</Note>
  if (ahead < 0) return null
  if (ahead >= FORECAST_DAYS) return <Note>🌤️ 天氣出發前再看，{shortDate(forecastFrom(date))} 起有預報</Note>
  if (!spot) return <Note>🌤️ 加入地點或選擇城市後，這裡會顯示天氣</Note>
  if (!forecast) {
    if (offline) return <Note>🌤️ 目前離線，連上網路後顯示天氣</Note>
    if (state.failed)
      return (
        <button type="button" className="min-h-8 px-1 text-xs text-ink-soft underline decoration-dotted underline-offset-4" onClick={() => setAttempt((count) => count + 1)}>
          🌤️ 天氣暫時讀不到，點此重試
        </button>
      )
    return <Note>{entry && isFresh(entry) ? '🌤️ 這天還沒有預報，出發前再看' : '🌤️ 讀取天氣中…'}</Note>
  }

  const { icon, text } = weatherOf(forecast.code)
  const hours = forecast.hours.filter(({ hour }) => hour >= HOURS_FROM)
  const nowHour = ahead === 0 ? Math.floor(now.minutes / 60) : -1
  const savedAt = new Date(entry.savedAt)
  const snow = alerts.some((alert) => alert.snow)
  const listed = alerts.slice(0, 2)
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-expanded={open}
          className="flex min-h-10 min-w-0 items-center gap-1.5 rounded-full border border-ride-line bg-ride-soft px-3 text-sm text-ink tabular-nums"
          onClick={() => setOpen((value) => !value)}
        >
          <span className="text-lg leading-none" aria-hidden="true">
            {icon}
          </span>
          <span className="truncate">{text}</span>
          <span className="shrink-0 font-bold">
            {degree(forecast.min)}～{degree(forecast.max)}
          </span>
          {forecast.rain !== null && <span className="shrink-0 font-medium text-ride">☔ {forecast.rain}%</span>}
          <span className="shrink-0 text-xs text-ride" aria-hidden="true">
            {open ? '▴' : '▾'}
          </span>
          <span className="sr-only">，{open ? '收合' : '查看'}每小時天氣</span>
        </button>
        <span className="ml-auto" />
        <Source />
      </div>

      {alerts.length > 0 && (
        <button
          type="button"
          className="block w-full rounded-2xl border border-ride-line bg-white/80 px-3 py-2 text-left text-sm leading-relaxed text-ink"
          onClick={() => document.getElementById(`stop-${alerts[0].id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
        >
          <span className="font-bold text-ride">{snow ? '🌨️ 可能下雪或下雨' : '☔ 可能下雨'}：</span>
          {listed.map(({ time, name, rain }) => `${time ? `${time} ` : ''}${name}（${rain}%）`).join('、')}
          {alerts.length > listed.length && ` 等 ${alerts.length} 個戶外行程`}
          。記得帶傘，或先想好室內備案
        </button>
      )}

      {open && (
        <div className="animate-tab-in space-y-2 rounded-2xl border border-white/80 bg-white/70 p-2.5 shadow-card">
          <ul className="grid grid-cols-6 gap-1 sm:grid-cols-9" aria-label="每小時天氣">
            {hours.map(({ hour, code, temp, rain }) => {
              const weather = weatherOf(code)
              const wet = (rain ?? 0) >= RAIN_ALERT
              return (
                <li
                  key={hour}
                  className={`flex flex-col items-center rounded-xl py-1.5 text-xs tabular-nums ${wet ? 'bg-ride-soft' : ''} ${hour === nowHour ? 'ring-1 ring-rose-deep' : ''}`}
                >
                  <span className="text-[11px] text-ink-soft">{hour} 點</span>
                  <span className="text-lg leading-snug" role="img" aria-label={weather.text}>
                    {weather.icon}
                  </span>
                  <span className="font-bold text-ink">{degree(temp)}</span>
                  <span className={wet ? 'font-bold text-ride' : 'text-ink-soft'}>{rain === null ? '—' : `${rain}%`}</span>
                </li>
              )
            })}
          </ul>
          <p className="px-1 text-[11px] leading-relaxed text-ink-soft">
            {city && `${city}，`}當地時間，百分比為降雨機率。
            {ahead > 6 && '離現在還有一段時間，預報可能會變。'}
            {savedAt.getMonth() + 1}/{savedAt.getDate()} {String(savedAt.getHours()).padStart(2, '0')}:{String(savedAt.getMinutes()).padStart(2, '0')} 更新
          </p>
        </div>
      )}
    </div>
  )
}
