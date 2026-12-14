// 當日路線地圖的道路折線：用 OSRM 公開路徑服務（免金鑰）取得真實道路，結果快取在 localStorage。
// 一天只送一次請求（依序經過所有點）；距離太遠（跨城市）或服務暫時無法使用時，改畫帶弧度的貝茲曲線。
import { haversine } from './itinerary.js'

const ENDPOINT = 'https://router.project-osrm.org/route/v1/driving/'
const CACHE_KEY = 'vj_route_cache'
const MAX_CACHE = 60
// 超過這個距離（公里）的一段不查道路，直接畫弧線
const FAR_KM = 50
const TIMEOUT_MS = 6000

const keyOf = (points) => points.map((point) => `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`).join(';')

function readCache() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY)) ?? {}
  } catch {
    return {}
  }
}

function writeCache(key, value) {
  const entries = Object.entries({ ...readCache(), [key]: value }).slice(-MAX_CACHE)
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)))
  } catch {
    // 空間不足時不快取
  }
}

// 兩點之間的弧線（二次貝茲曲線，控制點往右側偏移距離的 18%），回傳 [[lat, lng], ...]
export function curve(from, to, steps = 24) {
  const midLat = (from.lat + to.lat) / 2
  const midLng = (from.lng + to.lng) / 2
  const control = {
    lat: midLat - (to.lng - from.lng) * 0.18,
    lng: midLng + (to.lat - from.lat) * 0.18,
  }
  return Array.from({ length: steps + 1 }, (_, index) => {
    const t = index / steps
    const a = (1 - t) ** 2
    const b = 2 * (1 - t) * t
    const c = t ** 2
    return [a * from.lat + b * control.lat + c * to.lat, a * from.lng + b * control.lng + c * to.lng]
  })
}

// 依路線上離每個經過點最近的位置，把整條折線切成一段一段
function splitByWaypoints(line, waypoints) {
  const cuts = []
  let start = 0
  for (const [lng, lat] of waypoints) {
    let best = start
    let bestDistance = Infinity
    for (let index = start; index < line.length; index += 1) {
      const distance = (line[index][0] - lng) ** 2 + (line[index][1] - lat) ** 2
      if (distance < bestDistance) {
        bestDistance = distance
        best = index
      }
    }
    cuts.push(best)
    start = best
  }
  return cuts.slice(1).map((end, index) => line.slice(cuts[index], end + 1).map(([lng, lat]) => [lat, lng]))
}

// 同一組點正在查詢時共用同一個請求（地圖與時間軸會同時要同一天的路線）
const inflight = new Map()
function fetchRun(points) {
  const key = keyOf(points)
  const cached = readCache()[key]
  if (cached) return Promise.resolve(cached)
  if (!inflight.has(key))
    inflight.set(
      key,
      requestRun(points, key).finally(() => inflight.delete(key)),
    )
  return inflight.get(key)
}

async function requestRun(points, key) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const coordinates = points.map((point) => `${point.lng},${point.lat}`).join(';')
    const response = await fetch(`${ENDPOINT}${coordinates}?overview=full&geometries=geojson`, { signal: controller.signal })
    if (!response.ok) throw new Error(`路徑服務回應 ${response.status}`)
    const data = await response.json()
    const line = data?.routes?.[0]?.geometry?.coordinates
    if (data?.code !== 'Ok' || !line?.length) throw new Error(data?.code ?? '沒有路線')
    const legs = splitByWaypoints(
      line,
      data.waypoints.map((waypoint) => waypoint.location),
    ).map((leg, index) =>
      // 兩點幾乎重疊時切出來只剩一個點，改用兩端點
      leg.length < 2
        ? [
            [points[index].lat, points[index].lng],
            [points[index + 1].lat, points[index + 1].lng],
          ]
        : leg,
    )
    if (legs.length !== points.length - 1) throw new Error('路線切段失敗')
    writeCache(key, legs)
    return legs
  } finally {
    clearTimeout(timer)
  }
}

// points：依序經過的點 [{ lat, lng }]。回傳每一段的 { path: [[lat, lng]], road }，road 為 false 時是弧線。
export async function routeLegs(points) {
  const legs = points.slice(1).map((to, index) => ({ path: curve(points[index], to), road: false }))
  // 連續、彼此不遠的點分成一組，每組一次請求
  const runs = []
  let run = [0]
  for (let index = 1; index < points.length; index += 1) {
    if (haversine(points[index - 1], points[index]) > FAR_KM) {
      runs.push(run)
      run = [index]
    } else run.push(index)
  }
  runs.push(run)
  for (const indexes of runs.filter((group) => group.length > 1)) {
    try {
      const paths = await fetchRun(indexes.map((index) => points[index]))
      paths.forEach((path, offset) => {
        legs[indexes[0] + offset] = { path, road: true }
      })
    } catch (cause) {
      console.warn('[路線] 改用弧線：', cause?.message ?? cause)
    }
  }
  return legs
}

// 折線的實際長度（公里）
export function pathKm(path) {
  let km = 0
  for (let index = 1; index < path.length; index += 1) {
    const [lat1, lng1] = path[index - 1]
    const [lat2, lng2] = path[index]
    km += haversine({ lat: lat1, lng: lng1 }, { lat: lat2, lng: lng2 })
  }
  return km
}

// 兩點的鍵：給「道路距離表」用
export const pairKey = (from, to) => `${from.lat},${from.lng}>${to.lat},${to.lng}`

// 依序經過的點 → { 鍵: 道路公里數 }（只收真實道路的段落）
export async function roadDistances(points) {
  const located = points.filter((point) => Number.isFinite(point?.lat) && Number.isFinite(point?.lng))
  if (located.length < 2) return {}
  const legs = await routeLegs(located)
  return Object.fromEntries(legs.flatMap((leg, index) => (leg.road ? [[pairKey(located[index], located[index + 1]), pathKm(leg.path)]] : [])))
}
