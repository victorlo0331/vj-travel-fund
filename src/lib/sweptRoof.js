// 曲面中式屋頂的幾何（西園寺）：凹曲的坡面、往上翹起的簷角、一壟一壟的筒瓦、簷口厚度與屋脊
// 屋頂由幾片坡面（slope）組成，每片坡面以「離簷口的水平距離 s」與「沿簷口的比例 u（−1～1）」表示：
// - angle：坡面朝外的方向（0 為朝 +z）；dist：簷口離屋頂中心的距離；a：簷口的一半寬
// - k：每往上 1、兩側往內收多少（矩形屋頂的戧脊 1、正 n 邊形 tan(π/n)、懸山 0）；sg 以上不再往內收（歇山的山花）
// - courses（選填）：每一片筒瓦的長度，坡面上會出現一片疊一片的橫向瓦紋；lap（選填）為每片下緣與上緣的高度，差距越大瓦紋越明顯，並在下緣加上深色瓦口
// - smax：坡面到哪裡為止（正脊、寶頂，或重簷下層屋簷接到牆身的位置）
// 相鄰兩片坡面在戧脊上的 s 與翹角量都相同，接縫自然對齊
import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'

const UP = new Vector3(0, 1, 0)

// 收集三角形（不用索引，每個頂點自帶法線）；頂點的繞行方向依法線自動校正
function collector() {
  const position = []
  const normal = []
  const ab = new Vector3()
  const ac = new Vector3()
  const tri = (a, b, c, na, nb, nc) => {
    const flip = ab.subVectors(b, a).cross(ac.subVectors(c, a)).dot(na) + ab.dot(nb) < 0
    for (const [p, n] of flip ? [[a, na], [c, nc], [b, nb]] : [[a, na], [b, nb], [c, nc]]) {
      position.push(p.x, p.y, p.z)
      normal.push(n.x, n.y, n.z)
    }
  }
  return {
    tri,
    quad: (a, b, c, d, na, nb, nc, nd) => {
      tri(a, b, c, na, nb, nc)
      tri(a, c, d, na, nc, nd)
    },
    done: () => new BufferGeometry().setAttribute('position', new Float32BufferAttribute(position, 3)).setAttribute('normal', new Float32BufferAttribute(normal, 3)),
  }
}

// 坡面上的一點（翹角：越靠近簷角越往上、往外）
function surface({ height, lift, out, depth }) {
  const width = (slope, s) => Math.max(slope.a - slope.k * Math.min(s, slope.sg), 1e-5)
  const point = (slope, s, u) => {
    const corner = slope.k ? Math.abs(u) ** 5 * Math.max(0, 1 - s / depth) ** 2 : 0
    const along = u * width(slope, s) + Math.sign(u) * out * corner * slope.k
    const away = slope.dist - s + out * corner
    const [sin, cos] = [Math.sin(slope.angle), Math.cos(slope.angle)]
    return new Vector3(away * sin + along * cos, height(s) + lift * corner, away * cos - along * sin)
  }
  const normal = (slope, s, u) => {
    const [s0, s1] = [Math.max(s - 0.004, 0), Math.min(s + 0.004, slope.smax)]
    const v = Math.min(Math.max(u, -0.98), 0.98)
    const down = point(slope, s0, v).sub(point(slope, s1, v))
    const side = point(slope, s, Math.min(v + 0.02, 1)).sub(point(slope, s, Math.max(v - 0.02, -1)))
    const n = down.cross(side)
    if (n.lengthSq() < 1e-14) return new Vector3(Math.sin(slope.angle), 1, Math.cos(slope.angle)).normalize()
    return n.normalize().multiplyScalar(n.y < 0 ? -1 : 1)
  }
  return { width, point, normal }
}

// 屋頂：回傳 { tiles 坡面與筒瓦, eaves 簷口封簷板、底面與椽子, edge(slope, u) 沿坡面邊緣的折線（畫戧脊與垂脊） }
export function roofGeometry(spec) {
  const { slopes, thickness = 0.018, pitch = 0.04, overhang = 0.1 } = spec
  const { width, point, normal } = surface(spec)
  const tiles = collector()
  const eaves = collector()
  for (const slope of slopes) {
    const cols = slope.k ? 14 : 1
    const rows = slope.k || slope.smax > 0.1 ? 7 : 3
    const us = Array.from({ length: cols + 1 }, (_, i) => {
      const t = (i / cols) * 2 - 1
      return slope.k ? Math.sign(t) * (1 - (1 - Math.abs(t)) ** 1.5) : t // 靠近簷角取樣較密
    })
    const grid = Array.from({ length: rows + 1 }, (_, j) => {
      const s = (j / rows) * slope.smax
      return us.map((u) => [point(slope, s, u), normal(slope, s, u)])
    })
    for (let j = 0; j < rows; j += 1) for (let i = 0; i < cols; i += 1) {
      const [a, b, c, d] = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]]
      tiles.quad(a[0], b[0], c[0], d[0], a[1], b[1], c[1], d[1])
    }
    // 簷口封簷板與底面
    const outward = new Vector3(Math.sin(slope.angle), 0, Math.cos(slope.angle))
    const below = outward.clone().multiplyScalar(0.2).sub(UP).normalize()
    const inner = Math.min(overhang, slope.smax)
    const drop = (p, h = thickness) => p.clone().setY(p.y - h)
    for (let i = 0; i < cols; i += 1) {
      const [a, b] = [grid[0][i][0], grid[0][i + 1][0]]
      eaves.quad(a, b, drop(b), drop(a), outward, outward, outward, outward)
      eaves.quad(drop(a), drop(b), drop(point(slope, inner, us[i + 1])), drop(point(slope, inner, us[i])), below, below, below, below)
    }
    // 筒瓦（往上凸的一壟壟）與簷下椽子：等距、左右對稱，順著坡面往上，碰到戧脊就停
    const side = new Vector3(Math.cos(slope.angle), 0, -Math.sin(slope.angle))
    const count = Math.max(2, Math.round((2 * slope.a) / pitch))
    const step = (2 * slope.a) / count
    const half = step * 0.27
    for (let i = 0; i < count; i += 1) {
      const l = -slope.a + step * (i + 0.5)
      const end = slope.k && Math.abs(l) > width(slope, slope.sg) ? Math.min((slope.a - Math.abs(l)) / slope.k, slope.smax) : slope.smax
      if (end < 0.012) continue
      const n = Math.max(1, Math.round((end / slope.smax) * rows))
      const line = Array.from({ length: n + 1 }, (_, j) => {
        const s = (j / n) * end
        const u = Math.min(Math.max(l / width(slope, s), -1), 1)
        const p = point(slope, s, u)
        const m = normal(slope, s, u)
        return { p, m, top: p.clone().addScaledVector(m, step * 0.3) }
      })
      if (spec.courses) {
        // 一片片疊上去的筒瓦（韓屋）：每一片下緣較高、上緣壓在上一片底下，坡面上看得出橫向瓦紋
        const pieces = Math.max(1, Math.round(end / spec.courses))
        const at = (s, rise) => {
          const u = Math.min(Math.max(l / width(slope, s), -1), 1)
          const [p, m] = [point(slope, s, u), normal(slope, s, u)]
          return { p, m, top: p.clone().addScaledVector(m, step * rise) }
        }
        line.length = 0
        for (let j = 0; j < pieces; j += 1) line.push(at((j / pieces) * end, spec.lap?.[0] ?? 0.42), at(((j + 1) / pieces) * end, spec.lap?.[1] ?? 0.25))
      }
      const edgeOf = ({ p }, sign) => p.clone().addScaledVector(side, sign * half)
      const lean = ({ m }, sign) => m.clone().multiplyScalar(0.35).addScaledVector(side, sign).normalize()
      for (let j = 0; j < line.length - 1; j += 1) for (const sign of [-1, 1]) {
        const [a, b] = [line[j], line[j + 1]]
        tiles.quad(edgeOf(a, sign), edgeOf(b, sign), b.top, a.top, lean(a, sign), lean(b, sign), b.m, a.m)
      }
      if (spec.lap) for (let j = 2; j < line.length; j += 2) eaves.tri(edgeOf(line[j], -1), edgeOf(line[j], 1), line[j].top, outward, outward, outward)
      tiles.tri(edgeOf(line[0], -1), edgeOf(line[0], 1), line[0].top, outward, outward, outward) // 瓦當
      if (spec.rafters === false) continue
      const stop = Math.min(inner, end)
      const beam = [0.012, stop].map((s) => drop(point(slope, s, Math.min(Math.max(l / width(slope, s), -1), 1))))
      if (stop > 0.03) for (const sign of [-1, 1]) {
        const lateral = side.clone().multiplyScalar(sign)
        const [a, b] = beam.map((p) => p.clone().addScaledVector(lateral, half * 0.8))
        eaves.quad(a, b, drop(beam[1], 0.012), drop(beam[0], 0.012), lateral, lateral, below, below)
      }
    }
  }
  const edge = (slope, u, from = 0, to = slope.smax, steps = 8) => Array.from({ length: steps + 1 }, (_, i) => point(slope, from + ((to - from) * i) / steps, u))
  return { tiles: tiles.done(), eaves: eaves.done(), edge }
}

// 沿折線的圓管，半徑可以沿路改變（屋脊、翹角、樹幹、鴟吻的卷尾）：radius(t) 為半徑，tall 為上下拉長的倍率
export function taperTube(points, radius, { sides = 6, tall = 1 } = {}) {
  const mesh = collector()
  const rings = points.map((p, i) => {
    const tangent = points[Math.min(i + 1, points.length - 1)].clone().sub(points[Math.max(i - 1, 0)]).normalize()
    const right = Math.abs(tangent.y) > 0.98 ? new Vector3(1, 0, 0) : new Vector3().crossVectors(tangent, UP).normalize()
    const up = new Vector3().crossVectors(right, tangent).normalize()
    const r = radius(i / (points.length - 1))
    return Array.from({ length: sides }, (_, j) => {
      const a = (j / sides) * Math.PI * 2
      const n = right.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a))
      return [p.clone().addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r * tall), n]
    })
  })
  for (let i = 0; i < rings.length - 1; i += 1) for (let j = 0; j < sides; j += 1) {
    const k = (j + 1) % sides
    const [a, b, c, d] = [rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j]]
    mesh.quad(a[0], b[0], c[0], d[0], a[1], b[1], c[1], d[1])
  }
  for (const [list, sign, i] of [[rings[0], -1, 0], [rings.at(-1), 1, points.length - 1]]) {
    const n = points[Math.min(i + 1, points.length - 1)].clone().sub(points[Math.max(i - 1, 0)]).normalize().multiplyScalar(sign)
    for (let j = 1; j < sides - 1; j += 1) mesh.tri(list[0][0], list[j][0], list[j + 1][0], n, n, n)
  }
  return mesh.done()
}
