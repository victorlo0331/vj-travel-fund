// 粉色微縮 3D 導覽框的純邏輯：站點清單、逐站跳躍路徑、底板排列與緩動曲線（不依賴 three，方便測試）

// 跳一站的時間、每站停留時間；一次要跳很多站時中間站縮短停留
export const HOP_MS = 550
export const DWELL_MS = 500
export const FAST_DWELL_MS = 160
export const LONG_TRIP = 6

// 第 0 站為起點（Day 1 有去程航班時是抵達機場，否則是當晚住宿），行程卡片依序為第 1…N 站
export function stationsOf(origin, places) {
  const list = []
  if (origin) list.push({ id: origin.id, name: origin.name, kind: origin.air ? 'airport' : 'stay', origin: true })
  for (const place of places) list.push({ id: place.id, name: place.name, kind: place.kind })
  return list.map((station, index) => ({ ...station, index }))
}

// 站點內容的指紋：名稱、分類或順序改了才重建場景
export const stationsKey = (stations) => stations.map(({ id, name, kind }) => `${id}|${name}|${kind}`).join('\n')

// 從 from 站到 to 站依序經過的站（不含出發站）；往回點時倒著跳
export function hopPath(from, to) {
  const path = []
  const step = to >= from ? 1 : -1
  for (let index = from + step; step > 0 ? index <= to : index >= to; index += step) path.push(index)
  return path
}

// 一次跳很多站時，中間站只短暫停一下，避免等太久
export const dwellOf = (length) => (length > LONG_TRIP ? FAST_DWELL_MS : DWELL_MS)

// 微縮底板上的位置：等距 S 形小路（像玩具棋盤），整體置中；回傳 [{ x, z }]
export const SPACING = 2.9
export function layoutStations(count) {
  const points = Array.from({ length: count }, (_, index) => ({ x: index * SPACING, z: Math.sin(index * 1.15) * 1.5 }))
  const midX = ((count - 1) * SPACING) / 2
  return points.map(({ x, z }) => ({ x: x - midX, z }))
}

// 依站點位置算出底板範圍（含邊界）
export function boardBounds(points, margin = 2.2) {
  const xs = points.map(({ x }) => x)
  const zs = points.map(({ z }) => z)
  return {
    minX: Math.min(...xs) - margin,
    maxX: Math.max(...xs) + margin,
    minZ: Math.min(-1.6, ...zs) - margin,
    maxZ: Math.max(1.6, ...zs) + margin,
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
