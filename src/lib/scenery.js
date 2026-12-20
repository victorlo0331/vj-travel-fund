// 底板風景（總底座的裝飾）：參考使用者提供的粉色黏土地景插畫，在站點之間的空地放上
// 柔和小丘、玫瑰色虛線小徑、棒棒糖小樹（粉色與鼠尾草綠）、鼠尾草灰小石、路燈與浮雲
// - sceneryLayout（純計算）依站點排列算出位置：避開每站的微縮場景與光圈（STATION_CLEAR）與底板邊緣，
//   樹、石頭與路燈也避開小徑；以站點 id 當亂數種子，同一天每次打開都一樣，換一天才不同
// - buildScenery 用 InstancedMesh：同一種零件一次繪製（整片風景十幾次繪製），零件幾何在共用 kit 只建立一次（kit.keep），
//   換天時只重算擺放矩陣，不重新合併幾何
// - 浮雲只留在目前站點後方（離鏡頭比站點遠），轉到靠鏡頭那一側時淡出，不會擋住站點（update 每幀呼叫）
import { BoxGeometry, CanvasTexture, Color, Euler, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector2, Vector3 } from 'three'
import { SWATCHES, bake, ball, builder, cone, cyl, rbox } from './modelParts.js'

// ---------- 版面（純計算，不建立 three 物件） ----------

export const STATION_CLEAR = 1.9 // 站點中心這個半徑內不放裝飾：微縮場景底座 2.3 × 2.3 的四角（1.63）與放大後的光圈（外緣 1.84）都在裡面
const TRAIL_CLEAR = 1.84 // 虛線小徑只是地上的線，可以比樹再靠近站點一點
const EDGE = 0.32 // 離底板邊緣（含倒角）
const CORNER = 1.2 // 底板圓角，與 MiniatureGuide 的 roundedRect 一致
const STEP = 0.08 // 小徑取樣間距
const DASH_GAP = 0.21 // 虛線間距
const PROP_GAP = 1.05 // 小樹、小石、路燈彼此的最小距離
const LAMP_GAP = 2.8 // 路燈彼此的最小距離
const CLOUD_CLEAR = 2.35 // 雲的中心離站點中心（雲寬約 1.5，不會碰到場景）

// 站點 id 的雜湊（FNV-1a）當亂數種子
export function seedOf(text) {
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

// 固定亂數（mulberry32）：同一個種子每次產生同樣的序列
export function randomOf(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const between = (random, low, high) => low + (high - low) * random()
const pick = (random, list) => list[Math.floor(random() * list.length)]

// 點到底板圓角矩形邊緣的距離（內部為正）
export function boardDistance(bounds, x, z) {
  const qx = Math.abs(x - (bounds.minX + bounds.maxX) / 2) - ((bounds.maxX - bounds.minX) / 2 - CORNER)
  const qz = Math.abs(z - (bounds.minZ + bounds.maxZ) / 2) - ((bounds.maxZ - bounds.minZ) / 2 - CORNER)
  return CORNER - (Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0))
}
// 點到最近站點保留區的距離（保留區外為正）
// 站點的大小倍率：底座比武康大樓（2.3）大的場景，留白、小徑與浮雲的距離都等比放大（point.size 為畫面上的底座邊長）
const grow = (point) => Math.max(1, (point.size ?? 2.3) / 2.3)
const stationDistance = (points, x, z) => Math.min(...points.map((point) => Math.hypot(x - point.x, z - point.z) - STATION_CLEAR * grow(point)))

// 底板邊緣（含圓角）在 x 處的 z：side −1 為後緣、1 為前緣
function edgeZ(bounds, x, side) {
  const dx = Math.max(bounds.minX + CORNER - x, x - (bounds.maxX - CORNER), 0)
  const inset = CORNER - Math.sqrt(Math.max(CORNER * CORNER - dx * dx, 0))
  return side < 0 ? bounds.minZ + inset : bounds.maxZ - inset
}

// 虛線小徑：沿著站點後方與前方的空地蜿蜒（站點圓與底板邊緣之間的中線，加一點波浪再平滑），空地太窄就斷開
function trailsOf(points, bounds, random) {
  const runs = []
  for (const side of [-1, 1]) {
    const phase = random() * Math.PI * 2
    const wave = between(random, 1.1, 1.7)
    const rows = []
    for (let x = bounds.minX + 0.7; x <= bounds.maxX - 0.7 + 1e-9; x += STEP) {
      // 靠站點那一側的界線：這個 x 上最突出的站點圓
      let inner = null
      for (const point of points) {
        const dx = Math.abs(x - point.x)
        const clear = TRAIL_CLEAR * grow(point)
        if (dx >= clear) continue
        const edge = point.z + side * Math.sqrt(clear * clear - dx * dx)
        if (inner === null || (edge - inner) * side > 0) inner = edge
      }
      if (inner === null) inner = points.reduce((best, point) => (Math.abs(point.x - x) < Math.abs(best.x - x) ? point : best)).z
      const outer = edgeZ(bounds, x, side) - side * 0.42
      rows.push({ x, inner, outer, width: (outer - inner) * side })
    }
    const raw = rows.map(({ x, inner, outer, width }) => (inner + outer) / 2 + Math.min(0.2, Math.max(0, (width - 0.5) / 2)) * Math.sin(x * wave + phase))
    let run = []
    const flush = () => {
      if (run.length * STEP >= 1.5) runs.push(run)
      run = []
    }
    rows.forEach(({ x, inner, outer, width }, index) => {
      if (width < 0.62) return flush()
      let sum = 0
      let count = 0
      for (let j = Math.max(0, index - 6); j <= Math.min(raw.length - 1, index + 6); j += 1) {
        sum += raw[j]
        count += 1
      }
      // 平滑後仍夾在站點圓與邊緣之間
      const [low, high] = side < 0 ? [outer + 0.04, inner - 0.12] : [inner + 0.12, outer - 0.04]
      run.push({ x, z: Math.min(Math.max(sum / count, low), high) })
    })
    flush()
  }
  return runs
}

// 沿小徑每隔 DASH_GAP 放一段虛線
function dashesOf(run) {
  const dashes = []
  let carry = DASH_GAP / 2
  for (let i = 1; i < run.length; i += 1) {
    const a = run[i - 1]
    const b = run[i]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    const angle = Math.atan2(b.z - a.z, b.x - a.x)
    let t = carry
    for (; t <= length; t += DASH_GAP) dashes.push({ x: a.x + ((b.x - a.x) * t) / length, z: a.z + ((b.z - a.z) * t) / length, angle })
    carry = t - length
  }
  return dashes
}

// 到最近小徑的距離（格子分桶，只查附近的格子；1.8 以內準確，更遠回傳 Infinity）
const CELL = 0.6
function nearTrail(runs) {
  const cells = new Map()
  const keyOf = (i, j) => i * 4096 + j
  runs.forEach((run) =>
    run.forEach((mark, index) => {
      if (index % 2) return
      const key = keyOf(Math.floor(mark.x / CELL), Math.floor(mark.z / CELL))
      if (!cells.has(key)) cells.set(key, [])
      cells.get(key).push(mark)
    }),
  )
  return (x, z) => {
    const ci = Math.floor(x / CELL)
    const cj = Math.floor(z / CELL)
    let best = Infinity
    for (let i = ci - 3; i <= ci + 3; i += 1)
      for (let j = cj - 3; j <= cj + 3; j += 1) for (const mark of cells.get(keyOf(i, j)) ?? []) best = Math.min(best, Math.hypot(mark.x - x, mark.z - z))
    return best
  }
}

// 柔和小丘：挑空地最寬的地方，橢圓、高度隨大小
function moundsOf(clear, bounds, near, random, limit) {
  const spots = []
  for (let x = bounds.minX + 0.5; x <= bounds.maxX - 0.5; x += 0.3)
    for (let z = bounds.minZ + 0.5; z <= bounds.maxZ - 0.5; z += 0.3) {
      const room = Math.min(boardDistance(bounds, x, z) - EDGE + 0.12, clear(x, z), near(x, z) - 0.2)
      if (room >= 0.62) spots.push({ x, z, room })
    }
  spots.sort((a, b) => b.room - a.room)
  const mounds = []
  for (const spot of spots) {
    if (mounds.length >= limit) break
    const r = Math.min(spot.room, 1.45)
    if (mounds.some((mound) => Math.hypot(mound.x - spot.x, mound.z - spot.z) < mound.r + r + 0.35)) continue
    mounds.push({ x: spot.x, z: spot.z, r, rx: r, rz: r * between(random, 0.62, 0.88), angle: between(random, 0, Math.PI), h: 0.12 + r * 0.2 })
  }
  return mounds
}

// 地面高度（小丘疊上去，樹與石頭跟著坐在坡上）
export function groundHeight(mounds, x, z) {
  let height = 0
  for (const { x: mx, z: mz, rx, rz, angle, h } of mounds) {
    const dx = x - mx
    const dz = z - mz
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    const d = Math.hypot((dx * c - dz * s) / rx, (dx * s + dz * c) / rz)
    if (d < 1) height += (h * (1 + Math.cos(Math.PI * d))) / 2
  }
  return height
}

const SHAPES = ['round', 'round', 'cone', 'double']
const CROWNS = ['blossom', 'blossom', 'pinkSoft', 'green', 'green', 'willow']

// 小樹、小石與路燈：小丘頂上多半是一小片樹林，其他空地隨機投點並保持距離；路燈只放在小徑旁
function propsOf(clear, bounds, mounds, near, random) {
  const trees = []
  const rocks = []
  const lamps = []
  const taken = []
  const tree = (x, z, size) => trees.push({ x, z, size, shape: pick(random, SHAPES), token: pick(random, CROWNS), spin: random() * Math.PI * 2 })
  const grove = (x, z) => {
    const count = random() < 0.55 ? 3 : 2
    const turn = random() * Math.PI * 2
    const reach = count === 3 ? 0.26 : 0.18
    for (let i = 0; i < count; i += 1) {
      const angle = turn + (i * Math.PI * 2) / count + between(random, -0.3, 0.3)
      tree(x + Math.cos(angle) * reach, z + Math.sin(angle) * reach, i === 0 ? between(random, 0.92, 1.02) : between(random, 0.66, 0.82))
    }
  }
  const pebbles = (x, z) => {
    const count = random() < 0.6 ? 3 : 2
    for (let i = 0; i < count; i += 1)
      rocks.push({
        x: x + between(random, -0.14, 0.14),
        z: z + between(random, -0.12, 0.12),
        size: i === 0 ? between(random, 0.9, 1.15) : between(random, 0.5, 0.8),
        squash: between(random, 0.5, 0.72),
        spin: random() * Math.PI,
        token: random() < 0.7 ? 'pebble' : 'pebbleLight',
      })
  }
  for (const mound of mounds) {
    taken.push({ x: mound.x, z: mound.z })
    const roll = random()
    if (roll < 0.6) grove(mound.x, mound.z)
    else if (roll < 0.8) {
      tree(mound.x, mound.z, 1)
      pebbles(mound.x + mound.r * 0.55, mound.z + 0.1)
    }
  }
  for (let attempt = 0; attempt < 900; attempt += 1) {
    const x = between(random, bounds.minX, bounds.maxX)
    const z = between(random, bounds.minZ, bounds.maxZ)
    const space = Math.min(boardDistance(bounds, x, z) - EDGE, clear(x, z))
    if (space < 0.3 || taken.some((spot) => Math.hypot(spot.x - x, spot.z - z) < PROP_GAP)) continue
    const trail = near(x, z)
    if (trail < 0.26) continue
    taken.push({ x, z })
    const roll = random()
    if (trail < 0.6 && roll < 0.4 && !lamps.some((lamp) => Math.hypot(lamp.x - x, lamp.z - z) < LAMP_GAP)) lamps.push({ x, z, spin: random() * Math.PI * 2 })
    else if (roll < 0.52 && space >= 0.5) grove(x, z)
    else if (roll < 0.74) tree(x, z, between(random, 0.78, 0.98))
    else if (roll < 0.88) pebbles(x, z)
  }
  return { trees, rocks, lamps }
}

// 浮雲：每一站後方約 3 單位、左右交錯各一朵（預設視角下落在畫面上方兩側），前方與兩端再放幾朵給轉到背面時看；
// 雲不會碰到任何一站的場景（高樓、寶塔）
function cloudsOf(points, bounds, random) {
  const clouds = []
  const add = (x, y, z, size, spin) => {
    if (points.some((point) => Math.hypot(point.x - x, point.z - z) < CLOUD_CLEAR * grow(point))) return false
    if (clouds.some((cloud) => Math.hypot(cloud.x - x, cloud.z - z) < 1.8)) return false
    clouds.push({ x, y, z, size, spin })
    return true
  }
  points.forEach((point, index) => {
    const side = index % 2 ? 1 : -1
    const reach = between(random, 1.25, 1.7) * grow(point)
    const back = between(random, 2.7, 3.2) * grow(point)
    const [y, size, spin] = [between(random, 1.15, 1.55), between(random, 0.8, 1.0), between(random, -0.35, 0.35)]
    // 碰到隔壁站就換另一側，再不行就往後退一點
    for (const [dx, dz] of [[side, 0], [-side, 0], [side, 0.8], [-side, 0.8]]) if (add(point.x + dx * reach, y, point.z - back - dz, size, spin)) break
  })
  points.forEach((point, index) => {
    if (index % 2) return
    add(point.x - between(random, 0.8, 1.3), between(random, 1.4, 1.8), Math.max(point.z + 3.1 * grow(point), bounds.maxZ - 0.2), between(random, 0.75, 0.95), between(random, -0.35, 0.35))
  })
  for (const side of [-1, 1]) {
    const end = side < 0 ? points[0] : points[points.length - 1]
    add(end.x + side * between(random, 2.9, 3.3) * grow(end), between(random, 1.4, 1.8), end.z + between(random, -0.6, 0.6), between(random, 0.75, 0.9), Math.PI / 2 + between(random, -0.3, 0.3))
  }
  return clouds
}

// 整片風景的位置：{ mounds, dashes, trees, rocks, lamps, clouds }（樹、石、路燈、虛線都帶地面高度 y）
// keep：其他要避開的取樣點（相連車站之間的鐵路），小丘、樹、石頭與路燈離它 RAIL_CLEAR 以上，虛線小徑不畫在鐵軌上
const RAIL_CLEAR = 0.62
export function sceneryLayout(points, bounds, seed = 1, keep = []) {
  const random = randomOf(seed)
  const runs = trailsOf(points, bounds, random)
  const near = nearTrail(runs)
  const nearKeep = keep.length ? nearTrail([keep]) : () => Infinity
  const clear = (x, z) => Math.min(stationDistance(points, x, z), nearKeep(x, z) - RAIL_CLEAR)
  const mounds = moundsOf(clear, bounds, near, random, Math.min(Math.max(points.length + 1, 2), 8))
  const { trees, rocks, lamps } = propsOf(clear, bounds, mounds, near, random)
  const ground = (item) => ({ ...item, y: groundHeight(mounds, item.x, item.z) })
  return {
    mounds,
    dashes: runs.flatMap(dashesOf).filter(({ x, z }) => nearKeep(x, z) > 0.2).map(ground),
    trees: trees.map(ground),
    rocks: rocks.map(ground),
    lamps: lamps.map(ground),
    clouds: cloudsOf(points, bounds, random),
  }
}

// ---------- 建立網格 ----------

const CANOPY = 0.18 // 樹冠圓球半徑（size 1）
const CONE_R = 0.15 // 水滴形樹冠的半徑與高度（size 1）
const CONE_H = 0.46
const LAMP_SCALE = 1.25
const HALO = 1.4 // 小丘底部陰影的大小（小丘半徑的倍數）
const CLOUD_FLOOR = -0.16 // 浮雲底部壓平的高度
const CLOUD_FADE = [0.6, 2.0] // 雲在焦點後方這個距離之間淡入（更近就隱藏）
// 浮雲的圓球：[x, y, z, 半徑]
const PUFFS = [
  [0, 0.02, 0, 0.36],
  [0.36, -0.05, 0.04, 0.27],
  [-0.34, -0.06, 0.02, 0.25],
  [0.12, 0.17, -0.04, 0.26],
  [-0.16, 0.12, 0.06, 0.22],
  [0.62, -0.1, 0.02, 0.16],
  [-0.58, -0.11, 0.03, 0.15],
]

// 共用零件（每個舞台只建立一次）
function partsOf(kit) {
  return kit.keep('scenery', (shared) => {
    // 小丘：餘弦曲線的旋轉體，邊緣斜率為 0，和底板無縫接起來
    const profile = []
    for (let i = 0; i <= 12; i += 1) {
      const r = 1 - i / 12
      profile.push(new Vector2(r, (1 + Math.cos(Math.PI * r)) / 2))
    }
    const mound = shared.own(new LatheGeometry(profile, 36))
    // 小丘底部的柔邊陰影（和站點的接觸陰影同色）：光從鏡頭這側打過來時小丘也看得出輪廓
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const context = canvas.getContext('2d')
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32)
    gradient.addColorStop(0, 'rgba(170, 70, 110, 0.2)')
    gradient.addColorStop(0.66, 'rgba(170, 70, 110, 0.15)')
    gradient.addColorStop(0.84, 'rgba(170, 70, 110, 0.05)')
    gradient.addColorStop(1, 'rgba(170, 70, 110, 0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, 64, 64)
    const halo = {
      geometry: shared.own(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2)),
      material: shared.own(new MeshBasicMaterial({ map: shared.own(new CanvasTexture(canvas)), transparent: true, depthWrite: false })),
    }
    const dash = shared.own(new BoxGeometry(0.11, 0.014, 0.04).translate(0, 0.007, 0))
    const trunk = shared.own(cyl(0.02, 0.028, 0.3, 8).translate(0, 0.15, 0))
    const canopy = shared.own(ball(CANOPY, 14, 10))
    // 水滴形樹冠（像小柏樹）：圓底、往上收成柔和的尖頂，最寬處在 40% 高度
    const drop = []
    for (let i = 0; i <= 14; i += 1) {
      const y = i / 14
      drop.push(new Vector2((CONE_R * Math.sqrt(y) * (1 - y) ** 0.75) / 0.431, y * CONE_H))
    }
    const teardrop = shared.own(new LatheGeometry(drop, 16))
    const pebble = shared.own(ball(0.1, 12, 8))
    // 路燈：底座＋細柱＋暖白燈罩＋四角錐帽
    const lamp = builder()
    lamp.add(cyl(0.034, 0.042, 0.035, 10), 'roofDeep', [0, 0.0175, 0], [0, 0, 0], 1, false)
    lamp.add(cyl(0.011, 0.015, 0.42, 8), 'roofDeep', [0, 0.23, 0], [0, 0, 0], 1, false)
    lamp.add(rbox(0.07, 0.085, 0.07, 0.016), 'lamp', [0, 0.48, 0], [0, 0, 0], 1, false)
    lamp.add(cone(0.068, 0.055, 4), 'roofDeep', [0, 0.548, 0], [0, Math.PI / 4, 0], 1, false)
    lamp.add(ball(0.013, 8, 6), 'roofDeep', [0, 0.582, 0], [0, 0, 0], 1, false)
    // 浮雲：幾顆圓球合併、底部壓平
    const puffs = builder()
    for (const [x, y, z, r] of PUFFS) puffs.add(ball(r, 16, 10), 'cloud', [x, y, z], [0, 0, 0], 1, false)
    const [cloud] = bake(shared, puffs.parts).meshes
    const position = cloud.geometry.attributes.position
    const normal = cloud.geometry.attributes.normal
    for (let i = 0; i < position.count; i += 1) {
      if (position.getY(i) >= CLOUD_FLOOR) continue
      position.setY(i, CLOUD_FLOOR)
      normal.setXYZ(i, 0, -1, 0)
    }
    cloud.geometry.computeBoundingSphere()
    return { mound, halo, dash, trunk, canopy, teardrop, pebble, lamp: bake(shared, lamp.parts).meshes, cloud }
  })
}

const matrixOf = (x, y, z, spin = 0, sx = 1, sy = sx, sz = sx) =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(0, spin, 0)), new Vector3(sx, sy, sz))

// 圓樹冠：round 一顆圓球、double 上下兩顆（cone 水滴形另外處理）
function crownsOf({ x, y, z, size, shape, spin }) {
  if (shape === 'double')
    return [
      matrixOf(x, y + 0.42 * size, z, spin, size, 0.9 * size, size),
      matrixOf(x + Math.cos(spin) * 0.03 * size, y + 0.62 * size, z - Math.sin(spin) * 0.03 * size, spin, 0.66 * size, 0.62 * size, 0.66 * size),
    ]
  return [matrixOf(x, y + 0.44 * size, z, spin, size, 0.92 * size, size)]
}

// 依版面建立這一天的風景；kit 的 own 收集這一天的資源（換天時釋放），零件幾何與材質來自共用 kit
// 回傳 { group, update(鏡頭位置, 焦點) }
export function buildScenery(kit, layout) {
  const parts = partsOf(kit)
  const group = new Group()
  // items → 一個 InstancedMesh；colorOf 有給時每個實例各自上色（材質用白色的 tint，顏色來自色票）
  const place = (geometry, material, items, matrixOf, { cast = true, receive = true, colorOf } = {}) => {
    if (!items.length) return
    const mesh = kit.own(new InstancedMesh(geometry, material, items.length))
    items.forEach((item, index) => {
      mesh.setMatrixAt(index, matrixOf(item))
      if (colorOf) mesh.setColorAt(index, colorOf(item))
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.castShadow = cast
    mesh.receiveShadow = receive
    mesh.computeBoundingSphere()
    group.add(mesh)
  }
  const swatch = new Map()
  const colorOf = ({ token }) => {
    if (!swatch.has(token)) swatch.set(token, new Color(SWATCHES[token][0]))
    return swatch.get(token)
  }
  const tint = kit.material('tint')

  place(parts.mound, kit.material('boardTop'), layout.mounds, ({ x, z, rx, rz, angle, h }) => matrixOf(x, 0.002, z, angle, rx, h, rz), { cast: false })
  place(parts.halo.geometry, parts.halo.material, layout.mounds, ({ x, z, rx, rz, angle }) => matrixOf(x, 0.004, z, angle, rx * HALO, 1, rz * HALO), { cast: false, receive: false })
  place(parts.dash, kit.material('trail'), layout.dashes, ({ x, y, z, angle }) => matrixOf(x, y + 0.002, z, -angle), { cast: false })
  place(parts.trunk, kit.material('wood'), layout.trees, ({ x, y, z, size, spin }) => matrixOf(x, y - 0.01, z, spin, size))
  // 圓樹冠與水滴形樹冠各一次繪製（顏色各自上），再各一層描邊
  const crowns = layout.trees.filter(({ shape }) => shape !== 'cone').flatMap((tree) => crownsOf(tree).map((matrix) => ({ matrix, token: tree.token })))
  const cones = layout.trees.filter(({ shape }) => shape === 'cone').map(({ x, y, z, size, spin, token }) => ({ matrix: matrixOf(x, y + 0.17 * size, z, spin, size), token }))
  for (const [geometry, list] of [[parts.canopy, crowns], [parts.teardrop, cones]]) {
    place(geometry, tint, list, ({ matrix }) => matrix, { colorOf })
    place(geometry, kit.outline(), list, ({ matrix }) => matrix, { cast: false, receive: false })
  }
  place(parts.pebble, tint, layout.rocks, ({ x, y, z, size, squash, spin }) => matrixOf(x, y + 0.055 * size * squash, z, spin, size, size * squash, size * 0.85), { colorOf })
  for (const { geometry, material } of parts.lamp) place(geometry, material, layout.lamps, ({ x, y, z, spin }) => matrixOf(x, y, z, spin, LAMP_SCALE))

  // 浮雲：各自一份材質，擋住視線時才能單獨淡出
  const clouds = layout.clouds.map(({ x, y, z, size, spin }) => {
    const material = kit.own(parts.cloud.material.clone())
    material.transparent = true
    const mesh = new Mesh(parts.cloud.geometry, material)
    mesh.position.set(x, y, z)
    mesh.rotation.y = spin
    mesh.scale.setScalar(size)
    group.add(mesh)
    return { mesh, material }
  })
  // 只留焦點後方（離鏡頭比目前站點遠）的雲：雲永遠飄在遠處，旋轉時靠鏡頭這一側的雲淡出，不會擋住站點
  const ahead = new Vector3()
  function update(eye, target) {
    ahead.set(target.x - eye.x, 0, target.z - eye.z).normalize()
    for (const { mesh, material } of clouds) {
      const beyond = (mesh.position.x - target.x) * ahead.x + (mesh.position.z - target.z) * ahead.z
      const opacity = Math.min(Math.max((beyond - CLOUD_FADE[0]) / (CLOUD_FADE[1] - CLOUD_FADE[0]), 0), 1)
      material.opacity = opacity
      mesh.visible = opacity > 0.01
    }
  }
  return { group, update }
}
