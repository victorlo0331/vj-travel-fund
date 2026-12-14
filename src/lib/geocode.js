import { stripTerminal } from './itinerary.js'

// 地點定位：用 OpenStreetMap 的 Nominatim 把地點名稱換成經緯度（WGS84）。
// 服務要求每秒最多一次請求，所以排隊依序查詢；結果記在 localStorage，同一個地點不重複查。
const CACHE_KEY = 'vj_geocode_cache'
const ENDPOINT = 'https://nominatim.openstreetmap.org/search'

function readCache() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY)) ?? {}
  } catch {
    return {}
  }
}

function writeCache(key, value) {
  const cache = readCache()
  if (value === undefined) delete cache[key]
  else cache[key] = value
  // 只留最近 300 筆
  const entries = Object.entries(cache).slice(-300)
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)))
  } catch {
    // 空間不足時不快取
  }
}

const keyOf = ({ name, city, countryCode, address }) => [countryCode ?? '', city ?? '', name, address ?? ''].join('|')

let queue = Promise.resolve()
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function search(text, countryCode) {
  const params = new URLSearchParams({ format: 'jsonv2', limit: '1', 'accept-language': 'zh-TW,zh,en', q: text })
  if (countryCode) params.set('countrycodes', countryCode.toLowerCase())
  const response = await fetch(`${ENDPOINT}?${params}`, { headers: { Accept: 'application/json' } })
  if (!response.ok) throw new Error(`定位服務回應 ${response.status}`)
  const [hit] = await response.json()
  return hit ? { lat: Number(Number(hit.lat).toFixed(6)), lng: Number(Number(hit.lon).toFixed(6)) } : null
}

// 回傳 { lat, lng }，找不到時回傳 null；網路錯誤會丟出例外（不快取，下次再試）。
export function geocode(place) {
  const key = keyOf(place)
  const cached = readCache()[key]
  if (cached !== undefined) return Promise.resolve(cached)
  const job = queue.then(async () => {
    // 先帶城市查，找不到再只用名稱在該國家內查；機場名稱帶航廈（T1／T2／航站樓）查不到時，去掉航廈再查
    const bare = stripTerminal(place.name)
    const names = [place.name, ...(bare && bare !== place.name ? [bare] : [])]
    // 有詳細地址時優先用地址查，查不到再用名稱
    const texts = [...new Set([place.address, ...names.flatMap((name) => [place.city ? `${name}, ${place.city}` : null, name])].filter(Boolean))]
    for (const [index, text] of texts.entries()) {
      if (index > 0) await wait(1100)
      const point = await search(text, place.countryCode)
      if (point) {
        writeCache(key, point)
        return point
      }
    }
    writeCache(key, null)
    return null
  })
  // 下一個查詢至少間隔 1.1 秒，失敗也不影響後面排隊的查詢
  queue = job.catch(() => {}).then(() => wait(1100))
  return job
}

// 「重新定位」時忘掉找不到的紀錄
export const forgetGeocode = (place) => writeCache(keyOf(place), undefined)
