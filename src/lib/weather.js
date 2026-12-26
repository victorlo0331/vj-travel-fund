// 行程天氣：Open-Meteo 的每日與每小時預報（免金鑰，非商業使用免費；資料為 CC BY 4.0，畫面上要標示來源）。
// 只送出四捨五入到小數兩位（約 1 公里）的座標，不帶地點名稱或任何個人資訊。沒有預報的日期一律不推測。
import { categoryOf } from './modelRegistry.js'
import { cityPoint, sameCity } from './cities.js'
import { hasPoint } from './itinerary.js'
import { timeToMinutes } from './flights.js'

const API_URL = 'https://api.open-meteo.com/v1/forecast'
export const WEATHER_SOURCE = 'https://open-meteo.com/'
const TIMEOUT_MS = 10_000
// 預報涵蓋今天起 16 天
export const FORECAST_DAYS = 16
const FRESH_MS = 3 * 3600_000
const CACHE_KEY = 'vj_weather_cache'
const MAX_PLACES = 10
// 降雨機率達到這個百分比就提醒
export const RAIN_ALERT = 60

// WMO 天氣代碼 → [圖示, 說明]
const CODES = {
  0: ['☀️', '晴朗'],
  1: ['🌤️', '大致晴朗'],
  2: ['⛅', '多雲時晴'],
  3: ['☁️', '陰天'],
  45: ['🌫️', '有霧'],
  48: ['🌫️', '霧凇'],
  51: ['🌦️', '毛毛雨'],
  53: ['🌦️', '毛毛雨'],
  55: ['🌧️', '綿密細雨'],
  56: ['🌧️', '凍雨'],
  57: ['🌧️', '凍雨'],
  61: ['🌦️', '小雨'],
  63: ['🌧️', '下雨'],
  65: ['🌧️', '大雨'],
  66: ['🌧️', '凍雨'],
  67: ['🌧️', '凍雨'],
  71: ['🌨️', '小雪'],
  73: ['🌨️', '下雪'],
  75: ['❄️', '大雪'],
  77: ['🌨️', '雪粒'],
  80: ['🌦️', '短暫陣雨'],
  81: ['🌧️', '陣雨'],
  82: ['🌧️', '強陣雨'],
  85: ['🌨️', '陣雪'],
  86: ['❄️', '強陣雪'],
  95: ['⛈️', '雷雨'],
  96: ['⛈️', '雷雨夾冰雹'],
  97: ['⛈️', '強雷雨'],
  99: ['⛈️', '雷雨夾冰雹'],
}
export const weatherOf = (code) => {
  const [icon, text] = CODES[code] ?? ['🌡️', '']
  return { icon, text }
}
const isSnow = (code) => [71, 73, 75, 77, 85, 86].includes(code)

const dayNumber = (date) => Date.parse(`${date}T00:00:00Z`) / 86400_000
export const daysBetween = (from, to) => Math.round(dayNumber(to) - dayNumber(from))
// 這一天最早從哪天開始查得到預報
export const forecastFrom = (date) => new Date((dayNumber(date) - FORECAST_DAYS + 1) * 86400_000).toISOString().slice(0, 10)

// ---- 查詢與快取 ----

const round2 = (value) => Math.round(value * 100) / 100
const keyOf = (point) => `${round2(point.lat)},${round2(point.lng)}`

// 同時留在記憶體，localStorage 不能用時也不必重複查詢
let cache = null
function readCache() {
  if (cache) return cache
  try {
    cache = JSON.parse(localStorage.getItem(CACHE_KEY)) ?? {}
  } catch {
    cache = {}
  }
  return cache
}
function writeCache(key, entry) {
  const entries = Object.entries({ ...readCache(), [key]: entry })
    .sort(([, a], [, b]) => b.savedAt - a.savedAt)
    .slice(0, MAX_PLACES)
  cache = Object.fromEntries(entries)
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch {
    // 空間不足或無痕模式時，只在這次開啟期間有效
  }
}

export const cachedForecast = (point) => readCache()[keyOf(point)] ?? null
export const isFresh = (entry) => Boolean(entry) && Date.now() - entry.savedAt < FRESH_MS

const pending = new Map()

async function request(key) {
  const [latitude, longitude] = key.split(',')
  const query = new URLSearchParams({
    latitude,
    longitude,
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    hourly: 'temperature_2m,precipitation_probability,weather_code',
    timezone: 'auto',
    forecast_days: FORECAST_DAYS,
  })
  const response = await fetch(`${API_URL}?${query}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!response.ok) throw new Error(`天氣服務 ${response.status}`)
  const { daily, hourly } = await response.json()
  if (!Array.isArray(daily?.time) || !Array.isArray(hourly?.time)) throw new Error('天氣資料不完整')
  const entry = {
    savedAt: Date.now(),
    days: daily.time,
    code: daily.weather_code,
    max: daily.temperature_2m_max,
    min: daily.temperature_2m_min,
    rain: daily.precipitation_probability_max,
    hourStart: hourly.time[0],
    hourCode: hourly.weather_code,
    hourTemp: hourly.temperature_2m,
    hourRain: hourly.precipitation_probability,
  }
  writeCache(key, entry)
  return entry
}

// 同一個地點 3 小時內不重複查詢；同時呼叫只送出一次請求
export async function loadForecast(point, { force = false } = {}) {
  const saved = cachedForecast(point)
  if (!force && isFresh(saved)) return saved
  const key = keyOf(point)
  if (!pending.has(key)) pending.set(key, request(key).finally(() => pending.delete(key)))
  return pending.get(key)
}

const num = (value) => (Number.isFinite(value) ? value : null)

// 取出某一天：{ code, max, min, rain, hours: [{ hour, code, temp, rain }] }；預報裡沒有這天（或還沒有氣溫）時為 null
export function dayForecast(entry, date) {
  const index = entry?.days.indexOf(date) ?? -1
  if (index < 0 || num(entry.max?.[index]) === null || num(entry.min?.[index]) === null) return null
  const start = index * 24
  const hours = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    code: num(entry.hourCode?.[start + hour]),
    temp: num(entry.hourTemp?.[start + hour]),
    // 降雨機率是「前一小時」的數值，14:00～15:00 要看 15:00 那一筆
    rain: num(entry.hourRain?.[start + hour + 1]),
  })).filter(({ temp }) => temp !== null)
  return { code: entry.code?.[index], max: entry.max[index], min: entry.min[index], rain: num(entry.rain?.[index]), hours }
}

// ---- 行程 ----

const VISIT = ['spot', 'fun', 'food', 'shop']

// 查哪裡的天氣：當天城市裡已定位的景點 → 同城市的住宿 → 城市中心（內建座標）→ 其他已定位的卡片 → 住宿
// 換城市那天，前一晚的住宿在別的城市，不可拿來當這天的天氣
export function weatherPoint({ places, stays, city, countryCode }) {
  const located = places.filter(hasPoint)
  const visits = located.filter(({ kind }) => VISIT.includes(kind))
  const inCity = (item) => city && item.city && sameCity(item.city, city)
  const stop = visits.find(inCity) ?? stays.filter(hasPoint).find(inCity)
  const center = stop ? null : cityPoint(countryCode, city)
  if (center) return { lat: center[1], lng: center[0] }
  const found = stop ?? visits[0] ?? stays.find(hasPoint) ?? located[0]
  return found ? { lat: found.lat, lng: found.lng } : null
}

// 名稱看得出在室內的地方不提醒
const INDOOR = /館|馆|商場|商场|百貨|百货|購物中心|购物中心|劇院|剧院|劇場|剧场|電影|电影|影城|室內|室内|地下街|密室|KTV|桌遊|桌游|museum|gallery|mall|indoor|aquarium|theat(?:er|re)|cinema/i
const OUTDOOR = /環球影城|环球影城|universal studios|植物園|植物园/i
const OUTDOOR_CATEGORIES = ['cat_beach', 'cat_garden', 'cat_trail', 'cat_market']

export function isOutdoor(place) {
  const name = place.name ?? ''
  const category = categoryOf(place)
  if (OUTDOOR_CATEGORIES.includes(category)) return true
  if (place.kind !== 'spot' && place.kind !== 'fun') return false
  if (OUTDOOR.test(name)) return true
  return !['cat_museum', 'cat_cafe', 'cat_bar', 'cat_food', 'cat_hotel'].includes(category) && !INDOOR.test(name)
}

const peak = (hours) => hours.reduce((best, item) => ((item.rain ?? -1) > (best?.rain ?? -1) ? item : best), null)

// 會遇到雨的戶外行程：[{ id, name, time, rain, snow }]。有時間的看停留期間，沒有時間的看白天（8～20 點）
export function rainAlerts(places, forecast) {
  if (!forecast) return []
  return places.filter(isOutdoor).flatMap((place) => {
    const start = place.time ? timeToMinutes(place.time) : null
    const from = start === null ? 8 : Math.floor(start / 60)
    const to = start === null ? 20 : Math.ceil((start + (place.duration || 60)) / 60)
    const worst = peak(forecast.hours.filter(({ hour }) => hour >= from && hour < to))
    if (!worst || (worst.rain ?? 0) < RAIN_ALERT) return []
    return [{ id: place.id, name: place.name, time: place.time ?? '', rain: worst.rain, snow: isSnow(worst.code) }]
  })
}
