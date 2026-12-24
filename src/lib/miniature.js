// 粉色微縮 3D 導覽框的純邏輯：站點清單、轉場時間、底板排列與緩動曲線（不依賴 three，方便測試）

// 直接轉場（不經過中間站）：距離越遠稍微久一點，落在 450～700ms
export const TRANSITION_MIN_MS = 450
export const TRANSITION_MAX_MS = 700
export const transitionMs = (distance) => Math.round(Math.min(TRANSITION_MAX_MS, TRANSITION_MIN_MS + distance * 40))

// 第 0 站為起點（Day 1 有去程航班時是抵達機場，否則是前一晚的住宿），行程卡片依序為第 1…N 站，
// 最後一站為晚上回到的當晚住宿（end，`end: true`；回程搭飛機的最後一天沒有）；
// time 為抵達時間（HH:MM，起點機場為落地時間），微縮導覽依此決定天色
// hotelStyleOf(item)：飯店模型的地區風格（hotelStyles.js），住宿與畫成飯店的行程卡片用所屬住宿的設定（itinerary.js 的 styleStayOf）；stayIdOf(item)：那筆住宿的 id，切換款式時鏡頭才找得到它
export function stationsOf(origin, places, hotelStyleOf = () => undefined, end = null, stayIdOf = () => undefined, stationStyleOf = () => undefined) {
  const list = []
  if (origin) list.push({ id: origin.id, name: origin.name, kind: origin.air ? 'airport' : 'stay', origin: true, time: origin.time, hotelStyle: hotelStyleOf(origin), stayId: stayIdOf(origin) })
  for (const place of places) list.push({ id: place.id, name: place.name, kind: place.kind, time: place.time, hotelStyle: hotelStyleOf(place), stayId: stayIdOf(place), stationStyle: stationStyleOf(place), trainStyle: place.trainStyle })
  // 續住時起點與終點是同一家：終點另給 id，站點膠囊與選中狀態才分得開
  if (end && places.length) {
    const id = list.some((station) => station.id === end.id) ? `${end.id}#end` : end.id
    list.push({ id, name: end.name, kind: 'stay', end: true, time: end.time, hotelStyle: hotelStyleOf(end), stayId: stayIdOf(end) })
  }
  return list.map((station, index) => ({ ...station, index }))
}

// 站點內容的指紋：名稱、分類、時間或順序改了才重建場景
export const stationsKey = (stations) => stations.map(({ id, name, kind, time, hotelStyle, stationStyle, trainStyle }) => `${id}|${name}|${kind}|${time ?? ''}|${hotelStyle ?? ''}|${stationStyle ?? ''}|${trainStyle ?? ''}`).join('\n')

// 微縮底板上的位置：等距 S 形小路（像玩具棋盤），整體置中；回傳 [{ x, z }]
export const SPACING = 2.9
// gaps：某站與下一站之間額外拉開的距離（相連車站之間的鐵路，railway.js 的 RAIL_GAP）
// shifts：某站前後方向額外的位移（鐵路的抵達站往後挪，不和出發站排成一直線）
// sizes：每站在畫面上的底座邊長（武康大樓 2.3；依比例放大的場景底座更大），相鄰兩站至少隔開兩個半邊長再加一點空地
export const STATION_GAP = 0.6
export function layoutStations(count, gaps = {}, shifts = {}, sizes = []) {
  let x = 0
  const sizeOf = (index) => sizes[index] ?? 2.3
  const points = Array.from({ length: count }, (_, index) => {
    if (index) x += Math.max(SPACING, (sizeOf(index - 1) + sizeOf(index)) / 2 + STATION_GAP) + (gaps[index - 1] ?? 0)
    return { x, z: Math.sin(index * 1.15) * 1.5 + (shifts[index] ?? 0), size: sizeOf(index) }
  })
  const midX = x / 2
  return points.map((point) => ({ ...point, x: point.x - midX }))
}

// 依站點位置算出底板範圍（含邊界）；大的場景（point.size）邊界跟著放寬
export function boardBounds(points, margin = 2.2) {
  const pad = (point) => Math.max(margin, (point.size ?? 2.3) / 2 + 1.05)
  return {
    minX: Math.min(...points.map((point) => point.x - pad(point))),
    maxX: Math.max(...points.map((point) => point.x + pad(point))),
    minZ: Math.min(-1.6 - margin, ...points.map((point) => point.z - pad(point))),
    maxZ: Math.max(1.6 + margin, ...points.map((point) => point.z + pad(point))),
  }
}

// 與全站動畫一致的 cubic-bezier(0.22, 1, 0.36, 1)
export function cubicBezier(x1, y1, x2, y2) {
  const curve = (a, b) => (t) => 3 * a * (1 - t) * (1 - t) * t + 3 * b * (1 - t) * t * t + t * t * t
  const slope = (a, b) => (t) => 3 * a * (1 - t) * (1 - t) + 6 * (b - a) * (1 - t) * t + 3 * (1 - b) * t * t
  const x = curve(x1, x2)
  const dx = slope(x1, x2)
  const y = curve(y1, y2)
  return (progress) => {
    if (progress <= 0) return 0
    if (progress >= 1) return 1
    let t = progress
    for (let i = 0; i < 8; i += 1) {
      const d = dx(t)
      if (Math.abs(d) < 1e-6) break
      t -= (x(t) - progress) / d
      t = Math.min(Math.max(t, 0), 1)
    }
    return y(t)
  }
}
export const easeOut = cubicBezier(0.22, 1, 0.36, 1)

// ---------- 相連車站的鐵路（railway.js 依此建立網格） ----------
// 相鄰而且都是車站微縮場景的站點組合：回傳較前面那站的 index
export function railPairs(keys) {
  const pairs = []
  for (let index = 0; index < keys.length - 1; index += 1) if (keys[index] === 'cat_transit' && keys[index + 1] === 'cat_transit') pairs.push(index)
  return pairs
}

// 同一組兩座車站（依站名）的鐵路：種子用兩站名稱排序後的組合，flip 為「這段是回程」（站名順序與排序相反），
// 回程時整段鐵路以兩站中線左右鏡像，去程與回程看起來是同一條鐵路、車站互換位置
export function railRoute(fromName, toName) {
  const a = String(fromName ?? '').trim().toLowerCase()
  const b = String(toName ?? '').trim().toLowerCase()
  const flip = a > b
  return { key: flip ? `${b}|${a}` : `${a}|${b}`, flip }
}
