// 產生里程碑地圖放大後使用的各國行政區界線：src/data/admin1/{國家代號}.json
// 資料來源：Natural Earth 1:10m Admin 1 – States, Provinces（公有領域）
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson
// 用法：node scripts/build-admin1.mjs <下載的 geojson 路徑>
//
// 座標對齊到依國家大小決定的網格，相鄰區塊共用的邊界會落在同一組點上，簡化後不會出現縫隙。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { COUNTRIES } from '../src/lib/countries.js'

const source = process.argv[2]
if (!source) throw new Error('請提供 Natural Earth admin-1 GeoJSON 的路徑')
const outDir = join(dirname(fileURLToPath(import.meta.url)), '../src/data/admin1')
mkdirSync(outDir, { recursive: true })

const all = JSON.parse(readFileSync(source, 'utf8')).features
const polygonsOf = (geometry) => (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates)

function largestDiagonal(feature) {
  let best = 0
  for (const polygon of polygonsOf(feature.geometry)) {
    const xs = polygon[0].map(([x]) => x)
    const ys = polygon[0].map(([, y]) => y)
    best = Math.max(best, Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)))
  }
  return best
}

// 平面面積（網格單位），只用來剔除縮到看不見的小島
function signedArea(ring) {
  let sum = 0
  for (let i = 0; i < ring.length - 1; i++) sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]
  return sum / 2
}
const ringArea = (ring) => Math.abs(signedArea(ring))
// d3-geo 以球面計算：外環須為順時針、內環為逆時針，方向相反會被當成「整個地球減去這塊」
const wind = (ring, clockwise) => ((signedArea(ring) < 0) === clockwise ? ring : ring.slice().reverse())

function snapRing(ring, step) {
  const points = []
  for (const [x, y] of ring) {
    const point = [Math.round(x / step), Math.round(y / step)]
    const last = points[points.length - 1]
    if (!last || last[0] !== point[0] || last[1] !== point[1]) points.push(point)
  }
  // 去掉三點共線的中間點，相鄰區塊會做出相同的判斷
  const kept = []
  for (let i = 0; i < points.length; i++) {
    const previous = kept[kept.length - 1] ?? points[points.length - 2]
    const next = points[i + 1] ?? points[1]
    const current = points[i]
    if (i > 0 && i < points.length - 1 && previous && next) {
      const cross = (current[0] - previous[0]) * (next[1] - current[1]) - (current[1] - previous[1]) * (next[0] - current[0])
      if (cross === 0) continue
    }
    kept.push(current)
  }
  return kept
}

const clean = (text) => (text ?? '').trim()
const sizes = []

for (const country of COUNTRIES) {
  const features = all.filter((feature) => feature.properties.iso_a2 === country.code)
  if (features.length === 0) continue
  // 以各區塊最大陸塊的對角線中位數決定精度，不受海外領地或跨換日線影響；最細約 100 公尺
  const diagonals = features.map(largestDiagonal).sort((a, b) => a - b)
  const median = diagonals[Math.floor(diagonals.length / 2)]
  const step = Math.max(Math.min(median / 60, 0.05), 0.001)
  const decimals = Math.max(0, Math.ceil(-Math.log10(step)) + 1)
  const round = (value) => Number((value * step).toFixed(decimals))

  const out = []
  for (const feature of features) {
    const p = feature.properties
    const polygons = []
    for (const polygon of polygonsOf(feature.geometry)) {
      const [outer, ...holes] = polygon.map((ring) => snapRing(ring, step))
      const valid = (ring) => ring.length >= 4 && ringArea(ring) >= 1
      if (valid(outer)) polygons.push([wind(outer, true), ...holes.filter(valid).map((hole) => wind(hole, false))])
    }
    if (polygons.length === 0) continue
    const name = clean(p.name_zht) || clean(p.name_zh) || clean(p.name)
    const aliases = new Set(
      [p.name, p.name_en, p.name_zht, p.name_zh, p.name_ja, p.name_local, p.woe_name, p.gn_name, ...(p.name_alt ?? '').split('|')]
        .map(clean)
        .filter(Boolean),
    )
    aliases.delete(name)
    out.push({
      type: 'Feature',
      properties: {
        n: name,
        a: [...aliases].join('|'),
        ...(/overseas/i.test(p.type_en ?? '') && { o: 1 }),
      },
      geometry: { type: 'MultiPolygon', coordinates: polygons.map((rings) => rings.map((ring) => ring.map(([x, y]) => [round(x), round(y)]))) },
    })
  }
  const text = JSON.stringify({ type: 'FeatureCollection', features: out })
  writeFileSync(join(outDir, `${country.code}.json`), text)
  sizes.push(`${country.code}:${out.length}/${Math.round(text.length / 1024)}KB`)
}
console.log(sizes.join(' '))
