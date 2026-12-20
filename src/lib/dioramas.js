// 粉色等角微縮場景：每個模型自帶圓角厚底座（奶油頂面＋霧玫瑰色帶）與前方名牌，場景內有道路、草地、路燈、樹與小人
// 造型參考使用者提供的微縮插畫：飯店、豫園、陸家嘴、浦東機場、東方明珠、遊樂園、火車站、咖啡餐廳、七里山塘、西園寺、寒山寺
// - 只用 three 內建幾何組成，依材質合併（bake）後每個模型只有十幾個網格
// - 細小零件（窗格、車道線、小人）不加描邊，避免手機上變成一團線
// - 底座 2.3 × 2.3、頂面在 y = PLINTH_TOP；占地不超過站距（SPACING 2.9）
import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, Shape, SphereGeometry, TubeGeometry, Vector3 } from 'three'
import { ball, capsule, cone, cyl, puck, rbox, ring, vault } from './modelParts.js'

const SIZE = 2.3
export const PLINTH_TOP = 0.235

const box = (w, h, d) => new BoxGeometry(w, h, d)
const cap = (r, w = 18, h = 8) => new SphereGeometry(r, w, h, 0, Math.PI * 2, 0, Math.PI / 2) // 上半球（圓頂）

// 穿模檢查用的標記（scripts/check-clipping.mjs）：小物件函式以 tagged() 包起來，裡面加的零件都記下種類與編號
// 種類：prop（路燈、樹、盆栽等固定小物件）、building（獨立的一棟樓）、bridge（天橋、高架）、vehicle（車、公車、船）、person（小人）；
// 沒有標記的是建築主體與地面。prop／building／bridge 不可插進任何其他零件（比自己底部高不到一點的地面除外）
let TAG = null
let TAG_SERIAL = 0
const tagged = (kind, fn) => (...args) => {
  const previous = TAG
  TAG = { kind, id: (TAG_SERIAL += 1) }
  try {
    return fn(...args)
  } finally {
    TAG = previous
  }
}
// 帶有額外資料的標記（車道線、斑馬線、跑道頭標線）：withTag({ kind, ... }, () => { ... })
function withTag(tag, fn) {
  const previous = TAG
  TAG = { ...tag, id: (TAG_SERIAL += 1) }
  try {
    return fn()
  } finally {
    TAG = previous
  }
}
const mark = (list) => {
  if (TAG && list.length) list[list.length - 1].tag = TAG
}

// 把組裝器的 y 原點移到底座頂面；fine() 為不加描邊的細小零件
function lifted(b, dy) {
  const add = (geometry, token, [x = 0, y = 0, z = 0] = [], rotation, scale, outline) => {
    b.add(geometry, token, [x, y + dy, z], rotation, scale, outline)
    mark(b.parts)
  }
  return {
    add,
    fine: (geometry, token, position, rotation, scale) => add(geometry, token, position, rotation, scale, false),
    strut: (from, to, radius, token, outline) => {
      b.strut([from[0], from[1] + dy, from[2]], [to[0], to[1] + dy, to[2]], radius, token, outline)
      mark(b.parts)
    },
    // 會動的零件：支點以場景座標表示，子組裝器裡的零件以支點為原點（orbit 的圓心也一起抬高）
    rig: ([x, y, z], motion) => {
      const sub = b.rig([x, y + dy, z], motion.center ? { ...motion, center: [motion.center[0], motion.center[1] + dy] } : motion)
      mark(b.rigs)
      return lifted(sub, 0)
    },
  }
}

// 圓角厚底座＋名牌（名牌的字由 buildPlaceholder 以貼圖畫上）
function plinth(b, label) {
  b.add(rbox(SIZE, 0.13, SIZE, 0.12), 'cream', [0, 0.065, 0])
  b.add(rbox(SIZE - 0.03, 0.05, SIZE - 0.03, 0.04), 'dusty', [0, 0.15, 0], [0, 0, 0], 1, false)
  b.add(rbox(SIZE - 0.07, 0.07, SIZE - 0.07, 0.05), 'boardTop', [0, 0.2, 0])
  const plate = { text: label, width: 0.82, height: 0.17, position: [SIZE * 0.17, 0.115, SIZE / 2 + 0.035] }
  b.add(rbox(plate.width + 0.06, plate.height + 0.05, 0.05, 0.03), 'cream', [plate.position[0], plate.position[1], SIZE / 2 + 0.005])
  b.plate = plate
  b.ownBase = true
  return lifted(b, PLINTH_TOP)
}

// ---------- 小物件 ----------
const lamp = tagged('prop', function lamp(L, x, z, height = 0.34) {
  L.fine(cyl(0.008, 0.012, height, 6), 'roofDeep', [x, height / 2, z])
  L.fine(ball(0.022, 8, 6), 'lamp', [x, height + 0.01, z]) // 燈罩：入夜後亮起
})
const bloom = tagged('prop', function bloom(L, [x, z], size = 1, token = 'blossom') {
  L.fine(cyl(0.018 * size, 0.026 * size, 0.2 * size, 6), 'roofDeep', [x, 0.1 * size, z])
  L.add(ball(0.11 * size, 12, 8), token, [x, 0.25 * size, z])
  L.add(ball(0.08 * size, 10, 8), token, [x + 0.07 * size, 0.2 * size, z + 0.04 * size])
  L.add(ball(0.07 * size, 10, 8), token, [x - 0.06 * size, 0.32 * size, z - 0.02 * size])
})
const shrub = tagged('prop', function shrub(L, [x, z], size = 1, token = 'green') {
  L.fine(ball(0.06 * size, 10, 8), token, [x, 0.045 * size, z], [0, 0, 0], [1, 0.75, 1])
})
const PEOPLE = ['roofDeep', 'pinkDeep', 'window', 'rose']
// 小人：點一下時來回散步（方向與步調依序錯開）；第三個值為站立高度（站在廣場上時）
const people = tagged('person', function people(L, spots) {
  spots.forEach(([x, z, y = 0], index) => {
    const along = index % 2 ? [0, 1] : [1, 0]
    const P = L.rig([x, y, z], { type: 'walk', dir: index % 3 ? along : along.map((v) => -v), amp: 0.06 + (index % 3) * 0.015, laps: 1 + (index % 2), steps: 14 + (index % 3) * 2 })
    P.fine(capsule(0.012, 0.03), PEOPLE[index % PEOPLE.length], [0, 0.03, 0])
    P.fine(ball(0.012, 8, 6), 'cream', [0, 0.068, 0])
  })
})
// 車道虛線（沿 x 或沿 z）
function dashes(L, fixed, from, to, alongX = true, step = 0.2) {
  withTag({ kind: 'lane', alongX, fixed, from, to }, () => {
    for (let t = from; t <= to + 1e-6; t += step) L.fine(box(alongX ? 0.09 : 0.02, 0.004, alongX ? 0.02 : 0.09), 'white', alongX ? [t, 0.014, fixed] : [fixed, 0.014, t])
  })
}
// 斑馬線：白色條紋與車流方向平行（沿著馬路的方向較長），一條一條排過整個路面寬度，行人沿垂直方向過馬路
// alongX = 馬路沿 x 方向；width = 路面寬度（條紋排滿這個寬度，兩側各留一點）；length = 條紋長度（斑馬線的寬度）
// 一律用這個函式畫斑馬線（scripts/check-clipping.mjs 會檢查：沒有用 zebra() 的條紋組視為錯誤，斑馬線方向要和附近的車道線一致）
function zebra(L, [x, z], alongX, width, length = 0.14) {
  const count = Math.max(3, Math.floor((width - 0.04) / 0.055))
  const gap = (width - 0.04) / count
  withTag({ kind: 'zebra', alongX, at: [x, z], width }, () => {
    for (let i = 0; i < count; i += 1) {
      const t = -(width - 0.04) / 2 + gap * (i + 0.5)
      L.fine(box(alongX ? length : gap * 0.55, 0.004, alongX ? gap * 0.55 : length), 'white', alongX ? [x, 0.015, z + t] : [x + t, 0.015, z])
    }
  })
}
// 車與公車：drive = [往後最多, 往前最多]（沿車頭方向、相對目前位置）時，點一下會沿著道路開一圈
const driving = (angle, drive) => (drive ? { type: 'drive', dir: [Math.cos(angle), -Math.sin(angle)], min: drive[0], max: drive[1] } : null)
function vehicle(L, [x, z], angle, drive) {
  const motion = driving(angle, drive)
  return motion ? [L.rig([x, 0, z], motion), 0, 0] : [L, x, z]
}
const car = tagged('vehicle', function car(L, [x, z], angle = 0, token = 'pinkSoft', drive) {
  const [V, vx, vz] = vehicle(L, [x, z], angle, drive)
  V.add(rbox(0.17, 0.05, 0.09, 0.02), token, [vx, 0.04, vz], [0, angle, 0])
  V.fine(rbox(0.09, 0.04, 0.08, 0.015), 'white', [vx, 0.08, vz], [0, angle, 0])
})
const bus = tagged('vehicle', function bus(L, [x, z], angle = 0, drive) {
  const [V, vx, vz] = vehicle(L, [x, z], angle, drive)
  V.add(rbox(0.36, 0.11, 0.12, 0.03), 'cream', [vx, 0.07, vz], [0, angle, 0])
  V.fine(box(0.34, 0.035, 0.125), 'window', [vx, 0.09, vz], [0, angle, 0])
  V.fine(box(0.365, 0.02, 0.125), 'dusty', [vx, 0.04, vz], [0, angle, 0])
})
// 一排窗戶：沿 x 方向（面向 +z，face = 牆面 z）或沿 z 方向（面向 ±x）
function windowRow(L, { y, count, span, center, face, alongX = true, w = 0.07, h = 0.1, token = 'window' }) {
  for (let i = 0; i < count; i += 1) {
    const t = center - span / 2 + (span / count) * (i + 0.5)
    L.fine(box(alongX ? w : 0.012, h, alongX ? 0.012 : w), token, alongX ? [t, y, face] : [face, y, t])
  }
}

// ---------- 中式屋頂：四坡曲面感（四角錐壓扁）＋出簷板＋屋脊＋翹角 ----------
function chineseRoof(L, [x, y, z], w, d, h, rotY = 0, token = 'roof') {
  const c = Math.cos(rotY)
  const s = Math.sin(rotY)
  const local = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c]
  L.add(rbox(w, 0.035, d, 0.015), 'roofDeep', [x, y, z], [0, rotY, 0])
  // 四角錐先轉 45° 讓四個角落在對角線上，再縮放成長方形（先縮放再轉會變成菱形）
  L.add(cone(1, 1, 4).rotateY(Math.PI / 4), token, [x, y + h / 2 + 0.015, z], [0, rotY, 0], [(w / Math.SQRT2) * 0.98, h, (d / Math.SQRT2) * 0.98])
  L.add(rbox(w * 0.42, 0.04, 0.04, 0.015), 'roofDeep', [x, y + h * 0.98, z], [0, rotY, 0])
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const [px, pz] = local(sx * w * 0.5, sz * d * 0.5)
      L.fine(cone(0.022, 0.1, 6), 'roofDeep', [px, y + 0.04, pz], [sz * 0.7, 0, -sx * 0.7])
    }
  }
}
// 中式殿堂：牆＋朱柱＋窗＋屋頂；回傳屋頂頂端高度
function hall(L, [x, z], w, d, h, rotY = 0, roofScale = 1.28) {
  L.add(rbox(w, h, d, 0.02), 'wall', [x, h / 2, z], [0, rotY, 0])
  const c = Math.cos(rotY)
  const s = Math.sin(rotY)
  for (let i = 0; i <= 4; i += 1) {
    const lx = -w / 2 + (w / 4) * i
    const lz = d / 2 + 0.03
    L.fine(cyl(0.014, 0.016, h, 6), 'roofDeep', [x + lx * c + lz * s, h / 2, z - lx * s + lz * c])
  }
  for (let i = 0; i < 4; i += 1) {
    const lx = -w / 2 + (w / 4) * (i + 0.5)
    const lz = d / 2 + 0.004
    L.fine(box(w / 4 - 0.05, h * 0.5, 0.01), 'window', [x + lx * c + lz * s, h * 0.52, z - lx * s + lz * c], [0, rotY, 0])
  }
  chineseRoof(L, [x, h, z], w * roofScale, d * 1.4, Math.min(w, d) * 0.5, rotY)
  return h + Math.min(w, d) * 0.5
}

// ---------- 飯店 ----------
function hotel(b) {
  const L = plinth(b, '住宿飯店')
  L.fine(box(2.16, 0.012, 2.16), 'road', [0, 0.006, 0])
  dashes(L, 0.93, -0.38, 0.9)
  dashes(L, 0.93, -0.9, 0.9, false)
  // 人行廣場往前延伸成門前廣場（噴水池、行人都在廣場上），道路只留右側與前方，車輛不會碰到
  L.add(rbox(1.8, 0.045, 1.72, 0.04), 'stone', [-0.15, 0.03, -0.07])
  zebra(L, [-0.6, 0.935], true, 0.28) // 前方馬路（z 0.79～1.08）的斑馬線
  const base = 0.05
  const H = 1.5
  const floors = [0.27, 0.21, 0.21, 0.21, 0.21, 0.21]
  // 兩翼＋後棟＋前方八角塔
  const wings = [-0.44, 0.44]
  for (const x of wings) L.add(rbox(0.56, H, 1.02, 0.03), 'wall', [x, base + H / 2, -0.28])
  L.add(rbox(0.5, H, 0.6, 0.03), 'wall', [0, base + H / 2, -0.5])
  L.add(new CylinderGeometry(0.31, 0.31, H, 8), 'wall', [0, base + H / 2, -0.06], [0, Math.PI / 8, 0])
  // 每層色帶、窗戶與陽台
  let y = base
  floors.forEach((height, floor) => {
    const mid = y + height * 0.55
    for (const x of wings) {
      windowRow(L, { y: mid, count: 3, span: 0.48, center: x, face: 0.235, w: 0.055, h: floor ? 0.095 : 0.14 })
      windowRow(L, { y: mid, count: 4, span: 0.9, center: -0.28, face: x + Math.sign(x) * 0.285, alongX: false, w: 0.055, h: floor ? 0.095 : 0.14 })
      if (floor) for (let i = 0; i < 3; i += 1) L.fine(box(0.11, 0.015, 0.05), 'white', [x - 0.16 + i * 0.16, y + 0.03, 0.255])
    }
    for (let i = -1; i <= 1; i += 1) {
      const angle = (i * Math.PI) / 4
      L.fine(box(0.09, floor ? 0.1 : 0.16, 0.012), floor ? 'window' : 'gold', [Math.sin(angle) * 0.29, mid, -0.06 + Math.cos(angle) * 0.29], [0, angle, 0])
    }
    y += height
    if (floor < floors.length - 1) {
      for (const x of wings) L.fine(box(0.58, 0.02, 1.04), 'dusty', [x, y, -0.28])
      L.fine(new CylinderGeometry(0.325, 0.325, 0.02, 8), 'dusty', [0, y, -0.06], [0, Math.PI / 8, 0])
    }
  })
  // 一樓粉色拱形遮陽篷
  for (const x of wings) for (let i = 0; i < 3; i += 1) L.fine(vault(0.045, 0.12), 'roof', [x - 0.16 + i * 0.16, 0.24, 0.265], [0, 0, 0], [1, 1, 1.4])
  // 大門雨棚
  L.add(rbox(0.42, 0.04, 0.22, 0.015), 'dusty', [0, 0.36, 0.33])
  for (const x of [-0.17, 0.17]) L.fine(cyl(0.012, 0.012, 0.31, 6), 'gold', [x, 0.2, 0.42])
  // 屋頂：女兒牆、頂樓小屋、花架、泳池、盆栽
  const top = base + H
  for (const x of wings) L.add(rbox(0.6, 0.05, 1.06, 0.02), 'dusty', [x, top + 0.02, -0.28])
  L.add(rbox(0.54, 0.05, 0.64, 0.02), 'dusty', [0, top + 0.02, -0.5])
  L.add(new CylinderGeometry(0.33, 0.33, 0.05, 8), 'dusty', [0, top + 0.02, -0.06], [0, Math.PI / 8, 0])
  L.add(rbox(0.42, 0.2, 0.34, 0.02), 'wall', [0, top + 0.14, -0.42])
  L.add(rbox(0.46, 0.035, 0.38, 0.015), 'roof', [0, top + 0.255, -0.42])
  for (const x of [-0.1, 0.1]) L.fine(box(0.07, 0.1, 0.01), 'window', [x, top + 0.13, -0.245])
  for (const [px, pz] of [[-0.6, -0.62], [-0.3, -0.62], [-0.6, -0.36], [-0.3, -0.36]]) L.fine(cyl(0.01, 0.01, 0.18, 6), 'white', [px, top + 0.13, pz])
  for (let i = 0; i < 4; i += 1) L.fine(box(0.34, 0.012, 0.02), 'white', [-0.45, top + 0.22, -0.66 + i * 0.1])
  L.fine(box(0.34, 0.02, 0.44), 'water', [0.44, top + 0.05, -0.36])
  for (const [px, pz] of [[-0.62, -0.05], [-0.28, 0.12], [0.3, 0.12], [0.62, 0.1], [0.62, -0.68]]) L.fine(ball(0.05, 10, 8), 'green', [px, top + 0.07, pz])
  // 門前廣場上的圓形噴水池（在雨棚與前方道路之間，不佔車道）
  const fz = 0.62
  L.add(puck(0.16, 0.035, 0.015), 'grass', [0, 0.05, fz])
  L.add(puck(0.11, 0.045, 0.018), 'stone', [0, 0.07, fz])
  L.fine(puck(0.085, 0.02, 0.01), 'water', [0, 0.1, fz])
  L.fine(cyl(0.016, 0.024, 0.1, 8), 'white', [0, 0.14, fz])
  L.fine(cyl(0.05, 0.034, 0.02, 12), 'white', [0, 0.19, fz])
  L.rig([0, 0.22, fz], { type: 'bob', times: 8, height: 0.05 }).fine(ball(0.022, 8, 6), 'water', [0, 0, 0])
  // 路燈、樹都在廣場邊緣；右側公車道（x≈0.86）與前方車道（z≈0.85）保持淨空
  for (const [lx, lz] of [[-0.95, 0.35], [0.7, 0.35], [-0.95, -0.85], [0.7, -0.85], [-0.4, 0.74], [0.4, 0.74]]) lamp(L, lx, lz)
  for (const [tx, tz] of [[-0.95, 0.05], [-0.92, 0.62], [-0.95, -0.5]]) bloom(L, [tx, tz], 0.8)
  car(L, [-0.2, 0.86], 0, 'pinkSoft', [-0.75, 1.1])
  bus(L, [0.88, 0.62], Math.PI / 2, [-0.2, 1.35])
  people(L, [[-0.3, 0.56, 0.05], [0.3, 0.58, 0.05], [0.56, 0.66, 0.05], [-0.6, 0.6, 0.05], [0.6, 0.5, 0.05]])
}

// ---------- 豫園 ----------
function yuGarden(b) {
  const L = plinth(b, '豫園')
  L.fine(box(2.16, 0.012, 2.16), 'grass', [0, 0.006, 0])
  // 圍牆（白牆＋深玫瑰瓦頂），正面留月洞門
  const wall = (x1, z1, x2, z2) => {
    const length = Math.hypot(x2 - x1, z2 - z1)
    const angle = Math.atan2(z2 - z1, x2 - x1)
    L.add(box(length, 0.16, 0.06), 'wall', [(x1 + x2) / 2, 0.08, (z1 + z2) / 2], [0, -angle, 0])
    L.add(rbox(length + 0.04, 0.035, 0.11, 0.012), 'roofDeep', [(x1 + x2) / 2, 0.175, (z1 + z2) / 2], [0, -angle, 0])
  }
  const e = 1.0
  wall(-e, -e, e, -e)
  wall(-e, -e, -e, e)
  wall(e, -e, e, e)
  wall(-e, e, 0.12, e)
  wall(0.42, e, e, e)
  L.add(box(0.3, 0.26, 0.08), 'wall', [0.27, 0.13, e])
  L.add(rbox(0.36, 0.04, 0.13, 0.015), 'roofDeep', [0.27, 0.27, e])
  L.fine(new CylinderGeometry(0.075, 0.075, 0.085, 20), 'stone', [0.27, 0.11, e], [Math.PI / 2, 0, 0])
  // 主樓：三層重簷
  const [px, pz] = [-0.12, -0.5]
  L.add(rbox(1.08, 0.08, 0.66, 0.03), 'stone', [px, 0.04, pz])
  let y = 0.08
  for (const [w, d, h, rw, rd, rh] of [[0.9, 0.48, 0.3, 1.2, 0.78, 0.2], [0.66, 0.4, 0.24, 0.96, 0.64, 0.19], [0.42, 0.3, 0.2, 0.68, 0.5, 0.24]]) {
    L.add(rbox(w, h, d, 0.02), 'wall', [px, y + h / 2, pz])
    for (let i = 0; i <= 4; i += 1) L.fine(cyl(0.013, 0.015, h, 6), 'roofDeep', [px - w / 2 + (w / 4) * i, y + h / 2, pz + d / 2 + 0.02])
    windowRow(L, { y: y + h * 0.55, count: 4, span: w * 0.9, center: px, face: pz + d / 2 + 0.006, w: w / 6, h: h * 0.45 })
    chineseRoof(L, [px, y + h, pz], rw, rd, rh)
    y += h + rh * 0.55
  }
  L.fine(cyl(0.012, 0.02, 0.14, 6), 'gold', [px, y + 0.15, pz])
  L.fine(ball(0.03, 10, 8), 'gold', [px, y + 0.24, pz])
  // 兩側廂房與前方小亭
  hall(L, [-0.68, 0.05], 0.62, 0.34, 0.26, Math.PI / 2)
  hall(L, [0.66, -0.25], 0.56, 0.32, 0.24, -Math.PI / 2)
  for (const [qx, qz] of [[0.52, 0.48], [0.8, 0.48], [0.52, 0.74], [0.8, 0.74]]) L.fine(cyl(0.012, 0.012, 0.22, 6), 'roofDeep', [qx, 0.11, qz])
  L.add(rbox(0.32, 0.03, 0.32, 0.01), 'stone', [0.66, 0.015, 0.61])
  chineseRoof(L, [0.66, 0.22, 0.61], 0.46, 0.46, 0.2)
  // 池塘、九曲橋、荷葉、假山
  L.add(puck(0.46, 0.025, 0.012), 'water', [-0.05, 0.004, 0.32], [0, 0, 0], [1, 1, 0.72], false)
  for (const [lx, lz] of [[-0.3, 0.25], [0.15, 0.45], [-0.15, 0.5], [0.22, 0.2]]) L.fine(new CylinderGeometry(0.035, 0.035, 0.006, 10), 'green', [lx, 0.035, lz])
  const zig = [[-0.38, 0.3, 0.5], [-0.12, 0.38, -0.5], [0.14, 0.3, 0.5]]
  for (const [x, z, angle] of zig) {
    L.add(rbox(0.3, 0.03, 0.09, 0.01), 'white', [x, 0.07, z], [0, angle, 0])
    for (const side of [-1, 1]) L.fine(box(0.3, 0.035, 0.01), 'stone', [x - Math.sin(angle) * 0.045 * side, 0.1, z + Math.cos(angle) * 0.045 * side * -1], [0, angle, 0])
  }
  L.add(vault(0.08, 0.1), 'white', [0.36, 0.03, 0.18], [0, Math.PI / 2, 0], [1, 1, 1.6])
  for (const [rx, rz, s] of [[-0.86, -0.78, 1], [-0.42, 0.7, 0.8], [0.4, 0.05, 0.7], [-0.82, 0.62, 0.9], [0.86, 0.22, 0.7]]) {
    L.add(ball(0.09 * s, 7, 5), 'stone', [rx, 0.07 * s, rz], [0.4, rx * 3, 0.2], [1, 1.4, 0.9])
    L.add(ball(0.06 * s, 7, 5), 'creamDeep', [rx + 0.07 * s, 0.05 * s, rz + 0.04], [0.2, 0, 0.5])
  }
  for (const [tx, tz, token] of [[-0.86, -0.52, 'blossom'], [0.86, -0.82, 'green'], [-0.62, 0.84, 'blossom'], [0.3, -0.86, 'green']]) bloom(L, [tx, tz], 0.85, token)
  for (const [sx, sz] of [[-0.2, 0.84], [0.0, 0.85], [0.6, 0.3], [-0.6, 0.55], [0.84, 0.9]]) shrub(L, [sx, sz])
  people(L, [[0.27, 0.88], [-0.2, -0.08], [0.25, -0.06]])
}

// ---------- 陸家嘴 ----------
// 環球金融中心：上窄下寬、頂部有梯形開口（開瓶器）
function bottleOpener(height, bottom, top, depth) {
  const shape = new Shape()
  shape.moveTo(-bottom / 2, 0)
  shape.lineTo(bottom / 2, 0)
  shape.lineTo(top / 2, height)
  shape.lineTo(-top / 2, height)
  shape.closePath()
  const hole = new Shape()
  const [y0, y1] = [height * 0.84, height * 0.94]
  hole.moveTo(-top * 0.3, y0)
  hole.lineTo(top * 0.3, y0)
  hole.lineTo(top * 0.24, y1)
  hole.lineTo(-top * 0.24, y1)
  hole.closePath()
  shape.holes.push(hole)
  return new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 }).translate(0, 0, -depth / 2)
}
// 上海中心：錐形漸縮並扭轉
function twistedTower(height, bottom, top, turn) {
  const geometry = new CylinderGeometry(top, bottom, height, 9, 18)
  const position = geometry.attributes.position
  for (let i = 0; i < position.count; i += 1) {
    const y = position.getY(i)
    const angle = ((y + height / 2) / height) * turn
    const [x, z] = [position.getX(i), position.getZ(i)]
    position.setXYZ(i, x * Math.cos(angle) - z * Math.sin(angle), y + height / 2, x * Math.sin(angle) + z * Math.cos(angle))
  }
  geometry.computeVertexNormals()
  return geometry
}
// 方形高樓：樓身＋每層橫向窗帶＋屋頂設備
const tower = tagged('building', function tower(L, [x, z], w, d, h, token = 'dusty', band = 'window') {
  L.add(rbox(w, h, d, 0.02), token, [x, h / 2, z])
  for (let y = 0.12; y < h - 0.05; y += 0.1) L.fine(box(w + 0.006, 0.035, d + 0.006), band, [x, y, z])
  L.add(rbox(w * 0.7, 0.06, d * 0.7, 0.015), 'wall', [x, h + 0.03, z])
})
function skyline(b) {
  const L = plinth(b, '陸家嘴')
  L.fine(box(2.16, 0.012, 2.16), 'road', [0, 0.006, 0])
  // 綠地街廓
  // 後方是一整片綠地（三大地標在上面），前方是左右兩塊；馬路：中間橫向一條（z -0.1～0.25）、前方直向一條（x -0.2～0.24）
  for (const [gx, gz, gw, gd] of [[0, -0.55, 2.0, 0.9], [-0.6, 0.6, 0.8, 0.7], [0.62, 0.62, 0.76, 0.7]]) L.add(rbox(gw, 0.03, gd, 0.03), 'grass', [gx, 0.02, gz])
  // 圓環天橋與車道線：天橋跨過整個十字路口（橫向馬路 z -0.1～0.25、直向馬路 x -0.2～0.24），
  // 四根柱子只立在路口四個角的綠地上（斜 45° 方向），車道裡沒有柱子；橋面高 0.15，車子從底下開過不擦到
  const RING = { x: 0.02, z: 0.075, r: 0.34, y: 0.15 }
  withTag({ kind: 'bridge' }, () => {
    L.add(ring(RING.r, 0.05), 'road', [RING.x, RING.y, RING.z], [Math.PI / 2, 0, 0], [1, 1, 0.4])
    L.fine(ring(RING.r, 0.008), 'white', [RING.x, RING.y + 0.025, RING.z], [Math.PI / 2, 0, 0])
    for (let i = 0; i < 4; i += 1) {
      const angle = Math.PI / 4 + (i * Math.PI) / 2
      L.fine(cyl(0.015, 0.015, RING.y - 0.02, 6), 'wall', [RING.x + Math.cos(angle) * RING.r, (RING.y - 0.02) / 2, RING.z + Math.sin(angle) * RING.r])
    }
  })
  dashes(L, 0.08, -1.0, -0.45)
  dashes(L, 0.08, 0.45, 1.0)
  dashes(L, 0.02, 0.5, 1.0, false)
  // 三大地標
  L.add(twistedTower(2.6, 0.24, 0.11, 1.3), 'skyGlass', [0.52, 0.03, -0.52])
  L.add(cone(0.11, 0.14, 9), 'roof', [0.52, 2.7, -0.52])
  L.add(bottleOpener(2.25, 0.4, 0.22, 0.26), 'dusty', [0.02, 0.03, -0.83], [0, 0.35, 0])
  const [jx, jz] = [-0.08, -0.48]
  for (let i = 0; i < 9; i += 1) {
    const w = 0.3 - i * 0.024
    L.add(rbox(w, 0.2, w, 0.03), i % 2 ? 'dusty' : 'wall', [jx, 0.13 + i * 0.19, jz])
  }
  L.add(cone(0.05, 0.36, 8), 'gold', [jx, 1.97, jz])
  // 其他高樓
  for (const [x, z, w, d, h, token] of [[-0.62, -0.62, 0.26, 0.26, 1.15, 'wall'], [-0.36, -0.86, 0.2, 0.2, 0.85, 'dusty'], [-0.75, -0.25, 0.22, 0.22, 0.75, 'dusty'], [0.82, -0.3, 0.24, 0.24, 1.3, 'dusty'], [0.84, -0.84, 0.2, 0.2, 0.8, 'wall'], [0.86, -0.57, 0.18, 0.18, 0.9, 'wall'], [0.72, 0.42, 0.26, 0.24, 1.0, 'dusty'], [0.45, 0.68, 0.22, 0.2, 0.55, 'wall'], [-0.8, 0.35, 0.22, 0.22, 0.6, 'wall']]) tower(L, [x, z], w, d, h, token)
  // 前方圓頂老建築
  L.add(rbox(0.42, 0.24, 0.3, 0.03), 'wall', [-0.52, 0.12, 0.66])
  for (let i = 0; i < 5; i += 1) L.fine(cyl(0.012, 0.012, 0.2, 6), 'white', [-0.7 + i * 0.09, 0.11, 0.82])
  L.add(cyl(0.12, 0.12, 0.08, 16), 'wall', [-0.52, 0.28, 0.66])
  L.add(cap(0.12), 'copper', [-0.52, 0.32, 0.66])
  // 行道樹與公車
  // 行道樹都種在綠地邊上、不伸進馬路；公車停在直向馬路的左側車道
  for (let i = 0; i < 3; i += 1) shrub(L, [-0.55 + i * 0.12, -0.2], 1.1)
  for (let i = 0; i < 2; i += 1) shrub(L, [0.38 + i * 0.12, 0.36], 1.1)
  for (const [tx, tz] of [[-0.9, 0.85], [0.92, 0.9]]) bloom(L, [tx, tz], 0.7, 'green')
  bus(L, [-0.09, 0.75], -Math.PI / 2)
  car(L, [-0.2, -0.01], 0, 'white', [-0.75, 1.15])
  car(L, [0.13, 0.62], Math.PI / 2, 'pinkSoft', [-0.3, 0.55])
  people(L, [[-0.35, 0.4, 0.035], [-0.8, 0.6, 0.035], [0.85, 0.6, 0.035]])
}

// ---------- 機場 ----------
// fly：這架飛機另外做成會動的小群組（airportScene 的 PLANE_TRIP：點一下起飛離開、再點一下降落回來）
function plane(L0, [x0, z0], angle, size = 1, fly = null) {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const L = fly ? L0.rig([x0, 0, z0], fly) : L0
  const [x, z] = fly ? [0, 0] : [x0, z0]
  const at = (lx, ly, lz) => [x + (lx * c + lz * s) * size, ly * size, z + (-lx * s + lz * c) * size]
  L.add(capsule(0.045, 0.46), 'white', at(0, 0.09, 0), [0, angle, Math.PI / 2], size)
  for (const side of [-1, 1]) {
    L.add(rbox(0.09, 0.012, 0.28, 0.005), 'white', at(-0.02, 0.08, side * 0.13), [0, angle - side * 0.45, 0], size)
    L.add(rbox(0.04, 0.01, 0.1, 0.004), 'white', at(-0.24, 0.12, side * 0.05), [0, angle - side * 0.5, 0], size)
  }
  L.add(rbox(0.08, 0.1, 0.012, 0.005), 'roof', at(-0.23, 0.17, 0), [0, angle, -0.3], size)
  for (const side of [-1, 1]) L.fine(cyl(0.022, 0.022, 0.07, 10), 'dusty', at(0.04, 0.06, side * 0.12), [0, angle, Math.PI / 2], size)
  L.fine(box(0.3, 0.012, 0.106), 'roof', at(0, 0.09, 0), [0, angle, 0], size)
}
// 停機位那架飛機的航線（相對停機位的位移）。停機時機頭朝航廈（−z），和真實機場一樣機頭進、推出離開
// 跑道在前方（z = RUNWAY_Z），由左往右起降。yaw：0 機頭朝 −z（航廈）、−π/2 朝 +x、π/2 朝 −x
const GATE = [0.1, 0.52]
const RUNWAY_Z = 0.97
const QUARTER = Math.PI / 2
const PLANE_TRIP = (() => {
  const dz = RUNWAY_Z - GATE[1]
  const key = (t, x, y, z, yaw, extra = {}) => ({ t, at: [x, y, z], yaw, pitch: 0, alpha: 1, ease: 'inout', ...extra })
  return {
    type: 'plane',
    nose: -1, // 機頭朝 −z
    ms: 7500,
    // 起飛：推出停機位（邊退邊轉向左）→ 滑上跑道左端 → 掉頭 → 加速滑跑、拉起、爬升遠去
    depart: [
      key(0, 0, 0, 0, 0),
      key(0.16, 0, 0, 0.22, QUARTER),
      key(0.26, -0.2, 0, dz, QUARTER),
      key(0.4, -0.95, 0, dz, QUARTER),
      key(0.52, -0.95, 0, dz, -QUARTER),
      key(0.74, 0.35, 0, dz, -QUARTER, { ease: 'in' }),
      key(0.84, 0.95, 0.18, dz, -QUARTER, { pitch: 0.32, ease: 'linear' }),
      key(1, 1.7, 0.85, dz, -QUARTER, { pitch: 0.32, alpha: 0, ease: 'linear' }),
    ],
    // 降落：從左上方進場 → 著陸減速 → 轉向航廈 → 機頭朝前滑進停機位、慢慢停好
    arrive: [
      key(0, -2.0, 0.85, dz, -QUARTER, { pitch: -0.08, alpha: 0 }),
      key(0.14, -1.45, 0.42, dz, -QUARTER, { pitch: -0.08, ease: 'linear' }),
      key(0.3, -0.85, 0, dz, -QUARTER, { pitch: 0.06, ease: 'linear' }),
      key(0.5, 0, 0, dz, -QUARTER, { ease: 'out' }),
      key(0.62, 0, 0, dz - 0.04, 0),
      key(0.84, 0, 0, 0.1, 0),
      key(1, 0, 0, 0, 0),
    ],
  }
})()

function airportScene(label) {
  return (b) => {
    const L = plinth(b, label)
    L.fine(box(2.16, 0.012, 2.16), 'road', [0, 0.006, 0])
    L.add(rbox(2.1, 0.02, 0.34, 0.02), 'grass', [0, 0.012, -0.9])
    // 停機坪標線
    for (const x of [-0.6, 0, 0.6]) L.fine(box(0.02, 0.004, 0.55), 'white', [x, 0.014, 0.32])
    // 前方跑道：深色路面、中心虛線、兩端跑道頭標線（與跑道同向的白色條紋）與邊燈
    L.add(rbox(2.12, 0.014, 0.26, 0.01), 'tarmac', [0, 0.014, RUNWAY_Z], [0, 0, 0], 1, false)
    dashes(L, RUNWAY_Z, -0.7, 0.7, true, 0.16)
    withTag({ kind: 'runway' }, () => {
      for (const end of [-1, 1]) for (let i = 0; i < 5; i += 1) L.fine(box(0.08, 0.004, 0.022), 'white', [end * 0.93, 0.023, RUNWAY_Z - 0.09 + i * 0.045])
    })
    for (let i = 0; i < 9; i += 1) for (const side of [-1, 1]) L.fine(ball(0.012, 6, 4), 'gold', [-0.96 + i * 0.24, 0.024, RUNWAY_Z + side * 0.125])
    // 航廈：基座、玻璃帷幕、三段拱頂與肋條
    L.add(rbox(1.92, 0.3, 0.62, 0.03), 'wall', [0, 0.15, -0.38])
    L.add(box(1.86, 0.2, 0.02), 'skyGlass', [0, 0.17, -0.06])
    for (let i = 0; i <= 12; i += 1) L.fine(box(0.012, 0.22, 0.03), 'white', [-0.93 + i * 0.155, 0.17, -0.05])
    for (const x of [-0.63, 0, 0.63]) {
      L.add(vault(0.33, 0.74), 'cream', [x, 0.3, -0.38], [0, Math.PI / 2, 0], [1, 0.55, 0.95])
      for (let k = 0; k < 5; k += 1) L.fine(ring(0.31, 0.009, Math.PI), 'roof', [x, 0.3, -0.7 + k * 0.16], [0, 0, 0], [1, 0.58, 1])
      L.fine(box(0.6, 0.02, 0.02), 'roof', [x, 0.31, -0.02])
    }
    // 空橋
    for (const x of [-0.6, 0, 0.6]) {
      L.add(rbox(0.07, 0.07, 0.36, 0.02), 'wall', [x + 0.12, 0.2, 0.15], [0, -0.35, 0])
      L.fine(cyl(0.012, 0.012, 0.16, 6), 'roofDeep', [x + 0.18, 0.08, 0.3])
    }
    // 塔台
    // 飛機機頭朝航廈停靠空橋
    plane(L, [-0.5, 0.52], Math.PI / 2, 0.8)
    plane(L, [...GATE], Math.PI / 2, 0.8, PLANE_TRIP)
    plane(L, [0.7, 0.52], Math.PI / 2, 0.8)
    const [tx, tz] = [0.82, -0.82]
    L.add(cyl(0.06, 0.09, 1.0, 14), 'wall', [tx, 0.5, tz])
    L.add(cyl(0.13, 0.09, 0.07, 14), 'dusty', [tx, 1.03, tz])
    L.add(cyl(0.17, 0.13, 0.14, 14), 'skyGlass', [tx, 1.14, tz])
    L.add(cyl(0.19, 0.19, 0.04, 16), 'roof', [tx, 1.23, tz])
    L.add(cap(0.12), 'wall', [tx, 1.25, tz])
    L.fine(cyl(0.008, 0.012, 0.2, 6), 'gold', [tx, 1.45, tz])
    // 地勤車與路燈
    for (const [cx, cz, token] of [[-0.9, 0.15, 'white'], [-0.68, 0.15, 'pinkSoft'], [0.32, 0.2, 'white'], [-0.92, 0.66, 'pinkSoft']]) car(L, [cx, cz], 0, token)
    for (const [lx, lz] of [[-0.95, -0.05], [0.95, 0.0], [-0.3, 0.3], [0.32, 0.32]]) lamp(L, lx, lz, 0.3)
    for (let i = 0; i < 6; i += 1) shrub(L, [-0.9 + i * 0.3, -0.92], 1.1) // 右後角是塔台，不放樹叢
  }
}

// ---------- 東方明珠 ----------
function pearl(b) {
  const L = plinth(b, '東方明珠')
  L.fine(box(2.16, 0.012, 2.16), 'stone', [0, 0.006, 0])
  for (const [gx, gz] of [[-0.75, 0.72], [0.75, 0.72]]) L.add(rbox(0.5, 0.03, 0.5, 0.04), 'grass', [gx, 0.02, gz])
  // 圓形廣場台階
  L.add(puck(0.72, 0.035, 0.015), 'wall', [0, 0.01, 0.05])
  L.add(puck(0.58, 0.035, 0.015), 'dusty', [0, 0.04, 0.05])
  L.add(puck(0.46, 0.035, 0.015), 'wall', [0, 0.07, 0.05])
  // 後方兩棟弧形建築
  for (const side of [-1, 1]) {
    for (let k = 0; k < 5; k += 1) {
      const angle = side * (0.5 + k * 0.17)
      const [x, z] = [Math.sin(angle) * 0.85, 0.05 - Math.cos(angle) * 0.85]
      L.add(box(0.19, 0.3, 0.28), 'dusty', [x, 0.15, z], [0, -angle, 0])
      for (const yy of [0.1, 0.2]) L.fine(box(0.19, 0.04, 0.285), 'window', [x, yy, z], [0, -angle, 0])
      L.fine(box(0.2, 0.025, 0.3), 'wall', [x, 0.31, z], [0, -angle, 0])
    }
  }
  // 右前方玻璃球館
  L.add(cyl(0.22, 0.22, 0.08, 20), 'wall', [0.66, 0.04, 0.3])
  L.add(ball(0.22, 22, 14), 'copper', [0.66, 0.24, 0.3])
  for (const t of [-0.08, 0, 0.08]) L.fine(ring(0.215 * Math.cos(t * 4), 0.006), 'gold', [0.66, 0.24 + t * 2.2, 0.3], [Math.PI / 2, 0, 0])
  // 塔：三支斜腳、三根立柱、下球、五顆小球、上球、太空艙、天線
  const [cx, cz] = [0, 0.05]
  const base = 0.105
  L.add(puck(0.3, 0.06, 0.02), 'white', [cx, base, cz])
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2 + Math.PI / 6
    const [c, s] = [Math.cos(angle), Math.sin(angle)]
    L.strut([cx + c * 0.42, base, cz + s * 0.42], [cx + c * 0.12, base + 0.62, cz + s * 0.12], 0.04, 'wall')
    L.add(cyl(0.045, 0.05, 2.05, 10), 'wall', [cx + c * 0.1, base + 1.08, cz + s * 0.1])
  }
  const sphere = (y, r) => {
    L.add(ball(r, 26, 18), 'roof', [cx, base + y, cz])
    for (const t of [-0.45, -0.15, 0.15, 0.45]) L.fine(ring(r * Math.cos(Math.asin(t)) + 0.004, 0.008), 'window', [cx, base + y + t * r, cz], [Math.PI / 2, 0, 0])
    L.fine(ring(r + 0.008, 0.016), 'gold', [cx, base + y, cz], [Math.PI / 2, 0, 0])
  }
  sphere(0.82, 0.34)
  for (let i = 0; i < 5; i += 1) {
    const angle = (i / 5) * Math.PI * 2
    L.add(ball(0.06, 12, 10), 'roof', [cx + Math.cos(angle) * 0.13, base + 1.3 + (i % 2) * 0.13, cz + Math.sin(angle) * 0.13])
  }
  sphere(1.9, 0.23)
  L.add(cyl(0.045, 0.055, 0.24, 10), 'wall', [cx, base + 2.24, cz])
  L.add(ball(0.09, 14, 10), 'roof', [cx, base + 2.4, cz])
  L.fine(cyl(0.014, 0.04, 0.55, 8), 'gold', [cx, base + 2.75, cz])
  L.fine(ball(0.02, 8, 6), 'roofDeep', [cx, base + 3.03, cz])
  for (const [tx, tz] of [[-0.75, 0.6], [-0.88, 0.85], [0.85, 0.82], [0.94, -0.08], [-0.94, -0.1]]) bloom(L, [tx, tz], 0.8)
  for (const [sx, sz] of [[-0.62, 0.84], [0.62, 0.84], [0.5, 0.62]]) shrub(L, [sx, sz])
  // 行人：廣場台階外的前方步道，以及塔基周圍最上層的平台（站在平台頂面上，散步範圍不跨過台階）
  people(L, [[-0.3, 0.92], [0.28, 0.93], [0.0, 0.95], [-0.38, 0.05, 0.105], [0.0, 0.43, 0.105]])
}

// ---------- 遊樂園 ----------
function amusementPark(b) {
  const L = plinth(b, '遊樂園')
  L.fine(box(2.16, 0.012, 2.16), 'grass', [0, 0.006, 0])
  // 步道
  for (const [x, z, w, d, angle] of [[-0.35, 0.62, 0.22, 0.9, 0.6], [0.2, 0.25, 1.1, 0.2, -0.2], [0.55, 0.65, 0.2, 0.6, 0]]) L.add(rbox(w, 0.02, d, 0.02), 'stone', [x, 0.015, z], [0, angle, 0])
  // 圍欄
  for (let t = -1.0; t <= 1.0 + 1e-6; t += 0.1) {
    L.fine(box(0.012, 0.07, 0.012), 'white', [t, 0.035, -1.02])
    L.fine(box(0.012, 0.07, 0.012), 'white', [-1.02, 0.035, t])
    L.fine(box(0.012, 0.07, 0.012), 'white', [1.02, 0.035, t])
  }
  for (const [x, z, alongX] of [[0, -1.02, true], [-1.02, 0, false], [1.02, 0, false]]) L.fine(box(alongX ? 2.04 : 0.01, 0.01, alongX ? 0.01 : 2.04), 'white', [x, 0.06, z])
  // 摩天輪：A 字支架、雙輪圈、輪輻、16 個座艙、底部售票亭
  const [wx, wy, wz] = [0.38, 1.12, -0.38]
  const radius = 0.86
  for (const side of [-1, 1]) {
    const z = wz + side * 0.17
    L.strut([wx - 0.5, 0.02, z], [wx, wy, z], 0.03, 'wall')
    L.strut([wx + 0.5, 0.02, z], [wx, wy, z], 0.03, 'wall')
  }
  L.add(cyl(0.035, 0.035, 0.4, 10), 'gold', [wx, wy, wz], [Math.PI / 2, 0, 0])
  L.add(ball(0.07, 12, 10), 'gold', [wx, wy, wz])
  // 點一下：輪圈與輪輻轉一圈，座艙跟著公轉但保持直立
  const WHEEL = { turns: 1 }
  const wheel = L.rig([wx, wy, wz], { type: 'spin', axis: 'z', ...WHEEL })
  for (const side of [-1, 1]) {
    wheel.add(ring(radius, 0.022), 'dusty', [0, 0, side * 0.07])
    wheel.fine(ring(radius * 0.62, 0.012), 'white', [0, 0, side * 0.07])
  }
  for (let i = 0; i < 8; i += 1) wheel.fine(box(radius * 2, 0.012, 0.012), 'white', [0, 0, 0], [0, 0, (i * Math.PI) / 8])
  for (let i = 0; i < 16; i += 1) {
    const angle = (i / 16) * Math.PI * 2
    const [x, y] = [wx + Math.cos(angle) * radius, wy + Math.sin(angle) * radius]
    const cabin = L.rig([x, y, wz], { type: 'orbit', center: [wx, wy], radius, angle, ...WHEEL })
    cabin.fine(cyl(0.006, 0.006, 0.05, 4), 'gold', [0, -0.025, 0])
    cabin.add(rbox(0.08, 0.08, 0.09, 0.025), i % 2 ? 'roof' : 'blossom', [0, -0.09, 0])
    cabin.fine(box(0.082, 0.03, 0.092), 'window', [0, -0.085, 0])
  }
  L.add(rbox(0.36, 0.14, 0.2, 0.02), 'dusty', [wx, 0.07, wz + 0.32])
  L.add(rbox(0.4, 0.03, 0.24, 0.01), 'roof', [wx, 0.155, wz + 0.32])
  // 雲霄飛車：粉色軌道（雙軌）＋白色支柱＋小列車
  const curve = new CatmullRomCurve3(
    [[-0.85, 0.25, 0.1], [-0.85, 0.75, -0.45], [-0.55, 0.95, -0.8], [-0.15, 0.4, -0.75], [-0.1, 0.55, -0.35], [-0.35, 0.25, -0.1], [-0.55, 0.45, 0.25], [-0.75, 0.2, 0.4]].map(
      ([x, y, z]) => new Vector3(x, y, z),
    ),
    true,
  )
  for (const offset of [-0.025, 0.025]) {
    const rail = new TubeGeometry(curve, 120, 0.011, 6, true)
    L.add(rail, 'roof', [offset, 0, offset * 0.6], [0, 0, 0], 1, false)
  }
  for (let i = 0; i < 24; i += 1) {
    const point = curve.getPointAt(i / 24)
    L.fine(cyl(0.008, 0.01, point.y, 6), 'white', [point.x, point.y / 2, point.z])
  }
  // 小列車：點一下沿軌道跑兩圈
  for (let i = 0; i < 3; i += 1) {
    const at = 0.3 + i * 0.018
    const point = curve.getPointAt(at)
    L.rig([point.x, point.y + 0.04, point.z], { type: 'track', curve, at, laps: 2 }).add(rbox(0.07, 0.05, 0.07, 0.015), 'berry', [0, 0, 0])
  }
  // 旋轉木馬
  const [mx, mz] = [0.48, 0.55]
  L.add(puck(0.26, 0.05, 0.02), 'wall', [mx, 0.01, mz])
  // 點一下：整座木馬轉兩圈
  const spin = L.rig([mx, 0, mz], { type: 'spin', axis: 'y', turns: 2, dir: -1 })
  spin.add(cyl(0.025, 0.025, 0.3, 8), 'gold', [0, 0.2, 0])
  for (let i = 0; i < 6; i += 1) {
    const angle = (i / 6) * Math.PI * 2
    const [x, z] = [Math.cos(angle) * 0.18, Math.sin(angle) * 0.18]
    spin.fine(cyl(0.006, 0.006, 0.28, 4), 'gold', [x, 0.2, z])
    spin.fine(capsule(0.025, 0.05), i % 2 ? 'white' : 'blossom', [x, 0.13, z], [0, -angle, Math.PI / 2])
  }
  spin.add(cone(0.32, 0.17, 18), 'roof', [0, 0.43, 0])
  for (let i = 0; i < 12; i += 1) {
    const angle = (i / 12) * Math.PI * 2
    spin.fine(ball(0.025, 8, 6), i % 2 ? 'white' : 'roof', [Math.cos(angle) * 0.3, 0.34, Math.sin(angle) * 0.3])
  }
  spin.fine(ball(0.03, 8, 6), 'gold', [0, 0.54, 0])
  // 入口拱門
  const [gx, gz] = [-0.55, 0.88]
  for (const side of [-1, 1]) L.add(rbox(0.08, 0.32, 0.08, 0.02), 'dusty', [gx + side * 0.2, 0.16, gz])
  L.add(vault(0.2, 0.08), 'roof', [gx, 0.32, gz], [0, 0, 0], [1, 0.6, 1])
  L.add(rbox(0.3, 0.08, 0.03, 0.01), 'cream', [gx, 0.36, gz + 0.05])
  for (const [tx, tz] of [[-0.92, -0.85], [-0.92, 0.68], [0.92, 0.1], [0.9, 0.86], [-0.05, 0.82], [0.0, -0.9]]) bloom(L, [tx, tz], 0.75)
  for (const [sx, sz] of [[0.2, 0.55], [-0.2, 0.0], [0.85, 0.42]]) shrub(L, [sx, sz])
  // 遊客站在步道上（步道頂面 0.025），散步範圍不離開步道
  people(L, [[-0.35, 0.62, 0.025], [-0.2, 0.17, 0.025], [0.2, 0.25, 0.025], [-0.46, 0.45, 0.025], [-0.24, 0.79, 0.025], [0.0, 0.21, 0.025]])
}

// ---------- 武康大樓 ----------
// 楔形（熨斗形）平面：圓弧船頭朝左前方，長立面朝前、短立面在右、斜立面在後
// 整棟轉 WUKANG_TURN，讓船頭在鏡頭左前方、長立面面向鏡頭（和參考圖同一個角度）
const WUKANG_NOSE = { x: -0.66, z: 0.03, r: 0.14 }
const WUKANG_TURN = 0.7
// 平面縮小到 WUKANG_SCALE 並往前挪 WUKANG_SHIFT，整棟落在前後兩條馬路之間的人行道街廓裡（不壓到車道）
const WUKANG_SCALE = 0.82
const WUKANG_SHIFT = 0.05
const turn = ([x, z]) => [
  (x * Math.cos(WUKANG_TURN) + z * Math.sin(WUKANG_TURN)) * WUKANG_SCALE,
  (-x * Math.sin(WUKANG_TURN) + z * Math.cos(WUKANG_TURN)) * WUKANG_SCALE + WUKANG_SHIFT,
]
function wukangOutline(inset = 0) {
  const { x, z, r } = WUKANG_NOSE
  const points = [[x, z + r - inset], [0.74 - inset, 0.2 - inset], [0.74 - inset, -0.46 + inset], [x, z - r + inset]]
  for (let i = 1; i < 12; i += 1) {
    const angle = Math.PI / 2 + (i / 12) * Math.PI // 從後方繞過左邊到前方
    points.push([x + Math.cos(angle) * (r - inset), z - Math.sin(angle) * (r - inset)])
  }
  return points.map(turn)
}
// 平面多邊形（x, z）往上擠出高度 h
function prism(points, h) {
  const shape = new Shape()
  points.forEach(([x, z], index) => (index ? shape.lineTo(x, -z) : shape.moveTo(x, -z)))
  shape.closePath()
  return new ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 4 }).rotateX(-Math.PI / 2)
}
// 沿著平面外框每一段放窗戶（法線朝外，outward 為往外推的距離）
function alongOutline(points, step, place) {
  points.forEach(([x1, z1], index) => {
    const [x2, z2] = points[(index + 1) % points.length]
    const length = Math.hypot(x2 - x1, z2 - z1)
    const count = Math.max(1, Math.floor(length / step))
    if (length < step * 0.6) return
    const angle = -Math.atan2(z2 - z1, x2 - x1)
    const [nx, nz] = [-(z2 - z1) / length, (x2 - x1) / length] // 外框的外側法線
    for (let i = 0; i < count; i += 1) {
      const t = (i + 0.5) / count
      place([x1 + (x2 - x1) * t, z1 + (z2 - z1) * t], angle, [nx, nz])
    }
  })
}
function wukang(b) {
  const L = plinth(b, '武康大樓')
  L.fine(box(2.16, 0.012, 2.16), 'road', [0, 0.006, 0])
  // 街廓：大樓所在的人行道（前方、後方各一條雙向馬路，左側一條直向馬路），大樓與行人、路燈、樹都在人行道上
  L.add(rbox(1.78, 0.04, 1.29, 0.04), 'stone', [0.15, 0.02, -0.035])
  dashes(L, 0.78, -0.3, 1.0) // 前方馬路（z 0.61～0.95）
  dashes(L, -0.85, -0.7, 1.0) // 後方馬路（z -1.0～-0.68）
  dashes(L, -0.92, -0.5, 0.25, false) // 左側馬路（x -1.08～-0.76）
  zebra(L, [-0.5, 0.78], true, 0.32) // 前方馬路的斑馬線
  zebra(L, [-0.92, 0.42], false, 0.3) // 左側馬路的斑馬線
  const outline = wukangOutline()
  const base = 0.04
  const GROUND = 0.26
  const FLOOR = 0.19
  const FLOORS = 6
  // 一樓騎樓：奶油色石材＋拱門
  L.add(prism(outline, GROUND), 'wall', [0, base, 0])
  alongOutline(outline, 0.17, ([x, z], angle, [nx, nz]) => {
    L.fine(vault(0.055, 0.02), 'window', [x + nx * 0.004, base + 0.13, z + nz * 0.004], [0, angle, 0], [1, 1.5, 1])
    L.fine(box(0.11, 0.12, 0.02), 'window', [x + nx * 0.004, base + 0.07, z + nz * 0.004], [0, angle, 0])
  })
  // 二樓陽台帶
  L.add(prism(wukangOutline(-0.035), 0.035), 'white', [0, base + GROUND, 0])
  // 磚牆主體
  const top = base + GROUND + 0.035 + FLOOR * FLOORS
  L.add(prism(outline, FLOOR * FLOORS), 'brick', [0, base + GROUND + 0.035, 0])
  for (let floor = 0; floor < FLOORS; floor += 1) {
    const y = base + GROUND + 0.035 + floor * FLOOR + FLOOR * 0.5
    alongOutline(outline, 0.115, ([x, z], angle, [nx, nz]) => {
      L.fine(box(0.05, 0.085, 0.012), 'wall', [x + nx * 0.006, y, z + nz * 0.006], [0, angle, 0])
      L.fine(box(0.034, 0.068, 0.014), 'window', [x + nx * 0.008, y, z + nz * 0.008], [0, angle, 0])
      if (floor % 2 === 1) L.fine(box(0.07, 0.012, 0.035), 'white', [x + nx * 0.02, y - 0.055, z + nz * 0.02], [0, angle, 0])
    })
  }
  // 中段與頂部的奶油色腰帶、頂樓陽台
  L.fine(prism(wukangOutline(-0.012), 0.02), 'white', [0, base + GROUND + 0.035 + FLOOR * 3, 0])
  L.add(prism(wukangOutline(-0.03), 0.04), 'white', [0, top, 0])
  for (let i = 0; i < 3; i += 1) L.fine(prism(wukangOutline(-0.03 + 0.002 * i), 0.006), 'roofDeep', [0, top + 0.07 + i * 0.002, 0])
  // 斜屋頂（磚紅）＋老虎窗＋煙囪＋屋頂小屋
  const roofOutline = wukangOutline(0.03)
  L.add(prism(roofOutline, 0.08), 'roof', [0, top + 0.04, 0])
  L.add(prism(wukangOutline(0.08), 0.06), 'roof', [0, top + 0.12, 0])
  L.add(prism(wukangOutline(0.14), 0.02), 'stone', [0, top + 0.18, 0])
  alongOutline(roofOutline, 0.2, ([x, z], angle, [nx, nz]) => {
    L.add(box(0.06, 0.06, 0.05), 'wall', [x - nx * 0.01, top + 0.12, z - nz * 0.01], [0, angle, 0])
    L.fine(box(0.032, 0.038, 0.012), 'window', [x + nx * 0.016, top + 0.115, z + nz * 0.016], [0, angle, 0])
    L.fine(cone(0.05, 0.04, 4).rotateY(Math.PI / 4), 'roof', [x - nx * 0.01, top + 0.17, z - nz * 0.01], [0, angle, 0], [1, 1, 0.7])
  })
  for (const point of [[0.6, 0.0], [0.2, 0.02], [-0.2, -0.04], [0.62, -0.3]]) {
    const [cx, cz] = turn(point)
    L.add(rbox(0.06, 0.12, 0.05, 0.01), 'brick', [cx, top + 0.24, cz], [0, WUKANG_TURN, 0])
  }
  const [hx, hz] = turn([0.35, -0.12])
  L.add(rbox(0.22, 0.12, 0.16, 0.02), 'wall', [hx, top + 0.26, hz], [0, WUKANG_TURN, 0])
  // 行道樹、車、公車、路燈與行人（樹、路燈、行人都在人行道上，車只在車道上）
  for (const [tx, tz] of [[0.62, 0.5], [0.92, 0.5], [-0.62, -0.58], [0.95, -0.2], [0.95, 0.15]]) bloom(L, [tx, tz], 0.85)
  for (const [lx, lz] of [[-0.66, 0.54], [0.3, 0.55], [0.95, -0.6], [0.0, -0.62]]) lamp(L, lx, lz, 0.32)
  car(L, [0.3, 0.7], 0, 'pinkSoft', [-1.2, 0.65])
  car(L, [-0.15, 0.86], Math.PI, 'white', [-1.1, 0.75])
  car(L, [-0.92, -0.45], Math.PI / 2, 'cream')
  bus(L, [-0.92, 0.0], Math.PI / 2)
  car(L, [0.55, -0.77], 0, 'pinkSoft', [-1.45, 0.4])
  people(L, [[0.08, 0.56, 0.04], [-0.66, 0.36, 0.04], [0.48, 0.52, 0.04], [0.8, 0.3, 0.04], [-0.6, 0.1, 0.04], [0.85, -0.45, 0.04], [-0.4, -0.58, 0.04]])
}

// ---------- 火車站（類別通用 cat_transit） ----------
// 參考使用者提供的微縮插畫：後方古典站房（拱形玻璃大廳＋鐘樓＋兩翼）、兩座有雨棚的月台、兩條鐵軌與粉色列車、前方步道
// 點一下：第一月台的列車開出、再從另一側進站停好（train）
function hipRoof(L, [x, y, z], w, d, h, token = 'roof') {
  L.add(cone(Math.SQRT1_2, h, 4), token, [x, y + h / 2, z], [0, Math.PI / 4, 0], [w, 1, d])
}
function rails(L, z, from = -1.06, to = 1.06) {
  L.fine(box(to - from, 0.006, 0.17), 'road', [(from + to) / 2, 0.006, z])
  for (const side of [-1, 1]) L.fine(box(to - from, 0.014, 0.014), 'roofDeep', [(from + to) / 2, 0.016, z + side * 0.045])
  for (let x = from + 0.04; x < to; x += 0.09) L.fine(box(0.03, 0.008, 0.13), 'creamDeep', [x, 0.01, z])
}
function canopy(L, [x, z], length, depth = 0.3, height = 0.36) {
  for (const side of [-1, 1]) L.add(rbox(length, 0.022, depth / 2 + 0.03, 0.01), 'roof', [x, height, z + (side * depth) / 4], [side * 0.22, 0, 0])
  L.fine(box(length, 0.03, 0.03), 'roofDeep', [x, height + 0.03, z])
  for (let px = x - length / 2 + 0.12; px <= x + length / 2 - 0.1; px += 0.32) L.fine(cyl(0.01, 0.012, height, 6), 'roofDeep', [px, height / 2, z])
}
function trainCar(T, x, nose = 0) {
  T.add(rbox(0.5, 0.13, 0.15, 0.045), 'white', [x, 0.085, 0])
  T.fine(box(0.46, 0.035, 0.152), 'window', [x, 0.105, 0])
  T.fine(box(0.5, 0.018, 0.153), 'pinkDeep', [x, 0.06, 0])
  T.fine(box(0.5, 0.012, 0.12), 'roofDeep', [x, 0.155, 0])
  if (nose) T.add(rbox(0.12, 0.1, 0.14, 0.05), 'pinkSoft', [x + nose * 0.27, 0.075, 0])
}
// 古典站房：中央拱形玻璃大廳＋兩翼＋鐘樓
function classicHouse(L) {
  // 站房：中央拱形玻璃大廳＋兩翼＋鐘樓
  const [hx, hz] = [-0.3, -0.74]
  L.add(rbox(0.72, 0.46, 0.5, 0.03), 'wall', [hx, 0.23, hz])
  L.add(vault(0.34, 0.5), 'skyGlass', [hx, 0.46, hz], [0, Math.PI / 2, 0], [1, 0.75, 1])
  for (let i = 0; i <= 4; i += 1) L.fine(ring(0.34, 0.01, Math.PI), 'wall', [hx, 0.46, hz - 0.24 + i * 0.12], [0, 0, 0], [1, 0.76, 1])
  L.add(ring(0.33, 0.035, Math.PI), 'cream', [hx, 0.46, hz + 0.255], [0, 0, 0], [1, 0.78, 1])
  L.fine(new CylinderGeometry(0.31, 0.31, 0.01, 24, 1, false, -Math.PI / 2, Math.PI), 'skyGlass', [hx, 0.46, hz + 0.25], [Math.PI / 2, 0, 0], [1, 1, 0.76])
  for (let i = 0; i < 5; i += 1) L.fine(box(0.012, 0.22, 0.012), 'wall', [hx - 0.24 + i * 0.12, 0.56, hz + 0.255])
  for (let i = 0; i < 4; i += 1) L.fine(vault(0.05, 0.02), 'window', [hx - 0.21 + i * 0.14, 0.17, hz + 0.255], [0, Math.PI / 2, 0], [1, 2.2, 1])
  for (let i = 0; i < 4; i += 1) L.fine(box(0.08, 0.17, 0.012), 'window', [hx - 0.21 + i * 0.14, 0.08, hz + 0.255])
  L.add(rbox(0.66, 0.03, 0.16, 0.01), 'roof', [hx, 0.26, hz + 0.33], [0.2, 0, 0])
  // 鐘樓
  L.add(rbox(0.2, 0.26, 0.2, 0.02), 'wall', [hx, 0.82, hz])
  for (const [rx, rz, ry] of [[0, 0.101, 0], [0.101, 0, Math.PI / 2]]) {
    L.fine(cyl(0.06, 0.06, 0.012, 18), 'white', [hx + rx, 0.84, hz + rz], [Math.PI / 2, ry, 0])
    L.fine(box(0.006, 0.04, 0.004), 'roofDeep', [hx + rx * 1.06, 0.85, hz + rz * 1.06], [0, ry, 0])
  }
  L.add(cap(0.13), 'roof', [hx, 0.95, hz])
  L.fine(cyl(0.006, 0.012, 0.14, 6), 'gold', [hx, 1.15, hz])
  // 兩翼：斜屋頂、拱窗、轉角柱
  for (const [wx, w] of [[-0.86, 0.42], [0.25, 0.4]]) {
    L.add(rbox(w, 0.36, 0.46, 0.03), 'wall', [wx, 0.18, hz])
    hipRoof(L, [wx, 0.36, hz], w + 0.06, 0.52, 0.16)
    windowRow(L, { y: 0.2, count: 2, span: w - 0.1, center: wx, face: hz + 0.235, w: 0.07, h: 0.14 })
    for (const sx of [-1, 1]) L.fine(box(0.03, 0.36, 0.03), 'dusty', [wx + sx * (w / 2 - 0.01), 0.18, hz + 0.23])
  }
}

// 現代站房（和古典款輪流使用，相連的兩座車站長得不一樣）：弧形長屋頂的玻璃大廳、入口雨庇、左側圓形鐘塔
function modernHouse(L) {
  const [hx, hz] = [0.2, -0.74]
  L.add(rbox(1.36, 0.3, 0.5, 0.03), 'cream', [hx, 0.15, hz])
  L.fine(box(1.24, 0.22, 0.012), 'skyGlass', [hx, 0.13, hz + 0.255])
  for (let i = 0; i <= 6; i += 1) L.fine(box(0.014, 0.22, 0.016), 'white', [hx - 0.6 + i * 0.2, 0.13, hz + 0.26])
  L.fine(box(1.3, 0.03, 0.02), 'dusty', [hx, 0.26, hz + 0.26])
  // 弧形長屋頂（沿 x 軸）與屋頂天窗帶
  L.add(vault(0.27, 1.46), 'pink', [hx, 0.3, hz], [0, 0, 0], [1, 0.55, 1])
  L.fine(vault(0.1, 1.4), 'skyGlass', [hx, 0.31 + 0.27 * 0.55 - 0.06, hz], [0, 0, 0], [1, 0.6, 1])
  // 入口雨庇（往月台斜出，和古典款同高）
  L.add(rbox(0.56, 0.026, 0.16, 0.01), 'white', [hx, 0.26, hz + 0.33], [0.2, 0, 0])
  // 左側圓形鐘塔：粉色塔身、白色鐘面、圓錐尖頂
  const [tx, tz] = [-0.78, -0.72]
  L.add(cyl(0.12, 0.13, 0.78, 20), 'dusty', [tx, 0.39, tz])
  L.fine(cyl(0.135, 0.135, 0.03, 20), 'cream', [tx, 0.62, tz])
  L.fine(cyl(0.075, 0.075, 0.012, 18), 'white', [tx, 0.7, tz + 0.123], [Math.PI / 2, 0, 0])
  L.fine(box(0.006, 0.05, 0.004), 'roofDeep', [tx, 0.71, tz + 0.132])
  L.add(cone(0.15, 0.24, 16), 'roof', [tx, 0.9, tz])
  L.fine(cyl(0.006, 0.012, 0.12, 6), 'gold', [tx, 1.07, tz])
}

function trainStation(b, house = classicHouse) {
  const L = plinth(b, '車站')
  L.fine(box(2.16, 0.012, 2.16), 'stone', [0, 0.006, 0])
  house(L)
  // 月台（第一月台在站房前、第二月台為島式）＋雨棚
  L.add(rbox(1.8, 0.05, 0.3, 0.02), 'creamDeep', [0.12, 0.025, -0.25])
  canopy(L, [0.12, -0.25], 1.65, 0.3)
  rails(L, 0.0)
  L.add(rbox(1.7, 0.05, 0.28, 0.02), 'creamDeep', [0.12, 0.025, 0.3])
  for (const side of [-1, 1]) L.fine(box(1.7, 0.004, 0.015), 'gold', [0.12, 0.052, 0.3 + side * 0.13])
  canopy(L, [0.12, 0.3], 1.55, 0.28)
  rails(L, 0.6)
  // 月台長椅、站牌、旅客
  for (const [px, pz] of [[-0.25, 0.3], [0.45, 0.3], [0.75, -0.25]]) L.fine(rbox(0.14, 0.025, 0.05, 0.01), 'roof', [px, 0.08, pz])
  for (const [px, pz] of [[0.05, 0.36], [0.6, -0.3]]) {
    L.fine(cyl(0.006, 0.006, 0.16, 4), 'roofDeep', [px, 0.13, pz])
    L.fine(box(0.12, 0.05, 0.01), 'white', [px, 0.22, pz])
  }
  // 第一月台的列車（三節）：停在月台正中間，點一下開出再進站、停回原位
  const train = L.rig([0.12, 0, 0.0], { type: 'train', dir: [1, 0], distance: 2.4 })
  trainCar(train, -0.52, -1)
  trainCar(train, 0, 0)
  trainCar(train, 0.52, 1)
  // 第二股道停一列短車（對齊島式月台中間）
  const parked = L.rig([0.12, 0, 0.6], { type: 'train', dir: [-1, 0], distance: 2.0 })
  trainCar(parked, -0.26, -1)
  trainCar(parked, 0.26, 1)
  // 前方步道與綠地
  L.add(rbox(2.12, 0.03, 0.3, 0.02), 'wall', [0, 0.015, 0.92])
  for (const [tx, tz] of [[-0.85, 0.9], [0.88, 0.88]]) {
    L.add(puck(0.13, 0.04, 0.015), 'grass', [tx, 0.02, tz])
    bloom(L, [tx, tz], 0.8)
  }
  for (const [lx, lz] of [[-0.45, 0.85], [0.35, 0.85]]) lamp(L, lx, lz, 0.3)
  for (const sx of [-0.15, 0.6]) L.fine(rbox(0.16, 0.025, 0.05, 0.01), 'roof', [sx, 0.06, 0.96])
  car(L, [-0.95, -0.25], Math.PI / 2, 'white')
  for (let i = 0; i < 4; i += 1) shrub(L, [-1.0 + i * 0.12, -0.42], 1.1)
  // 旅客站在月台（頂面 0.05）與前方步道（頂面 0.03）上，散步範圍避開雨棚柱子、長椅與站牌
  people(L, [[-0.43, -0.25, 0.05], [0.22, -0.22, 0.05], [0.27, 0.3, 0.05], [-0.38, 0.36, 0.05], [0.1, 0.9, 0.03], [-0.6, 0.95, 0.03], [-0.32, 0.88, 0.03]])
}

// ---------- 餐廳（類別通用 cat_food） ----------
// 與飯店、車站、蘇州地標同一套霧玫瑰＋奶油色票：兩層樓轉角餐館（拱窗店面、招牌橫楣、霧玫瑰條紋遮陽棚、
// 二樓百葉窗與花台、雙坡屋頂＋老虎窗、煙囪、山牆圓窗、轉角吊牌）、右側玻璃溫室餐廳、
// 木平台露天座位（盆栽圍邊、陽傘、串燈）、抬高的人行道、L 形道路與斑馬線、街燈、開花小樹、腳踏車、會開的小車與散步的客人
// 零件之間都留了空隙：陽傘不碰遮陽棚與串燈、椅子不碰盆栽、小人走動的範圍內沒有東西
const CAFE_LOT = 0.053 // 人行道（抬高的地塊）頂面，相對底座頂面
const CAFE_DECK = 0.03 // 露台木平台厚度，相對人行道
const halfDisc = (r, depth = 0.008) => new ExtrudeGeometry(new Shape().absarc(0, 0, r, 0, Math.PI, false), { depth, bevelEnabled: false, curveSegments: 10 })
// 條紋遮陽棚：上緣貼牆（牆面 z = face），往前斜下 depth，前緣有半顆扇貝
function stripedAwning(L, [x, y, face], width, depth, stripes, tilt = 0.5) {
  const stripe = width / stripes
  const [cz, cy] = [face + (depth / 2) * Math.cos(tilt), y - (depth / 2) * Math.sin(tilt)]
  const [fz, fy] = [face + depth * Math.cos(tilt), y - depth * Math.sin(tilt)]
  for (let i = 0; i < stripes; i += 1) {
    const sx = x - width / 2 + stripe * (i + 0.5)
    const token = i % 2 ? 'cream' : 'dusty'
    L.add(rbox(stripe, 0.022, depth, 0.008), token, [sx, cy, cz], [tilt, 0, 0])
    L.fine(ball(stripe / 2, 10, 6), token, [sx, fy - 0.012, fz], [0, 0, 0], [1, 0.7, 0.5])
  }
}
// 雙坡屋頂（屋脊沿 x）：牆色山牆三角柱＋前後兩片出簷屋面板＋屋脊壓條
function pitchedRoof(L, [x, y, z], w, d, h, token = 'roof', eave = 0.07) {
  const gableShape = new Shape()
  gableShape.moveTo(-d / 2, 0)
  gableShape.lineTo(d / 2, 0)
  gableShape.lineTo(0, h)
  gableShape.closePath()
  L.add(new ExtrudeGeometry(gableShape, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(Math.PI / 2), 'wall', [x, y, z])
  const angle = Math.atan2(h, d / 2)
  const length = Math.hypot(d / 2, h) + eave
  const thick = 0.035
  for (const side of [-1, 1]) {
    // 從屋脊沿坡面往外 length / 2，再沿法線往外推半個板厚，板底剛好貼著山牆斜面
    const cz = z + side * (Math.cos(angle) * (length / 2) + Math.sin(angle) * (thick / 2))
    const cy = y + h - Math.sin(angle) * (length / 2) + Math.cos(angle) * (thick / 2)
    L.add(rbox(w + 0.12, thick, length, 0.012), token, [x, cy, cz], [side * angle, 0, 0])
  }
  L.add(rbox(w + 0.14, 0.035, 0.06, 0.012), 'roofDeep', [x, y + h + 0.022, z])
}
// 老虎窗：前牆在 zFront、底部埋進屋面，背面整個藏在屋頂裡；小雙坡屋頂的屋脊剛好接回主屋面
function dormer(L, x, zFront, y) {
  const [w, h, d] = [0.16, 0.14, 0.2]
  L.add(rbox(w, h, d, 0.01), 'wall', [x, y + h / 2, zFront - d / 2])
  const cap = new Shape()
  cap.moveTo(-(w + 0.04) / 2, 0)
  cap.lineTo((w + 0.04) / 2, 0)
  cap.lineTo(0, 0.07)
  cap.closePath()
  L.add(new ExtrudeGeometry(cap, { depth: d + 0.01, bevelEnabled: false }).translate(0, 0, -(d + 0.01)), 'roof', [x, y + h, zFront + 0.005])
  L.fine(box(0.1, 0.085, 0.008), 'cream', [x, y + 0.095, zFront + 0.004])
  L.fine(box(0.08, 0.065, 0.012), 'window', [x, y + 0.095, zFront + 0.006])
}
// 露天座位：圓桌＋兩張椅子（椅背在外側），可加陽傘；y 從平台頂面算起
function bistroSet(L, [x, z], umbrella = false) {
  L.fine(cyl(0.006, 0.012, 0.09, 6), 'roofDeep', [x, 0.045, z])
  L.add(cyl(0.065, 0.065, 0.012, 16), 'cream', [x, 0.095, z])
  for (const side of [-1, 1]) {
    const cx = x + side * 0.1
    L.fine(rbox(0.05, 0.012, 0.05, 0.005), 'wood', [cx, 0.06, z])
    L.fine(box(0.008, 0.05, 0.05), 'wood', [cx + side * 0.025, 0.09, z])
    L.fine(cyl(0.004, 0.004, 0.06, 4), 'roofDeep', [cx, 0.03, z])
  }
  if (!umbrella) return
  L.fine(cyl(0.005, 0.005, 0.31, 4), 'roofDeep', [x, 0.2, z])
  L.add(cone(0.13, 0.08, 8), 'roof', [x, 0.39, z])
  L.fine(ball(0.012, 6, 4), 'cream', [x, 0.435, z])
}
// 木盆栽箱＋一排小灌木（沿 x 或沿 z），y 從平台頂面算起
function planter(L, [x, z], length, alongX = true) {
  L.add(rbox(alongX ? length : 0.07, 0.07, alongX ? 0.07 : length, 0.015), 'wood', [x, 0.035, z])
  const count = Math.max(2, Math.round(length / 0.085))
  for (let i = 0; i < count; i += 1) {
    const t = -length / 2 + (length / count) * (i + 0.5)
    L.fine(ball(0.04, 10, 8), i % 3 === 1 ? 'blossom' : 'green', alongX ? [x + t, 0.085, z] : [x, 0.085, z + t], [0, 0, 0], [1, 0.8, 1])
  }
}
// 串燈：兩點之間微微下垂的細線＋暖白小燈泡
function stringLights(L, from, to, bulbs, sag = 0.05) {
  const at = (t) => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - sag * 4 * t * (1 - t), from[2] + (to[2] - from[2]) * t]
  const steps = bulbs + 1
  for (let i = 0; i < steps; i += 1) L.strut(at(i / steps), at((i + 1) / steps), 0.003, 'roofDeep', false)
  for (let i = 1; i <= bulbs; i += 1) L.fine(ball(0.013, 8, 6), 'lamp', at(i / steps))
}
// 一般窗：奶油色窗框＋玻璃＋十字窗櫺；alongX 時面向 +z（face 為牆面 z），否則面向 +x（face 為牆面 x）
function framedWindow(L, [c, y, face], w, h, alongX = true, shutters = false) {
  const at = (offset, out) => (alongX ? [c + offset, y, face + out] : [face + out, y, c + offset])
  const size = (a, b, thin) => (alongX ? box(a, b, thin) : box(thin, b, a))
  L.fine(size(w + 0.025, h + 0.025, 0.008), 'cream', at(0, 0.004))
  L.fine(size(w, h, 0.012), 'window', at(0, 0.006))
  L.fine(size(0.008, h, 0.014), 'cream', at(0, 0.007))
  L.fine(size(w, 0.008, 0.014), 'cream', at(0, 0.007))
  if (shutters) for (const side of [-1, 1]) L.fine(size(0.035, h + 0.01, 0.01), 'dusty', at(side * (w / 2 + 0.03), 0.005))
}

function cafe(b) {
  const L = plinth(b, '餐廳')
  const G = lifted(b, PLINTH_TOP + CAFE_LOT) // 人行道上的東西
  const D = lifted(b, PLINTH_TOP + CAFE_LOT + CAFE_DECK) // 露台平台上的東西
  // 道路（前方與右側 L 形）：車道虛線、兩處斑馬線；其餘為抬高的人行道
  L.fine(box(2.16, 0.012, 2.16), 'road', [0, 0.006, 0])
  dashes(L, 0.9, -0.98, 0.26)
  dashes(L, 0.9, -0.98, 0.26, false)
  zebra(L, [0.49, 0.9], true, 0.36) // 前方馬路（z 0.72～1.08）
  zebra(L, [0.9, 0.49], false, 0.36) // 右側馬路（x 0.72～1.08）
  L.add(rbox(1.8, 0.045, 1.8, 0.04), 'stone', [-0.18, 0.03, -0.18])

  // 主樓（地塊座標）：x −0.98～0.26、z −0.96～−0.2，一樓店面 0～0.44、二樓 0.44～0.8
  const [bx, bz, w, d] = [-0.36, -0.58, 1.24, 0.76]
  const face = bz + d / 2
  const right = bx + w / 2
  const columns = [-0.81, -0.51, -0.21, 0.09]
  G.add(rbox(w, 0.8, d, 0.02), 'wall', [bx, 0.4, bz])
  G.add(rbox(w + 0.01, 0.04, d + 0.01, 0.012), 'dusty', [bx, 0.02, bz])
  G.add(rbox(w + 0.03, 0.03, d + 0.03, 0.01), 'dusty', [bx, 0.44, bz])
  G.add(rbox(w + 0.06, 0.045, d + 0.06, 0.015), 'cream', [bx, 0.8, bz])
  // 一樓：三扇拱窗＋拱門、招牌橫楣、遮陽棚
  for (const cx of columns.slice(0, 3)) {
    G.fine(box(0.15, 0.165, 0.008), 'cream', [cx, 0.135, face + 0.004])
    G.fine(halfDisc(0.075), 'cream', [cx, 0.2175, face])
    G.fine(box(0.12, 0.15, 0.012), 'window', [cx, 0.135, face + 0.006])
    G.fine(halfDisc(0.06), 'window', [cx, 0.21, face + 0.004])
    G.fine(box(0.16, 0.016, 0.03), 'cream', [cx, 0.052, face + 0.015])
  }
  const door = columns[3]
  G.fine(box(0.16, 0.24, 0.008), 'cream', [door, 0.12, face + 0.004])
  G.fine(halfDisc(0.08), 'cream', [door, 0.24, face])
  G.fine(box(0.13, 0.23, 0.012), 'wood', [door, 0.115, face + 0.006])
  G.fine(halfDisc(0.065), 'wood', [door, 0.23, face + 0.004])
  G.fine(ball(0.01, 6, 4), 'gold', [door + 0.045, 0.115, face + 0.016])
  G.add(rbox(0.2, 0.02, 0.07, 0.008), 'stone', [door, 0.01, face + 0.035])
  G.add(box(w + 0.008, 0.06, 0.018), 'roofDeep', [bx, 0.37, face + 0.009])
  G.fine(box(0.42, 0.034, 0.008), 'cream', [columns[1], 0.37, face + 0.022])
  G.add(box(0.018, 0.06, 0.23), 'roofDeep', [right + 0.009, 0.37, -0.315]) // 側面橫楣停在溫室前緣之前
  stripedAwning(G, [columns[1], 0.32, face], 0.88, 0.19, 8)
  // 右側一樓窗
  framedWindow(G, [-0.31, 0.15, right], 0.1, 0.15, false)
  // 二樓：百葉窗、十字窗櫺、花台；右側兩扇
  for (const cx of columns) {
    framedWindow(G, [cx, 0.62, face], 0.11, 0.16, true, true)
    G.fine(rbox(0.14, 0.035, 0.045, 0.01), 'roofDeep', [cx, 0.525, face + 0.022])
    for (let k = -1; k <= 1; k += 1) G.fine(ball(0.02, 8, 6), k ? 'green' : 'blossom', [cx + k * 0.042, 0.552, face + 0.022])
  }
  for (const cz of [-0.33, -0.7]) framedWindow(G, [cz, 0.62, right], 0.11, 0.16, false, true)
  // 轉角吊牌（圓牌面向側面）
  G.fine(box(0.012, 0.012, 0.13), 'roofDeep', [0.23, 0.52, face + 0.065])
  G.fine(cyl(0.004, 0.004, 0.02, 4), 'roofDeep', [0.23, 0.505, face + 0.1])
  G.add(cyl(0.05, 0.05, 0.012, 18), 'cream', [0.23, 0.45, face + 0.1], [0, 0, Math.PI / 2])
  G.fine(ring(0.05, 0.007), 'dusty', [0.23, 0.45, face + 0.1], [0, Math.PI / 2, 0])
  // 屋頂：雙坡＋兩扇老虎窗、煙囪、右側山牆圓窗
  const eaves = 0.822
  pitchedRoof(G, [bx, eaves, bz], w, d, 0.3)
  const slope = (z) => eaves + (face - z) * (0.3 / (d / 2)) // 前坡在 z 處的高度
  for (const dx of [bx - 0.3, bx + 0.3]) dormer(G, dx, -0.35, slope(-0.35) - 0.01)
  G.add(rbox(0.1, 0.32, 0.1, 0.012), 'dusty', [0.1, 1.11, -0.75])
  G.add(rbox(0.13, 0.03, 0.13, 0.01), 'roofDeep', [0.1, 1.285, -0.75])
  G.fine(cyl(0.045, 0.045, 0.01, 16), 'window', [right + 0.005, eaves + 0.11, bz], [0, 0, Math.PI / 2])
  G.fine(ring(0.05, 0.008), 'cream', [right + 0.006, eaves + 0.11, bz], [0, Math.PI / 2, 0])

  // 右側玻璃溫室餐廳：矮牆＋玻璃牆＋拱形玻璃屋頂與肋條
  const [ax, az] = [0.43, -0.68]
  G.add(rbox(0.38, 0.09, 0.48, 0.015), 'wall', [ax, 0.045, az])
  G.add(box(0.36, 0.15, 0.46), 'skyGlass', [ax, 0.165, az])
  G.add(rbox(0.4, 0.022, 0.5, 0.008), 'cream', [ax, 0.24, az])
  G.add(vault(0.19, 0.48), 'skyGlass', [ax, 0.251, az], [0, Math.PI / 2, 0], [1, 0.8, 1])
  for (let i = 0; i < 5; i += 1) G.fine(ring(0.19, 0.007, Math.PI), 'cream', [ax, 0.251, az - 0.22 + i * 0.11], [0, 0, 0], [1, 0.8, 1])
  G.fine(halfDisc(0.185), 'skyGlass', [ax, 0.251, az + 0.232], [0, 0, 0], [1, 0.8, 1])
  for (const mx of [-0.13, 0, 0.13]) G.fine(box(0.012, 0.15, 0.012), 'cream', [ax + mx, 0.165, az + 0.232])
  for (const mz of [-0.14, 0, 0.14]) G.fine(box(0.012, 0.15, 0.012), 'cream', [ax + 0.182, 0.165, az + mz])

  // 露台：木平台（板縫）、盆栽圍邊、三組桌椅（兩把陽傘）、兩根燈柱拉串燈
  G.add(rbox(0.98, CAFE_DECK, 0.78, 0.012), 'creamDeep', [-0.55, CAFE_DECK / 2, 0.21])
  for (let z = -0.1; z <= 0.56; z += 0.11) G.fine(box(0.96, 0.003, 0.006), 'wood', [-0.55, CAFE_DECK + 0.001, z])
  planter(D, [-1.0, 0.17], 0.54, false)
  planter(D, [-0.79, 0.565], 0.34)
  planter(D, [-0.31, 0.565], 0.34)
  bistroSet(D, [-0.8, 0.22], true)
  bistroSet(D, [-0.4, 0.38], true)
  bistroSet(D, [-0.42, 0.02])
  const posts = [[-1.0, 0.565], [-0.1, 0.565]]
  for (const [px, pz] of posts) {
    D.fine(cyl(0.01, 0.013, 0.5, 6), 'roofDeep', [px, 0.25, pz])
    D.fine(ball(0.016, 8, 6), 'roofDeep', [px, 0.505, pz])
  }
  const top = CAFE_LOT + CAFE_DECK + 0.5
  const [left, near] = posts.map(([px, pz]) => [px, top, pz])
  const hooks = [[-0.95, CAFE_LOT + 0.56, face + 0.01], [-0.06, CAFE_LOT + 0.56, face + 0.01]]
  for (const hook of hooks) L.fine(ball(0.01, 6, 4), 'roofDeep', hook)
  stringLights(L, hooks[0], left, 6)
  stringLights(L, hooks[1], near, 6)
  stringLights(L, left, near, 8, 0.06)

  // 人行道：門口兩盆花、菜單立牌、腳踏車、開花小樹與綠樹、街燈、左側綠籬
  for (const px of [-0.02, 0.2]) {
    G.fine(cyl(0.034, 0.026, 0.06, 10), 'dusty', [px, 0.03, face + 0.06])
    G.fine(ball(0.04, 10, 8), 'green', [px, 0.08, face + 0.06])
    G.fine(ball(0.016, 6, 4), 'blossom', [px + 0.015, 0.11, face + 0.07])
  }
  G.fine(box(0.075, 0.1, 0.01), 'roofDeep', [0.1, 0.05, 0.06], [-0.18, 0.4, 0])
  G.fine(box(0.06, 0.07, 0.004), 'cream', [0.1 + 0.004, 0.052, 0.068], [-0.18, 0.4, 0])
  const bike = [0.42, -0.37]
  for (const off of [-0.07, 0.07]) G.fine(ring(0.035, 0.005), 'roofDeep', [bike[0] + off, 0.04, bike[1]])
  G.strut([bike[0] - 0.07, 0.04, bike[1]], [bike[0], 0.08, bike[1]], 0.005, 'pinkDeep', false)
  G.strut([bike[0], 0.08, bike[1]], [bike[0] + 0.07, 0.04, bike[1]], 0.005, 'pinkDeep', false)
  G.fine(box(0.03, 0.01, 0.02), 'roofDeep', [bike[0] - 0.02, 0.095, bike[1]])
  G.fine(box(0.006, 0.01, 0.05), 'roofDeep', [bike[0] + 0.06, 0.09, bike[1]])
  G.add(puck(0.15, 0.03, 0.012), 'grass', [0.48, 0, 0.44])
  bloom(G, [0.48, 0.44], 1)
  bloom(G, [0.62, -0.3], 0.85, 'green')
  lamp(G, 0.64, 0.12, 0.36)
  for (let z = -0.93; z <= -0.24; z += 0.115) shrub(G, [-1.04, z], 0.8)

  // 右側道路的小車（點一下沿道路開一圈）、人行道散步的客人、斑馬線上過馬路的人
  car(L, [0.9, 0.2], Math.PI / 2, 'pinkSoft', [-0.85, 1.25])
  people(G, [[0.15, 0.25], [0.32, 0.55], [0.55, -0.12]])
  const walker = L.rig([0.52, 0, 0.86], { type: 'walk', dir: [0, 1], amp: 0.06, laps: 1, steps: 14 })
  walker.fine(capsule(0.012, 0.03), 'window', [0, 0.03, 0])
  walker.fine(ball(0.012, 8, 6), 'cream', [0, 0.068, 0])
}

// ---------- 蘇州：七里山塘、西園寺、寒山寺 ----------
// 參考使用者提供的三張微縮插畫：白牆黛瓦的水鄉、拱橋與小船、黃牆廟宇、重簷殿堂與五層寶塔
// 雙坡屋頂：三角柱（屋脊沿 x，rotY 轉向）＋兩端微翹的屋脊
function gable(L, [x, y, z], w, d, h, rotY = 0, token = 'tile') {
  const shape = new Shape()
  shape.moveTo(-d / 2, 0)
  shape.lineTo(d / 2, 0)
  shape.lineTo(0, h)
  shape.closePath()
  const prism = new ExtrudeGeometry(shape, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(Math.PI / 2)
  L.add(prism, token, [x, y, z], [0, rotY, 0])
  L.fine(box(w + 0.04, 0.025, 0.03), 'roofDeep', [x, y + h, z], [0, rotY, 0])
  for (const side of [-1, 1]) L.fine(cone(0.016, 0.06, 6), 'roofDeep', [x + Math.cos(rotY) * side * (w / 2 + 0.02), y + h + 0.02, z - Math.sin(rotY) * side * (w / 2 + 0.02)], [0, 0, -side * 0.9 * Math.cos(rotY)])
}
// 水鄉民居：白牆、木格窗、黛瓦雙坡屋頂、紅燈籠（rotY = 0 時正面朝 +z）
function waterHouse(L, [x, z], w, d, h, rotY = 0, lanterns = true) {
  const c = Math.cos(rotY)
  const s = Math.sin(rotY)
  const at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c]
  L.add(rbox(w, h, d, 0.015), 'white', [x, h / 2, z], [0, rotY, 0])
  const [fx, fz] = at(0, d / 2 + 0.004)
  L.fine(box(w * 0.8, h * 0.32, 0.012), 'wood', [fx, h * 0.3, fz], [0, rotY, 0])
  for (const lx of [-w * 0.25, w * 0.25]) {
    const [wx, wz] = at(lx, d / 2 + 0.006)
    L.fine(box(w * 0.28, h * 0.2, 0.012), 'window', [wx, h * 0.74, wz], [0, rotY, 0])
  }
  const [ex, ez] = at(0, d / 2 + 0.03)
  L.add(rbox(w + 0.06, 0.02, 0.07, 0.008), 'tile', [ex, h * 0.55, ez], [0.35, rotY, 0])
  gable(L, [x, h, z], w + 0.08, d + 0.12, d * 0.42, rotY)
  if (lanterns) for (const lx of [-w / 2 + 0.05, w / 2 - 0.05]) {
    const [lx2, lz2] = at(lx, d / 2 + 0.05)
    L.fine(ball(0.022, 8, 6), 'rose', [lx2, h * 0.5, lz2], [0, 0, 0], [1, 1.25, 1])
  }
}
// 垂柳：細幹＋淡綠樹冠＋垂下的柳條
const willow = tagged('prop', function willow(L, [x, z], size = 1) {
  L.fine(cyl(0.018 * size, 0.03 * size, 0.26 * size, 6), 'roofDeep', [x, 0.13 * size, z], [0.15, 0, 0.1])
  L.add(ball(0.12 * size, 12, 8), 'willow', [x, 0.32 * size, z], [0, 0, 0], [1.2, 0.7, 1.2])
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2
    L.fine(cone(0.04 * size, 0.2 * size, 6), 'willow', [x + Math.cos(a) * 0.11 * size, 0.22 * size, z + Math.sin(a) * 0.11 * size], [Math.PI, 0, 0])
  }
})
// 烏篷小船：drive = [往後最多, 往前最多] 時，點一下沿河道往船頭方向划過去，划出畫面後從另一頭回來
const boat = tagged('vehicle', function boat(L, [x, z], angle, drive) {
  const B = drive ? L.rig([x, 0, z], { type: 'drive', dir: [Math.cos(angle), -Math.sin(angle)], min: drive[0], max: drive[1] }) : null
  const [V, bx, bz] = B ? [B, 0, 0] : [L, x, z]
  V.add(rbox(0.26, 0.04, 0.09, 0.02), 'wood', [bx, 0.025, bz], [0, angle, 0])
  V.fine(vault(0.04, 0.11), 'roofDeep', [bx, 0.045, bz], [0, angle, 0], [1, 0.8, 1])
})
// 石拱橋：側面輪廓（兩端落在 base 高度、中間拱起、下方半圓橋洞）沿寬度擠出，兩側實心欄板、橋面有階梯線
// rotY = 0 時橋身沿 x 方向（跨越沿 z 流的河）
function archBridge(L, [x, z], span, width = 0.18, rotY = 0, base = 0) {
  const half = span / 2
  const h0 = base + 0.02
  const rise = span * 0.26
  const hole = Math.min(span * 0.28, h0 + rise - 0.08)
  const c = Math.cos(rotY)
  const s = Math.sin(rotY)
  const at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c]
  const body = new Shape()
  body.moveTo(-half, 0)
  body.lineTo(-half, h0)
  body.quadraticCurveTo(0, h0 + 2 * rise, half, h0)
  body.lineTo(half, 0)
  body.lineTo(hole, 0)
  body.absarc(0, 0, hole, 0, Math.PI, false)
  body.lineTo(-half, 0)
  L.add(new ExtrudeGeometry(body, { depth: width, bevelEnabled: false }).translate(0, 0, -width / 2), 'stone', [x, 0, z], [0, rotY, 0])
  const rail = new Shape()
  rail.moveTo(-half, h0)
  rail.quadraticCurveTo(0, h0 + 2 * rise, half, h0)
  rail.lineTo(half, h0 + 0.045)
  rail.quadraticCurveTo(0, h0 + 2 * rise + 0.045, -half, h0 + 0.045)
  rail.closePath()
  for (const side of [-1, 1]) {
    const [rx, rz] = at(0, side * (width / 2 - 0.008))
    L.add(new ExtrudeGeometry(rail, { depth: 0.016, bevelEnabled: false }).translate(0, 0, -0.008), 'white', [rx, 0, rz], [0, rotY, 0])
  }
  for (let i = 1; i < 12; i += 1) {
    const t = i / 12
    const [sx, sz] = at(half * (2 * t - 1), 0)
    L.fine(box(0.008, 0.006, width - 0.04), 'creamDeep', [sx, h0 + 4 * rise * t * (1 - t) + 0.003, sz], [0, rotY, 0])
  }
}
// 帶瓦頂的圍牆
function tiledWall(L, x1, z1, x2, z2, h = 0.16, token = 'wall', top = 'roof') {
  const length = Math.hypot(x2 - x1, z2 - z1)
  const angle = -Math.atan2(z2 - z1, x2 - x1)
  L.add(box(length, h, 0.05), token, [(x1 + x2) / 2, h / 2, (z1 + z2) / 2], [0, angle, 0])
  L.add(rbox(length + 0.03, 0.03, 0.1, 0.01), top, [(x1 + x2) / 2, h + 0.012, (z1 + z2) / 2], [0, angle, 0])
}
// 重簷殿堂：台基＋兩層屋頂；rotY = 0 時正面朝 +z
function doubleHall(L, [x, z], w, d, h, wallToken = 'wall', rotY = 0) {
  L.add(rbox(w + 0.12, 0.05, d + 0.12, 0.015), 'stone', [x, 0.025, z], [0, rotY, 0])
  hall(L, [x, z], w, d, h, rotY, 1.25)
  if (wallToken !== 'wall') L.add(rbox(w * 0.99, h * 0.35, d * 0.99, 0.015), wallToken, [x, h * 0.18, z], [0, rotY, 0])
  L.add(rbox(w * 0.6, h * 0.5, d * 0.6, 0.015), 'wall', [x, h + w * 0.2, z], [0, rotY, 0])
  chineseRoof(L, [x, h + w * 0.2 + h * 0.25, z], w * 0.9, d * 1.05, Math.min(w, d) * 0.42, rotY)
}
function incense(L, [x, z]) {
  L.add(cyl(0.05, 0.04, 0.07, 10), 'gold', [x, 0.06, z])
  L.fine(cap(0.05, 10, 6), 'gold', [x, 0.095, z])
  for (const a of [0, 2.1, 4.2]) L.fine(cyl(0.006, 0.006, 0.05, 4), 'gold', [x + Math.cos(a) * 0.035, 0.02, z + Math.sin(a) * 0.035])
}

function shantang(b) {
  const L = plinth(b, '七里山塘')
  // 河道沿 x 方向橫過中間（z -0.22 ～ 0.36），左前方是開闊的水面與碼頭，拱橋連接兩岸
  L.fine(box(2.16, 0.008, 2.16), 'water', [0, 0.004, 0])
  const bank = (x, z, w, d) => {
    L.add(rbox(w, 0.08, d, 0.012), 'stone', [x, 0.04, z])
    L.fine(box(w - 0.02, 0.002, d - 0.02), 'path', [x, 0.081, z])
  }
  bank(0, -0.65, 2.16, 0.86) // 後方街區
  bank(0.5, 0.72, 1.16, 0.72) // 右前方街區
  bank(-0.82, 0.95, 0.5, 0.26) // 左前方小碼頭
  const E = {
    add: (g, t, [x, y, z], r, sc) => L.add(g, t, [x, y + 0.08, z], r, sc),
    fine: (g, t, [x, y, z], r, sc) => L.fine(g, t, [x, y + 0.08, z], r, sc),
    strut: L.strut,
    rig: ([x, y, z], m) => L.rig([x, y + 0.08, z], m),
  }
  // 後排四棟民居（正面朝河）
  waterHouse(E, [-0.8, -0.82], 0.42, 0.36, 0.42)
  waterHouse(E, [-0.32, -0.86], 0.44, 0.36, 0.52)
  waterHouse(E, [0.16, -0.82], 0.42, 0.36, 0.42)
  waterHouse(E, [0.7, -0.84], 0.5, 0.34, 0.48)
  // 右前排兩棟（矮一點、正面朝河）
  waterHouse(E, [0.22, 0.86], 0.4, 0.3, 0.3, Math.PI)
  waterHouse(E, [0.72, 0.86], 0.46, 0.3, 0.36, Math.PI)
  // 店面遮陽棚與攤位
  for (const ax of [-0.8, 0.16]) E.add(rbox(0.22, 0.015, 0.12, 0.006), 'pinkSoft', [ax, 0.2, -0.58], [0.35, 0, 0])
  for (const [sx, sz] of [[-0.8, -0.5], [0.16, -0.5], [0.5, 0.58]]) E.fine(rbox(0.12, 0.05, 0.06, 0.01), 'wood', [sx, 0.025, sz])
  // 臨河石欄杆
  for (const [x0, x1] of [[-1.02, -0.3], [0.02, 1.02]]) {
    for (let x = x0; x <= x1 + 1e-6; x += 0.1) E.fine(box(0.014, 0.05, 0.014), 'white', [x, 0.025, -0.25])
    E.fine(box(x1 - x0, 0.012, 0.016), 'white', [(x0 + x1) / 2, 0.05, -0.25])
  }
  // 拱橋：跨越河道
  archBridge(L, [-0.14, 0.07], 0.76, 0.2, Math.PI / 2, 0.08)
  // 小船、荷葉
  boat(L, [0.45, 0.02], 0, [-1.55, 0.6])
  boat(L, [-0.62, 0.18], Math.PI, [-1.65, 0.42])
  boat(L, [-0.55, 0.72], -0.4)
  for (const [lx, lz] of [[0.15, 0.25], [-0.35, -0.1], [0.95, 0.0], [-0.9, 0.5]]) L.fine(new CylinderGeometry(0.03, 0.03, 0.006, 10), 'green', [lx, 0.012, lz])
  // 垂柳、花盆、碼頭階梯
  willow(E, [-0.95, -0.38], 1)
  willow(E, [0.95, 0.5], 0.85)
  for (const [px, pz] of [[-0.6, -0.36], [0.4, -0.36], [0.05, 0.5], [-0.7, 0.95]]) {
    E.fine(cyl(0.03, 0.025, 0.04, 8), 'dusty', [px, 0.02, pz])
    E.fine(ball(0.035, 8, 6), 'blossom', [px, 0.05, pz])
  }
  for (let i = 0; i < 3; i += 1) L.fine(box(0.14, 0.025, 0.04), 'stone', [0.75, 0.015 + i * 0.025, 0.4 + (2 - i) * 0.04 - 0.08])
  people(E, [[-0.6, -0.42], [-0.15, -0.4], [0.3, -0.42], [0.75, -0.4], [0.35, 0.5], [-0.85, 0.95]])
}

function xiyuan(b) {
  const L = plinth(b, '西園寺')
  L.fine(box(2.16, 0.012, 2.16), 'stone', [0, 0.006, 0])
  // 黃牆圍出的庭院
  tiledWall(L, -1.0, -1.0, 0.4, -1.0, 0.16, 'ochre')
  tiledWall(L, -1.0, -1.0, -1.0, 0.6, 0.16, 'ochre')
  tiledWall(L, -1.0, 0.6, -0.15, 0.6, 0.16, 'ochre')
  // 兩座重簷大殿
  doubleHall(L, [-0.45, -0.6], 0.62, 0.4, 0.28, 'ochre')
  doubleHall(L, [0.42, -0.62], 0.56, 0.38, 0.26, 'ochre')
  // 左側廂房、前方山門（黃牆拱門）
  hall(L, [-0.82, -0.02], 0.5, 0.26, 0.2, Math.PI / 2, 1.2)
  L.add(rbox(0.56, 0.26, 0.18, 0.015), 'ochre', [0.12, 0.13, 0.42])
  for (const ax of [-0.1, 0.12, 0.34]) L.fine(vault(0.045, 0.02), 'roofDeep', [ax, 0.13, 0.52], [0, Math.PI / 2, 0], [1, 2, 1])
  for (const ax of [-0.1, 0.12, 0.34]) L.fine(box(0.09, 0.13, 0.02), 'roofDeep', [ax, 0.065, 0.52])
  chineseRoof(L, [0.12, 0.26, 0.42], 0.7, 0.32, 0.16)
  hall(L, [-0.42, 0.42], 0.42, 0.26, 0.22, 0, 1.2)
  // 庭院：香爐、石燈、大樹
  incense(L, [-0.05, -0.15])
  for (const [sx, sz] of [[-0.3, 0.12], [0.2, 0.12]]) {
    L.fine(box(0.04, 0.1, 0.04), 'white', [sx, 0.05, sz])
    L.fine(cone(0.04, 0.04, 4), 'white', [sx, 0.12, sz])
  }
  bloom(L, [0.15, -0.2], 0.9, 'green')
  bloom(L, [0.95, -0.95], 1.0, 'green')
  // 右側放生池、湖心亭與曲橋、迴廊
  L.add(rbox(0.62, 0.02, 1.2, 0.08), 'water', [0.72, 0.012, 0.32])
  for (let z = -0.25; z <= 0.95; z += 0.15) L.fine(ball(0.035, 7, 5), 'stone', [0.98, 0.03, z])
  L.add(rbox(0.06, 0.12, 1.1, 0.01), 'wall', [0.36, 0.06, 0.3])
  L.add(rbox(0.12, 0.02, 1.14, 0.008), 'roof', [0.36, 0.13, 0.3])
  const [tx, tz] = [0.72, 0.2]
  L.add(rbox(0.2, 0.04, 0.2, 0.01), 'stone', [tx, 0.03, tz])
  for (const [cx, cz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) L.fine(cyl(0.01, 0.01, 0.14, 6), 'roofDeep', [tx + cx * 0.07, 0.11, tz + cz * 0.07])
  chineseRoof(L, [tx, 0.18, tz], 0.3, 0.3, 0.16)
  L.fine(cyl(0.006, 0.01, 0.06, 6), 'gold', [tx, 0.36, tz])
  for (const [zx, zz, a] of [[0.6, 0.5, 0.6], [0.78, 0.68, -0.6]]) L.add(rbox(0.24, 0.025, 0.07, 0.008), 'white', [zx, 0.05, zz], [0, a, 0])
  L.add(rbox(1.36, 0.01, 0.2, 0.05), 'water', [-0.36, 0.008, 0.82])
  for (const [x0, x1] of [[-1.02, 0.02], [0.22, 0.3]]) for (const side of [-1, 1]) L.fine(box(x1 - x0, 0.03, 0.014), 'white', [(x0 + x1) / 2, 0.02, 0.82 + side * 0.105])
  archBridge(L, [0.12, 0.82], 0.4, 0.16, Math.PI / 2)
  for (const [rx, rz] of [[0.95, 0.9], [0.42, 0.98], [-0.95, 1.0]]) L.add(ball(0.06, 7, 5), 'stone', [rx, 0.05, rz], [0.3, rx, 0], [1, 1.3, 0.9])
  willow(L, [0.92, -0.38], 0.9)
  bloom(L, [-0.7, 1.0], 0.55)
  bloom(L, [0.52, 0.9], 0.6)
  people(L, [[-0.25, -0.15], [0.3, -0.05], [-0.4, 0.2]])
}

// 五層寶塔：每層牆身＋出簷屋頂，往上漸縮，頂端金色塔剎
function pagoda(L, [x, z], levels = 5, base = 0.34) {
  L.add(rbox(base + 0.14, 0.06, base + 0.14, 0.015), 'stone', [x, 0.03, z])
  let y = 0.06
  for (let i = 0; i < levels; i += 1) {
    const w = base * (1 - i * 0.12)
    const h = 0.2 - i * 0.012
    L.add(rbox(w, h, w, 0.015), 'wall', [x, y + h / 2, z])
    windowRow(L, { y: y + h * 0.5, count: 2, span: w * 0.7, center: x, face: z + w / 2 + 0.004, w: w * 0.2, h: h * 0.5, token: 'roofDeep' })
    windowRow(L, { y: y + h * 0.5, count: 2, span: w * 0.7, center: z, face: x + w / 2 + 0.004, alongX: false, w: w * 0.2, h: h * 0.5, token: 'roofDeep' })
    L.fine(box(w + 0.05, 0.02, w + 0.05), 'white', [x, y + h * 0.15, z])
    chineseRoof(L, [x, y + h, z], w * 1.55, w * 1.1, 0.07)
    y += h + 0.05
  }
  L.fine(cyl(0.01, 0.022, 0.24, 8), 'gold', [x, y + 0.12, z])
  for (let i = 0; i < 3; i += 1) L.fine(ring(0.026 - i * 0.005, 0.006), 'gold', [x, y + 0.06 + i * 0.05, z], [Math.PI / 2, 0, 0])
}
function hanshan(b) {
  const L = plinth(b, '寒山寺')
  L.fine(box(2.16, 0.012, 2.16), 'stone', [0, 0.006, 0])
  // 左前方的河與拱橋（楓橋意象）、草坡
  L.add(rbox(0.62, 0.016, 1.3, 0.1), 'water', [-0.72, 0.008, 0.42])
  L.add(rbox(0.3, 0.02, 0.6, 0.06), 'grass', [-0.95, 0.012, -0.5])
  archBridge(L, [-0.72, 0.42], 0.66, 0.18)
  for (let x = -1.0; x <= -0.45; x += 0.1) L.fine(box(0.012, 0.05, 0.012), 'white', [x, 0.03, 1.02])
  boat(L, [-0.72, 0.82], -Math.PI / 2, [-0.92, 0.08]) // 划到前方欄杆前就淡出
  // 粉牆院落
  tiledWall(L, -0.4, -1.0, 0.25, -1.0)
  tiledWall(L, -0.4, -1.0, -0.4, 0.95)
  tiledWall(L, -0.4, 0.95, 0.6, 0.95)
  // 大雄寶殿（重簷）與後方鐘樓（八角亭）
  doubleHall(L, [-0.05, -0.6], 0.56, 0.38, 0.26)
  L.add(cyl(0.12, 0.12, 0.22, 8), 'wall', [-0.62, 0.14, -0.86])
  chineseRoof(L, [-0.62, 0.25, -0.86], 0.34, 0.34, 0.13)
  L.add(cyl(0.07, 0.07, 0.1, 8), 'wall', [-0.62, 0.36, -0.86])
  chineseRoof(L, [-0.62, 0.41, -0.86], 0.22, 0.22, 0.1)
  // 中間殿、前方山門
  hall(L, [-0.05, 0.05], 0.46, 0.26, 0.2, 0, 1.2)
  for (const ox of [-0.12, 0.02]) L.fine(cyl(0.04, 0.04, 0.012, 14), 'roofDeep', [ox, 0.1, 0.185], [Math.PI / 2, 0, 0])
  hall(L, [0.3, 0.72], 0.5, 0.26, 0.2, 0, 1.2)
  // 普明寶塔（右後方）
  pagoda(L, [0.66, -0.6])
  // 香爐、碑、樹與小人
  incense(L, [0.1, 0.38])
  for (const [sx, sz] of [[-0.25, 0.4], [0.82, 0.25]]) L.fine(rbox(0.06, 0.16, 0.03, 0.008), 'white', [sx, 0.08, sz])
  bloom(L, [0.45, 0.15], 0.8, 'green')
  bloom(L, [0.95, -0.05], 0.8)
  bloom(L, [-0.95, -0.95], 0.75)
  willow(L, [-1.0, 0.05], 0.9)
  for (const [rx, rz] of [[0.95, 0.55], [-0.98, 0.98]]) L.add(ball(0.06, 7, 5), 'stone', [rx, 0.05, rz], [0.3, rx, 0], [1, 1.3, 0.9])
  people(L, [[0.25, 0.3], [-0.1, 0.45], [0.4, -0.15], [-0.28, 0.6], [0.6, 0.45]])
}

// 自帶底座的微縮場景（placeholders.js 的 PLACEHOLDERS 會合併這份清單）
export const DIORAMAS = {
  airport: airportScene('機場'),
  airport_pvg: airportScene('PVG 機場'),
  garden: yuGarden,
  tower: pearl,
  skyline,
  cat_hotel: hotel,
  cat_park: amusementPark,
  cat_transit: trainStation,
  cat_transit_modern: (b) => trainStation(b, modernHouse),
  cat_food: cafe,
  shantang,
  xiyuan,
  hanshan,
  wukang,
}
