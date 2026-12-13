import { cityOptions, sameCity } from './cities.js'

// 行程規劃器：每個旅遊目標一份住宿／景點清單，依順序估算相鄰兩站的交通。上限需與 firestore.rules 一致。
export const MAX_STOPS = 50
export const MAX_STOP_NAME = 40
export const MAX_STOP_NOTE = 60

export const STOP_KINDS = {
  stay: { icon: '🏨', label: '住宿' },
  spot: { icon: '📍', label: '景點' },
}

// 交通方式：detour 是直線距離換算成實際路程的倍率，speed 為市區／長途的平均時速（km/h），wait 為等車或叫車的分鐘數
export const TRAVEL_MODES = {
  transit: {
    icon: '🚇',
    label: '大眾運輸／地鐵',
    detour: 1.3,
    speed: [22, 60],
    wait: 8,
    google: 'transit',
    amap: 'bus',
  },
  driving: {
    icon: '🚗',
    label: '打車／自駕',
    detour: 1.35,
    speed: [26, 60],
    wait: 4,
    google: 'driving',
    amap: 'car',
  },
  walking: {
    icon: '🚶',
    label: '步行',
    detour: 1.2,
    speed: [4.5, 4.5],
    wait: 0,
    google: 'walking',
    amap: 'walk',
  },
}
export const DEFAULT_MODE = 'transit'

export const MAP_ENGINES = {
  amap: { label: '高德地圖', short: '高德' },
  google: { label: 'Google 地圖', short: 'Google' },
}

// 中國的行程預設用高德地圖，其他國家（含港澳台）用 Google 地圖
export const autoEngine = (countryCode) => (countryCode === 'CN' ? 'amap' : 'google')

export const newStopId = () => `stop_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

const hasPoint = (stop) => Number.isFinite(stop?.lat) && Number.isFinite(stop?.lng)

// 兩點的球面直線距離（公里）
function haversine(a, b) {
  const rad = (deg) => (deg * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

export function formatMinutes(minutes) {
  if (minutes < 60) return `約 ${Math.max(1, minutes)} 分鐘`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `約 ${hours} 小時 ${rest} 分` : `約 ${hours} 小時`
}

export const formatKm = (km) => (km < 1 ? `約 ${Math.max(10, Math.round((km * 1000) / 10) * 10)} 公尺` : `約 ${km < 10 ? km.toFixed(1) : Math.round(km)} 公里`)

// 估算相鄰兩站的路程。還沒定位的站點回傳 null，畫面改顯示提示。
export function estimateLeg(from, to, modeKey) {
  if (!hasPoint(from) || !hasPoint(to)) return null
  const mode = TRAVEL_MODES[modeKey] ?? TRAVEL_MODES[DEFAULT_MODE]
  const km = haversine(from, to) * mode.detour
  // 前 15 公里以市區時速計算，超過的部分以長途時速計算
  const hours = Math.min(km, 15) / mode.speed[0] + Math.max(km - 15, 0) / mode.speed[1]
  const raw = Math.round(hours * 60 + (km > 0.3 ? mode.wait : 0))
  const minutes = raw > 30 ? Math.round(raw / 5) * 5 : raw
  return { km, minutes, tip: legTip(from, to, modeKey, km) }
}

function legTip(from, to, modeKey, km) {
  if (km < 0.15) return '就在附近，走幾步就到 👣'
  if (km > 50) return '跨城市的長途移動，建議改搭高鐵或飛機 🚄'
  if (modeKey === 'walking' && km > 3) return '走路有點遠，可以改搭地鐵或打車 🚕'
  if (modeKey !== 'walking' && km < 1) return `距離很近，散步過去大約 ${Math.max(1, Math.round((km / 4.5) * 60))} 分鐘 🌸`
  if (from.kind === 'stay' && to.kind === 'spot') return '從住宿出發，開始今天的冒險 ☀️'
  if (from.kind === 'spot' && to.kind === 'stay') return '逛完回住宿好好休息 🌙'
  if (from.kind === 'stay' && to.kind === 'stay') return '換住宿日，記得退房與寄放行李 🧳'
  return '下一站，繼續出發 💕'
}

// 地點的搜尋字串：名稱加上城市，讓地圖找得更準
const placeText = (stop) => [stop.name, stop.city].filter(Boolean).join(' ')

export function routeUrl(engine, from, to, modeKey) {
  const mode = TRAVEL_MODES[modeKey] ?? TRAVEL_MODES[DEFAULT_MODE]
  if (engine === 'amap') {
    if (hasPoint(from) && hasPoint(to)) {
      const point = (stop) => `${stop.lng},${stop.lat},${stop.name}`
      const params = new URLSearchParams({
        from: point(from),
        to: point(to),
        mode: mode.amap,
        coordinate: 'wgs84',
        callnative: '1',
        src: 'vj-travel-fund',
      })
      return `https://uri.amap.com/navigation?${params}`
    }
    // 還沒定位時，改用高德搜尋終點
    return placeUrl('amap', to)
  }
  const params = new URLSearchParams({
    api: '1',
    origin: placeText(from),
    destination: placeText(to),
    travelmode: mode.google,
  })
  return `https://www.google.com/maps/dir/?${params}`
}

export function placeUrl(engine, stop) {
  if (engine === 'amap') {
    if (hasPoint(stop)) {
      const params = new URLSearchParams({
        position: `${stop.lng},${stop.lat}`,
        name: stop.name,
        coordinate: 'wgs84',
        callnative: '1',
        src: 'vj-travel-fund',
      })
      return `https://uri.amap.com/marker?${params}`
    }
    const params = new URLSearchParams({
      keyword: stop.name,
      callnative: '1',
      src: 'vj-travel-fund',
    })
    if (stop.city) params.set('city', stop.city)
    return `https://uri.amap.com/search?${params}`
  }
  return `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: placeText(stop) })}`
}

// 名稱看起來是住宿就自動歸類為住宿，其餘為景點
const STAY_WORDS = /飯店|酒店|旅館|民宿|旅店|客棧|賓館|饭店|旅馆|客栈|宾馆|青旅|青年旅舍|\b(?:hotel|inn|resort|hostel|ryokan|guesthouse)\b/i
export const guessKind = (name) => (STAY_WORDS.test(name) ? 'stay' : 'spot')

// 名稱裡提到旅程中的某個城市時，歸到那個城市（例如「蘇州拙政園」）
export function guessCity(name, cities) {
  const bare = (city) => city.replace(/[市縣县省]$/, '')
  return cities.find((city) => name.includes(city) || (bare(city).length >= 2 && name.includes(bare(city))))
}

const SEPARATORS = new Set(['、', ',', '，', '/', '／', '；', ';'])
const OPEN = new Set(['(', '（'])
const CLOSE = new Set([')', '）'])

// 一行裡的多個地點：括號裡的分隔符號不拆
export function splitLine(line) {
  const parts = []
  let current = ''
  let depth = 0
  for (const char of line) {
    if (OPEN.has(char)) depth += 1
    if (CLOSE.has(char)) depth = Math.max(0, depth - 1)
    if (depth === 0 && SEPARATORS.has(char)) {
      parts.push(current)
      current = ''
    } else current += char
  }
  return [...parts, current]
}

export const LIST_MARK = /^\s*(?:\d+\s*[.)．、]|[-•*・●▪︎#>])\s*/

// 城市標題：「上海」「上海：」「【蘇州】」「## 杭州市」；也可以寫成「上海：外灘、豫園」。
// 先比對旅程的城市，再比對該國的常見城市（簡繁、市字尾都視為相同）。回傳 { city, rest } 或 null。
function cityHeading(line, known) {
  const match = line.replace(LIST_MARK, '').match(/^[【[「]?\s*([^：:【】[\]「」]+?)\s*[】\]」]?\s*(?:[：:]\s*(.*))?$/)
  if (!match) return null
  const city = known.find((name) => sameCity(match[1], name))
  return city ? { city, rest: match[2] ?? '' } : null
}

// 把一次輸入的多個地點拆開：可用、，/；或換行分隔，括號內容當成備註；去掉空白、清單符號與重複的地點。
// 單獨一行的城市名稱是段落標題，套用到後面的地點，直到下一個城市標題。
// 每個地點的城市：名稱提到旅程中的城市 > 段落標題 > 旅程的第一個城市。
export function parseStops(text, { cities = [], countryCode } = {}) {
  const known = [...cities, ...cityOptions(countryCode).filter((name) => !cities.some((city) => sameCity(name, city)))]
  const seen = new Set()
  const stops = []
  let section = ''
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim()
    const heading = line && cityHeading(line, known)
    if (heading) {
      section = heading.city
      line = heading.rest
    }
    for (const part of splitLine(line)) {
      const item = part.replace(LIST_MARK, '').trim()
      const match = item.match(/^(.*?)\s*[（(]([^()（）]*)[)）]\s*$/)
      const name = (match ? match[1] : item).trim().slice(0, MAX_STOP_NAME)
      const note = (match ? match[2] : '').trim().slice(0, MAX_STOP_NOTE)
      const key = name.toLowerCase()
      if (!name || seen.has(key)) continue
      seen.add(key)
      stops.push({ name, note, kind: guessKind(name), city: guessCity(name, cities) ?? (section || cities[0] || '') })
    }
  }
  return stops
}
