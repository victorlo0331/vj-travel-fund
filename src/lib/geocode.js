import { addressQueries, landmarkOf, parseCoords, toSimplified } from './address.js'
import { stripTerminal } from './itinerary.js'

// 地點定位：用 OpenStreetMap 的 Nominatim（中文地址另以 Photon 備援）把地址或地點名稱換成經緯度（WGS84）。
// 服務要求每秒最多一次請求，所以排隊依序查詢；結果記在 localStorage，同一個地點不重複查。
// v3：沒有路名的鄉鎮村地址改為逐層查詢（村 → 鎮），舊版「找不到」的紀錄不再沿用
const CACHE_KEY = 'vj_geocode_cache_v3'
const PHOTON = 'https://photon.komoot.io/api/'
const ENDPOINT = 'https://nominatim.openstreetmap.org/search'

try {
  localStorage.removeItem('vj_geocode_cache')
  localStorage.removeItem('vj_geocode_cache_v2')
} catch {
  // 無法存取 localStorage 時略過
}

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
let lastNominatim = 0

const toPoint = (lat, lng) => ({ lat: Number(Number(lat).toFixed(6)), lng: Number(Number(lng).toFixed(6)) })

// Nominatim：每秒最多一次（距離上一次請求不到 1.1 秒就先等）
async function nominatim(text, countryCode) {
  const gap = lastNominatim + 1100 - Date.now()
  if (gap > 0) await wait(gap)
  lastNominatim = Date.now()
  const params = new URLSearchParams({ format: 'jsonv2', limit: '1', 'accept-language': 'zh-TW,zh,en', q: text })
  if (countryCode) params.set('countrycodes', countryCode.toLowerCase())
  const response = await fetch(`${ENDPOINT}?${params}`, { headers: { Accept: 'application/json' } })
  if (!response.ok) throw new Error(`定位服務回應 ${response.status}`)
  const [hit] = await response.json()
  return hit ? toPoint(hit.lat, hit.lon) : null
}

// Photon（同樣是 OpenStreetMap 資料，另一套搜尋引擎）：只當備援，失敗不影響結果。
// Photon 是模糊比對，會回傳不相干的地點，所以名稱或街道必須含有 expect（路名或地名的核心字）才採用。
async function photon(text, countryCode, expect) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 6000)
  try {
    const params = new URLSearchParams({ q: text, limit: '3' })
    const response = await fetch(`${PHOTON}?${params}`, { signal: controller.signal })
    if (!response.ok) return null
    const { features = [] } = await response.json()
    const matches = (feature) => !expect || toSimplified(`${feature.properties?.name ?? ''} ${feature.properties?.street ?? ''}`).includes(toSimplified(expect))
    const hit = features.find((feature) => (!countryCode || feature.properties?.countrycode?.toUpperCase() === countryCode.toUpperCase()) && matches(feature))
    const [lng, lat] = hit?.geometry?.coordinates ?? []
    return Number.isFinite(lat) && Number.isFinite(lng) ? toPoint(lat, lng) : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

// 名稱的核心字（去掉括號、城市與逗號後面的部分，取前 4 個字）：「上海雲和夜泊飯店(上海環球港店), 上海」→「雲和夜泊」
function coreOf(text, city) {
  let core = toSimplified(String(text).split(/[,，]/)[0])
    .replace(/[（(][^（）()]*[)）]/g, '')
    .replace(/\s/g, '')
  const town = city && toSimplified(city).replace(/市$/, '')
  if (town && core.startsWith(town)) core = core.slice(town.length).replace(/^市/, '')
  return core.length >= 2 ? core.slice(0, 4) : ''
}

// 依序要查的字串 [{ text, expect }]：詳細地址（完整清洗 → 城市＋路名＋門牌）→ 名稱（帶城市、去掉航廈）
// → 名稱括號內的地標（例如「上海環球港」，通常比只查路名準）→ 城市＋路名。
// 中國大陸一律先試簡體字（公開定位服務幾乎只認簡體），expect 用來檢查 Photon 的結果。
export function queriesOf(place) {
  const china = place.countryCode === 'CN'
  const han = /[\u3400-\u9fff]/.test(`${place.address ?? ''}${place.name ?? ''}`)
  const variants = (text) => (china ? [toSimplified(text), text] : [text])
  const { exact, loose, road, villages, towns } = addressQueries(place.address, { city: place.city, simplify: china })
  const bare = stripTerminal(place.name)
  // 名稱開頭的城市也去掉再查一次：「上海Nous麓眠设计师民宿」→「Nous麓眠设计师民宿, 上海」
  const town = place.city && String(place.city).replace(/[市縣县]$/, '')
  const unprefixed = (name) => {
    for (const prefix of town ? [town, toSimplified(town)] : []) if (name?.startsWith(prefix) && name.length > prefix.length + 1) return name.slice(prefix.length).replace(/^市/, '')
    return ''
  }
  const bases = [place.name, ...(bare && bare !== place.name ? [bare] : [])]
  const names = [...new Set([...bases, ...bases.map(unprefixed).filter(Boolean)])].flatMap((name) =>
    [place.city ? `${name}, ${place.city}` : null, name].filter(Boolean).flatMap(variants),
  )
  const landmark = landmarkOf(place.name)
  const list = [
    ...exact.map((text) => ({ text, expect: road || villages[0]?.expect || towns[0]?.expect || '' })),
    ...villages,
    ...(place.address && !china ? [{ text: place.address, expect: road }] : []),
    ...names.map((text) => ({ text, expect: coreOf(text, place.city) })),
    ...(landmark ? variants(landmark).map((text) => ({ text, expect: coreOf(text, place.city) })) : []),
    ...loose.map((text) => ({ text, expect: road })),
    // 最後才退到鄉鎮中心：只是約略位置，結果標示 approx
    ...towns.map((query) => ({ ...query, approx: true })),
  ]
  const seen = new Set()
  return { queries: list.filter(({ text }) => text && !seen.has(text) && seen.add(text)), photon: china || han }
}

// 回傳 { lat, lng }，找不到時回傳 null；網路錯誤會丟出例外（不快取，下次再試）。
// 地址欄直接貼上經緯度或地圖分享網址時，不查詢、直接用那個座標。
export function geocode(place) {
  const pasted = parseCoords(place.address)
  if (pasted) return Promise.resolve(pasted)
  const key = keyOf(place)
  const cached = readCache()[key]
  if (cached !== undefined) return Promise.resolve(cached)
  const job = queue.then(async () => {
    const { queries, photon: usePhoton } = queriesOf(place)
    let failure = null
    for (const { text, expect, approx } of queries) {
      // Nominatim 出錯（例如暫時限流）時仍改問 Photon
      const point =
        (await nominatim(text, place.countryCode).catch((cause) => {
          failure = cause
          return null
        })) ?? (usePhoton ? await photon(text, place.countryCode, expect) : null)
      if (point) {
        const found = approx ? { ...point, approx: true } : point
        writeCache(key, found)
        return found
      }
    }
    if (failure) throw failure
    writeCache(key, null)
    return null
  })
  // 失敗也不影響後面排隊的查詢
  queue = job.catch(() => {})
  return job
}

// 「重新定位」時忘掉找不到的紀錄
export const forgetGeocode = (place) => writeCache(keyOf(place), undefined)
