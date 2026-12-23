// 粉色等角微縮場景：每個模型自帶圓角厚底座（奶油頂面＋霧玫瑰色帶）與前方名牌，場景內有道路、草地、路燈、樹與小人
// 造型參考使用者提供的微縮插畫：飯店、豫園、陸家嘴、浦東機場、東方明珠、遊樂園、迪士尼樂園、火車站、咖啡餐廳、七里山塘、西園寺、寒山寺
// - 只用 three 內建幾何組成，依材質合併（bake）後每個模型只有十幾個網格
// - 細小零件（窗格、車道線、小人）不加描邊，避免手機上變成一團線
// - 底座為正方形，武康大樓 2.3（比例 1）；建築太小的場景用 plinth 的比例等比放大、底座跟著拓寬（b.fit、b.size），微縮導覽依底座大小排站距
import { BoxGeometry, BufferGeometry, CatmullRomCurve3, CylinderGeometry, Euler, ExtrudeGeometry, Float32BufferAttribute, IcosahedronGeometry, LatheGeometry, Path, Quaternion, RingGeometry, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3 } from 'three'
import { ball, capsule, cone, cyl, puck, rbox, ring, vault } from './modelParts.js'
import { swimPose } from './motions.js'
import { roofGeometry, taperTube } from './sweptRoof.js'

const SIZE = 2.3
export const PLINTH_TOP = 0.235

const HALF = Math.PI / 2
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
    strut: (from, to, radius, token, outline, segments) => {
      b.strut([from[0], from[1] + dy, from[2]], [to[0], to[1] + dy, to[2]], radius, token, outline, segments)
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

// 整組零件平移（x、z）：把主體建築整棟挪到底座中央時用
function shifted(L, dx, dz) {
  const at = ([x = 0, y = 0, z = 0] = []) => [x + dx, y, z + dz]
  return {
    add: (geometry, token, position, rotation, scale, outline) => L.add(geometry, token, at(position), rotation, scale, outline),
    fine: (geometry, token, position, rotation, scale) => L.fine(geometry, token, at(position), rotation, scale),
    strut: (from, to, ...rest) => L.strut(at(from), at(to), ...rest),
    rig: (pivot, motion) => L.rig(at(pivot), motion),
  }
}

// 圓角厚底座＋名牌（名牌的字由 buildPlaceholder 以貼圖畫上），底座一律是正方形（使用者指定）
// 比例一致（使用者指定）：所有場景以武康大樓的建物大小為一比一，場景內的建築依 scale 等比放大（b.fit），
// 放大後需要的空間直接把底座拓寬：畫面上的底座邊長 = size × scale。底座厚度、名牌與頂面高度一律除以 scale，
// 放大後在畫面上和武康大樓的底座一樣厚
// ornate：名牌為粉底金字、四角內凹的匾額造型，數值為名牌中心的 x（西園寺，對齊山門）
function plinth(b, label, size = SIZE, scale = 1, { ornate = null } = {}) {
  const k = 1 / scale
  b.add(rbox(size, 0.13 * k, size, 0.12 * k), 'cream', [0, 0.065 * k, 0])
  b.add(rbox(size - 0.03 * k, 0.05 * k, size - 0.03 * k, 0.04 * k), 'dusty', [0, 0.15 * k, 0], [0, 0, 0], 1, false)
  b.add(rbox(size - 0.07 * k, 0.07 * k, size - 0.07 * k, 0.05 * k), 'boardTop', [0, 0.2 * k, 0])
  const plate = { text: label, width: 0.82 * k, height: 0.17 * k, position: [size * 0.17, 0.115 * k, size / 2 + 0.035 * k] }
  if (ornate !== null) {
    const plaque = (w, h, r) => {
      const shape = new Shape().moveTo(-w / 2 + r, -h / 2).lineTo(w / 2 - r, -h / 2)
      shape.absarc(w / 2, -h / 2, r, Math.PI, Math.PI / 2, true).lineTo(w / 2, h / 2 - r)
      shape.absarc(w / 2, h / 2, r, Math.PI * 1.5, Math.PI, true).lineTo(-w / 2 + r, h / 2)
      shape.absarc(-w / 2, h / 2, r, 0, -Math.PI / 2, true).lineTo(-w / 2, -h / 2 + r)
      shape.absarc(-w / 2, -h / 2, r, Math.PI / 2, 0, true)
      return new ExtrudeGeometry(shape, { depth: 0.02 * k, bevelEnabled: true, bevelThickness: 0.006 * k, bevelSize: 0.006 * k, bevelSegments: 2, curveSegments: 8 })
    }
    const y = 0.115 * k
    b.add(plaque(0.98 * k, 0.2 * k, 0.035 * k), 'gold', [ornate, y, size / 2 - 0.004 * k])
    b.add(plaque(0.94 * k, 0.165 * k, 0.03 * k), 'pinkSoft', [ornate, y, size / 2 + 0.004 * k], [0, 0, 0], 1, false)
    Object.assign(plate, { gilded: true, width: 0.8 * k, height: 0.16 * k, position: [ornate, y, size / 2 + 0.033 * k] })
  } else b.add(rbox(plate.width + 0.06 * k, plate.height + 0.05 * k, 0.05 * k, 0.03 * k), 'cream', [plate.position[0], plate.position[1], size / 2 + 0.005 * k])
  b.plate = plate
  b.ownBase = true
  b.fit = scale
  b.size = size * scale // 畫面上的底座邊長（微縮導覽依此排站距、光圈與風景留白）
  return lifted(b, PLINTH_TOP * k)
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
// 小人：點一下時來回散步（方向與步調依序錯開）；第三個值為站立高度（站在廣場上時），第四個值為長袍色票（僧人、香客）
const people = tagged('person', function people(L, spots) {
  spots.forEach(([x, z, y = 0, robe = null], index) => {
    const along = index % 2 ? [0, 1] : [1, 0]
    const P = L.rig([x, y, z], { type: 'walk', dir: index % 3 ? along : along.map((v) => -v), amp: 0.06 + (index % 3) * 0.015, laps: 1 + (index % 2), steps: 14 + (index % 3) * 2 })
    if (robe) {
      // 穿長袍的人（僧人、香客）：下襬較寬的長袍、合十的雙手
      P.fine(cyl(0.008, 0.017, 0.056, 10), robe, [0, 0.028, 0])
      P.fine(ball(0.011, 8, 6), robe, [0, 0.053, 0], [0, 0, 0], [1.25, 0.8, 1])
      P.fine(ball(0.006, 6, 4), 'cream', [0, 0.044, 0.012])
      P.fine(ball(0.0115, 8, 6), 'cream', [0, 0.074, 0])
      return
    }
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

// ---------- 豫園 ----------
function yuGarden(b) {
  const L = plinth(b, '豫園', SIZE, 1.25)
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
// 造型參考真實窄體客機（使用者指定）：流線機身（圓潤機鼻、往上收的機尾錐）、後掠下單翼＋翼尖小翼、翼下兩具發動機、
// 後掠垂直尾翼與水平尾翼、駕駛艙擋風玻璃、兩側一排圓形客艙窗（window 材質，入夜後亮起暖黃燈光）、艙門、腰線與起落架
// 零件先在飛機自己的座標（x 往機頭、y 往上、z 往右翼，單位為 size 1）組好，再整架轉向、縮放放到停機位
const FUSE_Y = 0.09 // 機身中心高
const FUSE_R = 0.045
const FUSE_PROFILE = [[-0.275, 0], [-0.27, 0.007], [-0.24, 0.016], [-0.19, 0.03], [-0.14, 0.04], [-0.1, 0.045], [0.16, 0.045], [0.2, 0.042], [0.225, 0.036], [0.245, 0.027], [0.258, 0.016], [0.264, 0.006], [0.266, 0]]
const TAIL_START = -0.1 // 機尾錐從這裡開始往上收（下緣斜上去、上緣幾乎水平）
const tailLift = (lx) => (lx < TAIL_START ? 0.028 * Math.min(1, (TAIL_START - lx) / 0.175) ** 1.4 : 0)
const fuseRadius = (lx) => {
  for (let i = 1; i < FUSE_PROFILE.length; i += 1) {
    const [x1, r1] = FUSE_PROFILE[i - 1]
    const [x2, r2] = FUSE_PROFILE[i]
    if (lx <= x2) return r1 + ((r2 - r1) * (lx - x1)) / (x2 - x1)
  }
  return 0
}
function fuselage() {
  const geometry = new LatheGeometry(FUSE_PROFILE.map(([lx, r]) => new Vector2(r, lx)), 28).rotateZ(-Math.PI / 2)
  const position = geometry.attributes.position
  for (let i = 0; i < position.count; i += 1) position.setY(i, position.getY(i) + FUSE_Y + tailLift(position.getX(i)))
  position.needsUpdate = true
  return geometry
}
// 平面外框（x, z）擠出成薄板，置中在 y = 0
const plate = (points, t) => prism(points, t).translate(0, -t / 2, 0)
// 側面外框（x, y）擠出成薄板（垂直尾翼），置中在 z = 0，邊緣微圓
function fin(points, t) {
  const shape = new Shape()
  points.forEach(([px, py], index) => (index ? shape.lineTo(px, py) : shape.moveTo(px, py)))
  shape.closePath()
  return new ExtrudeGeometry(shape, { depth: t, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2, curveSegments: 4 }).translate(0, 0, -t / 2)
}
function plane(L0, [x0, z0], angle, size = 1, fly = null) {
  const L = fly ? L0.rig([x0, 0, z0], fly) : L0
  const [x, z] = fly ? [0, 0] : [x0, z0]
  // 飛機不加描邊：機身細、機翼與尾翼很薄，描邊會糊成一圈粗粉框，看起來像玩具（使用者要更像真實飛機）
  const put = (geometry, token) => L.fine(geometry, token, [x, 0, z], [0, angle, 0], size)
  const fine = (geometry, token) => L.fine(geometry, token, [x, 0, z], [0, angle, 0], size)
  // 機身與腰線
  put(fuselage(), 'white')
  fine(box(0.25, 0.006, FUSE_R * 2 + 0.003).translate(0.035, FUSE_Y - 0.008, 0), 'roof')
  fine(box(0.22, 0.003, FUSE_R * 2 + 0.002).translate(0.03, FUSE_Y - 0.016, 0), 'pinkDeep')
  // 駕駛艙擋風玻璃：沿機鼻上緣排成一圈四片，順著機鼻往前下的斜面貼在表面上
  const COCKPIT_X = 0.236
  const cockpitR = fuseRadius(COCKPIT_X) - 0.0015
  for (const theta of [-0.93, -0.31, 0.31, 0.93]) {
    fine(rbox(0.013, 0.004, 0.0185, 0.0015).rotateZ(-0.65).rotateX(theta).translate(COCKPIT_X, FUSE_Y + cockpitR * Math.cos(theta), cockpitR * Math.sin(theta)), 'cabin')
  }
  for (const side of [-1, 1]) {
    // 客艙窗：一排圓窗（機翼上方照樣有），入夜後亮燈
    for (let lx = -0.085; lx <= 0.165; lx += 0.021) {
      fine(cyl(0.0058, 0.0058, 0.004, 12).rotateX(Math.PI / 2).translate(lx, FUSE_Y + 0.011, side * 0.0425), 'cabin')
    }
    // 前艙門（接空橋）
    fine(rbox(0.017, 0.032, 0.006, 0.002).translate(0.19, FUSE_Y + 0.001, side * (fuseRadius(0.19) - 0.002)), 'pinkSoft')
  }
  // 主翼：後掠下單翼＋上反角＋翼尖小翼（右翼 side 1、左翼 side −1）
  const WING_Y = FUSE_Y - 0.026
  for (const side of [-1, 1]) {
    const tilt = 0.05 // 上反角
    const wing = plate([[0.08, side * 0.02], [0.078, side * 0.035], [-0.1, side * 0.262], [-0.142, side * 0.262], [-0.075, side * 0.06], [-0.085, side * 0.035], [-0.085, side * 0.02]], 0.011)
    put(wing.rotateX(-side * tilt).translate(0, WING_Y, 0), 'white')
    const tipY = WING_Y + 0.262 * Math.sin(tilt)
    put(fin([[-0.1, 0], [-0.142, 0], [-0.152, 0.038], [-0.136, 0.038]], 0.005).translate(0, tipY, side * 0.262), 'roof')
    fine(ball(0.005, 8, 6).translate(-0.12, tipY + 0.002, side * 0.268), 'lamp') // 翼尖航行燈
    // 翼下發動機：吊架＋短胖發動機艙＋玫瑰金進氣唇口＋深色風扇
    const ez = side * 0.105
    const ey = WING_Y + 0.105 * Math.sin(tilt) - 0.03
    fine(rbox(0.05, 0.022, 0.007, 0.003).translate(0.018, ey + 0.02, ez), 'white')
    put(cyl(0.021, 0.017, 0.085, 18).rotateZ(-Math.PI / 2).translate(0.045, ey, ez), 'white')
    fine(ring(0.019, 0.0038).rotateY(Math.PI / 2).translate(0.088, ey, ez), 'gold')
    fine(cyl(0.017, 0.017, 0.004, 16).rotateZ(-Math.PI / 2).translate(0.086, ey, ez), 'roofDeep')
    fine(cone(0.006, 0.012, 10).rotateZ(-Math.PI / 2).translate(0.09, ey, ez), 'gold') // 風扇鼻錐
    fine(cyl(0.011, 0.008, 0.02, 12).rotateZ(-Math.PI / 2).translate(-0.006, ey, ez), 'dusty') // 尾噴口
  }
  // 機尾（使用者提醒注意機尾）：機身尾錐往上收，後掠垂直尾翼帶背鰭、上緣圓潤，兩側有圓形徽記；水平尾翼後掠、略帶上反角
  const tailTop = FUSE_Y + FUSE_R + tailLift(-0.2) - 0.012
  put(fin([[-0.09, FUSE_Y + 0.036], [-0.15, FUSE_Y + 0.052], [-0.215, tailTop + 0.11], [-0.25, tailTop + 0.115], [-0.262, tailTop + 0.1], [-0.268, tailTop - 0.005], [-0.18, FUSE_Y + 0.03]], 0.007), 'roof')
  for (const side of [-1, 1]) {
    fine(cyl(0.017, 0.017, 0.003, 18).rotateX(Math.PI / 2).translate(-0.225, tailTop + 0.06, side * 0.0058), 'white')
    fine(ball(0.008, 12, 8).scale(1, 1, 0.3).translate(-0.225, tailTop + 0.06, side * 0.0072), 'blossom')
    const stab = plate([[-0.19, side * 0.008], [-0.235, side * 0.1], [-0.262, side * 0.1], [-0.262, side * 0.008]], 0.005)
    put(stab.rotateX(-side * 0.06).translate(0, FUSE_Y + 0.006 + tailLift(-0.23), 0), 'white')
  }
  fine(ball(0.005, 8, 6).translate(-0.258, tailTop + 0.118, 0), 'lamp') // 尾翼頂的閃光燈
  fine(ball(0.005, 8, 6).translate(-0.02, FUSE_Y + FUSE_R + 0.002, 0), 'lamp') // 機背防撞燈
  // 起落架：機鼻一組、主翼下兩組（深色輪胎）
  const gear = (lx, lz, wheels) => {
    fine(cyl(0.0035, 0.0035, FUSE_Y - FUSE_R + 0.004).translate(lx, (FUSE_Y - FUSE_R + 0.004) / 2 + 0.008, lz), 'gold')
    for (const dz of wheels) fine(cyl(0.011, 0.011, 0.007, 12).rotateX(Math.PI / 2).translate(lx, 0.011, lz + dz), 'roofDeep')
  }
  gear(0.19, 0, [-0.006, 0.006])
  for (const side of [-1, 1]) gear(-0.03, side * 0.04, [-0.007, 0.007])
}
// 停機位那架飛機的航線（相對停機位的位移）。停機時機頭朝航廈（−z），和真實機場一樣機頭進、推出離開
// 跑道在前方（z = RUNWAY_Z），由左往右起降。yaw：0 機頭朝 −z（航廈）、−π/2 朝 +x、π/2 朝 −x
const GATE = [0.1, 0.52]
// 滑行道與跑道往前挪（使用者指定：滑行中的飛機不可撞到停機位的飛機，空間不夠就擴底座）：
// 停在停機位的飛機機尾伸到 z ≈ 0.74，滑行道上的飛機半翼展約 0.21，平行滑行道中線要在 0.98 之後
const TAXI_Z = 1.04 // 平行滑行道中線（翼尖與機尾之間留約 0.09 的空隙）
const RUNWAY_Z = 1.47
const QUARTER = Math.PI / 2
const PLANE_TRIP = (() => {
  const dz = RUNWAY_Z - GATE[1]
  const TW_DZ = TAXI_Z - GATE[1] // 平行滑行道
  const EXIT = [-0.25, -0.55] // 中間的斜向快速出口「/」：接平行滑行道與接跑道的 x
  const END = -1.24 - GATE[0] // 左端連絡道（airportScene 的 END_X）
  const BEND = 0.28 // 平行滑行道接連絡道的大弧度彎道半徑（airportScene 的 BEND）
  const PUSH_R = 0.18 // 後推轉彎的半徑：退到平行滑行道時，機尾往右（+x）甩過去
  const PUSH_X = PUSH_R + 0.05 // 轉完再直直退一小段，機身擺正後才停
  const LINE_UP = END + 0.24 // 跑道頭對正等待起飛的位置（跑道頭橫線之後、09 跑道編號上）
  const key = (t, x, y, z, yaw, extra = {}) => ({ t, at: [x, y, z], yaw, pitch: 0, alpha: 1, ease: 'inout', ...extra })
  return {
    type: 'plane',
    nose: -1, // 機頭朝 −z
    ms: 11000, // 降落（滑行放慢，使用者嫌滑行太快）
    departMs: 27000, // 起飛：後推約 5.5 秒 → 慢慢滑行約 13 秒 → 在跑道頭停 2 秒 → 加速滑跑起飛約 5 秒（使用者嫌滑行太快）
    // 起飛：後推（使用者指定像真實機場：機尾在前慢慢倒退，先直直退出停機位，再沿圓弧把機尾甩向右、機頭轉向左，停在平行滑行道上）
    // → 沿平行滑行道慢慢滑到左端 → 順著大弧度彎道與連絡道轉上跑道、在跑道頭對正停下（使用者指定先停頓一下）
    // → 從靜止漸漸加速滑跑、抬頭拉起、爬升遠去
    depart: [
      key(0, 0, 0, 0, 0),
      key(0.204, PUSH_X, 0, TW_DZ, QUARTER, { via: [[0, TW_DZ]], radius: PUSH_R, reverse: true }),
      key(0.25, PUSH_X, 0, TW_DZ, QUARTER), // 拖車脫鉤，準備滑行
      key(0.73, LINE_UP, 0, dz, -QUARTER, {
        ease: 'linear',
        flight: {
          corners: [[PUSH_X, TW_DZ], [END, TW_DZ], [END, dz], [LINE_UP, dz]],
          radius: [BEND, 0.12],
          // 慢慢起步 → 等速慢慢滑行 → 轉上跑道時再放慢 → 在跑道頭平順停下
          speed: [[0, 0], [0.12, 1], [0.7, 1], [0.85, 0.6], [1, 0]],
          lift: [{ d: 0, y: 0, pitch: 0, alpha: 1 }, { d: 1e6, y: 0, pitch: 0, alpha: 1 }],
        },
      }),
      key(0.8, LINE_UP, 0, dz, -QUARTER), // 跑道頭對正停頓
      key(1, 1.9, 0.85, dz, -QUARTER, {
        ease: 'linear',
        flight: {
          corners: [[LINE_UP, dz], [1.9, dz]],
          radius: 0.1,
          // 從靜止漸漸加速：越跑越快，拉起後維持爬升速度
          speed: [[0, 0], [0.75, 1.4], [1, 1.6]],
          lift: [
            { d: 0, y: 0, pitch: 0, alpha: 1 },
            { d: -1.25, y: 0, pitch: 0, alpha: 1 },
            { d: -1.0, y: 0.03, pitch: 0.3, alpha: 1, ease: 'in' }, // 抬頭離地
            { d: -0.4, y: 0.45, pitch: 0.32, alpha: 1, ease: 'linear' },
            { d: -1e-6, y: 0.85, pitch: 0.32, alpha: 0, ease: 'linear' },
          ],
        },
      }),
    ],
    // 降落：從左上方等速進場 → 拉平著陸 → 邊減速邊從斜向快速出口「/」離開跑道 → 沿平行滑行道 → 轉向航廈滑進停機位慢慢停好
    arrive: {
      corners: [[-2.0, dz], [EXIT[1], dz], [EXIT[0], TW_DZ], [0, TW_DZ], [0, 0]],
      radius: [0.12, 0.1, 0.12],
      speed: [[0, 1], [0.22, 1], [0.4, 0.42], [0.85, 0.36], [1, 0]],
      lift: [
        { d: 0, y: 0.85, pitch: -0.08, alpha: 0 },
        { d: 0.3, y: 0.628, pitch: -0.08, alpha: 1, ease: 'linear' },
        { d: 0.85, y: 0.222, pitch: -0.05, alpha: 1, ease: 'linear' },
        { d: 1.15, y: 0, pitch: 0.06, alpha: 1, ease: 'flare' }, // 拉平著陸
        { d: 1.4, y: 0, pitch: 0, alpha: 1 },
      ],
    },
  }
})()

// 跑道編號：七段式數字畫成白色細條，dir = 1 時字頂朝 +x（從左端進場看得正），dir = −1 時字頂朝 −x
const SEGMENTS = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' }
function runwayNumber(L, text, [cx, cz], dir, h = 0.12, w = 0.055, t = 0.014) {
  const pitch = w + 0.03
  ;[...text].forEach((digit, index) => {
    const u0 = (index - (text.length - 1) / 2) * pitch
    const seg = {
      a: [u0, h, true], d: [u0, 0, true], g: [u0, h / 2, true],
      f: [u0 - w / 2, h * 0.75, false], b: [u0 + w / 2, h * 0.75, false],
      e: [u0 - w / 2, h * 0.25, false], c: [u0 + w / 2, h * 0.25, false],
    }
    for (const key of SEGMENTS[digit]) {
      const [u, v, across] = seg[key]
      const x = cx + dir * (v - h / 2)
      const z = cz + dir * u
      L.fine(across ? box(t, 0.004, w + t) : box(h / 2 + t, 0.004, t), 'white', [x, 0.023, z])
    }
  })
}

function airportScene(label) {
  return (b) => {
    // 底座 3.2（原本 3.0；滑行道與跑道往前挪、讓滑行的飛機不撞到停機位的飛機，使用者指定空間不夠就擴底座），
    // 整個場景再往後挪 0.09，前後留白一樣；外圈多出草地、機庫、油槽與停車場
    const base = plinth(b, label, 3.2, 2)
    base.fine(box(3.06, 0.01, 3.06), 'grass', [0, 0.005, 0])
    const L = shifted(base, 0, -0.09)
    // 配置（使用者畫的草圖）：停機坪（飛機整架停在上面）→ 平行滑行道 → 草地與斜向快速出口 → 最外側的跑道
    const TW = TAXI_Z // 平行滑行道中線
    L.add(rbox(2.1, 0.02, 0.34, 0.02), 'grass', [0, 0.012, -0.9])
    // 跑道與滑行道是同一塊路面（使用者指定一體成形）：同一高度、同一材質，接口與轉角一律以圓弧修圓
    const PAVE_Y = 0.006
    const PAVE_H = 0.012
    const pave = (points) => L.fine(prism(points, PAVE_H), 'tarmac', [0, PAVE_Y, 0])
    const HALF_RUNWAY = 0.11
    const HALF_TAXI = 0.06
    // 跑道：圓角長方形（四角圓弧）
    const roundRect = (cx, cz, w, d, r) => {
      const points = []
      for (const [sx, sz, start] of [[1, 1, 0], [-1, 1, 0.5], [-1, -1, 1], [1, -1, 1.5]]) {
        for (let i = 0; i <= 6; i += 1) {
          const a = (start + (i / 6) * 0.5) * Math.PI
          points.push([cx + sx * (w / 2 - r) + Math.cos(a) * r, cz + sz * (d / 2 - r) + Math.sin(a) * r])
        }
      }
      return points
    }
    pave(roundRect(0, RUNWAY_Z, 2.8, HALF_RUNWAY * 2, 0.08))
    // 停機坪：同一塊路面，前緣接平行滑行道，四角圓弧，和滑行道相接的兩個內角也填成圓弧
    // 兩端的平行滑行道以大半徑圓弧（使用者畫的黃金曲線）一路彎進跑道，取代直角轉角
    const BEND = 0.28 // 彎道中線半徑
    const END_X = 1.24 // 兩端連絡道中線：置中在跑道盡頭兩排白色邊燈（x 1.18 與 1.3）中間（使用者指定）
    const BEND_X = END_X - BEND // 平行滑行道直線段到這裡開始彎
    const APRON = { x: 1.08, back: -1.08 }
    // 停機坪：後方兩角圓弧，前緣伸進滑行道底下（兩側沿著彎道內收），和滑行道接成一片
    const apron = [[APRON.x, TW], [BEND_X, TW + HALF_TAXI - 0.02], [-BEND_X, TW + HALF_TAXI - 0.02], [-APRON.x, TW]]
    for (const [sx, start] of [[-1, 1], [1, 1.5]]) {
      for (let i = 0; i <= 6; i += 1) {
        const a = (start + (i / 6) * 0.5) * Math.PI
        apron.push([sx * (APRON.x - 0.1) + Math.cos(a) * 0.1, APRON.back + 0.1 + Math.sin(a) * 0.1])
      }
    }
    pave(apron)
    // 滑行道：平行滑行道、兩端垂直連絡道、左右對稱各兩條斜向快速出口（左邊靠中間那條「/」是登機門那架飛機起降走的）
    const strip = (x1, z1, x2, z2) => {
      const length = Math.hypot(x2 - x1, z2 - z1)
      L.fine(box(length, PAVE_H, HALF_TAXI * 2), 'tarmac', [(x1 + x2) / 2, PAVE_Y + PAVE_H / 2, (z1 + z2) / 2], [0, Math.atan2(-(z2 - z1), x2 - x1), 0])
    }
    strip(-BEND_X, TW, BEND_X, TW)
    // 彎道：圓環扇形，從平行滑行道（朝 ±x）平順轉成朝跑道（+z）
    const bendAt = (side, phi, r) => [side * (BEND_X + Math.sin(phi) * r), TW + BEND - Math.cos(phi) * r]
    for (const side of [-1, 1]) {
      const outer = Array.from({ length: 17 }, (_, i) => bendAt(side, (i / 16) * QUARTER, BEND + HALF_TAXI))
      const inner = Array.from({ length: 17 }, (_, i) => bendAt(side, ((16 - i) / 16) * QUARTER, BEND - HALF_TAXI))
      pave([...outer, ...inner])
      strip(side * END_X, TW + BEND, side * END_X, RUNWAY_Z)
    }
    // 平行滑行道兩端外側轉角做成圓弧（半徑＝半個路寬）
    const branches = [
      // 斜向快速出口以中線左右對稱：左邊兩條「/」、右邊兩條「\」
      ...[0.15, 0.55].flatMap((x) => [[-x, -x - 0.3], [x, x + 0.3]]),
    ].map(([x1, x2]) => {
      const length = Math.hypot(x2 - x1, RUNWAY_Z - TW)
      return { a: [x1, TW], b: [x2, RUNWAY_Z], e: [(x2 - x1) / length, (RUNWAY_Z - TW) / length] }
    })
    for (const { a, b } of branches) strip(a[0], a[1], b[0], b[1])
    // 內側轉角的圓弧填角：兩條路緣在 P 相交，u、v 為沿兩條路緣離開轉角的方向
    const fillet = ([px, pz], [ux, uz], [vx, vz], r = 0.1) => {
      const theta = Math.acos(Math.min(1, Math.max(-1, ux * vx + uz * vz)))
      const reach = r / Math.tan(theta / 2)
      const bl = Math.hypot(ux + vx, uz + vz)
      const away = r / Math.sin(theta / 2)
      const [cx, cz] = [px + ((ux + vx) / bl) * away, pz + ((uz + vz) / bl) * away]
      const t1 = [px + ux * reach, pz + uz * reach]
      const t2 = [px + vx * reach, pz + vz * reach]
      const a1 = Math.atan2(t1[1] - cz, t1[0] - cx)
      let sweep = Math.atan2(t2[1] - cz, t2[0] - cx) - a1
      while (sweep > Math.PI) sweep -= Math.PI * 2
      while (sweep < -Math.PI) sweep += Math.PI * 2
      const arc = []
      for (let i = 0; i <= 10; i += 1) arc.push([cx + Math.cos(a1 + (sweep * i) / 10) * r, cz + Math.sin(a1 + (sweep * i) / 10) * r])
      pave([[px, pz], ...arc])
    }
    for (const side of [-1, 1]) {
      // 停機坪側邊與彎道外緣的內角
      const phi = Math.asin((APRON.x - BEND_X) / (BEND + HALF_TAXI))
      fillet(bendAt(side, phi, BEND + HALF_TAXI), [0, -1], [side * Math.cos(phi), Math.sin(phi)], 0.08)
      // 彎道直線段接跑道的兩個內角
      for (const edge of [-1, 1]) fillet([side * END_X + edge * HALF_TAXI, RUNWAY_Z - HALF_RUNWAY], [edge, 0], [0, -1], 0.07)
    }
    for (const { a, e } of branches) {
      const [ex, ez] = e
      for (const side of [-1, 1]) {
        const [ox, oz] = [-ez * side * HALF_TAXI, ex * side * HALF_TAXI]
        const out = [Math.sign(ox), 0]
        const edgeAt = (z) => {
          const t = (z - a[1] - oz) / ez
          return [a[0] + ox + ex * t, z]
        }
        // 接平行滑行道（連絡道的外側是滑行道盡頭的圓角，不填）
        fillet(edgeAt(TW + HALF_TAXI), out, [ex, ez])
        // 接跑道
        fillet(edgeAt(RUNWAY_Z - HALF_RUNWAY), out, [-ex, -ez])
      }
    }
    withTag({ kind: 'runway' }, () => {
      for (let x = -0.72; x <= 0.73; x += 0.16) L.fine(box(0.09, 0.004, 0.016), 'white', [x, 0.021, RUNWAY_Z]) // 跑道中心線（畫在跑道路面上）
      runwayNumber(L, '09', [-1.0, RUNWAY_Z], 1)
      runwayNumber(L, '27', [1.0, RUNWAY_Z], -1)
      for (const end of [-1, 1]) L.fine(box(0.016, 0.004, 0.19), 'white', [end * 1.13, 0.021, RUNWAY_Z])
      // 黃色滑行中線（跑道上不畫）：平行滑行道為直線，轉進連絡道與快速出口的地方畫成平順的圓弧
      const ochrePath = (points, onRunway = false) => {
        for (let i = 1; i < points.length; i += 1) {
          const [x1, z1] = points[i - 1]
          const [x2, z2] = points[i]
          const mz = (z1 + z2) / 2
          if (!onRunway && mz > RUNWAY_Z - HALF_RUNWAY - 0.01) continue
          const length = Math.hypot(x2 - x1, z2 - z1)
          L.fine(box(length + 0.004, 0.004, 0.014), 'ochre', [(x1 + x2) / 2, 0.02, mz], [0, Math.atan2(-(z2 - z1), x2 - x1), 0])
        }
      }
      // 平行滑行道中線連同兩端彎道，一條連續的線
      ochrePath([
        ...Array.from({ length: 17 }, (_, i) => bendAt(-1, ((16 - i) / 16) * QUARTER, BEND)),
        ...Array.from({ length: 17 }, (_, i) => bendAt(1, (i / 16) * QUARTER, BEND)),
      ])
      const bez = (p0, p1, p2, n = 12) => Array.from({ length: n + 1 }, (_, i) => {
        const t = i / n
        const k = [(1 - t) ** 2, 2 * t * (1 - t), t ** 2]
        return [k[0] * p0[0] + k[1] * p1[0] + k[2] * p2[0], k[0] * p0[1] + k[1] * p1[1] + k[2] * p2[1]]
      })
      // 兩端彎道的黃線順著同一弧度轉直進跑道，再以一條圓弧彎向跑道中間、併進中心線
      // （使用者指定：不畫往跑道外側彎出去的線）
      for (const side of [-1, 1]) {
        const b = [side * END_X, RUNWAY_Z]
        const q = [b[0], RUNWAY_Z - 0.1]
        ochrePath([bendAt(side, QUARTER, BEND), q])
        ochrePath(bez(q, b, [b[0] - side * 0.1, b[1]], 16), true)
      }
      // 快速出口的黃線（使用者畫的）：上端從平行滑行道左右兩邊各彎一條進出口（Y 字分岔），
      // 下端接跑道處是人字形
      const TURN = 0.16
      const LEAD = 0.14
      for (const { a, b, e } of branches) {
        const m = [a[0] + e[0] * TURN, a[1] + e[1] * TURN]
        for (const from of [-1, 1]) ochrePath(bez([a[0] + from * TURN, a[1]], a, m))
        const q = [b[0] - e[0] * LEAD, b[1] - e[1] * LEAD]
        // 接跑道處是人字形（使用者指定）：反彎回跑道中間（左「<」右「)」）與順著出口方向各一條圓弧併進中心線；
        // 順向那條在跑道編號前收住
        ochrePath([m, q])
        ochrePath(bez(q, b, [b[0] - Math.sign(e[0]) * LEAD, b[1]], 16), true)
        ochrePath(bez(q, b, [Math.sign(e[0]) * Math.min(Math.abs(b[0]) + LEAD, 0.9), b[1]], 16), true)
      }
      for (const x of [-0.5, GATE[0], 0.7]) L.fine(box(0.014, 0.004, TW - 0.2), 'ochre', [x, 0.02, (TW + 0.2) / 2]) // 停機位導引線：接到平行滑行道中線
      for (const x of [-END_X, END_X]) for (const z of [RUNWAY_Z - 0.14]) L.fine(box(0.12, 0.004, 0.012), 'ochre', [x, 0.02, z])
    })
    // 滑行道藍色邊燈、跑道邊燈
    for (let i = 0; i < 11; i += 1) for (const z of [TW - 0.075]) L.fine(ball(0.009, 6, 4), 'skyGlass', [-1.0 + i * 0.2, 0.02, z])
    for (let i = 0; i < 9; i += 1) for (const side of [-1, 1]) L.fine(ball(0.012, 6, 4), 'gold', [-0.96 + i * 0.24, 0.024, RUNWAY_Z + side * 0.105])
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
    // 登機門空橋（使用者畫的）：從航廈垂直伸出的走廊 → 圓形旋轉台（下有支柱）→ 轉向左邊、接到機頭後方機門的艙口
    for (const px of [-0.5, GATE[0], 0.7]) {
      const bx = px + 0.15
      L.add(rbox(0.065, 0.06, 0.36, 0.015), 'wall', [bx, 0.16, 0.12])
      for (let k = 0; k < 4; k += 1) L.fine(box(0.067, 0.03, 0.006), 'skyGlass', [bx, 0.165, -0.01 + k * 0.08])
      L.add(cyl(0.048, 0.048, 0.075, 16), 'cream', [bx, 0.155, 0.33])
      L.fine(cyl(0.05, 0.05, 0.012, 16), 'roofDeep', [bx, 0.198, 0.33])
      L.fine(cyl(0.012, 0.016, 0.115, 8), 'roofDeep', [bx, 0.0575, 0.33])
      L.add(rbox(0.07, 0.055, 0.06, 0.015), 'wall', [bx - 0.075, 0.14, 0.36])
      L.fine(box(0.012, 0.045, 0.05), 'roofDeep', [bx - 0.112, 0.14, 0.36])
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
    for (const [cx, cz, token] of [[-0.9, 0.15, 'white'], [-0.68, 0.15, 'pinkSoft'], [0.32, 0.2, 'white'], [-0.92, 0.5, 'pinkSoft']]) car(L, [cx, cz], 0, token)
    for (const [lx, lz] of [[-0.95, -0.05], [0.95, 0.0], [-0.22, 0.3], [0.42, 0.3]]) lamp(L, lx, lz, 0.3)
    for (let i = 0; i < 6; i += 1) shrub(L, [-0.9 + i * 0.3, -0.92], 1.1) // 右後角是塔台，不放樹叢
    // 跑道兩端延伸段的邊燈
    for (const x of [-1.3, -1.18, 1.18, 1.3]) for (const side of [-1, 1]) L.fine(ball(0.01, 6, 4), 'lamp', [x, 0.03, RUNWAY_Z + side * 0.1])
    // 左側機庫（弧形屋頂）與一架停在機庫前的小飛機的位置留給地勤車道
    L.add(rbox(0.26, 0.16, 0.56, 0.02), 'wall', [-1.26, 0.08, -0.1])
    L.add(vault(0.13, 0.56), 'roof', [-1.26, 0.16, -0.1], [0, Math.PI / 2, 0], [1, 0.6, 1])
    L.fine(box(0.012, 0.12, 0.4), 'skyGlass', [-1.125, 0.07, -0.1])
    for (let k = 0; k < 4; k += 1) L.fine(box(0.004, 0.12, 0.004), 'white', [-1.12, 0.07, -0.25 + k * 0.1])
    // 右側油槽與管線
    for (const [ox, oz] of [[1.26, -0.2], [1.26, 0.2]]) {
      L.add(cyl(0.1, 0.1, 0.14, 18), 'cream', [ox, 0.07, oz])
      L.fine(cyl(0.102, 0.102, 0.02, 18), 'pinkSoft', [ox, 0.1, oz])
      L.add(cyl(0.1, 0.1, 0.012, 18), 'dusty', [ox, 0.146, oz])
    }
    L.fine(box(0.012, 0.012, 0.4), 'copper', [1.14, 0.03, 0])
    // 後方停車場：白色車格線與停好的車、兩側行道樹
    L.add(rbox(2.2, 0.012, 0.28, 0.01), 'road', [-0.1, 0.012, -1.26], [0, 0, 0], 1, false)
    for (let i = 0; i <= 10; i += 1) L.fine(box(0.008, 0.004, 0.2), 'white', [-1.1 + i * 0.2, 0.02, -1.26])
    for (const [cx, token] of [[-0.9, 'pinkSoft'], [-0.5, 'white'], [-0.3, 'dusty'], [0.3, 'pinkSoft'], [0.5, 'white']]) car(L, [cx, -1.26], Math.PI / 2, token)
    for (const tz of [-1.26]) for (const tx of [1.22, -1.34]) bloom(L, [tx, tz], 0.7)
    for (const [lx, lz] of [[-1.3, 0.4], [1.3, 0.5], [1.1, -1.12]]) lamp(L, lx, lz, 0.3)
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
  const L = plinth(b, '遊樂園', SIZE, 1.1)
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
  for (const side of [-1, 1]) {
    L.fine(cone(0.016, 0.06, 6), 'roofDeep', [x + Math.cos(rotY) * side * (w / 2 + 0.02), y + h + 0.02, z - Math.sin(rotY) * side * (w / 2 + 0.02)], [0, 0, -side * 0.9 * Math.cos(rotY)])
  }
}
// 石拱橋：側面輪廓（兩端落在 base 高度、中間拱起）沿寬度擠出，兩側實心欄板、橋面有階梯線
// 橋洞（使用者指定：橋不可把河切斷）：從水面底下（y = 0）起拱的橢圓大橋洞，半寬 clear 等於河面（水池）的一半寬，
// 兩端橋台只落在岸上，河水從整個橋洞底下穿過去；拱頂高度自動取「每一處都留得住橋面厚度」的最大值
// rotY = 0 時橋身沿 x 方向（跨越沿 z 流的河）
function archBridge(L, [x, z], span, width = 0.18, rotY = 0, base = 0, rise = span * 0.26, clear = span * 0.31, posts = 0) {
  const half = span / 2
  const h0 = base + 0.02
  const c = Math.cos(rotY)
  const s = Math.sin(rotY)
  const at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c]
  const opening = Math.min(clear, half - 0.03)
  const deck = (lx) => h0 + rise * (1 - (lx / half) ** 2) // 橋面高度（二次貝茲曲線，x 等速）
  const THICK = 0.022 // 橋洞頂到橋面最少留的厚度
  let arch = deck(0) - THICK
  for (let i = 1; i < 40; i += 1) {
    const lx = (i / 40) * opening
    arch = Math.min(arch, (deck(lx) - THICK) / Math.sqrt(1 - (lx / opening) ** 2))
  }
  const body = new Shape()
  body.moveTo(-half, 0)
  body.lineTo(-half, h0)
  body.quadraticCurveTo(0, h0 + 2 * rise, half, h0)
  body.lineTo(half, 0)
  body.lineTo(opening, 0)
  body.absellipse(0, 0, opening, arch, 0, Math.PI, false)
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
  // 欄杆望柱：兩側對稱、沿橋面弧線等距排列，柱頭小圓珠
  for (let i = 0; i <= posts && posts; i += 1) {
    const t = i / posts
    for (const side of [-1, 1]) {
      const [px, pz] = at(half * (2 * t - 1) * 0.96, side * (width / 2 - 0.008))
      const py = h0 + 4 * rise * t * (1 - t) + 0.045
      L.fine(box(0.014, 0.03, 0.014), 'white', [px, py + 0.012, pz], [0, rotY, 0])
      L.fine(ball(0.008, 6, 4), 'white', [px, py + 0.03, pz])
    }
  }
}

// 沿 x 方向的粉牆，中間挖出圓形月洞門（白色門框、瓦頂）
function moonWallX(L, [x, z], length, h, r) {
  const shape = new Shape()
  shape.moveTo(-length / 2, 0)
  shape.lineTo(length / 2, 0)
  shape.lineTo(length / 2, h)
  shape.lineTo(-length / 2, h)
  shape.closePath()
  const hole = new Shape()
  hole.absarc(0, r + 0.012, r, 0, Math.PI * 2, true)
  shape.holes.push(hole)
  L.add(new ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, -0.025), 'wall', [x, 0, z])
  for (const side of [-1, 1]) L.add(ring(r, 0.01), 'white', [x, r + 0.012, z + side * 0.027])
  L.add(rbox(length + 0.03, 0.03, 0.1, 0.01), 'roof', [x, h + 0.012, z])
}

const shapeOf = (points) => {
  const shape = new Shape()
  points.forEach(([x, z], i) => (i ? shape.lineTo(x, -z) : shape.moveTo(x, -z)))
  shape.closePath()
  return shape
}

// ---------- 地區旅館（依住宿所在國家切換，hotelStyles.js）：造型參考使用者提供的四張微縮插畫 ----------
// 三角形擠出（屋脊沿 x）：山牆、雪蓋
function prismShape(d, h, w) {
  const shape = new Shape()
  shape.moveTo(-d / 2, 0)
  shape.lineTo(d / 2, 0)
  shape.lineTo(0, h)
  shape.closePath()
  return new ExtrudeGeometry(shape, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(Math.PI / 2)
}
// 溫泉蒸氣：三團半透明的霧，點一下時往上飄、變大並淡出
function steam(L, [x, y, z], laps) {
  const S = L.rig([x, y, z], { type: 'drift', height: 0.3, laps, grow: 0.8 })
  S.fine(ball(0.045, 10, 8), 'steam', [0, 0, 0], [0, 0, 0], [1, 0.8, 1])
  S.fine(ball(0.035, 10, 8), 'steam', [0.03, 0.06, 0.01])
  S.fine(ball(0.028, 10, 8), 'steam', [-0.02, 0.11, -0.01])
}

// 一顆圓圓的庭石（可帶積雪）
function boulder(L, [x, z], r, y = 0, snow = false, token = 'stone') {
  L.add(ball(r, 8, 6), token, [x, y + r * 0.55, z], [0.3, x * 4, 0.2], [1.2, 0.85, 1])
  if (snow) L.fine(ball(r * 0.85, 8, 5), 'snow', [x, y + r * 0.95, z], [0.3, x * 4, 0.2], [1.05, 0.35, 0.9])
}

// 石頭上的薄雪蓋（扁平圓角方塊）
const snowCap = (w, d) => rbox(w, 0.018, d, 0.008)

// ---------- 盆景與曲線步道 ----------
// 盆景：方盆＋小樹（可放在石台上）
const bonsai = tagged('prop', function bonsai(L, [x, z], token = 'green', stand = 0) {
  if (stand) L.add(rbox(0.1, stand, 0.08, 0.008), 'stone', [x, stand / 2, z])
  L.add(rbox(0.09, 0.04, 0.07, 0.008), 'roofDeep', [x, stand + 0.02, z])
  L.fine(cyl(0.008, 0.012, 0.07, 5), 'wood', [x, stand + 0.07, z], [0, 0, 0.2])
  L.add(ball(0.05, 10, 6), token, [x + 0.01, stand + 0.12, z], [0, 0, 0], [1.3, 0.6, 1.1])
  L.add(ball(0.032, 10, 6), token, [x - 0.035, stand + 0.09, z + 0.01], [0, 0, 0], [1.2, 0.6, 1])
})

// 石磚步道：沿平滑曲線鋪成一整條連續的路面（灰色勾縫底板＋錯縫排列的白／奶油色石磚，磚的長邊順著路的方向）
// widthAt(t) 可讓岔路在接口處像喇叭口一樣慢慢張開；skip(x, z) 為真的位置不鋪磚（岔路與主路重疊的地方只留主路的磚）
// base／depth：底板色票與厚度；bricks 為 false 時只鋪一整片路面（例如美式旅館的柏油小路）
function curvedPath(L, points, width, { widthAt = () => width, skip = () => false, base = 'stone', depth = 0.012, bricks = true } = {}) {
  const curve = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)), false, 'centripetal')
  const length = curve.getLength()
  const frame = (u) => {
    const t = Math.min(Math.max(u / length, 0), 1)
    const p = curve.getPointAt(t)
    const d = curve.getTangentAt(t)
    return { p, d, n: [-d.z, d.x], w: widthAt(t), t }
  }
  // 底板：左右兩側取樣連成一整片（不是一段段貼上去）
  const steps = Math.max(8, Math.ceil(length / 0.02))
  const left = []
  const right = []
  for (let i = 0; i <= steps; i += 1) {
    const { p, n, w } = frame((i / steps) * length)
    left.push([p.x + (n[0] * w) / 2, p.z + (n[1] * w) / 2])
    right.push([p.x - (n[0] * w) / 2, p.z - (n[1] * w) / 2])
  }
  const shape = new Shape()
  ;[...left, ...right.reverse()].forEach(([x, z], i) => (i ? shape.lineTo(x, -z) : shape.moveTo(x, -z)))
  L.fine(new ExtrudeGeometry(shape, { depth, bevelEnabled: false }).rotateX(-Math.PI / 2), base, [0, 0, 0])
  if (!bricks) return { curve, length, frame }
  // 石磚：每一排沿著曲線走，長度依弧長計算
  const bl = 0.07
  const gap = 0.006
  const maxW = Math.max(...Array.from({ length: 11 }, (_, i) => widthAt(i / 10)))
  const rows = Math.round(maxW / 0.04)
  const bw = maxW / rows
  const along = curve.getPoints(steps)
  for (let r = 0; r < rows; r += 1) {
    const v = -maxW / 2 + bw * (r + 0.5)
    for (let u = r % 2 ? -bl / 2 : 0; u < length; u += bl) {
      const a = Math.max(u, 0)
      const b = Math.min(u + bl, length)
      if (b - a < 0.025) continue
      const { p, d, n, w } = frame((a + b) / 2)
      if (Math.abs(v) + bw / 2 > w / 2 + 0.002) continue
      const x = p.x + n[0] * v
      const z = p.z + n[1] * v
      if (skip(x, z)) continue
      const tone = (r + Math.round(u / bl)) % 3 ? 'white' : 'cream'
      L.fine(box(b - a - gap, 0.006, bw - gap), tone, [x, 0.015, z], [0, -Math.atan2(d.z, d.x), 0])
    }
  }
  return { curve, length, frame, near: (x, z, pad = 0) => along.some((q) => Math.hypot(q.x - x, q.z - z) < width / 2 + pad) }
}
// 天鵝（運河上的小白點）
function swan(L, [x, y, z], angle) {
  L.fine(ball(0.022, 8, 6), 'white', [x, y + 0.012, z], [0, angle, 0], [1.4, 0.7, 0.9])
  L.fine(cyl(0.005, 0.006, 0.04, 5), 'white', [x + Math.cos(angle) * 0.02, y + 0.035, z - Math.sin(angle) * 0.02], [0, 0, 0])
  L.fine(ball(0.008, 6, 4), 'white', [x + Math.cos(angle) * 0.026, y + 0.055, z - Math.sin(angle) * 0.026])
  L.fine(cone(0.004, 0.012, 4), 'gold', [x + Math.cos(angle) * 0.036, y + 0.054, z - Math.sin(angle) * 0.036], [0, angle, -Math.PI / 2])
}
// 公園長椅
const bench = tagged('prop', function bench(L, [x, z], angle = 0, y = 0) {
  L.add(rbox(0.12, 0.012, 0.04, 0.004), 'wood', [x, y + 0.04, z], [0, angle, 0])
  L.fine(box(0.12, 0.035, 0.008), 'wood', [x - Math.sin(angle) * 0.02, y + 0.065, z - Math.cos(angle) * 0.02], [0, angle, 0])
  for (const side of [-1, 1]) L.fine(box(0.008, 0.04, 0.04), 'roofDeep', [x + Math.cos(angle) * side * 0.05, y + 0.02, z - Math.sin(angle) * side * 0.05], [0, angle, 0])
})

// ---------- 美式旅館（參考使用者提供的插畫）：平頂紅岩台地、土坯牆汽車旅館（三樓塔樓、木棚架陽台、屋頂露台）、腰果形泳池、碎石矮牆、MOTEL 招牌、加油站雨棚 ----------
// 平頂紅岩台地：不規則的大塊輪廓一層層往上收（每層厚薄、內縮與偏移都不同），垂直岩壁＋深淺交錯的岩層帶，頂部平坦，山腳散落碎石
function butte(L, [x, z], rx, rz, h, seed = 1, layers = 6) {
  const rand = (i) => {
    const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453
    return v - Math.floor(v)
  }
  const outline = (s, k, grow = 0) => {
    const shape = new Shape()
    const n = 30
    const ox = (rand(k * 3) - 0.5) * rx * 0.16
    const oz = (rand(k * 3 + 1) - 0.5) * rz * 0.16
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2
      // 低頻的大塊凹凸＋這一層自己的缺口，看起來像風化崩落的岩壁
      const wob = 1 + Math.sin(a * 2 + seed * 1.7) * 0.12 + Math.sin(a * 3 + seed * 2.9) * 0.08 + Math.sin(a * 5 + seed * 4.1 + k * 1.9) * 0.05 + Math.max(0, Math.sin(a * 4 + k * 2.3 + seed)) * -0.08
      const px = x + ox + Math.cos(a) * (rx * s * wob + grow)
      const pz = z + oz + Math.sin(a) * (rz * s * wob + grow)
      i ? shape.lineTo(px, -pz) : shape.moveTo(px, -pz)
    }
    return shape
  }
  // 每層厚度不同（底部厚、往上變薄），內縮比例也不規則
  const weights = Array.from({ length: layers }, (_, k) => 1.25 - (k / layers) * 0.5 + (rand(k + 20) - 0.5) * 0.35)
  const total = weights.reduce((a, v) => a + v, 0)
  let y = 0
  let s = 1
  weights.forEach((wt, k) => {
    const lh = (wt / total) * h
    if (k) s *= 0.9 + rand(k + 40) * 0.09
    const geometry = new ExtrudeGeometry(outline(s, k), { depth: lh - 0.01, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.006, bevelSegments: 1, curveSegments: 4 }).rotateX(-Math.PI / 2)
    L.add(geometry, k % 2 ? 'rockDeep' : 'rock', [0, y + 0.005, 0])
    // 岩層線：每層中間一條淺色細帶
    L.fine(new ExtrudeGeometry(outline(s, k, 0.004), { depth: 0.01, bevelEnabled: false }).rotateX(-Math.PI / 2), k % 2 ? 'rock' : 'brick', [0, y + lh * 0.55, 0])
    y += lh
  })
  // 平坦頂面（淡色）與頂上的小圓石
  L.fine(new ExtrudeGeometry(outline(s * 0.9, layers - 1), { depth: 0.006, bevelEnabled: false }).rotateX(-Math.PI / 2), 'sand', [0, h + 0.002, 0])
  L.add(ball(Math.min(rx, rz) * 0.2, 7, 5), 'rockDeep', [x - rx * 0.2, h + 0.01, z + rz * 0.1], [0, seed, 0], [1.5, 0.45, 1])
  // 山腳碎石
  for (let i = 0; i < 4; i += 1) {
    const a = seed * 1.9 + i * 1.6
    L.add(ball(0.028 + (i % 2) * 0.012, 7, 5), i % 2 ? 'rock' : 'rockDeep', [x + Math.cos(a) * (rx + 0.04), 0.012, z + Math.sin(a) * (rz + 0.04)], [0.3, a, 0.2], [1.3, 0.7, 1])
  }
}
// 龍舌蘭：一圈尖葉
const agave = tagged('prop', function agave(L, [x, z], size = 1) {
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * Math.PI * 2
    L.fine(cone(0.012 * size, 0.08 * size, 5), 'willow', [x + Math.cos(a) * 0.02 * size, 0.035 * size, z + Math.sin(a) * 0.02 * size], [Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6])
  }
})
// 躺椅
const lounger = tagged('prop', function lounger(L, [x, z], angle = 0, y = 0) {
  L.add(rbox(0.12, 0.012, 0.045, 0.004), 'white', [x, y + 0.03, z], [0, angle, 0])
  L.fine(rbox(0.05, 0.012, 0.045, 0.004), 'white', [x - Math.cos(angle) * 0.07, y + 0.045, z + Math.sin(angle) * 0.07], [0, angle, 0.5])
  L.fine(box(0.1, 0.024, 0.035), 'roofDeep', [x, y + 0.012, z], [0, angle, 0])
})
// 遮陽傘
const parasol = tagged('prop', function parasol(L, [x, z], y = 0) {
  L.fine(cyl(0.004, 0.004, 0.2, 4), 'roofDeep', [x, y + 0.1, z])
  L.add(cone(0.08, 0.05, 10), 'pinkSoft', [x, y + 0.215, z])
})
// 木棚架：一排木樑＋細柱，架在牆前方
function pergola(L, [x, y, z], w, d) {
  for (let i = 0; i <= Math.round(w / 0.06); i += 1) L.fine(box(0.012, 0.012, d), 'wood', [x - w / 2 + i * 0.06, y, z])
  L.fine(box(w, 0.016, 0.016), 'wood', [x, y - 0.012, z + d / 2 - 0.01])
  for (const side of [-1, 1]) L.fine(box(0.016, y, 0.016), 'wood', [x + side * (w / 2 - 0.01), y / 2, z + d / 2 - 0.01])
}
// 土坯樓：圓角牆、女兒牆、伸出的木梁頭（vigas）
function adobe(L, [x, y, z], w, h, d) {
  L.add(rbox(w, h, d, 0.03), 'adobe', [x, y + h / 2, z])
  L.add(rbox(w + 0.01, 0.03, d + 0.01, 0.012), 'creamDeep', [x, y + h + 0.012, z])
  for (let i = 0; i < Math.round(w / 0.09); i += 1) L.fine(cyl(0.007, 0.007, 0.04, 5), 'wood', [x - w / 2 + 0.05 + i * 0.09, y + h - 0.04, z + d / 2 + 0.012], [Math.PI / 2, 0, 0])
}

// 老爺車：圓潤車身、白色車頂、鍍鉻保險桿與尾鰭
const retroCar = tagged('vehicle', function retroCar(L, [x, z], angle = 0, token = 'pinkSoft') {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c]
  L.add(rbox(0.2, 0.05, 0.095, 0.022), token, [x, 0.042, z], [0, angle, 0])
  const [cx, cz] = at(-0.01, 0)
  L.fine(rbox(0.1, 0.04, 0.085, 0.018), 'white', [cx, 0.083, cz], [0, angle, 0])
  L.fine(box(0.09, 0.022, 0.088), 'window', [cx, 0.083, cz], [0, angle, 0])
  for (const side of [-1, 1]) {
    const [bx, bz] = at(side * 0.103, 0)
    L.fine(box(0.012, 0.018, 0.1), 'white', [bx, 0.03, bz], [0, angle, 0])
    for (const w of [-1, 1]) {
      const [wx, wz] = at(side * 0.06, w * 0.048)
      L.fine(cyl(0.02, 0.02, 0.012, 10), 'roofDeep', [wx, 0.02, wz], [Math.PI / 2, angle, 0])
    }
  }
})
// 皮卡：車頭＋後斗
const pickup = tagged('vehicle', function pickup(L, [x, z], angle = 0, token = 'dusty') {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const at = (lx) => [x + lx * c, z - lx * s]
  L.add(rbox(0.22, 0.045, 0.1, 0.018), token, [x, 0.04, z], [0, angle, 0])
  const [hx, hz] = at(0.04)
  L.add(rbox(0.08, 0.045, 0.092, 0.016), token, [hx, 0.085, hz], [0, angle, 0])
  L.fine(box(0.082, 0.025, 0.094), 'window', [hx, 0.09, hz], [0, angle, 0])
  const [tx, tz] = at(-0.06)
  L.fine(box(0.09, 0.02, 0.08), 'roofDeep', [tx, 0.065, tz], [0, angle, 0])
  for (const lx of [-0.065, 0.065]) for (const w of [-1, 1]) L.fine(cyl(0.02, 0.02, 0.012, 10), 'roofDeep', [x + lx * c + w * 0.05 * s, 0.02, z - lx * s + w * 0.05 * c], [Math.PI / 2, angle, 0])
})
// 桶狀仙人掌與小圓石
const barrelCactus = tagged('prop', function barrelCactus(L, [x, z], size = 1) {
  L.add(ball(0.035 * size, 10, 8), 'green', [x, 0.03 * size, z], [0, 0, 0], [1, 0.9, 1])
  L.fine(ball(0.012 * size, 6, 4), 'blossom', [x, 0.062 * size, z])
})

// 樹形仙人掌（巨柱）：高主幹，左右手臂先橫出再往上彎
const saguaro = tagged('prop', function saguaro(L, [x, z], size = 1, turn = 0) {
  const s = size
  const [dx, dz] = [Math.cos(turn), Math.sin(turn)]
  L.add(capsule(0.024 * s, 0.28 * s), 'green', [x, 0.165 * s, z])
  for (const [side, y0, up] of [[-1, 0.12, 0.08], [1, 0.17, 0.06]]) {
    L.fine(capsule(0.014 * s, 0.03 * s), 'green', [x + side * dx * 0.03 * s, y0 * s, z + side * dz * 0.03 * s], [0, -turn, Math.PI / 2])
    L.add(capsule(0.015 * s, up * s), 'green', [x + side * dx * 0.052 * s, (y0 + up / 2 + 0.01) * s, z + side * dz * 0.052 * s])
  }
  L.fine(ball(0.01 * s, 6, 4), 'blossom', [x, 0.32 * s, z])
})
// 仙人掌（團扇）：幾片扁圓的掌片疊在一起
const pricklyPear = tagged('prop', function pricklyPear(L, [x, z], size = 1) {
  const s = size
  for (const [px, py, pz, r] of [[0, 0.04, 0, 0], [0.03, 0.085, 0.004, 0.5], [-0.028, 0.08, -0.004, -0.5], [0.006, 0.125, 0, 0.15]]) {
    L.fine(ball(0.028 * s, 10, 8), 'green', [x + px * s, py * s, z + pz * s], [0, 0, r], [0.85, 1, 0.35])
  }
  L.fine(ball(0.008 * s, 6, 4), 'blossom', [x + 0.006 * s, 0.155 * s, z])
})
// 沙漠草叢：幾根細葉往外撒開（貼地裝飾）
function tuft(L, [x, z], size = 1, token = 'willow') {
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + x * 7
    L.fine(cone(0.006 * size, 0.05 * size, 3), token, [x + Math.cos(a) * 0.008 * size, 0.022 * size, z + Math.sin(a) * 0.008 * size], [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5])
  }
}
// 平滑封閉曲線圍成的平板（泳池、池畔石板）：points 為相對 [cx, cz] 的控制點
function blobShape([cx, cz], points, scale = 1) {
  const curve = new CatmullRomCurve3(points.map(([px, pz]) => new Vector3(cx + px * scale, 0, cz + pz * scale)), true, 'centripetal')
  const shape = new Shape()
  curve.getPoints(64).forEach((p, i) => (i ? shape.lineTo(p.x, -p.z) : shape.moveTo(p.x, -p.z)))
  return shape
}
const slabOf = (shape, depth) => new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 }).rotateX(-Math.PI / 2)
// 一扇有門框的窗（面向 +z 或 ±x）
function adobeWindow(L, [x, y, z], alongX, w = 0.05, h = 0.055) {
  L.fine(box(alongX ? w + 0.016 : 0.008, h + 0.016, alongX ? 0.008 : w + 0.016), 'wood', [x, y, z])
  L.fine(box(alongX ? w : 0.012, h, alongX ? 0.012 : w), 'window', [x, y, z])
}
const KIDNEY = [[-0.32, -0.02], [-0.25, -0.14], [-0.08, -0.15], [0.05, -0.07], [0.19, -0.13], [0.33, -0.07], [0.35, 0.07], [0.22, 0.15], [0.02, 0.14], [-0.17, 0.13], [-0.3, 0.08]]

function americanHotel(b) {
  // 底座放大到 3.0（整個場景再縮回一般站點大小），四周多出空間補上紅岩、沙漠植物與車輪印，最前面留給公路
  const L = plinth(b, '美式旅館', 3.0, 1.4)
  L.fine(box(2.86, 0.012, 2.56), 'sand', [0, 0.006, -0.15])
  // 前方公路：沿 x 橫過整個底座，白色路肩線、中央虛線，兩個方向各一台會開的車
  const RZ = 1.28
  L.fine(box(2.86, 0.012, 0.3), 'road', [0, 0.006, RZ])
  for (const side of [-1, 1]) L.fine(box(2.8, 0.004, 0.012), 'white', [0, 0.014, RZ + side * 0.12])
  dashes(L, RZ, -1.32, 1.32, true, 0.22)
  car(L, [0.5, RZ + 0.06], Math.PI, 'pinkSoft', [-0.85, 1.85])
  car(L, [-0.4, RZ - 0.06], 0, 'white', [-0.95, 1.75])
  // 通往旅館的小路（使用者畫的路線）：從公路往後彎成 S 形曲線，從雨棚左側轉進去，接到停在雨棚下的老爺車
  curvedPath(L, [[-0.56, 1.14], [-0.6, 0.99], [-0.68, 0.82], [-0.8, 0.66], [-0.92, 0.5], [-0.93, 0.38], [-0.9, 0.3]], 0.16, { base: 'road', depth: 0.016, bricks: false, widthAt: (t) => 0.16 * (1 + 0.8 * Math.max(0, 1 - t / 0.15) ** 2) })

  // 紅岩：後方與兩側高聳的平頂台地，層層岩壁
  butte(L, [-0.98, -1.1], 0.42, 0.28, 1.0, 1, 7)
  butte(L, [-0.34, -1.18], 0.26, 0.18, 0.62, 2, 4)
  butte(L, [0.22, -1.16], 0.36, 0.2, 0.9, 3, 7)
  butte(L, [0.76, -1.2], 0.14, 0.14, 0.52, 4, 4)
  butte(L, [1.16, -1.16], 0.16, 0.18, 0.66, 9, 5)
  butte(L, [1.12, -0.6], 0.26, 0.36, 0.84, 5, 7)
  butte(L, [1.2, 0.04], 0.16, 0.22, 0.5, 6, 3)
  butte(L, [1.24, 0.5], 0.12, 0.16, 0.28, 10, 2)
  butte(L, [-1.2, -0.4], 0.16, 0.2, 0.56, 7, 4)
  butte(L, [-1.24, 0.08], 0.12, 0.16, 0.3, 8, 2)

  // ===== 土坯汽車旅館 =====
  // 整棟一體成型（使用者指定）：各區塊的牆面彼此貼齊、不重疊，外側牆面對齊
  // 後排兩層長樓 x -0.9～0.35、z -0.69～-0.35；右翼兩層 x 0.35～0.69、z -0.69～0.06（背面與後排齊平）
  // 塔樓背面與後排齊平；接待處 x -0.9～-0.46、z -0.35～0.07（左側與後排齊平、背面貼著後排正面）
  // 右前方一層 x 0.45～0.69、z 0.06～0.36（右側與右翼齊平、背面貼著右翼正面）
  adobe(L, [-0.275, 0, -0.52], 1.25, 0.44, 0.34)
  adobe(L, [0.52, 0, -0.315], 0.34, 0.44, 0.75)
  adobe(L, [-0.3, 0.44, -0.58], 0.34, 0.24, 0.22)
  adobe(L, [0.57, 0, 0.21], 0.24, 0.22, 0.3)
  adobe(L, [-0.68, 0, -0.14], 0.44, 0.24, 0.42)
  // 後排客房：一樓、二樓各四間（粉色門＋木框窗＋門燈），接待處屋頂上方的二樓另有兩扇窗
  for (let i = 0; i < 4; i += 1) {
    const dx = -0.37 + i * 0.18
    for (const fy of [0, 0.23]) {
      L.fine(box(0.05, 0.11, 0.01), 'roof', [dx, fy + 0.065, -0.347])
      adobeWindow(L, [dx + 0.075, fy + 0.08, -0.348], true)
      L.fine(ball(0.008, 6, 4), 'lamp', [dx + 0.035, fy + 0.15, -0.34])
    }
  }
  for (const wx of [-0.8, -0.6]) adobeWindow(L, [wx, 0.34, -0.348], true)
  // 右翼客房（面向庭院）
  for (let i = 0; i < 2; i += 1) {
    for (const fy of [0, 0.23]) {
      L.fine(box(0.01, 0.11, 0.05), 'roof', [0.346, fy + 0.065, -0.14 + i * 0.16])
      adobeWindow(L, [0.346, fy + 0.08, -0.07 + i * 0.16], false)
    }
  }
  // 二樓木陽台：後排（從接待處右側牆面到右翼牆面）與右翼（從後排陽台接到右翼正面）連成一條 L 形走廊
  L.add(rbox(0.79, 0.02, 0.14, 0.006), 'wood', [-0.045, 0.24, -0.28])
  for (let i = 0; i <= 11; i += 1) L.fine(box(0.008, 0.06, 0.008), 'wood', [-0.44 + i * 0.0614, 0.28, -0.215])
  L.fine(box(0.675, 0.01, 0.01), 'wood', [-0.1025, 0.31, -0.215])
  for (let i = 0; i <= 3; i += 1) L.fine(box(0.016, 0.24, 0.016), 'wood', [-0.432 + i * 0.22, 0.12, -0.215])
  pergola(L, [-0.105, 0.46, -0.29], 0.66, 0.13)
  L.add(rbox(0.12, 0.02, 0.27, 0.006), 'wood', [0.29, 0.24, -0.075])
  for (let i = 0; i <= 4; i += 1) L.fine(box(0.008, 0.06, 0.008), 'wood', [0.235, 0.28, -0.215 + i * 0.0675])
  L.fine(box(0.01, 0.01, 0.27), 'wood', [0.235, 0.31, -0.075])
  L.fine(box(0.016, 0.24, 0.016), 'wood', [0.235, 0.12, 0.052])
  for (const px of [-0.4, 0.2]) {
    L.fine(cyl(0.016, 0.012, 0.025, 8), 'brick', [px, 0.265, -0.25])
    L.fine(ball(0.018, 8, 6), 'green', [px, 0.29, -0.25])
  }
  for (const cx of [0.02, 0.1]) L.fine(rbox(0.03, 0.03, 0.03, 0.006), 'cream', [cx, 0.265, -0.25])
  // 三樓塔樓：門、窗、煙囪，木梯從二樓屋頂靠在塔樓右側
  L.fine(box(0.05, 0.1, 0.01), 'roof', [-0.36, 0.5, -0.467])
  adobeWindow(L, [-0.24, 0.55, -0.468], true)
  L.add(rbox(0.06, 0.1, 0.06, 0.01), 'adobe', [-0.4, 0.74, -0.62])
  L.fine(box(0.07, 0.015, 0.07), 'creamDeep', [-0.4, 0.795, -0.62])
  for (const side of [-1, 1]) L.strut([-0.04, 0.44, -0.58 + side * 0.03], [-0.13, 0.72, -0.58 + side * 0.03], 0.005, 'wood', false)
  for (let i = 0; i < 6; i += 1) L.fine(box(0.006, 0.006, 0.064), 'wood', [-0.05 - i * 0.015, 0.47 + i * 0.045, -0.58])
  // 後排屋頂：冷氣機、天窗；右翼屋頂：冷氣機
  L.add(rbox(0.1, 0.06, 0.08, 0.01), 'white', [0.12, 0.5, -0.6])
  L.fine(box(0.06, 0.004, 0.06), 'creamDeep', [-0.7, 0.443, -0.52])
  L.add(rbox(0.08, 0.05, 0.07, 0.01), 'white', [0.56, 0.495, -0.48])
  // 右前方一層樓：屋頂露台（矮牆與女兒牆外緣齊平、木棚架、火盆、桌椅、陽傘、盆栽），前方一樓有木棚架門廊
  for (const [w, d, px, pz] of [[0.21, 0.02, 0.57, 0.355], [0.02, 0.31, 0.455, 0.21], [0.02, 0.31, 0.685, 0.21]]) L.fine(box(w, 0.04, d), 'adobe', [px, 0.26, pz])
  pergola(L, [0.57, 0.42, 0.13], 0.2, 0.12)
  L.add(cyl(0.03, 0.026, 0.025, 10), 'brick', [0.56, 0.245, 0.26])
  L.fine(cone(0.018, 0.035, 6), 'lamp', [0.56, 0.27, 0.26])
  for (const [cx, cz] of [[0.5, 0.24], [0.62, 0.27], [0.56, 0.31]]) L.fine(rbox(0.035, 0.03, 0.035, 0.006), 'cream', [cx, 0.248, cz])
  L.fine(cyl(0.003, 0.003, 0.14, 4), 'roofDeep', [0.64, 0.3, 0.12])
  L.fine(cone(0.06, 0.035, 10), 'pinkSoft', [0.64, 0.38, 0.12])
  for (const [px, pz] of [[0.49, 0.32], [0.65, 0.32]]) {
    L.fine(cyl(0.016, 0.013, 0.025, 8), 'brick', [px, 0.245, pz])
    L.fine(cone(0.012, 0.045, 5), 'green', [px, 0.28, pz])
  }
  adobeWindow(L, [0.52, 0.1, 0.362], true)
  L.fine(box(0.05, 0.11, 0.01), 'roof', [0.63, 0.065, 0.362])
  for (let i = 0; i <= 4; i += 1) L.fine(box(0.012, 0.012, 0.12), 'wood', [0.465 + i * 0.0525, 0.2, 0.42])
  L.fine(box(0.236, 0.014, 0.014), 'wood', [0.57, 0.19, 0.474])
  for (const px of [0.465, 0.675]) L.fine(box(0.016, 0.19, 0.016), 'wood', [px, 0.095, 0.474])
  // 接待處：側面窗戶的條紋遮陽棚、正面大窗、屋頂冷氣機與盆栽
  adobeWindow(L, [-0.904, 0.1, -0.14], false, 0.1, 0.07)
  for (let i = 0; i < 5; i += 1) L.fine(box(0.07, 0.008, 0.024), i % 2 ? 'white' : 'pinkDeep', [-0.93, 0.155, -0.188 + i * 0.024], [0, 0, -0.5])
  adobeWindow(L, [-0.8, 0.1, 0.073], true, 0.08, 0.07)
  L.fine(box(0.06, 0.12, 0.01), 'roof', [-0.6, 0.065, 0.073])
  L.add(rbox(0.09, 0.05, 0.08, 0.01), 'white', [-0.78, 0.29, -0.16])
  L.fine(cyl(0.02, 0.016, 0.03, 8), 'brick', [-0.52, 0.28, -0.22])
  L.fine(capsule(0.01, 0.03), 'green', [-0.52, 0.31, -0.22])
  for (const lx of [-0.88, -0.7, -0.5]) L.fine(ball(0.008, 6, 4), 'lamp', [lx, 0.165, 0.078])
  L.fine(rbox(0.06, 0.04, 0.025, 0.006), 'white', [-0.913, 0.17, -0.52], [0, Math.PI / 2, 0])
  // 50 年代加油站造型的長雨棚：寬度與接待處正面一樣、從牆面直接伸出（頂面低於女兒牆），前端圓弧，屋頂立著圓角招牌
  const canopy = new Shape()
  canopy.moveTo(-0.9, -0.07)
  canopy.lineTo(-0.46, -0.07)
  canopy.lineTo(-0.46, -0.26)
  canopy.absarc(-0.68, -0.26, 0.22, 0, -Math.PI, true)
  canopy.lineTo(-0.9, -0.07)
  const slab = (depth) => new ExtrudeGeometry(canopy, { depth, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 16 }).rotateX(-Math.PI / 2)
  L.add(slab(0.022), 'cream', [0, 0.206, 0])
  L.fine(slab(0.004), 'pinkSoft', [0, 0.194, 0])
  for (const px of [-0.82, -0.54]) L.add(cyl(0.016, 0.02, 0.2, 8), 'cream', [px, 0.1, 0.43])
  L.add(rbox(0.28, 0.09, 0.026, 0.045), 'pinkSoft', [-0.68, 0.279, 0.3])
  L.fine(rbox(0.22, 0.05, 0.03, 0.022), 'cream', [-0.68, 0.279, 0.3])
  for (let i = 0; i < 5; i += 1) L.fine(box(0.024, 0.028, 0.032), 'rose', [-0.76 + i * 0.04, 0.279, 0.3])
  // 雨棚下：復古加油機、旅行車與皮卡
  L.add(rbox(0.05, 0.1, 0.04, 0.01), 'rose', [-0.68, 0.05, 0.44])
  L.fine(box(0.03, 0.03, 0.042), 'white', [-0.68, 0.075, 0.44])
  L.fine(ball(0.012, 6, 4), 'lamp', [-0.68, 0.11, 0.44])
  retroCar(L, [-0.66, 0.17], 0, 'pinkSoft')
  pickup(L, [-0.66, 0.33], 0, 'dusty')

  // 雨棚前沙地上的弧形車輪印
  for (let i = 0; i < 12; i += 1) {
    const a = 0.2 + i * 0.11
    for (const r of [0.34, 0.4]) L.fine(box(0.05, 0.003, 0.008), 'creamDeep', [-0.55 + Math.cos(a) * r, 0.013, 0.3 + Math.sin(a) * r], [0, -a - Math.PI / 2, 0])
  }
  // ===== 庭院：腰果形泳池 =====
  const pool = [0.06, 0.4]
  L.fine(slabOf(blobShape(pool, [[-0.4, -0.04], [-0.3, -0.24], [0.0, -0.25], [0.32, -0.22], [0.44, -0.05], [0.38, 0.2], [0.1, 0.25], [-0.22, 0.24], [-0.38, 0.14]]), 0.016), 'stone', [0, 0.003, 0])
  const rim = blobShape(pool, KIDNEY, 1.12)
  rim.holes.push(blobShape(pool, KIDNEY))
  L.add(slabOf(rim, 0.03), 'cream', [0, 0, 0])
  L.fine(slabOf(blobShape(pool, KIDNEY), 0.022), 'pool', [0, 0, 0])
    for (const side of [-1, 1]) L.fine(ring(0.02, 0.003, Math.PI), 'white', [pool[0] + 0.3 + side * 0.015, 0.05, pool[1] + 0.13], [0, Math.PI / 2, 0])
  for (const [lx, lz, a] of [[-0.14, 0.17, 0.2], [0.0, 0.16, 0.2], [0.42, 0.24, -1.3]]) lounger(L, [lx, lz], a, 0.019)
  parasol(L, [-0.27, 0.22], 0.019)
  parasol(L, [0.4, 0.46], 0.019)
  for (const [sx, sz] of [[-0.06, 0.38], [0.18, 0.46]]) {
    L.fine(ball(0.013, 8, 6), 'cream', [sx, 0.04, sz])
    L.fine(ring(0.018, 0.005), 'rose', [sx, 0.03, sz], [Math.PI / 2, 0, 0])
  }
  // 碎石矮牆：沿泳池前方彎到右前方，上下兩層、石塊大小不一，右邊留出踏石小徑的缺口
  for (const [course, y, hgt] of [[0, 0.025, 0.05], [1, 0.065, 0.032]]) {
    const n = 14
    for (let i = 0; i < n; i += 1) {
      const a = 0.55 + ((i + course * 0.5) / n) * 1.55
      if (course && i === n - 1) continue
      const r = (i * 7 + course * 3) % 4
      L.add(rbox(0.085 + r * 0.01, hgt, 0.05, 0.016), ['creamDeep', 'brick', 'stone', 'rock'][r], [pool[0] + Math.cos(a) * 0.58, y, pool[1] + Math.sin(a) * 0.4], [0, -a - Math.PI / 2, 0])
    }
  }
  // 踏石：從矮牆缺口往右前方
  for (const [px, pz] of [[0.6, 0.66], [0.7, 0.74], [0.8, 0.8], [0.9, 0.88]]) L.fine(puck(0.032, 0.012, 0.004), 'stone', [px, 0.012, pz])
  // MOTEL 招牌：雙柱、微微傾斜的粉色大招牌＋燈泡、箭頭看板與 VACANCY 小牌
  const [mx, mz] = [-0.28, 0.82]
  for (const side of [-1, 1]) L.add(cyl(0.012, 0.014, 0.46, 6), 'cream', [mx + side * 0.05, 0.23, mz])
  L.add(rbox(0.24, 0.1, 0.025, 0.012), 'pinkDeep', [mx, 0.43, mz], [0, 0, 0.12])
  L.fine(box(0.19, 0.06, 0.028), 'cream', [mx, 0.43, mz], [0, 0, 0.12])
  // 「MOTEL」五個字母用細條拼出來（跟著招牌一起微微傾斜）
  const tilt = 0.12
  const stroke = (lx, ly, w, h, rz = 0) => {
    const c = Math.cos(tilt)
    const sn = Math.sin(tilt)
    L.fine(box(w, h, 0.032), 'rose', [mx + lx * c - ly * sn, 0.43 + lx * sn + ly * c, mz], [0, 0, tilt + rz])
  }
  const S = 0.007
  const H = 0.04
  ;[-0.072, -0.036, 0, 0.036, 0.072].forEach((cx, i) => {
    if (i === 0) { stroke(cx - 0.011, 0, S, H); stroke(cx + 0.011, 0, S, H); stroke(cx - 0.005, 0.006, S, 0.024, 0.5); stroke(cx + 0.005, 0.006, S, 0.024, -0.5) }
    if (i === 1) { stroke(cx - 0.01, 0, S, H); stroke(cx + 0.01, 0, S, H); stroke(cx, 0.0165, 0.026, S); stroke(cx, -0.0165, 0.026, S) }
    if (i === 2) { stroke(cx, -0.003, S, 0.034); stroke(cx, 0.0165, 0.026, S) }
    if (i === 3) { stroke(cx - 0.009, 0, S, H); stroke(cx + 0.002, 0.0165, 0.022, S); stroke(cx + 0.001, 0, 0.018, S); stroke(cx + 0.002, -0.0165, 0.022, S) }
    if (i === 4) { stroke(cx - 0.008, 0, S, H); stroke(cx + 0.003, -0.0165, 0.022, S) }
  })
  for (let i = 0; i < 8; i += 1) L.fine(ball(0.007, 6, 4), 'lamp', [mx - 0.105 + i * 0.03, 0.49 + (-0.105 + i * 0.03) * 0.12, mz + 0.012])
  L.add(rbox(0.2, 0.05, 0.02, 0.01), 'cream', [mx + 0.03, 0.33, mz], [0, 0.25, 0])
  L.add(cone(0.03, 0.045, 3), 'cream', [mx + 0.15, 0.33, mz - 0.03], [0, 0.25, -Math.PI / 2])
  L.fine(box(0.14, 0.02, 0.022), 'pinkDeep', [mx + 0.02, 0.33, mz], [0, 0.25, 0])
  L.add(rbox(0.16, 0.045, 0.02, 0.01), 'pinkSoft', [mx - 0.02, 0.25, mz], [0, -0.3, 0])
  L.add(cone(0.026, 0.04, 3), 'pinkSoft', [mx - 0.115, 0.25, mz - 0.03], [0, -0.3, Math.PI / 2])
  L.add(rbox(0.1, 0.03, 0.02, 0.008), 'white', [mx, 0.18, mz])
  // 植物與石頭：巨柱仙人掌、團扇仙人掌、桶狀仙人掌、龍舌蘭、草叢、紅色圓石
  for (const [cx, cz, s, t] of [[-1.02, 0.42, 1.3, 0.3], [-0.94, 0.2, 1.1, 1.2], [0.96, 0.4, 1.2, 0.8], [-0.42, 0.95, 0.9, 0.2], [0.42, 0.9, 1.1, 1.0], [-1.0, 0.86, 1.0, 2], [0.84, -0.06, 1.15, 0.1]]) saguaro(L, [cx, cz], s, t)
  for (const [px, pz] of [[-0.98, 0.64], [0.98, 0.62], [0.18, 0.95], [-0.12, 0.66]]) pricklyPear(L, [px, pz])
  for (const [ax, az] of [[-1.05, 0.72], [0.75, 0.94], [-0.3, 0.66], [0.02, 0.96], [-0.78, 0.95], [1.0, 0.86], [0.86, 0.5]]) agave(L, [ax, az])
  for (const [bx, bz] of [[-0.44, 0.72], [0.86, 0.22], [-0.06, 0.74]]) barrelCactus(L, [bx, bz])
  for (const [tx, tz] of [[-0.12, 0.9], [0.3, 0.96], [0.55, 0.92], [-1.04, 0.28], [-0.92, 0.75], [0.92, 0.72], [1.04, 0.5], [0.66, 0.6], [-0.36, 0.84], [-0.6, 0.86], [0.1, -0.15], [-0.12, -0.18], [0.82, 0.3], [-1.0, -0.12], [0.6, 0.02]]) tuft(L, [tx, tz])
  for (const [rx, rz, r] of [[-0.06, 0.88, 0.035], [0.62, 0.98, 0.045], [-1.06, 0.98, 0.035], [1.06, 0.98, 0.03]]) boulder(L, [rx, rz], r, 0, false, 'rock')
  // 更多細節：二樓陽台的椅子、一樓門邊盆栽、牆上冷氣、庭院小圓桌、泳池游泳圈與戲水的人
  for (const px of [-0.3, -0.12, 0.24]) {
    L.fine(cyl(0.016, 0.012, 0.03, 8), 'brick', [px, 0.015, -0.32])
    L.fine(ball(0.018, 8, 6), 'green', [px, 0.04, -0.32])
  }
  L.fine(rbox(0.06, 0.04, 0.025, 0.006), 'white', [0.705, 0.17, -0.1], [0, Math.PI / 2, 0])
  L.fine(cyl(0.032, 0.032, 0.008, 12), 'cream', [-0.02, 0.05, -0.1])
  L.fine(cyl(0.004, 0.004, 0.05, 4), 'roofDeep', [-0.02, 0.025, -0.1])
  for (const a of [0, 2.1, 4.2]) L.fine(rbox(0.022, 0.025, 0.022, 0.005), 'pinkSoft', [-0.02 + Math.cos(a) * 0.05, 0.0125, -0.1 + Math.sin(a) * 0.05])
  for (const [sx, sz, tok] of [[0.28, 0.36, 'pinkSoft'], [-0.14, 0.44, 'white']]) L.fine(ring(0.022, 0.006), tok, [sx, 0.026, sz], [Math.PI / 2, 0, 0])
  for (const [sx, sz] of [[0.3, 0.42], [-0.18, 0.36]]) {
    L.fine(ball(0.012, 8, 6), 'cream', [sx, 0.035, sz])
    L.fine(capsule(0.009, 0.01), 'pinkDeep', [sx, 0.024, sz])
  }
  // 公路旁多出來的沙地：弧形車輪印、龍舌蘭、小仙人掌與碎石
  for (let i = 0; i < 16; i += 1) {
    const a = 3.5 + i * 0.1
    for (const r of [0.42, 0.48]) {
      const z = 1.42 + Math.sin(a) * r
      if (z < 1.1) L.fine(box(0.05, 0.003, 0.008), 'creamDeep', [0.35 + Math.cos(a) * r, 0.013, z], [0, -a - Math.PI / 2, 0])
    }
  }
  for (const [ax, az] of [[-1.3, 1.06], [-0.2, 1.08], [1.3, 1.04], [0.9, 1.08]]) agave(L, [ax, az], 0.9)
  for (const [cx, cz, sz, t] of [[-1.2, 0.62, 1.2, 0.9], [1.3, 0.78, 1.1, 0.3], [-1.32, -0.75, 1.0, 1.4]]) saguaro(L, [cx, cz], sz, t)
  for (const [px, pz] of [[-1.3, 0.86], [1.18, 1.08]]) pricklyPear(L, [px, pz], 0.9)
  for (const [rx, rz, r] of [[0.1, 1.08, 0.03], [-1.18, 1.08, 0.04], [1.36, 0.22, 0.035], [-1.36, 0.34, 0.03]]) boulder(L, [rx, rz], r, 0, false, 'rockDeep')
  for (const [tx, tz] of [[-1.2, 0.98], [-0.02, 1.08], [0.66, 1.06], [1.06, 1.1], [1.36, 0.62], [-1.36, 0.6], [-0.95, 1.06], [0.4, 1.1]]) tuft(L, [tx, tz])
  // 客人：泳池邊、陽台、接待處拎著行李的旅客
  L.fine(rbox(0.035, 0.05, 0.02, 0.006), 'rose', [-0.22, 0.025, 0.1])
  people(L, [[-0.22, 0.06], [0.15, 0.02], [-0.2, -0.28, 0.25], [0.2, -0.12], [0.76, 0.62]])
}

// ---------- 西園寺：重簷大殿、放生池湖心亭、八角塔樓、山門與石牌坊 ----------
// 參考使用者提供的兩張等角插畫（前、後兩個方向）：名牌面（+z）為山門，左側（−x）為石牌坊，後方（−z）為重簷大殿，
// 右側（+x）為廂房與八角塔樓，中間偏右為放生池、湖心亭與石拱橋，左前方為小荷花池；圍牆外一圈花木、湖石與步道
// 整組零件以 [x, y, z] 為原點、轉 rotY 後擺放：每棟建築都以自己的中心、正面朝 +z 來畫
function placed(L, [ox, oy, oz], rotY = 0) {
  const [c, s] = [Math.cos(rotY), Math.sin(rotY)]
  const at = ([x = 0, y = 0, z = 0] = []) => [ox + x * c + z * s, oy + y, oz - x * s + z * c]
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rotY)
  const spin = ([x, y, z] = [0, 0, 0]) => {
    const e = new Euler().setFromQuaternion(new Quaternion().setFromEuler(new Euler(x, y, z)).premultiply(turn))
    return [e.x, e.y, e.z]
  }
  return {
    add: (geometry, token, position, rotation, scale, outline) => L.add(geometry, token, at(position), spin(rotation), scale, outline),
    fine: (geometry, token, position, rotation, scale) => L.fine(geometry, token, at(position), spin(rotation), scale),
    strut: (from, to, ...rest) => L.strut(at(from), at(to), ...rest),
    rig: (pivot, motion) => L.rig(at(pivot), motion),
  }
}
const v3 = (x, y, z) => new Vector3(x, y, z)
const smoothLine = (points, steps = 14) => new CatmullRomCurve3(points.map((p) => (p.isVector3 ? p : v3(...p))), false, 'centripetal').getPoints(steps)
// 正 n 邊形柱（r 為中心到邊的距離，其中一面正對 +z），每一面都是平的
function polyPrism(n, r, h, top = r) {
  const k = 1 / Math.cos(Math.PI / n)
  const geometry = new CylinderGeometry(top * k, r * k, h, n).rotateY(Math.PI / n).toNonIndexed()
  geometry.computeVertexNormals()
  return geometry
}
// 平滑封閉曲線圍成的平板（水池、草地、花圃）：points 為場景座標
const gardenSlab = (points, depth) => slabOf(blobShape([0, 0], points), depth)
// 圓角方形平板
const roundedSlab = (size, r, depth) => slabOf(roundedShape(size, r), depth)
function roundedShape(size, r) {
  const e = size / 2
  const shape = new Shape().moveTo(-e + r, -e).lineTo(e - r, -e)
  shape.absarc(e - r, -e + r, r, -Math.PI / 2, 0, false).lineTo(e, e - r)
  shape.absarc(e - r, e - r, r, 0, Math.PI / 2, false).lineTo(-e + r, e)
  shape.absarc(-e + r, e - r, r, Math.PI / 2, Math.PI, false).lineTo(-e, -e + r)
  shape.absarc(-e + r, -e + r, r, Math.PI, Math.PI * 1.5, false)
  return shape
}
// 直線多邊形平板（院內鋪面）
const flatSlab = (points, depth) => slabOf(shapeOf(points), depth)

// 目前的瓦色與屋脊色（七里山塘、中式旅館以 withTiles 暫時換色）
let ROOF = 'roseTile'
let RIDGE = 'roseTileDeep'
// 戧脊：沿著簷角往上走，尾端順勢往外翹起、收成圓潤的小尖角
function hipRidge(L, [x, y, z], line, r = 0.011, tipUp = 1) {
  const [a, b] = [line[0], line[1]]
  const out = v3(a.x - b.x, 0, a.z - b.z).normalize()
  const tip = [
    a.clone().addScaledVector(out, 0.022 * tipUp).add(v3(0, 0.03 * tipUp, 0)),
    a.clone().addScaledVector(out, 0.014 * tipUp).add(v3(0, 0.012 * tipUp, 0)),
  ]
  const path = [...tip, ...line].map((p) => p.clone().add(v3(0, 0.006, 0)))
  L.fine(taperTube(path, (t) => r * Math.min(1, 0.3 + t * 4.5), { sides: 6, tall: 1.25 }), RIDGE, [x, y, z])
}
// 鴟吻：正脊兩端往上捲起的魚尾
function ridgeEnd(L, [x, y, z], side, size = 1) {
  const s = size
  const path = smoothLine([[0, 0, 0], [side * 0.022 * s, 0.03 * s, 0], [side * 0.016 * s, 0.066 * s, 0], [-side * 0.012 * s, 0.078 * s, 0], [-side * 0.022 * s, 0.06 * s, 0], [-side * 0.01 * s, 0.05 * s, 0]], 12)
  L.fine(taperTube(path, (t) => (0.018 - 0.011 * t) * s, { sides: 7 }), RIDGE, [x, y, z])
}
// 歇山頂：四面出簷、簷角翹起，兩側山花；y 為簷口高度，w × d 為簷口尺寸；回傳正脊高度
function xieshanRoof(L, [x, y, z], w, d, h, { skirt = 0.4, lift = 0.06, out = 0.03, pitch = 0.04, ornament = 1, overhang = 0.1, curve = 0.5, oni = false } = {}) {
  const S = d / 2
  const sg = S * skirt
  const height = (s) => h * ((1 - curve) * (s / S) + curve * (s / S) ** 2)
  const front = [0, Math.PI].map((angle) => ({ angle, dist: d / 2, a: w / 2, k: 1, sg, smax: S }))
  const ends = [Math.PI / 2, -Math.PI / 2].map((angle) => ({ angle, dist: w / 2, a: d / 2, k: 1, sg, smax: sg + 0.012 }))
  const roof = roofGeometry({ slopes: [...front, ...ends], height, lift, out, depth: sg, pitch, overhang })
  L.fine(roof.tiles, ROOF, [x, y, z])
  L.fine(roof.eaves, RIDGE, [x, y, z])
  const gx = w / 2 - sg
  // 山花：沿坡面曲線的三角牆（往內縮一點，讓坡面出挑）
  const face = new Shape()
  const run = Array.from({ length: 7 }, (_, i) => sg + ((S - sg) * i) / 6)
  run.forEach((s, i) => (i ? face.lineTo(S - s, height(s) - 0.004) : face.moveTo(S - s, height(s) - 0.004)))
  for (const s of [...run].reverse().slice(1)) face.lineTo(s - S, height(s) - 0.004)
  face.closePath()
  for (const side of [-1, 1]) {
    L.fine(new ExtrudeGeometry(face, { depth: 0.01, bevelEnabled: false }).translate(0, 0, -0.005).rotateY(Math.PI / 2), 'templeWall', [x + side * (gx - 0.022), y, z])
    L.fine(ball(0.014 * ornament, 8, 6), 'gold', [x + side * (gx - 0.016), y + (height(sg) + h) * 0.52, z], [0, 0, 0], [0.4, 1.2, 1])
  }
  // 戧脊（簷角 → 山花）、垂脊（山花 → 正脊）
  for (const slope of front) for (const u of [-1, 1]) {
    hipRidge(L, [x, y, z], roof.edge(slope, u, 0, sg, 7), 0.011 * ornament, oni ? 0.25 : 1)
    L.fine(taperTube(roof.edge(slope, u, sg, S, 6).map((p) => p.add(v3(0, 0.006, 0))), () => 0.011 * ornament, { tall: 1.3 }), RIDGE, [x, y, z])
  }
  // 正脊：兩端微微上揚，接鴟吻
  const ridge = Array.from({ length: 11 }, (_, i) => {
    const t = i / 5 - 1
    return v3(t * (gx + 0.008), h + 0.012 + (oni ? 0.006 : 0.02) * ornament * Math.abs(t) ** 3, 0)
  })
  L.add(taperTube(ridge, () => 0.014 * ornament, { sides: 8, tall: 1.7 }), RIDGE, [x, y, z])
  for (const side of [-1, 1]) {
    if (!oni) {
      ridgeEnd(L, [x + side * gx, y + h + 0.036 * ornament, z], side, ornament)
      continue
    }
    // 日式鬼瓦：正脊兩端立起的圓角飾瓦與一對圓珠
    L.fine(rbox(0.018, 0.062, 0.05, 0.007), RIDGE, [x + side * (gx + 0.012), y + h + 0.022, z])
    for (const s of [-1, 1]) L.fine(ball(0.011, 8, 6), RIDGE, [x + side * (gx + 0.012), y + h + 0.002, z + s * 0.027])
    L.fine(cyl(0.01, 0.01, 0.022, 9).rotateZ(HALF), RIDGE, [x + side * (gx + 0.014), y + h + 0.03, z])
  }
  return y + h
}
// 下層屋簷（重簷）：四面坡接到上層牆身
function skirtRoof(L, [x, y, z], w, d, depth, h, { lift = 0.06, out = 0.03, pitch = 0.04, tipUp = 1 } = {}) {
  const height = (s) => h * (0.65 * (s / depth) + 0.35 * (s / depth) ** 2)
  const slopes = [[0, d, w], [Math.PI, d, w], [Math.PI / 2, w, d], [-Math.PI / 2, w, d]].map(([angle, dist, a]) => ({ angle, dist: dist / 2, a: a / 2, k: 1, sg: depth, smax: depth }))
  const roof = roofGeometry({ slopes, height, lift, out, depth, pitch, overhang: 0.12 })
  L.fine(roof.tiles, ROOF, [x, y, z])
  L.fine(roof.eaves, RIDGE, [x, y, z])
  for (const slope of slopes.slice(0, 2)) for (const u of [-1, 1]) hipRidge(L, [x, y, z], roof.edge(slope, u, 0, depth, 7), 0.011, tipUp)
  // 上緣一圈圍脊
  for (const side of [-1, 1]) {
    L.fine(rbox(w - 2 * depth + 0.03, 0.03, 0.026, 0.01), RIDGE, [x, y + h, z + side * (d / 2 - depth)])
    L.fine(rbox(0.026, 0.03, d - 2 * depth + 0.03, 0.01), RIDGE, [x + side * (w / 2 - depth), y + h, z])
  }
}
// 多角攢尖頂（六角亭、八角塔）；inner > 0 時為塔身腰簷
function polyRoof(L, [x, y, z], n, r, h, { inner = 0, lift = 0.05, out = 0.025, pitch = 0.034 } = {}) {
  const k = Math.tan(Math.PI / n)
  const smax = r - inner
  const height = (s) => (inner ? h * (0.65 * (s / smax) + 0.35 * (s / smax) ** 2) : h * (0.4 * (s / smax) + 0.6 * (s / smax) ** 2))
  const slopes = Array.from({ length: n }, (_, i) => ({ angle: (i / n) * Math.PI * 2, dist: r, a: r * k, k, sg: smax, smax }))
  const roof = roofGeometry({ slopes, height, lift, out, depth: Math.min(smax, r * 0.6), pitch, overhang: Math.min(0.08, smax) })
  L.fine(roof.tiles, ROOF, [x, y, z])
  L.fine(roof.eaves, RIDGE, [x, y, z])
  for (const slope of slopes) hipRidge(L, [x, y, z], roof.edge(slope, 1, 0, smax * (inner ? 1 : 0.96), 7), 0.009)
}
// 兩坡瓦頂（圍牆牆頂、迴廊）：沿 x 方向，w 為長度
function tiledGable(L, [x, y, z], w, d, h, pitch = 0.04, ends = true) {
  const S = d / 2
  const slopes = [0, Math.PI].map((angle) => ({ angle, dist: S, a: w / 2, k: 0, sg: 0, smax: S }))
  const roof = roofGeometry({ slopes, height: (s) => (h * s) / S, lift: 0, out: 0, depth: 1, pitch, overhang: 0.05, thickness: 0.012, rafters: d > 0.2 })
  L.fine(roof.tiles, ROOF, [x, y, z])
  L.fine(roof.eaves, RIDGE, [x, y, z])
  L.fine(rbox(w + 0.008, 0.022, 0.022, 0.009), RIDGE, [x, y + h + 0.004, z])
  if (!ends) return
  const end = new Shape().moveTo(-S, -0.012).lineTo(S, -0.012).lineTo(S, 0).lineTo(0, h).lineTo(-S, 0)
  for (const side of [-1, 1]) L.fine(new ExtrudeGeometry(end, { depth: 0.006, bevelEnabled: false }).translate(0, 0, -0.003).rotateY(Math.PI / 2), RIDGE, [x + side * (w / 2 - 0.003), y, z])
}
// 圍牆：奶油白牆身、石牆腳、瓦頂（[x1, z1] → [x2, z2]）；windows 為花窗位置（沿牆的比例），開在 face 那一側（±1）
const WALL_H = 0.2
function gardenWall(L, [x1, z1], [x2, z2], { windows = [], face = 1 } = {}) {
  const length = Math.hypot(x2 - x1, z2 - z1)
  const W = placed(L, [(x1 + x2) / 2, 0, (z1 + z2) / 2], -Math.atan2(z2 - z1, x2 - x1))
  W.add(box(length + 0.03, WALL_H, 0.05), 'templeWall', [0, WALL_H / 2, 0])
  W.fine(box(length + 0.034, 0.024, 0.06), 'flagstone', [0, 0.012, 0])
  tiledGable(W, [0, WALL_H + 0.002, 0], length + 0.05, 0.12, 0.04, 0.036)
  for (const t of windows) for (const side of [face, -face]) latticeWindow(placed(W, [(t - 0.5) * length, 0.112, side * 0.026], side > 0 ? 0 : Math.PI))
}
// 八角花窗：粉色窗框、深色窗洞與斜格花紋（面向 +z）
function latticeWindow(L, r = 0.046) {
  const plate = (radius, depth) => polyPrism(8, radius, depth).rotateX(Math.PI / 2)
  L.fine(plate(r, 0.01), 'pillar', [0, 0, 0], [0, 0, 0], [1.2, 0.86, 1])
  L.fine(plate(r * 0.78, 0.012), 'creamDeep', [0, 0, 0.001], [0, 0, 0], [1.2, 0.86, 1])
  for (const a of [Math.PI / 4, -Math.PI / 4]) for (const off of [-0.022, 0, 0.022]) {
    L.fine(box(r * (off ? 1.0 : 1.5), 0.005, 0.004), 'pillar', [-Math.sin(a) * off, Math.cos(a) * off, 0.008], [0, 0, a])
  }
}
// 圓窗：粉色圓框、十字窗花（面向 +z）
function roundWindow(L, r = 0.04) {
  L.fine(cyl(r, r, 0.006, 20).rotateX(Math.PI / 2), 'window', [0, 0, 0.002])
  L.fine(new TorusGeometry(r, 0.007, 6, 20), 'pillar', [0, 0, 0.005])
  for (const a of [0, Math.PI / 2]) L.fine(box(r * 1.9, 0.005, 0.005), 'pillar', [0, 0, 0.006], [0, 0, a])
}
// 一扇格扇門：深紅門板、上半格心、下半裙板（面向 +z，底部在 y = 0）
function latticeDoor(L, [x, y, z], w, h) {
  L.fine(box(w, h, 0.012), 'roseTileDeep', [x, y + h / 2, z])
  L.fine(box(w - 0.012, h * 0.6, 0.0135), 'window', [x, y + h * 0.67, z]) // 格心後的窗紙，入夜透出暖光
  for (const side of [-1, 1]) L.fine(box(0.007, h, 0.018), 'pillar', [x + side * (w / 2 - 0.0035), y + h / 2, z])
  for (const t of [0.02, 0.36, 0.98]) L.fine(box(w, 0.008, 0.018), 'pillar', [x, y + h * t, z])
  const cols = Math.max(2, Math.round(w / 0.022))
  for (let i = 1; i < cols; i += 1) L.fine(box(0.003, h * 0.6, 0.015), 'creamDeep', [x - w / 2 + (w / cols) * i, y + h * 0.67, z])
  for (let i = 1; i < 5; i += 1) L.fine(box(w - 0.012, 0.003, 0.015), 'creamDeep', [x, y + h * (0.36 + 0.62 * (i / 5)), z])
  L.fine(rbox(w * 0.6, h * 0.18, 0.016, 0.004), 'pillar', [x, y + h * 0.18, z])
}
// 望柱欄杆：石欄板有淺淺的開光、望柱頂小圓珠（[x1, z1] → [x2, z2]）
function stoneRail(L, [x1, z1], [x2, z2], y, h = 0.055) {
  const length = Math.hypot(x2 - x1, z2 - z1)
  const R = placed(L, [(x1 + x2) / 2, y, (z1 + z2) / 2], -Math.atan2(z2 - z1, x2 - x1))
  const count = Math.max(1, Math.round(length / 0.1))
  R.fine(box(length, 0.01, 0.018), 'white', [0, h * 0.82, 0])
  R.fine(box(length, h * 0.42, 0.01), 'stone', [0, h * 0.26, 0])
  for (let i = 0; i <= count; i += 1) {
    const x = -length / 2 + (length / count) * i
    R.fine(box(0.02, h, 0.02), 'white', [x, h / 2, 0])
    R.fine(ball(0.011, 7, 5), 'white', [x, h + 0.007, 0])
    if (i < count) for (const side of [-0.25, 0.25]) R.fine(box(0.01, h * 0.34, 0.012), 'white', [x + (length / count) * (0.5 + side), h * 0.62, 0])
  }
}
// 台階（往 +z 走下去），兩側垂帶；z 為台階最上面的後緣
function stoneSteps(L, [x, z], w, h, count, run = 0.04) {
  for (let i = 0; i < count; i += 1) {
    const top = (h * (count - i)) / (count + 1)
    L.add(box(w, top, run), i % 2 ? 'stone' : 'white', [x, top / 2, z + run * (i + 0.5)], undefined, undefined, false)
  }
  const cheek = new Shape().moveTo(0, 0).lineTo(run * count, 0).lineTo(0, h)
  for (const side of [-1, 1]) L.add(new ExtrudeGeometry(cheek, { depth: 0.03, bevelEnabled: false }).translate(0, 0, -0.015).rotateY(-Math.PI / 2), 'white', [x + side * (w / 2 + 0.015), 0, z])
}
// 一排斗拱：簷下的小托塊（沿 x，面向 +z）
function brackets(L, [x, y, z], span, count) {
  for (let i = 0; i < count; i += 1) {
    const bx = x - span / 2 + (span / (count - 1)) * i
    L.fine(box(0.022, 0.014, 0.03), 'pillar', [bx, y, z])
    L.fine(box(0.036, 0.01, 0.042), 'creamDeep', [bx, y + 0.012, z + 0.006])
  }
}
// 匾額：深色底、金色邊框與三個金字（以小方塊示意）
function hallPlaque(L, [x, y, z], w = 0.1, h = 0.05, tilt = 0.12) {
  const P = placed(L, [x, y, z])
  P.fine(rbox(w, h, 0.012, 0.004), 'gold', [0, 0, 0], [tilt, 0, 0])
  P.fine(box(w - 0.012, h - 0.012, 0.014), 'slate', [0, 0, 0.001], [tilt, 0, 0])
  for (const i of [-1, 0, 1]) {
    P.fine(box(w * 0.17, 0.004, 0.017), 'gold', [i * w * 0.25, h * 0.14, 0.002 + h * 0.14 * tilt], [tilt, 0, 0])
    P.fine(box(w * 0.17, 0.004, 0.017), 'gold', [i * w * 0.25, -h * 0.14, 0.002 - h * 0.14 * tilt], [tilt, 0, 0])
    P.fine(box(0.004, h * 0.5, 0.017), 'gold', [i * w * 0.25, 0, 0.002], [tilt, 0, 0])
  }
}

// ---------- 大殿（重簷歇山頂、四周迴廊、前後台階）：以殿心為原點，正面朝 +z ----------
function greatHall(L) {
  const P = 0.08
  const [PW, PD] = [1.26, 0.74] // 白石台基
  L.add(rbox(PW, P, PD, 0.01), 'white', [0, P / 2, 0])
  L.fine(box(PW + 0.006, 0.014, PD + 0.006), 'flagstone', [0, P - 0.012, 0])
  L.fine(box(PW + 0.006, 0.014, PD + 0.006), 'flagstone', [0, 0.01, 0])
  for (const [side, rot] of [[1, 0], [-1, Math.PI]]) {
    const F = placed(L, [0, 0, 0], rot)
    stoneSteps(F, [0, PD / 2], 0.34, P, 4)
    for (const s of [-1, 1]) stoneRail(F, [s * 0.215, PD / 2 - 0.015], [s * (PW / 2 - 0.015), PD / 2 - 0.015], P)
    stoneRail(L, [side * (PW / 2 - 0.015), PD / 2 - 0.015], [side * (PW / 2 - 0.015), -PD / 2 + 0.015], P)
  }
  // 下層：牆身、迴廊朱柱（柱礎）、額枋
  const H1 = 0.29
  const [BW, BD] = [0.9, 0.4]
  L.add(box(BW, H1, BD), 'templeWall', [0, P + H1 / 2, 0])
  const [CX, CZ] = [0.55, 0.285]
  const xs = [-CX, -0.36, -0.13, 0.13, 0.36, CX]
  const posts = [...xs.flatMap((x) => [[x, CZ], [x, -CZ]]), ...[-0.095, 0.095].flatMap((z) => [[-CX, z], [CX, z]])]
  for (const [x, z] of posts) {
    L.add(cyl(0.017, 0.019, H1, 10), 'pillar', [x, P + H1 / 2, z])
    L.fine(cyl(0.024, 0.028, 0.016, 10), 'flagstone', [x, P + 0.008, z])
  }
  const beamY = P + H1 - 0.03
  for (const side of [-1, 1]) {
    L.fine(box(CX * 2 + 0.03, 0.034, 0.022), 'pillar', [0, beamY, side * CZ])
    L.fine(box(CX * 2 + 0.032, 0.007, 0.026), 'gold', [0, beamY - 0.022, side * CZ])
    L.fine(box(0.022, 0.034, CZ * 2), 'pillar', [side * CX, beamY, 0])
    L.fine(box(0.026, 0.007, CZ * 2), 'gold', [side * CX, beamY - 0.022, 0])
  }
  for (const rot of [0, Math.PI]) {
    const F = placed(L, [0, 0, 0], rot)
    // 中間一間大門敞開（看得見殿內的金色佛龕），兩側格扇門；最外側圓窗
    F.fine(box(0.17, 0.22, 0.008), 'roseTileDeep', [0, P + 0.11, BD / 2 + 0.002])
    F.fine(box(0.1, 0.15, 0.01), 'shrine', [0, P + 0.09, BD / 2 + 0.003])
    F.fine(ball(0.024, 8, 6), 'gold', [0, P + 0.075, BD / 2 + 0.01], [0, 0, 0], [1, 1.1, 0.5])
    F.fine(ball(0.014, 8, 6), 'gold', [0, P + 0.113, BD / 2 + 0.01], [0, 0, 0], [1, 1, 0.6])
    for (const s of [-1, 1]) {
      latticeDoor(F, [s * 0.108, P, BD / 2 + 0.01], 0.044, 0.22)
      for (let i = 0; i < 3; i += 1) latticeDoor(F, [s * (0.17 + i * 0.066), P, BD / 2 + 0.008], 0.06, 0.22)
      roundWindow(placed(F, [s * 0.405, P + 0.15, BD / 2]), 0.032)
      // 雀替：柱頭兩側的小托木
      for (const x of [0.13, 0.36]) for (const e of [-1, 1]) F.fine(box(0.034, 0.012, 0.012), 'gold', [s * x + e * 0.03, beamY - 0.03, CZ])
    }
    brackets(F, [0, P + H1 - 0.002, CZ], CX * 2, 13)
    hallPlaque(F, [0, P + H1 - 0.012, CZ + 0.03], 0.13, 0.055)
    // 上層：格窗、斗拱、匾額
    const y2 = P + H1 + 0.12
    for (let i = 0; i < 8; i += 1) latticeDoor(F, [-0.35 + i * 0.1, y2 + 0.012, 0.162], 0.088, 0.095)
    brackets(F, [0, y2 + 0.118, 0.17], 0.82, 13)
  }
  for (const rot of [Math.PI / 2, -Math.PI / 2]) {
    const F = placed(L, [0, 0, 0], rot)
    for (const x of [-0.1, 0.1]) roundWindow(placed(F, [x, P + 0.15, BW / 2]), 0.036)
    brackets(F, [0, P + H1 - 0.002, CX], CZ * 2, 7)
    brackets(F, [0, P + H1 + 0.238, 0.43], 0.3, 5)
  }
  skirtRoof(L, [0, P + H1 + 0.016, 0], 1.36, 0.83, 0.245, 0.12, { lift: 0.055 })
  L.add(box(0.84, 0.25, 0.31), 'templeWall', [0, P + H1 + 0.125, 0])
  L.fine(box(0.87, 0.02, 0.34), 'pillar', [0, P + H1 + 0.226, 0])
  const top = P + H1 + 0.26
  xieshanRoof(L, [0, top, 0], 1.2, 0.7, 0.33, { lift: 0.065, out: 0.03, ornament: 1.25, overhang: 0.14 })
  hallPlaque(L, [0, top - 0.03, 0.2], 0.1, 0.07, 0.2)
}
// ---------- 廂房：單層歇山頂（正面朝 +z） ----------
function sideHall(L) {
  const P = 0.045
  L.add(rbox(0.72, P, 0.4, 0.008), 'white', [0, P / 2, 0])
  stoneSteps(L, [0, 0.2], 0.2, P, 2, 0.032)
  const H = 0.25
  L.add(box(0.62, H, 0.26), 'templeWall', [0, P + H / 2, -0.03])
  for (const x of [-0.31, -0.11, 0.11, 0.31]) {
    L.add(cyl(0.013, 0.015, H, 9), 'pillar', [x, P + H / 2, 0.16])
    L.fine(cyl(0.02, 0.023, 0.014, 9), 'flagstone', [x, P + 0.007, 0.16])
  }
  L.fine(box(0.65, 0.03, 0.018), 'pillar', [0, P + H - 0.03, 0.16])
  L.fine(box(0.652, 0.006, 0.022), 'gold', [0, P + H - 0.049, 0.16])
  for (const x of [-0.035, 0.035]) latticeDoor(L, [x, P, 0.106], 0.064, 0.19)
  for (const side of [-1, 1]) for (const i of [0, 1, 2]) latticeDoor(L, [side * (0.13 + i * 0.066), P, 0.106], 0.06, 0.19)
  brackets(L, [0, P + H - 0.004, 0.16], 0.62, 8)
  hallPlaque(L, [0, P + H - 0.03, 0.182], 0.09, 0.042)
  for (const rot of [Math.PI / 2, -Math.PI / 2]) roundWindow(placed(L, [Math.sin(rot) * 0.31, P + 0.14, -0.03], rot), 0.034)
  xieshanRoof(L, [0, P + H + 0.014, -0.01], 0.84, 0.5, 0.21, { lift: 0.05, ornament: 0.95 })
}
// ---------- 山門：厚牆拱門洞、歇山頂（正面朝 +z） ----------
function archGate(L) {
  const [W, D, H] = [0.54, 0.27, 0.35]
  const r = 0.088
  const spring = 0.125 // 拱腳高度
  const face = new Shape().moveTo(-W / 2, 0).lineTo(-r, 0).lineTo(-r, spring)
  face.absarc(0, spring, r, Math.PI, 0, true)
  face.lineTo(r, 0).lineTo(W / 2, 0).lineTo(W / 2, H).lineTo(-W / 2, H)
  L.add(new ExtrudeGeometry(face, { depth: D, bevelEnabled: false, curveSegments: 18 }).translate(0, 0, -D / 2), 'templeWall')
  for (const x of [-1, 1]) L.fine(box(W / 2 - r, 0.028, D + 0.012), 'flagstone', [x * (W / 2 + r) / 2, 0.014, 0])
  // 門洞內壁與前後門框（深粉色拱圈）
  const trim = new Shape().moveTo(-r - 0.022, 0).lineTo(-r - 0.022, spring)
  trim.absarc(0, spring, r + 0.022, Math.PI, 0, true)
  trim.lineTo(r + 0.022, 0).lineTo(r - 0.004, 0).lineTo(r - 0.004, spring)
  trim.absarc(0, spring, r - 0.004, 0, Math.PI, false)
  trim.lineTo(-r + 0.004, 0)
  for (const side of [-1, 1]) L.add(new ExtrudeGeometry(trim, { depth: 0.016, bevelEnabled: false, curveSegments: 18 }).translate(0, 0, -0.008), 'pillar', [0, 0, side * (D / 2 + 0.004)])
  const lining = new Shape().moveTo(-r, 0).lineTo(-r, spring)
  lining.absarc(0, spring, r, Math.PI, 0, true)
  lining.lineTo(r, 0).lineTo(r - 0.005, 0).lineTo(r - 0.005, spring)
  lining.absarc(0, spring, r - 0.005, 0, Math.PI, false)
  lining.lineTo(-r + 0.005, 0)
  L.fine(new ExtrudeGeometry(lining, { depth: D - 0.01, bevelEnabled: false, curveSegments: 18 }).translate(0, 0, -(D - 0.01) / 2), 'pillar')
  // 往內開的兩扇木門
  for (const side of [-1, 1]) {
    L.fine(box(0.012, 0.17, 0.08), 'roseTileDeep', [side * (r - 0.014), 0.085, -D / 2 - 0.05])
    for (const y of [0.05, 0.09, 0.13]) for (const z of [0.02, 0.05, 0.08]) L.fine(ball(0.004, 5, 4), 'gold', [side * (r - 0.022), y, -D / 2 - z])
  }
  for (const side of [-1, 1]) {
    const F = placed(L, [0, 0, 0], side > 0 ? 0 : Math.PI)
    hallPlaque(F, [0, 0.278, D / 2 + 0.012], 0.15, 0.05, 0)
    L.fine(box(W + 0.014, 0.02, 0.014), 'pillar', [0, H - 0.01, side * (D / 2 + 0.004)])
    brackets(F, [0, H + 0.006, D / 2 + 0.006], W - 0.03, 8)
  }
  xieshanRoof(L, [0, H + 0.024, 0], 0.76, 0.47, 0.21, { lift: 0.05, ornament: 0.95 })
}
// ---------- 石牌坊：四柱三間、中間高兩側低（正面朝 +z） ----------
function paifang(L) {
  const P = 0.04
  L.add(rbox(0.78, P, 0.3, 0.008), 'white', [0, P / 2, 0])
  L.fine(box(0.784, 0.01, 0.304), 'flagstone', [0, P - 0.006, 0])
  stoneSteps(L, [0, 0.15], 0.3, P, 3, 0.032)
  for (const [x, h] of [[-0.31, 0.32], [-0.125, 0.45], [0.125, 0.45], [0.31, 0.32]]) {
    L.add(box(0.036, h, 0.036), 'rockLight', [x, P + h / 2, 0])
    L.add(box(0.056, 0.05, 0.11), 'rockLight', [x, P + 0.025, 0])
    // 抱鼓石：柱腳前後的圓鼓
    for (const side of [-1, 1]) L.fine(cyl(0.028, 0.028, 0.03, 14).rotateZ(Math.PI / 2), 'rockLight', [x, P + 0.07, side * 0.036])
  }
  // 中間：上下兩道額枋與雕花板、匾額；兩側：單道額枋
  for (const y of [0.29, 0.4]) L.add(box(0.27, 0.03, 0.03), 'rockLight', [0, P + y, 0])
  L.fine(box(0.24, 0.08, 0.016), 'templeWall', [0, P + 0.345, 0])
  for (const side of [-1, 1]) {
    hallPlaque(placed(L, [0, P + 0.345, side * 0.014], side > 0 ? 0 : Math.PI), [0, 0, 0], 0.15, 0.066, 0)
    L.add(box(0.2, 0.028, 0.028), 'rockLight', [side * 0.217, P + 0.215, 0])
    L.add(box(0.2, 0.022, 0.026), 'rockLight', [side * 0.217, P + 0.29, 0])
    L.fine(box(0.15, 0.045, 0.014), 'templeWall', [side * 0.217, P + 0.254, 0])
    for (const i of [-1, 0, 1]) L.fine(ball(0.011, 7, 5), 'pillar', [side * 0.217 + i * 0.045, P + 0.254, 0], [0, 0, 0], [1.2, 1.2, 0.9])
    // 雀替
    L.fine(box(0.045, 0.014, 0.018), 'rockLight', [side * 0.087, P + 0.268, 0])
    for (const e of [0.152, 0.283]) L.fine(box(0.034, 0.012, 0.016), 'rockLight', [side * e, P + 0.196, 0])
  }
  for (const rot of [0, Math.PI]) brackets(placed(L, [0, P, 0], rot), [0, 0.424, 0.012], 0.26, 5)
  for (const side of [-1, 1]) xieshanRoof(L, [side * 0.235, P + 0.315, 0], 0.32, 0.22, 0.085, { lift: 0.03, out: 0.015, pitch: 0.034, ornament: 0.65, overhang: 0.08 })
  xieshanRoof(L, [0, P + 0.45, 0], 0.46, 0.25, 0.115, { lift: 0.042, out: 0.02, pitch: 0.034, ornament: 0.8, overhang: 0.09 })
}
// ---------- 八角塔樓：兩層、腰簷、平座欄杆、金色塔剎 ----------
function octagonTower(L) {
  const P = 0.09
  const R = 0.29
  L.add(polyPrism(8, R, P), 'white', [0, P / 2, 0])
  L.fine(polyPrism(8, R + 0.004, 0.014), 'flagstone', [0, P - 0.012, 0])
  const corner = (r, i) => {
    const a = ((i + 0.5) / 8) * Math.PI * 2
    const c = r / Math.cos(Math.PI / 8)
    return [Math.sin(a) * c, Math.cos(a) * c]
  }
  const steps = 6 // 台階朝庭院（−x 方向那一面）
  for (let i = 0; i < 8; i += 1) if ((i + 1) % 8 !== steps) stoneRail(L, corner(R - 0.014, i), corner(R - 0.014, i + 1), P, 0.05)
  stoneSteps(placed(L, [0, 0, 0], (steps / 8) * Math.PI * 2), [0, R], 0.13, P, 4, 0.03)
  const storey = (y, r, h, wide) => {
    L.add(polyPrism(8, r, h), 'templeWall', [0, y + h / 2, 0])
    for (let i = 0; i < 8; i += 1) {
      const [x, z] = corner(r + 0.004, i)
      L.add(cyl(0.011, 0.012, h, 8), 'pillar', [x, y + h / 2, z])
      const F = placed(L, [0, y, 0], (i / 8) * Math.PI * 2)
      if (i % 2) roundWindow(placed(F, [0, h * 0.52, r]), wide ? 0.036 : 0.026)
      else latticeDoor(F, [0, 0, r + 0.004], r * 0.5, h * 0.74)
      F.fine(box(r * 0.82, 0.022, 0.014), 'pillar', [0, h - 0.014, r + 0.006])
      brackets(F, [0, h + 0.002, r + 0.012], r * 0.62, 3)
    }
  }
  storey(P, 0.17, 0.24, true)
  polyRoof(L, [0, P + 0.255, 0], 8, 0.31, 0.09, { inner: 0.14, lift: 0.035 })
  const y2 = P + 0.345
  L.add(polyPrism(8, 0.168, 0.02), 'pillar', [0, y2 + 0.01, 0])
  for (let i = 0; i < 8; i += 1) {
    // 平座欄杆（朱紅）
    const [[ax, az], [bx, bz]] = [corner(0.16, i), corner(0.16, i + 1)]
    for (const h of [0.035, 0.06]) L.strut([ax, y2 + h, az], [bx, y2 + h, bz], 0.004, 'pillar', false, 5)
    for (const t of [0, 0.33, 0.67]) L.fine(box(0.007, 0.055, 0.007), 'pillar', [ax + (bx - ax) * t, y2 + 0.04, az + (bz - az) * t])
  }
  storey(y2 + 0.02, 0.128, 0.16, false)
  const y3 = y2 + 0.195
  polyRoof(L, [0, y3, 0], 8, 0.275, 0.18, { lift: 0.042 })
  // 塔剎：覆缽、相輪、寶珠
  const tip = y3 + 0.17
  L.add(ball(0.03, 12, 8), 'gold', [0, tip + 0.012, 0], [0, 0, 0], [1, 0.8, 1])
  L.fine(cyl(0.004, 0.01, 0.2, 8), 'gold', [0, tip + 0.12, 0])
  for (let i = 0; i < 6; i += 1) L.fine(new TorusGeometry(0.02 - i * 0.0024, 0.0055, 6, 14), 'gold', [0, tip + 0.045 + i * 0.022, 0], [Math.PI / 2, 0, 0])
  L.fine(ball(0.01, 8, 6), 'gold', [0, tip + 0.222, 0])
}
// ---------- 湖心亭：六角攢尖頂、美人靠欄杆，立在水中的石基上 ----------
function lakePavilion(L, open = []) {
  const P = 0.06
  L.add(polyPrism(6, 0.155, P, 0.15), 'rockLight', [0, P / 2, 0])
  L.fine(polyPrism(6, 0.16, 0.014), 'white', [0, P, 0])
  const corner = (r, i) => {
    const a = ((i + 0.5) / 6) * Math.PI * 2
    const c = r / Math.cos(Math.PI / 6)
    return [Math.sin(a) * c, Math.cos(a) * c]
  }
  const y = P + 0.006
  const H = 0.24
  for (let i = 0; i < 6; i += 1) {
    const [x, z] = corner(0.125, i)
    const [bx, bz] = corner(0.125, i + 1)
    L.add(cyl(0.01, 0.011, H, 8), 'pillar', [x, y + H / 2, z])
    L.strut([x, y + H - 0.02, z], [bx, y + H - 0.02, bz], 0.01, 'pillar', false, 6)
    L.strut([x, y + H - 0.05, z], [bx, y + H - 0.05, bz], 0.0035, 'pillar', false, 5)
    for (let t = 1; t < 7; t += 1) L.fine(box(0.004, 0.03, 0.004), 'pillar', [x + ((bx - x) * t) / 7, y + H - 0.036, z + ((bz - z) * t) / 7])
    if (open.includes((i + 1) % 6)) continue
    for (const h of [0.03, 0.065]) L.strut([x, y + h, z], [bx, y + h, bz], 0.0055, 'pillar', false, 6)
    for (let t = 1; t < 7; t += 1) L.fine(box(0.005, 0.06, 0.005), 'pillar', [x + ((bx - x) * t) / 7, y + 0.035, z + ((bz - z) * t) / 7])
  }
  L.fine(polyPrism(6, 0.13, 0.012), 'pillar', [0, y + H, 0])
  polyRoof(L, [0, y + H + 0.008, 0], 6, 0.23, 0.17, { lift: 0.05, out: 0.02 })
  L.add(cyl(0.012, 0.022, 0.03, 10), RIDGE, [0, y + H + 0.182, 0])
  L.add(ball(0.022, 12, 8), 'pillar', [0, y + H + 0.21, 0], [0, 0, 0], [1, 1.15, 1])
}
// 迴廊：沿 x 的一段，靠牆、朱柱與花格欄杆朝 +z
function templeCorridor(L, length, D = 0.18) {
  const H = 0.17
  L.add(box(length, 0.03, D), 'white', [0, 0.015, 0])
  const count = Math.max(1, Math.round(length / 0.11))
  for (let i = 0; i <= count; i += 1) {
    const x = -length / 2 + 0.012 + ((length - 0.024) / count) * i
    L.fine(cyl(0.008, 0.009, H, 7), 'pillar', [x, 0.03 + H / 2, D / 2 - 0.012])
    if (i < count) L.fine(box(0.004, 0.04, 0.006), 'pillar', [x + (length - 0.024) / count / 2, 0.055, D / 2 - 0.012])
  }
  for (const [y, h] of [[0.04, 0.006], [0.078, 0.008], [H + 0.02, 0.02], [H - 0.008, 0.005]]) L.fine(box(length, h, 0.012), 'pillar', [0, y, D / 2 - 0.012])
  tiledGable(L, [0, H + 0.036, 0], length + 0.03, D + 0.1, 0.075)
}
// ---------- 花木與石景 ----------
// 樹葉：一團大小不一的小圓球，高低錯落（同一棵樹每次長得一樣）
function foliage(L, [x, y, z], [rx, ry, rz], count, r, tokens, seed = 1) {
  for (let i = 0; i < count; i += 1) {
    const a = i * 2.39996 + seed
    const t = Math.sqrt((i + 0.5) / count)
    const size = r * (0.8 + ((i * 7 + Math.round(seed * 5)) % 5) * 0.11)
    L.fine(ball(size, 7, 5), tokens[(i * 3 + Math.round(seed)) % tokens.length], [x + Math.cos(a) * rx * t, y + ry * (1 - t * t) + ((i % 3) - 1) * r * 0.22, z + Math.sin(a) * rz * t], [i, a, 0], [1.1, 0.8, 1.1])
  }
}
// 造型古松：彎曲的樹幹與分枝，枝頭一片片雲朵般的樹冠
const ancientPine = tagged('prop', function ancientPine(L, [x, z], size = 1, rotY = 0, tokens = ['sage', 'moss', 'sage']) {
  const T = placed(L, [x, 0, z], rotY)
  const at = (...p) => p.map((v) => v * size)
  const trunk = smoothLine([at(0, 0, 0), at(0.03, 0.09, 0.01), at(-0.02, 0.19, 0), at(0.035, 0.29, 0), at(0.02, 0.38, 0)], 12)
  T.fine(taperTube(trunk, (t) => (0.03 - 0.02 * t) * size, { sides: 7 }), 'bark')
  for (let i = 0; i < 4; i += 1) {
    const a = i * 1.57 + 0.4
    T.fine(taperTube(smoothLine([at(0, 0.03, 0), at(Math.cos(a) * 0.03, 0.012, Math.sin(a) * 0.03), at(Math.cos(a) * 0.055, 0.002, Math.sin(a) * 0.055)], 4), (t) => (0.014 - 0.01 * t) * size, { sides: 5 }), 'bark')
  }
  const pads = [[-0.15, 0.27, 0.02, 0.095], [0.15, 0.31, 0.03, 0.09], [0.0, 0.29, -0.13, 0.08], [0.03, 0.31, 0.12, 0.075], [0.02, 0.41, 0, 0.115]]
  pads.forEach(([px, py, pz, r], i) => {
    if (i < 4) T.fine(taperTube(smoothLine([at(0.0, 0.2 + i * 0.02, 0), at(px * 0.55, py - 0.05, pz * 0.55), at(px, py, pz)], 6), (t) => (0.013 - 0.007 * t) * size, { sides: 5 }), 'bark')
    foliage(T, at(px, py, pz), at(r * 1.12, 0.045, r), 24, 0.026 * size, tokens, i + 1)
  })
})
// 銀杏：直立樹幹、金黃色圓錐形樹冠
const ginkgo = tagged('prop', function ginkgo(L, [x, z], size = 1) {
  const s = size
  L.fine(taperTube(smoothLine([[0, 0, 0], [0.008 * s, 0.2 * s, 0], [0, 0.46 * s, 0]], 6), (t) => (0.018 - 0.011 * t) * s, { sides: 6 }), 'bark', [x, 0, z])
  for (let i = 0; i < 8; i += 1) {
    const r = (0.035 + 0.075 * Math.sin(((i + 1.6) / 9) * Math.PI) * (1 - i * 0.05)) * s
    foliage(L, [x, (0.19 + i * 0.045) * s, z], [r, 0.02 * s, r], 14 - i, 0.022 * s, ['ginkgo', 'ginkgo', 'ginkgoDeep'], i * 1.7 + 1)
  }
})
// 櫻花小樹：分叉的枝條與一團團花
const cherryTree = tagged('prop', function cherryTree(L, [x, z], size = 1) {
  const s = size
  for (let i = 0; i < 4; i += 1) {
    const a = i * 1.6 + x * 5
    const [dx, dz] = [Math.cos(a) * 0.075 * s, Math.sin(a) * 0.075 * s]
    L.fine(taperTube(smoothLine([[0, 0, 0], [dx * 0.15, 0.08 * s, dz * 0.15], [dx, 0.17 * s, dz]], 6), (t) => (0.012 - 0.008 * t) * s, { sides: 5 }), 'bark', [x, 0, z])
    foliage(L, [x + dx, 0.18 * s, z + dz], [0.05 * s, 0.03 * s, 0.05 * s], 7, 0.023 * s, ['blossom', 'petal', 'blossom'], i + 1)
  }
  foliage(L, [x, 0.22 * s, z], [0.055 * s, 0.035 * s, 0.055 * s], 8, 0.025 * s, ['petal', 'blossom'], 5)
})
// 垂柳（放生池畔，照參考圖）：彎曲樹幹、蓬鬆樹冠，一圈長長的柳條從樹冠外緣垂下，枝上綴著柳葉
const weepingWillow = tagged('prop', function weepingWillow(L, [x, z], size = 1) {
  const s = size
  L.fine(taperTube(smoothLine([[0, 0, 0], [0.018 * s, 0.1 * s, 0], [-0.008 * s, 0.2 * s, 0], [0, 0.3 * s, 0]], 8), (t) => (0.022 - 0.012 * t) * s, { sides: 7 }), 'bark', [x, 0, z])
  foliage(L, [x, 0.33 * s, z], [0.09 * s, 0.05 * s, 0.09 * s], 20, 0.032 * s, ['willowLeaf', 'sage'], 2)
  for (let i = 0; i < 34; i += 1) {
    const a = i * 2.39996
    const r = (0.07 + (i % 4) * 0.016) * s
    const drop = (0.13 + ((i * 7) % 5) * 0.022) * s
    const [c, d] = [Math.cos(a), Math.sin(a)]
    const strand = smoothLine([[c * r * 0.7, 0.35 * s, d * r * 0.7], [c * r * 1.15, 0.32 * s, d * r * 1.15], [c * r * 1.3, 0.32 * s - drop * 0.5, d * r * 1.3], [c * r * 1.25, 0.32 * s - drop, d * r * 1.25]], 6)
    L.fine(taperTube(strand, (t) => (0.0095 - 0.006 * t) * s, { sides: 5 }), i % 3 ? 'willowLeaf' : 'sage', [x, 0, z])
  }
})
// 山門石獅：須彌座、蹲坐的身軀與前腿、捲鬃的頭；face 為朝向（弧度，0 為朝 +z）
const guardLion = tagged('prop', function guardLion(L, [x, z], face = 0) {
  const T = placed(L, [x, 0, z], face)
  for (const [w, h, y] of [[0.078, 0.014, 0.007], [0.062, 0.026, 0.027], [0.074, 0.012, 0.046]]) T.fine(rbox(w, h, w * 1.1, 0.004), 'rockLight', [0, y, 0])
  T.fine(ball(0.027, 9, 7), 'taihu', [0, 0.074, -0.012], [-0.35, 0, 0], [0.95, 1.15, 1.1])
  T.fine(ball(0.022, 9, 7), 'taihu', [0, 0.092, 0.006])
  for (const side of [-1, 1]) {
    T.fine(cyl(0.0065, 0.008, 0.04, 6), 'taihu', [side * 0.013, 0.071, 0.02])
    T.fine(ball(0.009, 6, 5), 'taihu', [side * 0.013, 0.056, 0.026], [0, 0, 0], [1, 0.7, 1.3])
    T.fine(ball(0.0065, 6, 5), 'taihu', [side * 0.017, 0.137, 0.004])
  }
  for (let i = 0; i < 9; i += 1) T.fine(ball(0.0095, 6, 5), 'rockLight', [Math.cos(i * 0.698) * 0.021, 0.119 + Math.sin(i * 0.698) * 0.019, 0.002])
  T.fine(ball(0.02, 9, 7), 'taihu', [0, 0.119, 0.01])
  T.fine(rbox(0.021, 0.014, 0.016, 0.005), 'rockLight', [0, 0.112, 0.029])
  T.fine(ball(0.011, 6, 5), 'rockLight', [0, 0.092, -0.042], [0, 0, 0], [0.8, 1.5, 0.8])
})
// 杜鵑花叢：圓圓的綠葉叢，上面開滿小花（flower 省略時為純綠灌木）
const azalea = tagged('prop', function azalea(L, [x, z], size = 1, flower = null) {
  const r = 0.062 * size
  L.fine(ball(r, 12, 9), flower ? 'sage' : 'moss', [x, r * 0.72, z], [0, 0, 0], [1.1, 0.9, 1.1])
  for (let i = 0; i < 16; i += 1) {
    const a = i * 2.4
    const t = 0.25 + (i / 16) * 0.75
    const [sx, sy] = [Math.sin(t * 1.5), Math.cos(t * 1.5)]
    L.fine(ball(r * (flower ? 0.2 : 0.3), 5, 4), flower ? (i % 3 ? flower : 'petal') : i % 2 ? 'sage' : 'moss', [x + Math.cos(a) * sx * r * 1.08, r * 0.72 + sy * r * 0.9, z + Math.sin(a) * sx * r * 1.08])
  }
})
// 太湖石：瘦、皺、漏、透——高低錯落的石峰，中間挖出圓潤的孔洞
const taihuRock = tagged('prop', function taihuRock(L, [x, z], size = 1, rotY = 0) {
  const R = placed(L, [x, 0, z], rotY)
  const slab = (outline, holes, depth, [px, pz], turn, token) => {
    const curve = new CatmullRomCurve3(outline.map(([a, b]) => v3(a * size, b * size, 0)), true, 'centripetal')
    const shape = new Shape(curve.getPoints(34).map((p) => new Vector2(p.x, p.y)))
    for (const [hx, hy, rx, ry, tilt] of holes) shape.holes.push(new Shape().absellipse(hx * size, hy * size, rx * size, ry * size, 0, Math.PI * 2, true, tilt))
    const d = depth * size
    R.add(new ExtrudeGeometry(shape, { depth: d, bevelEnabled: true, bevelThickness: 0.016 * size, bevelSize: 0.012 * size, bevelSegments: 2, curveSegments: 7 }).translate(0, 0, -d / 2), token, [px * size, 0, pz * size], [0, turn, 0])
  }
  slab([[-0.12, 0.012], [-0.145, 0.09], [-0.1, 0.13], [-0.13, 0.2], [-0.085, 0.25], [-0.1, 0.33], [-0.045, 0.4], [0.0, 0.36], [0.045, 0.385], [0.06, 0.29], [0.115, 0.27], [0.085, 0.19], [0.135, 0.13], [0.1, 0.075], [0.13, 0.012]], [[-0.035, 0.315, 0.026, 0.034, 0.3], [0.03, 0.225, 0.036, 0.03, 0.4], [-0.06, 0.2, 0.026, 0.032, 0], [-0.07, 0.085, 0.032, 0.036, 0.2], [0.05, 0.11, 0.032, 0.03, 0], [-0.005, 0.145, 0.018, 0.02, 0]], 0.055, [0, 0], -0.5, 'taihu')
  slab([[-0.1, 0.012], [-0.115, 0.08], [-0.07, 0.13], [-0.095, 0.2], [-0.035, 0.28], [0.015, 0.24], [0.06, 0.2], [0.04, 0.13], [0.1, 0.08], [0.085, 0.012]], [[-0.03, 0.2, 0.026, 0.032, 0.3], [0.015, 0.13, 0.022, 0.024, 0], [-0.045, 0.08, 0.028, 0.03, 0], [0.04, 0.06, 0.024, 0.024, 0]], 0.05, [0.05, 0.05], 0.75, 'taihu')
  slab([[-0.08, 0.012], [-0.09, 0.07], [-0.05, 0.12], [-0.055, 0.17], [0.0, 0.21], [0.04, 0.15], [0.03, 0.1], [0.075, 0.05], [0.07, 0.012]], [[-0.01, 0.145, 0.02, 0.026, 0], [-0.025, 0.065, 0.026, 0.026, 0], [0.03, 0.05, 0.018, 0.02, 0]], 0.045, [-0.09, 0.05], 0.2, 'rockLight')
  for (const [bx, bz, r] of [[-0.16, 0.0, 0.04], [0.0, 0.13, 0.036], [0.15, 0.06, 0.036]]) R.fine(ball(r * size, 7, 5), 'taihu', [bx * size, r * 0.6 * size, bz * size], [0.4, bx * 9, 0.2], [1.2, 1, 1])
})
// 庭石：幾塊直立、稜角柔和的石頭
const standingStones = tagged('prop', function standingStones(L, [x, z], size = 1, seed = 1) {
  const list = [[0, 0, 0.05, 1.7], [0.075, 0.015, 0.038, 1.25], [-0.065, 0.02, 0.034, 1.0], [0.02, 0.06, 0.026, 0.8]]
  list.forEach(([dx, dz, r, tall], i) => {
    const a = seed * 1.7
    const [c, s] = [Math.cos(a), Math.sin(a)]
    L.fine(ball(r * size, 6, 5), i % 2 ? 'rockLight' : 'taihu', [x + (dx * c + dz * s) * size, r * tall * 0.62 * size, z + (dz * c - dx * s) * size], [0.12, seed + i * 1.3, 0.1], [1, tall, 0.85])
  })
})
// 石燈籠：灰石方座、細柱、透光火袋、六角笠頂與寶珠
const hexLantern = tagged('prop', function hexLantern(L, [x, z], size = 1) {
  const s = size
  L.add(polyPrism(6, 0.04 * s, 0.022 * s), 'taihu', [x, 0.011 * s, z])
  L.fine(polyPrism(6, 0.029 * s, 0.014 * s), 'rockLight', [x, 0.028 * s, z])
  L.fine(cyl(0.013 * s, 0.018 * s, 0.075 * s, 8), 'rockLight', [x, 0.07 * s, z])
  L.add(polyPrism(6, 0.024 * s, 0.014 * s, 0.034 * s), 'taihu', [x, 0.113 * s, z])
  L.fine(polyPrism(6, 0.02 * s, 0.036 * s), 'lamp', [x, 0.138 * s, z])
  for (let i = 0; i < 6; i += 1) L.fine(cyl(0.004 * s, 0.004 * s, 0.036 * s, 5), 'rockLight', [x + Math.sin((i + 0.5) * 1.0472) * 0.024 * s, 0.138 * s, z + Math.cos((i + 0.5) * 1.0472) * 0.024 * s])
  L.add(polyPrism(6, 0.046 * s, 0.012 * s, 0.04 * s), 'taihu', [x, 0.162 * s, z])
  L.fine(polyPrism(6, 0.038 * s, 0.026 * s, 0.01 * s), 'taihu', [x, 0.181 * s, z])
  L.fine(ball(0.01 * s, 8, 6), 'rockLight', [x, 0.202 * s, z])
})
// 石碑：碑座、碑身與碑帽
const stele = tagged('prop', function stele(L, [x, z]) {
  L.add(rbox(0.1, 0.03, 0.06, 0.006), 'rockLight', [x, 0.015, z])
  L.add(rbox(0.066, 0.17, 0.026, 0.01), 'rockLight', [x, 0.113, z])
  L.fine(rbox(0.078, 0.022, 0.036, 0.008), 'taihu', [x, 0.202, z])
  for (const dx of [-0.014, 0, 0.014]) L.fine(box(0.004, 0.1, 0.004), 'taihu', [x + dx, 0.115, z + 0.013])
})
// 銅香爐（寶鼎）：三足圓鼎、立耳、六角小頂蓋
const templeCenser = tagged('prop', function templeCenser(L, [x, z]) {
  L.add(polyPrism(8, 0.07, 0.022), 'white', [x, 0.011, z])
  for (const a of [0.5, 2.6, 4.7]) L.fine(cyl(0.011, 0.008, 0.05, 7), 'bronze', [x + Math.cos(a) * 0.036, 0.045, z + Math.sin(a) * 0.036])
  const bowl = [[0.001, 0], [0.035, 0.004], [0.055, 0.03], [0.05, 0.055], [0.058, 0.064], [0.05, 0.068], [0.001, 0.066]].map(([r, y]) => new Vector2(r, y))
  L.add(new LatheGeometry(bowl, 18), 'bronze', [x, 0.06, z])
  for (const side of [-1, 1]) L.fine(new TorusGeometry(0.016, 0.004, 5, 10), 'bronze', [x + side * 0.058, 0.138, z])
  for (let i = 0; i < 6; i += 1) L.fine(cyl(0.004, 0.004, 0.05, 5), 'bronze', [x + Math.cos(i * 1.047) * 0.034, 0.15, z + Math.sin(i * 1.047) * 0.034])
  L.add(cone(0.058, 0.035, 6), 'bronze', [x, 0.192, z])
  L.fine(cyl(0.02, 0.026, 0.018, 6), 'bronze', [x, 0.214, z])
  L.fine(cone(0.034, 0.024, 6), 'bronze', [x, 0.234, z])
  L.fine(ball(0.008, 7, 5), 'gold', [x, 0.25, z])
})
// 荷葉與荷花：貼著水面，y 為水面高度
function lotusPads(L, y, pads, flowers = []) {
  pads.forEach(([x, z, r = 0.028], i) => {
    const leaf = new Shape().moveTo(0, 0).absarc(0, 0, r, 0.25, Math.PI * 2 - 0.1, false)
    L.fine(new ExtrudeGeometry(leaf, { depth: 0.003, bevelEnabled: false, curveSegments: 9 }).rotateX(-Math.PI / 2).rotateY(i * 1.9), i % 3 ? 'lotusLeaf' : 'sage', [x, y + 0.002 + (i % 3) * 0.0015, z])
  })
  for (const [x, z, size = 1] of flowers) {
    for (let ringIndex = 0; ringIndex < 2; ringIndex += 1) for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2 + ringIndex * 0.5
      const r = (0.013 - ringIndex * 0.006) * size
      L.fine(ball(0.009 * size, 6, 5), ringIndex ? 'petal' : 'blossom', [x + Math.cos(a) * r, y + (0.013 + ringIndex * 0.007) * size, z + Math.sin(a) * r], [0, -a, 0.7], [1.3, 0.45, 0.7])
    }
    L.fine(ball(0.005 * size, 6, 4), 'ginkgo', [x, y + 0.021 * size, z])
  }
}
// 池岸疊石：沿著池邊曲線擺一圈大小不一的石頭；skip 為真的位置留空（橋頭、台階、亭子旁）
function rockEdge(L, points, step, r, skip = () => false) {
  const curve = new CatmullRomCurve3(points.map(([x, z]) => v3(x, 0, z)), true, 'centripetal')
  const count = Math.round(curve.getLength() / step)
  for (let i = 0; i < count; i += 1) {
    const p = curve.getPointAt(i / count)
    if (skip(p.x, p.z)) continue
    const size = r * (0.75 + ((i * 7) % 5) * 0.14)
    L.fine(ball(size, 7, 5), i % 3 ? 'taihu' : 'rockLight', [p.x, size * 0.55, p.z], [i * 1.3, i * 2.1, 0.3], [1.25, 0.85, 1])
  }
}

function xiyuan(b) {
  // 庭院、五座建築與牆外花木需要空間：底座 3.0 × 比例 1.5（和中式旅館相同），建築大小與武康大樓一比一
  const ground = plinth(b, '西園寺', 3.0, 1.5, { ornate: 0.2 })
  // 零件細緻，場景內一律不描邊（只有底座與名牌保留柔和描邊），立體感交給陰影
  const L = { ...ground, add: ground.fine, strut: (from, to, radius, token, _outline, segments) => ground.strut(from, to, radius, token, false, segments) }
  b.outline = 'soft'
  // 地面：外圈石板步道 → 牆外草地花圃 → 院內石板鋪面
  L.fine(roundedSlab(2.92, 0.12, 0.013), 'flagstone')
  for (let i = 0; i < 26; i += 1) for (const side of [-1, 1]) {
    const t = -1.375 + i * 0.11
    L.fine(box(0.004, 0.003, 0.05), 'joint', [t, 0.013, side * 1.425])
    L.fine(box(0.05, 0.003, 0.004), 'joint', [side * 1.425, 0.013, t])
  }
  L.fine(roundedSlab(2.8, 0.09, 0.018), 'lawn')
  // 圍牆輪廓：左前角與右後角切斜角（牆外留給大樹與湖石），左側往內接到石牌坊
  const WALLS = [[-1.22, -1.16], [-1.22, -0.2], [-1.12, 0.0], [-1.12, 0.74], [-1.12, 0.9], [-0.84, 1.17], [1.22, 1.17], [1.22, -0.84], [0.9, -1.16]]
  L.fine(flatSlab(WALLS, 0.022), 'flagstone', [0, 0, 0])
  const G = 0.022 // 院內鋪面頂面
  // 石板接縫：一排排錯縫的長方石板（花圃與建築蓋住的地方自然看不到）
  for (let j = 0; j < 16; j += 1) {
    const z = -0.42 + j * 0.1
    const from = z > 0.8 ? -0.78 : -0.98
    L.fine(box(1.18 - from, 0.002, 0.004), 'joint', [(1.18 + from) / 2, G, z])
    for (let x = from + (j % 2 ? 0.07 : 0.14); x < 1.16; x += 0.14) L.fine(box(0.004, 0.002, 0.1), 'joint', [x, G, z + 0.05])
  }

  // 建築
  greatHall(placed(L, [-0.2, 0.01, -0.8]))
  sideHall(placed(L, [1.0, G - 0.01, -0.36], -Math.PI / 2))
  archGate(placed(L, [0.2, G - 0.01, 1.17]))
  paifang(placed(L, [-1.12, 0.01, 0.37], -Math.PI / 2))
  octagonTower(placed(L, [0.9, G - 0.01, 0.72]))
  // 迴廊：大殿 → 右後斜角 → 廂房，廂房 → 塔樓
  templeCorridor(placed(L, [0.65, G - 0.01, -1.04]), 0.44)
  templeCorridor(placed(L, [0.985, G - 0.01, -0.905], -Math.atan2(0.26, 0.27)), 0.36)
  templeCorridor(placed(L, [1.115, G - 0.01, 0.2], -Math.PI / 2), 0.44, 0.15)
  // 圍牆
  gardenWall(L, [-0.84, -1.16], [-1.22, -1.16], { windows: [0.5] })
  gardenWall(L, [-1.22, -1.16], [-1.22, -0.2], { windows: [0.25, 0.7] })
  gardenWall(L, [-1.22, -0.2], [-1.12, -0.03])
  gardenWall(L, [-1.12, 0.77], [-1.12, 0.9])
  gardenWall(L, [-1.12, 0.9], [-0.84, 1.17], { windows: [0.5] })
  gardenWall(L, [-0.84, 1.17], [-0.07, 1.17], { windows: [0.22, 0.62] })
  gardenWall(L, [0.47, 1.17], [1.22, 1.17], { windows: [0.36, 0.76] })
  gardenWall(L, [1.22, 1.17], [1.22, -0.84], { windows: [0.12, 0.34] })
  gardenWall(L, [1.22, -0.84], [0.9, -1.16], { windows: [0.5] })
  gardenWall(L, [0.9, -1.16], [0.43, -1.16], { windows: [0.5] })

  // 放生池：不規則池岸、疊石、錦鯉與荷花；湖心亭與通往庭院的白石拱橋
  const POND = [[0.09, 0.0], [0.11, -0.24], [0.3, -0.36], [0.5, -0.42], [0.56, -0.66], [0.72, -0.72], [0.77, -0.5], [0.74, -0.2], [0.76, 0.06], [0.7, 0.3], [0.48, 0.4], [0.22, 0.3]]
  L.fine(gardenSlab(POND.map(([x, z]) => [x + (x - 0.45) * 0.14, z + (z + 0.12) * 0.1]), 0.026), 'lawn', [0, 0, 0])
  L.fine(gardenSlab(POND, 0.032), 'lake', [0, 0, 0])
  const WATER = 0.032
  const [PX, PZ] = [0.5, 0.0]
  const nearBridge = (x, z) => x < 0.2 && Math.abs(z - PZ) < 0.15
  rockEdge(L, POND, 0.062, 0.032, nearBridge)
  lakePavilion(placed(L, [PX, WATER - 0.022, PZ], Math.PI / 2), [4])
  archBridge(L, [0.195, PZ], 0.37, 0.14, 0, 0.03, 0.055, 0.14, 4)
  // 沿庭院的石欄杆：橋頭兩側
  stoneRail(L, [0.03, 0.1], [0.03, 0.32], G)
  stoneRail(L, [0.03, -0.1], [0.03, -0.3], G)
  lotusPads(L, WATER, [[0.22, -0.2], [0.27, -0.25, 0.022], [0.17, -0.16, 0.02], [0.58, -0.5], [0.65, -0.56, 0.032], [0.66, -0.47, 0.022], [0.6, -0.62, 0.022], [0.7, -0.62, 0.02], [0.4, 0.3], [0.47, 0.33, 0.022], [0.34, 0.26, 0.02], [0.24, 0.2, 0.022], [0.68, 0.2, 0.02]], [[0.25, -0.215, 1.2], [0.62, -0.53, 1.4], [0.42, 0.28, 1.3]])
  // 錦鯉：繞著湖心亭外圍與池子北側慢慢游（swim）
  for (const [cx, cz, rx, rz, phase, dir, t] of [[0.42, -0.255, 0.1, 0.04, 0.3, 1, 'rose'], [0.42, -0.255, 0.1, 0.04, 3.4, 1, 'white'], [0.45, 0.24, 0.12, 0.035, 1.2, -1, 'gold'], [0.45, 0.24, 0.12, 0.035, 4.3, -1, 'rose']]) {
    const motion = { type: 'swim', cx, cz, rx, rz, phase, dir, laps: 1, ms: 20000 }
    const { x, z } = swimPose(motion, 0)
    const F = L.rig([x, WATER + 0.001, z], motion)
    F.fine(ball(0.012, 8, 6), t, [0, 0, 0], [0, 0, 0], [1.9, 0.4, 0.8])
    F.fine(cone(0.009, 0.016, 4).rotateZ(Math.PI / 2), t, [-0.026, 0, 0], [0, 0, 0], [1, 0.4, 1])
  }
  // 左前方小荷花池
  const LOTUS = [[-0.7, 0.88], [-0.58, 0.74], [-0.38, 0.74], [-0.25, 0.86], [-0.33, 1.0], [-0.54, 1.02]]
  L.fine(gardenSlab([[-0.86, 0.9], [-0.66, 0.65], [-0.34, 0.63], [-0.1, 0.8], [-0.14, 1.08], [-0.7, 1.09]], 0.026), 'lawn', [0, 0, 0])
  L.fine(gardenSlab(LOTUS, 0.032), 'lake', [0, 0, 0])
  rockEdge(L, LOTUS, 0.058, 0.03)
  lotusPads(L, WATER, [[-0.58, 0.86], [-0.5, 0.82, 0.03], [-0.42, 0.88], [-0.52, 0.93, 0.024], [-0.36, 0.83, 0.022], [-0.62, 0.92, 0.02], [-0.33, 0.92, 0.024], [-0.44, 0.96, 0.022]], [[-0.54, 0.87, 1.5], [-0.42, 0.85, 1.4], [-0.38, 0.93, 1.2]])

  // 院內花圃：大殿左側（太湖石、古松）、台階兩旁、塔樓旁
  L.fine(gardenSlab([[-1.16, -1.08], [-0.92, -1.08], [-0.88, -0.6], [-0.86, -0.3], [-1.04, -0.12], [-1.16, -0.3]], 0.03), 'lawn', [0, 0, 0])
  taihuRock(L, [-0.98, -0.42], 0.95, 0)
  ancientPine(L, [-1.1, -0.92], 0.8, 0.6)
  azalea(L, [-0.94, -0.17], 0.7, 'blossom')
  L.fine(gardenSlab([[0.1, -0.4], [0.38, -0.44], [0.4, -0.38], [0.2, -0.32], [0.08, -0.3]], 0.03), 'lawn', [0, 0, 0])
  cherryTree(L, [0.3, -0.38], 0.85)
  L.fine(gardenSlab([[-0.86, -0.38], [-0.5, -0.38], [-0.5, -0.26], [-0.84, -0.24]], 0.03), 'lawn', [0, 0, 0])
  azalea(L, [-0.76, -0.32], 0.75, 'petal')
  azalea(L, [-0.58, -0.32], 0.7)
  weepingWillow(L, [0.44, 0.56], 1.0)
  azalea(L, [0.56, 0.5], 0.7)
  azalea(L, [0.27, 0.45], 0.55, 'blossom')
  azalea(L, [-0.76, 0.74], 0.7, 'petal')
  azalea(L, [-0.18, 0.72], 0.6)
  azalea(L, [-0.16, 1.0], 0.65, 'blossom')
  cherryTree(L, [1.1, 1.04], 0.8)
  // 銅香爐（香煙裊裊）與石燈籠
  templeCenser(L, [-0.2, 0.02])
  for (const [dx, laps] of [[0, 2], [0.012, 3]]) {
    const S = L.rig([-0.2 + dx, 0.3, 0.02], { type: 'drift', height: 0.22, laps, grow: 1.2 })
    S.fine(ball(0.016, 8, 6), 'steam', [0, 0, 0], [0, 0, 0], [1, 1.3, 1])
    S.fine(ball(0.012, 8, 6), 'steam', [0.01, 0.035, 0.004])
  }
  for (const [x, z] of [[-0.46, -0.16], [-0.04, -0.22], [-0.04, 0.42], [-0.8, 0.12], [-0.8, 0.58]]) hexLantern(L, [x, z], 0.85)

  // 牆外：左前角的大樹與湖石、右後角的古松、沿牆的花叢與庭石、牌坊與山門前的石燈籠、石獅、石碑
  ancientPine(L, [-1.21, 1.21], 0.95, 0.8, ['sage', 'sage', 'lawn'])
  taihuRock(L, [-0.86, 1.34], 0.5, 0.1)
  standingStones(L, [-1.33, 1.02], 0.8, 1)
  standingStones(L, [-1.04, 1.36], 0.65, 3)
  ancientPine(L, [1.18, -1.28], 1.0, 2.2)
  standingStones(L, [1.35, -1.3], 0.7, 2)
  standingStones(L, [0.98, -1.32], 0.75, 4)
  ginkgo(L, [1.37, -0.94], 1.05)
  for (const [x, z, s, f] of [
    [-0.66, 1.31, 0.8, 'petal'], [-0.52, 1.32, 0.7, null], [-0.38, 1.31, 0.75, 'blossom'], [-0.24, 1.32, 0.65, 'blossom'],
    [0.52, 1.31, 0.75, 'blossom'], [0.78, 1.31, 0.8, null], [0.91, 1.32, 0.75, null], [1.3, 1.3, 0.75, 'petal'],
    [1.33, 0.92, 0.75, 'blossom'], [1.33, 0.72, 0.8, null], [1.33, 0.56, 0.75, null], [1.33, 0.38, 0.75, 'petal'], [1.33, 0.22, 0.65, 'blossom'], [1.33, -0.34, 0.8, null], [1.33, -0.48, 0.7, 'blossom'],
    [0.8, -1.3, 0.8, 'blossom'], [0.62, -1.3, 0.75, null], [0.48, -1.3, 0.65, 'petal'], [0.3, -1.3, 0.7, null], [-0.72, -1.3, 0.75, 'petal'], [-0.88, -1.3, 0.8, null], [-1.32, -0.62, 0.8, 'blossom'], [-1.33, -0.46, 0.7, null], [-1.32, -0.16, 0.85, 'petal'], [-1.32, 0.84, 0.7, 'blossom'],
  ]) azalea(L, [x, z], s, f)
  standingStones(L, [-1.33, -0.9], 0.85, 2)
  standingStones(L, [-1.1, -1.31], 0.8, 5)
  cherryTree(L, [1.08, 1.31], 0.6)
  cherryTree(L, [1.32, 0.04], 0.7)
  stele(L, [0.65, 1.33])
  for (const x of [0.03, 0.37]) guardLion(L, [x, 1.38])
  for (const z of [0.02, 0.72]) hexLantern(L, [-1.35, z], 1)
  // 山門前後與牌坊前的石板路
  L.fine(box(0.24, 0.024, 0.3), 'flagstone', [0.2, 0.012, 1.3])
  L.fine(box(0.2, 0.024, 0.56), 'flagstone', [-1.35, 0.012, 0.37])
  // 僧人（橘色僧袍）與香客
  people(L, [[-0.34, 0.26, G, 'monk'], [-0.08, 0.2, G, 'monk'], [-0.36, -0.1, G, 'monk'], [-0.5, 0.42, G, 'slate'], [-0.62, 0.26, G, 'monk'], [0.2, 0.84, G, 'slate'], [-0.7, 0.42, G, 'pinkDeep'], [0.16, 0.6, G]])
}

// ---------- 七里山塘：白牆黛瓦的水鄉街巷 ----------
// 參考使用者提供的兩張等角插畫（前、後兩個方向）：河道沿 x 橫過中間，右側（+x）石拱橋連接兩岸；
// 名牌面（+z）這一岸由左到右為臨水方亭與木棧碼頭、兩層茶樓（臨河水榭）、月洞圍牆、兩層民居；
// 後方（−z）這一岸由左到右為兩棟兩層店屋、天井圍牆、平房、觀音兜山牆的大宅，前面有架在河上的水榭
// 換瓦色：沿用同一套曲面瓦頂，七里山塘為深灰黛瓦、中式旅館為青瓦
const withTiles = (roof, ridge, fn) => {
  const previous = [ROOF, RIDGE]
  ;[ROOF, RIDGE] = [roof, ridge]
  try {
    return fn()
  } finally {
    ;[ROOF, RIDGE] = previous
  }
}
// 換掉零件色票（共用的石橋、欄杆改成青灰石色）
function retoken(L, map) {
  return {
    ...L,
    add: (geometry, token, ...rest) => L.add(geometry, map[token] ?? token, ...rest),
    fine: (geometry, token, ...rest) => L.fine(geometry, map[token] ?? token, ...rest),
    strut: (from, to, radius, token, ...rest) => L.strut(from, to, radius, map[token] ?? token, ...rest),
  }
}
// 兩坡硬山頂：凹曲坡面、正脊兩端微微起翹；y 為牆頂高度，w × d 為牆身尺寸（屋簷另外往外挑 over）
function inkRoof(L, [x, y, z], w, d, h, { over = 0.055, side = 0.03, ridge = true } = {}) {
  const S = d / 2 + over
  const height = (s) => h * (0.62 * (s / S) + 0.38 * (s / S) ** 2)
  const drop = height(over)
  const slopes = [0, Math.PI].map((angle) => ({ angle, dist: S, a: w / 2 + side, k: 0, sg: 0, smax: S }))
  const roof = roofGeometry({ slopes, height, lift: 0, out: 0, depth: 1, pitch: 0.036, overhang: over + 0.01, thickness: 0.014 })
  L.fine(roof.tiles, ROOF, [x, y - drop + 0.01, z])
  L.fine(roof.eaves, RIDGE, [x, y - drop + 0.01, z])
  // 山牆上緣：沿坡面曲線的奶油白三角牆與黛瓦封簷
  const face = new Shape().moveTo(-d / 2, -0.01)
  const run = Array.from({ length: 7 }, (_, i) => over + ((S - over) * i) / 6)
  for (const s of run) face.lineTo(s - S, height(s) - drop + 0.002)
  for (const s of [...run].reverse().slice(1)) face.lineTo(S - s, height(s) - drop + 0.002)
  face.lineTo(d / 2, -0.01)
  L.fine(new ExtrudeGeometry(face, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(Math.PI / 2), 'templeWall', [x, y, z])
  for (const slope of slopes) for (const u of [-1, 1]) {
    L.fine(taperTube(roof.edge(slope, u, 0, S, 8).map((p) => p.add(v3(0, 0.002, 0))), () => 0.0095, { sides: 6, tall: 1.2 }), RIDGE, [x, y - drop + 0.01, z])
  }
  const top = y + h - drop + 0.018
  if (ridge) {
    const line = Array.from({ length: 11 }, (_, i) => {
      const t = i / 5 - 1
      return v3(t * (w / 2 + side + 0.006), 0.026 * Math.abs(t) ** 4, 0)
    })
    L.fine(taperTube(line, () => 0.012, { sides: 6, tall: 1.7 }), RIDGE, [x, top, z])
    for (const s of [-1, 1]) L.fine(ball(0.015, 8, 6), RIDGE, [x + s * (w / 2 + side + 0.004), top + 0.034, z], [0, 0, 0], [0.8, 1.2, 0.8])
  }
  return top
}
// 單坡披簷：z 為牆面，往 +z 伸出 depth
function pentRoof(L, [x, y, z], w, depth, h, posts = 0) {
  const slope = { angle: 0, dist: depth, a: w / 2, k: 0, sg: 0, smax: depth }
  const roof = roofGeometry({ slopes: [slope], height: (s) => (h * s) / depth, lift: 0, out: 0, depth: 1, pitch: 0.036, overhang: depth, thickness: 0.012, rafters: depth > 0.1 })
  L.fine(roof.tiles, ROOF, [x, y, z])
  L.fine(roof.eaves, RIDGE, [x, y, z])
  L.fine(rbox(w + 0.01, 0.02, 0.022, 0.008), RIDGE, [x, y + h + 0.004, z + 0.008])
  for (const side of [-1, 1]) L.fine(taperTube([v3(side * (w / 2), 0.004, depth), v3(side * (w / 2), h + 0.004, 0)], () => 0.008), RIDGE, [x, y, z])
  for (let i = 0; i < posts; i += 1) L.fine(cyl(0.008, 0.009, y, 7), 'cedar', [x - w / 2 + 0.025 + ((w - 0.05) / (posts - 1)) * i, y / 2, z + depth - 0.03])
}
// 紅燈籠：吊線、圓潤燈身、上下金圈與流蘇（入夜透光）；y 為吊掛點高度
function silkLantern(L, [x, y, z], size = 1) {
  const s = size
  L.fine(cyl(0.0018, 0.0018, 0.022 * s, 4), 'cedarDeep', [x, y - 0.011 * s, z])
  L.fine(ball(0.0185 * s, 10, 8), 'lanternRed', [x, y - 0.042 * s, z], [0, 0, 0], [1, 1.2, 1])
  for (const dy of [-0.021, -0.063]) L.fine(cyl(0.009 * s, 0.009 * s, 0.005 * s, 8), 'gold', [x, y + dy * s, z])
  L.fine(cyl(0.002 * s, 0.004 * s, 0.018 * s, 5), 'lanternRed', [x, y - 0.075 * s, z])
}
// 木格窗（一排 panels 扇）：窗紙、木框與冰裂式直橫格；底部在 y，面向 +z
function cedarLattice(L, [x, y, z], w, h, panels, skirt = 0) {
  L.fine(box(w, h, 0.012), 'cedarDeep', [x, y + h / 2, z])
  const pw = w / panels
  for (let i = 0; i < panels; i += 1) {
    const cx = x - w / 2 + pw * (i + 0.5)
    const [low, high] = [h * skirt + 0.008, h - 0.008]
    L.fine(box(pw - 0.012, high - low, 0.015), 'window', [cx, y + (low + high) / 2, z])
    if (skirt) L.fine(box(pw - 0.016, h * skirt - 0.012, 0.018), 'cedar', [cx, y + (h * skirt) / 2, z])
    for (const t of [0.33, 0.67]) L.fine(box(0.003, high - low, 0.018), 'cedar', [cx - pw / 2 + pw * t, y + (low + high) / 2, z])
    for (const t of [0.25, 0.5, 0.75]) L.fine(box(pw - 0.012, 0.003, 0.018), 'cedar', [cx, y + low + (high - low) * t, z])
  }
  for (let i = 0; i <= panels; i += 1) L.fine(box(0.009, h, 0.02), 'cedar', [x - w / 2 + pw * i, y + h / 2, z])
  for (const dy of [0, h]) L.fine(box(w + 0.01, 0.01, 0.022), 'cedar', [x, y + dy, z])
}
// 木欄杆（沿 x）：上下橫桿、直櫺；底部在 y
function cedarRail(L, [x, y, z], w, h = 0.05) {
  for (const dy of [0.006, h]) L.fine(box(w, 0.007, 0.01), 'cedar', [x, y + dy, z])
  const count = Math.max(2, Math.round(w / 0.03))
  for (let i = 0; i <= count; i += 1) L.fine(box(0.0055, h, 0.006), 'cedar', [x - w / 2 + (w / count) * i, y + h / 2, z])
}
// 山牆小窗：木窗與窗上的小披簷（面向 +z）
function eaveWindow(L, [x, y, z], w = 0.055, h = 0.06) {
  cedarLattice(L, [x, y, z], w, h, 1)
  pentRoof(L, [x, y + h + 0.012, z], w + 0.04, 0.036, 0.022)
}
// 一個立面（面向 +z）：type 為 'shop'（披簷店面）、'door'（板門與窗）或 'plain'（只有上層窗）
function townFront(L, { w, d, H, F }, { type = 'shop', balcony = false, awning = type === 'shop', lanterns = true }) {
  const z = d / 2
  const inner = w - 0.07
  const panels = Math.max(3, Math.round(inner / 0.085))
  if (H > F + 0.12) {
    // 上層：通長木格窗，可帶挑出的木欄杆陽台
    const base = F + (awning ? 0.055 : 0.02)
    cedarLattice(L, [0, base, z + 0.004], inner, H - base - 0.035, panels, 0.28)
    L.fine(box(inner + 0.02, 0.018, 0.026), 'cedar', [0, H - 0.024, z + 0.008])
    if (balcony) {
      L.fine(box(inner + 0.02, 0.014, 0.06), 'cedar', [0, base - 0.004, z + 0.03])
      cedarRail(L, [0, base + 0.004, z + 0.055], inner + 0.01, 0.055)
      for (const s of [-1, 1]) L.fine(box(0.008, 0.055, 0.05), 'cedar', [s * (inner / 2 + 0.002), base + 0.03, z + 0.032])
    }
  }
  if (type === 'shop') {
    // 店面：敞開的門口（深色內裡、櫃台與貨架），兩側木格門
    const h = F - 0.05
    L.fine(box(inner, h, 0.008), 'cedarDeep', [0, 0.012 + h / 2, z + 0.002])
    const open = Math.min(0.16, inner * 0.36)
    L.fine(box(open, h - 0.02, 0.01), 'shrine', [0, 0.01 + h / 2, z + 0.003])
    for (const s of [-1, 1]) cedarLattice(L, [s * (open / 2 + (inner - open) / 4), 0.012, z + 0.005], (inner - open) / 2 - 0.006, h, 2, 0.35)
    for (const [i, t] of [[-1, 'gold'], [0, 'lamp'], [1, 'blossom']]) L.fine(ball(0.011, 7, 5), t, [i * open * 0.26, h * 0.52, z + 0.008])
    L.fine(box(open * 0.86, 0.008, 0.014), 'cedar', [0, h * 0.44, z + 0.008])
  } else if (type === 'door') {
    cedarLattice(L, [0, 0.012, z + 0.004], 0.1, F - 0.075, 2, 0.4)
    for (const s of [-1, 1]) if (w > 0.4) eaveWindow(L, [s * w * 0.3, F * 0.42, z + 0.004], 0.07, 0.07)
    if (!awning) pentRoof(L, [0, F - 0.045, z], 0.17, 0.06, 0.03)
  }
  if (awning) pentRoof(L, [0, F - 0.022, z], w + 0.03, 0.12, 0.062, type === 'shop' ? 4 : 0)
  if (lanterns) for (const s of [-1, 1]) {
    silkLantern(L, [s * (inner / 2 - 0.02), F - 0.026, z + (awning ? 0.1 : 0.05)])
    if (H > F + 0.12) silkLantern(L, [s * (w / 2 - 0.012), H - 0.035, z + 0.035], 0.95)
  }
  if (balcony) for (const s of [-1, 1]) silkLantern(L, [s * w * 0.17, H - 0.035, z + 0.035], 0.95)
}
// 水鄉民居：白粉牆、石牆腳、兩面立面、山牆小窗與黛瓦硬山頂；以屋心為原點、正面朝 +z
// H 牆高、F 一樓高度（平房時 F = H）、rh 屋頂高度；front／back 為立面設定（null 為素牆）；gables 為開小窗的山牆（±1）
function townHouse(L, { w, d, H, F = H, rh = d * 0.36, front = {}, back = null, gables = [-1, 1], crown = false }) {
  L.fine(box(w, H, d), 'templeWall', [0, H / 2, 0])
  L.fine(box(w + 0.012, 0.03, d + 0.012), 'rockLight', [0, 0.015, 0])
  if (front) townFront(L, { w, d, H, F }, front)
  if (back) townFront(placed(L, [0, 0, 0], Math.PI), { w, d, H, F }, back)
  for (const s of gables) {
    const G = placed(L, [0, 0, 0], (s * Math.PI) / 2)
    if (H > F + 0.12) for (const t of [-0.24, 0.24]) eaveWindow(G, [t * d, F + (H - F) * 0.32, w / 2 + 0.004])
    eaveWindow(G, [0.2 * d, F * 0.4, w / 2 + 0.004], 0.05, 0.055)
  }
  const top = inkRoof(L, [0, H, 0], w, d, rh, { side: crown ? -0.01 : 0.03 })
  if (crown) for (const s of [-1, 1]) crownGable(L, [s * (w / 2 + 0.002), H, 0], d, top - H)
  return top
}
// 觀音兜山牆：兩端小翹角、往中間以 S 形曲線隆起成圓頂，沿著曲線壓一道黛瓦
function crownGable(L, [x, y, z], d, rise) {
  const half = d / 2 + 0.05
  const curve = smoothLine([[-half, 0.012, 0], [-half * 0.86, 0.004, 0], [-half * 0.68, rise * 0.3, 0], [-half * 0.5, rise * 0.78, 0], [-half * 0.27, rise * 1.16, 0], [0, rise * 1.26, 0], [half * 0.27, rise * 1.16, 0], [half * 0.5, rise * 0.78, 0], [half * 0.68, rise * 0.3, 0], [half * 0.86, 0.004, 0], [half, 0.012, 0]], 44)
  const normals = curve.map((p, i) => {
    const t = curve[Math.min(i + 1, curve.length - 1)].clone().sub(curve[Math.max(i - 1, 0)]).normalize()
    return v3(-t.y, t.x, 0)
  })
  const wall = new Shape().moveTo(-half, -0.06)
  curve.forEach((p) => wall.lineTo(p.x, p.y))
  wall.lineTo(half, -0.06)
  L.fine(new ExtrudeGeometry(wall, { depth: 0.032, bevelEnabled: false }).translate(0, 0, -0.016).rotateY(Math.PI / 2), 'templeWall', [x, y, z])
  for (const [from, to, depth, token] of [[0, 0.014, 0.05, RIDGE], [0.014, 0.027, 0.034, ROOF]]) {
    const band = new Shape()
    curve.forEach((p, i) => (i ? band.lineTo(p.x + normals[i].x * from, p.y + normals[i].y * from) : band.moveTo(p.x + normals[i].x * from, p.y + normals[i].y * from)))
    for (let i = curve.length - 1; i >= 0; i -= 1) band.lineTo(curve[i].x + normals[i].x * to, curve[i].y + normals[i].y * to)
    L.fine(new ExtrudeGeometry(band, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2).rotateY(Math.PI / 2), token, [x, y, z])
  }
}
// 黛瓦圍牆（沿 x，中心在原點）：arch 為拱門中心位置（省略時沒有門），windows 為圓形漏窗位置
function inkWall(L, length, { h = 0.21, arch = null, windows = [] } = {}) {
  const [r, spring] = [0.062, 0.085]
  const shape = new Shape().moveTo(-length / 2, 0)
  if (arch !== null) {
    shape.lineTo(arch - r, 0).lineTo(arch - r, spring)
    shape.absarc(arch, spring, r, Math.PI, 0, true).lineTo(arch + r, 0)
  }
  shape.lineTo(length / 2, 0).lineTo(length / 2, h).lineTo(-length / 2, h)
  L.fine(new ExtrudeGeometry(shape, { depth: 0.045, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, -0.0225), 'templeWall')
  if (arch !== null) {
    const trim = new Shape().moveTo(arch - r - 0.014, 0).lineTo(arch - r - 0.014, spring)
    trim.absarc(arch, spring, r + 0.014, Math.PI, 0, true).lineTo(arch + r + 0.014, 0).lineTo(arch + r, 0).lineTo(arch + r, spring)
    trim.absarc(arch, spring, r, 0, Math.PI, false).lineTo(arch - r, 0)
    L.fine(new ExtrudeGeometry(trim, { depth: 0.055, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, -0.0275), 'rockLight')
  }
  for (const x of windows) for (const side of [-1, 1]) {
    const W = placed(L, [x, h * 0.56, side * 0.0235], side > 0 ? 0 : Math.PI)
    W.fine(cyl(0.03, 0.03, 0.005, 18).rotateX(Math.PI / 2), 'inkTile')
    W.fine(new TorusGeometry(0.031, 0.005, 6, 18), 'rockLight', [0, 0, 0.002])
    for (let i = 0; i < 4; i += 1) W.fine(box(0.058, 0.004, 0.004), 'white', [0, 0, 0.004], [0, 0, (i * Math.PI) / 4])
  }
  tiledGable(L, [0, h, 0], length + 0.03, 0.12, 0.045, 0.036)
}
// 臨河水榭：木地板與石樁架在水面上，披簷、朱欄與茶桌；以牆面為 z = 0、往 +z（河面）伸出 depth；drop 為地面到水面的高度
function waterDeck(L, w, depth, F, drop) {
  L.fine(box(w, 0.022, depth), 'cedar', [0, 0.004, depth / 2])
  for (let i = 1; i < Math.round(depth / 0.035); i += 1) L.fine(box(w, 0.002, 0.003), 'cedarDeep', [0, 0.016, i * 0.035])
  const posts = 4
  for (let i = 0; i < posts; i += 1) {
    const x = -w / 2 + 0.025 + ((w - 0.05) / (posts - 1)) * i
    L.fine(box(0.026, drop + 0.02, 0.026), 'rockLight', [x, -drop / 2 - 0.002, depth - 0.03])
    L.fine(cyl(0.008, 0.009, F, 7), 'cedar', [x, F / 2, depth - 0.018])
  }
  cedarRail(L, [0, 0.016, depth - 0.012], w, 0.055)
  for (const s of [-1, 1]) cedarRail(placed(L, [s * (w / 2 - 0.006), 0.016, depth / 2], Math.PI / 2), [0, 0, 0], depth - 0.02, 0.055)
  pentRoof(L, [0, F, 0], w + 0.05, depth + 0.045, 0.075)
  for (const s of [-1, 1]) silkLantern(L, [s * (w / 2 - 0.05), F - 0.008, depth + 0.012])
  for (const x of [-w * 0.24, w * 0.2]) {
    L.fine(cyl(0.026, 0.026, 0.006, 12), 'cedar', [x, 0.055, depth * 0.5])
    L.fine(cyl(0.005, 0.012, 0.04, 6), 'cedarDeep', [x, 0.034, depth * 0.5])
    L.fine(ball(0.008, 6, 5), 'white', [x, 0.064, depth * 0.5])
    for (const s of [-1, 1]) L.fine(cyl(0.012, 0.011, 0.024, 8), 'cedar', [x + s * 0.042, 0.027, depth * 0.5])
  }
}
// 臨水方亭：石台基與台階、四根木柱、美人靠、黛瓦攢尖頂、四角紅燈籠
function riverPavilion(L) {
  const P = 0.05
  L.fine(rbox(0.46, P, 0.46, 0.008), 'rockLight', [0, P / 2, 0])
  L.fine(box(0.466, 0.012, 0.466), 'taihu', [0, P - 0.008, 0])
  stoneSteps(retoken(placed(L, [0, 0, 0], Math.PI / 2), { white: 'rockLight', stone: 'flagstone' }), [0, 0.23], 0.16, P, 2, 0.034)
  const [c, H] = [0.17, 0.3]
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    L.fine(cyl(0.013, 0.014, H, 9), 'cedar', [sx * c, P + H / 2, sz * c])
    L.fine(cyl(0.02, 0.023, 0.016, 9), 'flagstone', [sx * c, P + 0.008, sz * c])
  }
  for (let i = 0; i < 4; i += 1) {
    const F = placed(L, [0, P, 0], (i * Math.PI) / 2)
    for (const y of [H - 0.014, H - 0.05]) F.fine(box(c * 2, y > H - 0.03 ? 0.022 : 0.006, 0.014), 'cedar', [0, y, c])
    for (let t = 1; t < 10; t += 1) F.fine(box(0.004, 0.03, 0.006), 'cedar', [-c + (c * 2 * t) / 10, H - 0.036, c])
    if (i === 1) continue // 台階這一面留出入口
    F.fine(box(c * 2 - 0.02, 0.01, 0.05), 'cedar', [0, 0.042, c - 0.018])
    for (let t = 0; t <= 12; t += 1) F.fine(box(0.005, 0.062, 0.006), 'cedar', [-c + 0.014 + ((c * 2 - 0.028) * t) / 12, 0.075, c + 0.012], [0.3, 0, 0])
    F.fine(box(c * 2 - 0.01, 0.009, 0.012), 'cedar', [0, 0.106, c + 0.022])
  }
  const y = P + H + 0.006
  polyRoof(L, [0, y, 0], 4, 0.27, 0.24, { lift: 0.075, out: 0.03, pitch: 0.036 })
  L.fine(cyl(0.013, 0.024, 0.04, 10), RIDGE, [0, y + 0.25, 0])
  L.fine(ball(0.026, 12, 8), RIDGE, [0, y + 0.285, 0], [0, 0, 0], [1, 1.1, 1])
  L.fine(ball(0.011, 8, 6), RIDGE, [0, y + 0.32, 0])
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) silkLantern(L, [sx * 0.235, y + 0.012, sz * 0.235], 1.1)
}
// 搖櫓船：上翹的木船身、竹篾編的拱篷、船艙坐板，船尾站著戴斗笠的船家搖櫓；drive = [往後最多, 往前最多] 沿河道慢慢划
const sampan = tagged('vehicle', function sampan(L, [x, y, z], angle, drive, ms = 26000) {
  const B = L.rig([x, y, z], { type: 'drive', dir: [Math.cos(angle), -Math.sin(angle)], min: drive[0], max: drive[1], ms })
  const V = placed(B, [0, 0, 0], angle)
  const side = new Shape().moveTo(-0.2, 0.062)
  side.quadraticCurveTo(-0.15, 0.006, -0.04, 0.003).lineTo(0.05, 0.003)
  side.quadraticCurveTo(0.15, 0.006, 0.205, 0.066).quadraticCurveTo(0.12, 0.04, 0.04, 0.037).lineTo(-0.05, 0.037)
  side.quadraticCurveTo(-0.13, 0.04, -0.2, 0.062)
  V.fine(new ExtrudeGeometry(side, { depth: 0.066, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.005, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, -0.033), 'cedar')
  V.fine(box(0.27, 0.004, 0.058), 'straw', [0, 0.042, 0])
  for (const s of [-1, 1]) V.fine(box(0.27, 0.01, 0.007), 'cedarDeep', [0, 0.046, s * 0.036])
  for (const lx of [-0.09, 0.0, 0.09]) for (const s of [-1, 1]) V.fine(cyl(0.003, 0.003, 0.045, 5), 'cedarDeep', [lx + 0.02, 0.065, s * 0.031])
  V.fine(vault(0.041, 0.21), 'straw', [0.02, 0.084, 0], [0, 0, 0], [1, 0.62, 1])
  for (let i = 0; i <= 7; i += 1) V.fine(new TorusGeometry(0.042, 0.0026, 4, 10, Math.PI).rotateY(Math.PI / 2), 'cedar', [-0.083 + i * 0.0295, 0.084, 0], [0, 0, 0], [1, 0.62, 1])
  V.fine(cyl(0.007, 0.013, 0.05, 9), 'slate', [-0.135, 0.069, 0])
  V.fine(ball(0.0095, 8, 6), 'cream', [-0.135, 0.102, 0])
  V.fine(cone(0.02, 0.013, 10), 'straw', [-0.135, 0.113, 0])
  V.strut([-0.125, 0.088, 0.012], [-0.235, 0.004, 0.03], 0.003, 'cedarDeep', false, 5)
})
// 盆栽：陶盆與圓潤的綠植（flower 為開花色票）
const pottedPlant = tagged('prop', function pottedPlant(L, [x, z], size = 1, flower = null, pot = 'clay') {
  const s = size
  L.fine(new LatheGeometry([[0.001, 0], [0.018, 0], [0.027, 0.03], [0.03, 0.034], [0.028, 0.038], [0.001, 0.036]].map(([r, y]) => new Vector2(r * s, y * s)), 12), pot, [x, 0, z])
  foliage(L, [x, 0.052 * s, z], [0.022 * s, 0.022 * s, 0.022 * s], 9, 0.016 * s, flower ? ['moss', flower] : ['moss', 'sage'], x * 9 + z)
})
// 店招幡旗：木桿、橫桿與直幅布旗（面向 +z 與 −z）
const shopBanner = tagged('prop', function shopBanner(L, [x, z], h = 0.36) {
  L.fine(box(0.04, 0.02, 0.04), 'rockLight', [x, 0.01, z])
  L.fine(cyl(0.005, 0.006, h, 6), 'cedar', [x, h / 2, z])
  L.fine(box(0.075, 0.006, 0.006), 'cedar', [x + 0.028, h - 0.02, z])
  L.fine(box(0.046, 0.12, 0.004), 'lanternRed', [x + 0.036, h - 0.085, z])
  L.fine(box(0.034, 0.104, 0.006), 'straw', [x + 0.036, h - 0.085, z])
  for (let i = 0; i < 3; i += 1) L.fine(box(0.016, 0.016, 0.008), 'cedarDeep', [x + 0.036, h - 0.053 - i * 0.031, z])
})
// 開花老樹：比 cherryTree 高大，四根分枝與一整團蓬鬆的花；tokens 為花色
const blossomTree = tagged('prop', function blossomTree(L, [x, z], size = 1, tokens = ['blossom', 'petal', 'petal'], stand = 0) {
  const T = placed(L, [x, stand, z])
  const s = size
  T.fine(taperTube(smoothLine([[0, 0, 0], [0.012 * s, 0.06 * s, 0], [-0.006 * s, 0.13 * s, 0]], 6), (t) => (0.02 - 0.007 * t) * s, { sides: 7 }), 'bark')
  for (let i = 0; i < 5; i += 1) {
    const a = i * 1.257 + x * 3
    const [c, d] = [Math.cos(a), Math.sin(a)]
    T.fine(taperTube(smoothLine([[-0.006 * s, 0.11 * s, 0], [c * 0.035 * s, 0.19 * s, d * 0.035 * s], [c * 0.095 * s, 0.26 * s, d * 0.095 * s]], 6), (t) => (0.011 - 0.007 * t) * s, { sides: 5 }), 'bark')
    foliage(T, [c * 0.092 * s, 0.265 * s, d * 0.092 * s], [0.06 * s, 0.04 * s, 0.06 * s], 13, 0.021 * s, tokens, i + 1)
  }
  foliage(T, [0, 0.33 * s, 0], [0.085 * s, 0.045 * s, 0.085 * s], 20, 0.022 * s, tokens, 7)
})

function shantang(b) {
  withTiles('inkTile', 'inkRidge', () => shantangScene(b))
}
function shantangScene(b) {
  // 兩岸街巷、河道與臨水亭需要空間：底座 3.0 × 比例 1.5（和西園寺、中式旅館相同）
  const ground = plinth(b, '七里山塘', 3.0, 1.5, { ornate: 0.2 })
  b.outline = 'soft'
  const L = { ...ground, add: ground.fine, strut: (from, to, radius, token, _outline, segments) => ground.strut(from, to, radius, token, false, segments) }
  const S = retoken(L, { stone: 'flagstone', white: 'rockLight', creamDeep: 'taihu' })
  const E = 1.46 // 底座頂面邊緣
  const R = 0.2 // 外側圓角
  const B = 0.1 // 兩岸地面高度（水面在 WATER）
  const WATER = 0.02
  const [N, F] = [-0.28, 0.42] // 河道的後岸線與前岸線
  // 河水與兩岸：岸邊為石砌駁岸，外側兩角為圓角
  L.fine(box(E * 2 - 0.02, WATER, F - N + 0.1), 'canal', [0, WATER / 2, (N + F) / 2])
  const bank = (front) => {
    const [z0, dir] = front ? [F, 1] : [N, -1]
    const shape = new Shape().moveTo(-E, -z0).lineTo(-E, -dir * (E - R))
    for (let i = 1; i <= 16; i += 1) shape.lineTo(-E + R * (1 - Math.cos((i * Math.PI) / 32)), -dir * (E - R + R * Math.sin((i * Math.PI) / 32)))
    for (let i = 0; i <= 16; i += 1) shape.lineTo(E - R * (1 - Math.sin((i * Math.PI) / 32)), -dir * (E - R + R * Math.cos((i * Math.PI) / 32)))
    shape.lineTo(E, -z0)
    L.fine(slabOf(shape, B - 0.012), 'rockLight')
    L.fine(slabOf(shape, 0.012), 'flagstone', [0, B - 0.012, 0])
    // 駁岸石縫：兩道橫縫、錯開的直縫
    for (const y of [0.045, 0.072]) L.fine(box(E * 2, 0.003, 0.004), 'joint', [0, y, z0 - dir * 0.001])
    for (let j = 0; j < 3; j += 1) for (let i = 0; i < 20; i += 1) L.fine(box(0.003, 0.025, 0.004), 'joint', [-E + 0.05 + i * 0.146 + (j % 2) * 0.073, 0.032 + j * 0.026, z0 - dir * 0.001])
    // 岸邊壓頂石與地面石板縫
    L.fine(box(E * 2, 0.014, 0.05), 'rockLight', [0, B, z0 + dir * 0.022])
    const rows = front ? 10 : 11
    for (let j = 0; j < rows; j += 1) {
      const z = z0 + dir * (0.07 + j * 0.1)
      const trim = Math.abs(z) > E - R ? 0.14 : 0.03
      L.fine(box((E - trim) * 2, 0.002, 0.004), 'joint', [0, B, z])
      if (j < rows - 1) for (let i = 0; i < 18; i += 1) L.fine(box(0.004, 0.002, 0.1), 'joint', [-E + 0.16 + i * 0.155 + (j % 2) * 0.077, B, z + dir * 0.05])
    }
  }
  bank(true)
  bank(false)
  // 岸邊的水面陰影（半透明，不投影）
  for (const [w, step] of [[0.03, 0.001], [0.075, 0.0005]]) {
    L.fine(box(E * 2 - 0.02, 0.001, w), 'shade', [0, WATER + step, N + w / 2])
    L.fine(box(E * 2 - 0.02, 0.001, w), 'shade', [0, WATER + step, F - w / 2])
  }

  const G = placed(L, [0, B, 0]) // 兩岸地面上的座標
  // 後岸：兩棟兩層店屋、天井圍牆、平房、觀音兜大宅
  const shop = { type: 'shop' }
  townHouse(placed(G, [-1.1, 0, -0.97]), { w: 0.4, d: 0.46, H: 0.44, F: 0.24, front: shop, back: shop })
  townHouse(placed(G, [-0.61, 0, -1.0]), { w: 0.54, d: 0.52, H: 0.56, F: 0.29, front: { type: 'shop', awning: false, balcony: true }, back: shop })
  inkWall(placed(G, [-0.135, 0, -0.84]), 0.41, { arch: 0.03, windows: [-0.12, 0.15] })
  inkWall(placed(G, [-0.135, 0, -1.2]), 0.41, { arch: -0.05, windows: [0.1] })
  townHouse(placed(G, [0.27, 0, -1.02]), { w: 0.4, d: 0.44, H: 0.32, front: { type: 'door', lanterns: false }, back: { type: 'door', lanterns: false }, gables: [] })
  townHouse(placed(G, [0.79, 0, -1.0]), { w: 0.6, d: 0.54, H: 0.52, F: 0.27, rh: 0.21, front: shop, back: { type: 'door', awning: false }, crown: true })
  // 後岸臨河：架在水上的水榭與旁邊的矮屋
  const [hx, hz] = [0.2, -0.46]
  townHouse(placed(G, [hx, 0, hz]), { w: 0.44, d: 0.24, H: 0.26, rh: 0.13, front: null, gables: [1] })
  cedarLattice(G, [hx, 0.014, hz + 0.124], 0.38, 0.19, 5, 0.3)
  waterDeck(placed(G, [hx, 0, hz + 0.12]), 0.44, 0.2, 0.22, B - 0.01)
  townHouse(placed(G, [-0.13, 0, -0.45]), { w: 0.2, d: 0.22, H: 0.2, rh: 0.1, front: null, gables: [] })
  eaveWindow(G, [-0.13, 0.07, -0.336], 0.07, 0.07)

  // 前岸：臨水方亭、兩層茶樓、月洞圍牆、兩層民居
  riverPavilion(placed(G, [-1.06, 0, 0.88]))
  townHouse(placed(G, [0.02, 0, 0.86]), { w: 0.58, d: 0.46, H: 0.52, F: 0.27, front: shop, back: { type: 'plain', lanterns: false }, gables: [-1] })
  cedarLattice(placed(G, [0.02, 0, 0.86], Math.PI), [0, 0.014, 0.234], 0.46, 0.2, 6, 0.3)
  waterDeck(placed(G, [0.02, 0, 0.63], Math.PI), 0.54, 0.31, 0.215, B - 0.01)
  townHouse(placed(G, [-0.42, 0, 0.88]), { w: 0.27, d: 0.36, H: 0.25, rh: 0.15, front: { type: 'plain' , lanterns: false }, gables: [] })
  eaveWindow(G, [-0.42, 0.09, 1.064], 0.075, 0.08)
  eaveWindow(placed(G, [-0.42, 0, 0.7], Math.PI), [0, 0.09, 0.004], 0.075, 0.08)
  inkWall(placed(G, [0.53, 0, 0.98]), 0.42, { arch: 0, windows: [-0.14, 0.14] })
  townHouse(placed(G, [1.0, 0, 0.98], -Math.PI / 2), { w: 0.46, d: 0.48, H: 0.5, F: 0.26, front: { type: 'shop', awning: false, balcony: true }, back: { type: 'door' }, gables: [-1, 1] })

  // 石拱橋：沿 z 跨過整條河，兩端落在岸上，船從橋洞下穿過
  archBridge(S, [1.02, (N + F) / 2], 1.04, 0.24, Math.PI / 2, B, 0.17, 0.35, 8)
  // 岸邊石欄杆（水榭、碼頭、台階與橋頭留空）
  const rail = (x1, x2, z) => stoneRail(S, [x1, z], [x2, z], B + 0.006, 0.052)
  for (const [x1, x2] of [[-1.44, -0.86], [-0.56, -0.26], [0.46, 0.88], [1.16, 1.44]]) rail(x1, x2, N - 0.022)
  for (const [x1, x2] of [[-1.44, -1.3], [-0.66, -0.28], [0.34, 0.88], [1.16, 1.44]]) rail(x1, x2, F + 0.022)
  // 後岸入水石階與小木筏碼頭
  for (let i = 0; i < 4; i += 1) L.fine(box(0.22, 0.02 * (4 - i) + 0.014, 0.034), i % 2 ? 'flagstone' : 'rockLight', [-0.71, (0.02 * (4 - i) + 0.014) / 2, N + 0.017 + i * 0.034])
  // 前岸木棧碼頭（接方亭）：木樁、木板與欄柱
  L.fine(box(0.6, 0.014, 0.15), 'cedar', [-0.98, B - 0.004, F - 0.07])
  for (let i = 1; i < 15; i += 1) L.fine(box(0.003, 0.002, 0.15), 'cedarDeep', [-1.28 + i * 0.04, B + 0.004, F - 0.07])
  for (let i = 0; i < 5; i += 1) L.fine(cyl(0.011, 0.012, B + 0.045, 7), 'cedarDeep', [-1.27 + i * 0.145, (B + 0.045) / 2, F - 0.14])
  L.fine(box(0.17, 0.012, 0.09), 'cedar', [-0.58, WATER + 0.014, F - 0.075])
  for (const x of [-0.65, -0.51]) L.fine(cyl(0.008, 0.008, 0.045, 6), 'cedarDeep', [x, 0.03, F - 0.11])

  // 搖櫓船：兩艘各走一條水道、方向相反；荷葉與水草貼著岸邊
  sampan(L, [-0.42, WATER - 0.006, -0.01], Math.PI, [-1.62, 0.8], 30000)
  sampan(L, [0.5, WATER - 0.006, 0.12], 0, [-1.72, 0.68], 27000)
  lotusPads(L, WATER, [[-1.2, -0.22], [-1.13, -0.23, 0.02], [-1.26, -0.19, 0.018], [-0.34, -0.23, 0.02], [-0.29, -0.2, 0.024], [0.55, -0.22], [0.62, -0.2, 0.02], [0.49, 0.36, 0.024], [0.56, 0.37, 0.02], [1.3, 0.34], [1.36, 0.3, 0.02], [1.3, -0.2, 0.022]], [[-1.17, -0.2, 0.9], [0.59, -0.225, 0.9], [1.33, 0.36, 0.9]])

  // 花木：方形石砌樹池裡的垂柳與花樹
  const bed = (x, z, w, d) => {
    G.fine(rbox(w, 0.03, d, 0.006), 'rockLight', [x, 0.015, z])
    G.fine(rbox(w - 0.03, 0.01, d - 0.03, 0.004), 'lawn', [x, 0.03, z])
  }
  const plant = placed(G, [0, 0.03, 0])
  bed(-0.5, -0.46, 0.16, 0.16)
  weepingWillow(plant, [-0.5, -0.46], 1.05)
  bed(1.33, -0.52, 0.16, 0.16)
  weepingWillow(plant, [1.33, -0.52], 1.1)
  bed(1.3, 0.56, 0.15, 0.13)
  weepingWillow(plant, [1.3, 0.57], 0.8)
  bed(1.36, 1.24, 0.14, 0.24)
  blossomTree(plant, [1.36, 1.29], 0.85)
  azalea(plant, [1.36, 1.17], 0.6, 'blossom')
  bed(-1.38, -1.26, 0.13, 0.24)
  blossomTree(plant, [-1.4, -1.33], 0.72, ['cloud', 'white', 'petal'])
  azalea(plant, [-1.38, -1.2], 0.45)
  blossomTree(G, [-0.17, -1.02], 1.0)
  blossomTree(G, [0.53, 0.74], 0.9)
  // 街邊小物：盆栽、盆景、幡旗、石燈籠、長椅與貨箱
  for (const [x, z, s, f, pot] of [
    [-1.37, -0.68, 1, null, 'clay'], [-0.85, -0.68, 0.9, 'blossom', 'clay'], [-0.32, -0.66, 1.1, null, 'slate'], [0.06, -0.72, 0.9, 'petal', 'clay'], [0.45, -0.72, 1.1, null, 'slate'], [1.15, -0.72, 1, 'blossom', 'clay'],
    [-0.885, -1.41, 0.9, null, 'slate'], [-0.32, -1.32, 1.1, null, 'clay'], [0.06, -1.32, 0.9, 'blossom', 'clay'], [0.5, -1.34, 1.1, null, 'slate'], [1.14, -1.33, 1, null, 'clay'], [1.21, -1.28, 0.8, 'petal', 'slate'],
    [-0.58, 1.14, 1, 'blossom', 'clay'], [-0.32, 1.23, 1.15, null, 'slate'], [0.33, 1.17, 1.1, null, 'clay'], [0.7, 1.08, 0.95, 'petal', 'slate'], [0.9, 1.28, 0.9, 'blossom', 'clay'],
  ]) pottedPlant(G, [x, z], s, f, pot)
  bonsai(G, [0.72, -0.4], 'moss', 0.04)
  bonsai(G, [-1.36, -0.42], 'sage', 0.04)
  bonsai(G, [-0.54, 0.58], 'moss', 0.03)
  shopBanner(G, [-1.12, -0.44])
  shopBanner(G, [0.86, -0.56], 0.4)
  for (const [x, z] of [[-1.34, 1.24], [-1.08, 1.32]]) hexLantern(G, [x, z], 1.05)
  hexLantern(G, [-0.7, 0.55], 0.85)
  hexLantern(G, [0.74, 1.3], 0.8)
  const bench = (x, z) => {
    G.fine(box(0.13, 0.008, 0.04), 'cedar', [x, 0.036, z])
    for (const s of [-1, 1]) G.fine(box(0.01, 0.034, 0.034), 'cedarDeep', [x + s * 0.05, 0.017, z])
  }
  bench(0.62, -1.32)
  bench(-0.5, 1.2)
  for (const [x, z] of [[-1.1, -1.39], [0.28, 1.28]]) for (const [dx, y] of [[0, 0.02], [0.045, 0.02], [0.02, 0.055]]) {
    G.fine(rbox(0.04, 0.034, 0.04, 0.004), 'straw', [x + dx, y, z])
    G.fine(box(0.042, 0.004, 0.042), 'cedar', [x + dx, y, z])
  }
  // 石縫與岸邊的青草、苔蘚
  for (const [x, z, s] of [[-1.42, -0.36, 1], [-0.93, -0.36, 0.8], [-0.36, -0.36, 1], [0.5, -0.35, 1], [0.83, -0.36, 0.8], [1.24, -0.37, 0.9], [-0.7, 0.5, 0.8], [0.4, 0.51, 1], [0.8, 0.5, 0.9], [1.42, 0.5, 0.9], [-1.38, 0.6, 0.9], [-0.82, 1.3, 0.8], [-0.62, 1.39, 0.7], [0.12, 1.4, 0.8], [0.58, 1.39, 0.8], [1.1, 1.41, 0.8], [-1.42, 1.0, 0.8], [1.42, -1.1, 0.8], [0.9, -1.42, 0.7], [-0.6, -1.42, 0.7]]) {
    foliage(G, [x, 0.006, z], [0.022 * s, 0.006, 0.016 * s], 5, 0.011 * s, ['moss', 'sage'], x * 7 + z)
  }
  // 街上的人（長衫與旗袍），碼頭邊有一位看河的人
  people(G, [
    [-0.72, -0.6, 0, 'slate'], [-0.95, -0.5, 0, 'jade'], [0.62, -0.58, 0, 'ochre'], [0.7, -0.52, 0, 'slate'],
    [-0.12, -1.35, 0, 'pinkDeep'], [0.24, -1.4, 0, 'slate'], [-1.28, -1.4, 0, 'ochre'], [1.33, -1.0, 0, 'jade'],
    [-0.76, 1.2, 0, 'jade'], [-0.1, 1.33, 0, 'pinkDeep'], [0.46, 1.24, 0, 'slate'], [0.66, 0.56, 0, 'ochre'],
  ])
}

// ---------- 中式旅館：青瓦樓閣、二樓飛廊、曲池石橋與粉牆大門 ----------
// 參考使用者提供的等角插畫（鏡頭在左前方）：右後方為三層主樓，左後方為兩層樓閣，以二樓飛廊相連；右側（+x）兩棟客房樓沿牆排開；
// 中間是一池曲水，石拱橋沿 x 跨過水面最窄處；名牌面（+z）為三段式瓦頂的拱門大門，左側（−x）另有小門，左前角圍牆切斜角
const INN_WOOD = { pillar: 'cinnabar', cedar: 'cinnabar', cedarDeep: 'cinnabarDeep', roseTileDeep: 'cinnabarDeep' }
const RED_GABLE = { templeWall: 'cinnabar' } // 歇山頂的山花為朱紅木板
// 一層樓閣：四面木格窗、角柱、樑枋；y 為樓板高度，railOut 為外圈欄杆離牆的距離（0 = 沒有欄杆），open 為正面大門寬度
function innStorey(L, y, w, d, h, { railOut = 0, open = 0, skirt = 0.3 } = {}) {
  L.fine(box(w, h, d), 'templeWall', [0, y + h / 2, 0])
  if (railOut) L.fine(box(w + railOut * 2 + 0.02, 0.018, d + railOut * 2 + 0.02), 'cinnabar', [0, y + 0.002, 0])
  for (const [rot, span, depth] of [[0, w, d], [Math.PI / 2, d, w], [Math.PI, w, d], [-Math.PI / 2, d, w]]) {
    const F = placed(L, [0, y, 0], rot)
    const z = depth / 2
    const tall = h - 0.05
    if (open && !rot) {
      // 正面大門敞開：深色門洞、透著暖光的廳堂與兩扇門
      F.fine(box(open, tall, 0.01), 'shrine', [0, 0.012 + tall / 2, z + 0.002])
      F.fine(box(open * 0.6, tall * 0.62, 0.012), 'window', [0, 0.012 + tall * 0.42, z + 0.003])
      F.fine(box(open + 0.03, 0.012, 0.022), 'cinnabar', [0, tall + 0.012, z + 0.006])
      const side = (span - 0.03 - open) / 2
      for (const s of [-1, 1]) {
        cedarLattice(F, [s * (open / 2 + side / 2), 0.012, z + 0.006], side, tall, Math.max(2, Math.round(side / 0.07)), skirt)
        F.fine(box(0.008, tall, 0.05), 'cinnabarDeep', [s * (open / 2 - 0.004), 0.012 + tall / 2, z + 0.028])
      }
    } else cedarLattice(F, [0, 0.012, z + 0.006], span - 0.03, tall, Math.max(4, Math.round(span / 0.075)), skirt)
    F.fine(box(span + 0.03, 0.026, 0.02), 'cinnabar', [0, h - 0.015, z + 0.012])
    F.fine(box(span + 0.032, 0.006, 0.023), 'gold', [0, h - 0.031, z + 0.012])
    if (railOut) cedarRail(F, [0, 0.012, z + railOut], span + railOut * 2, 0.05)
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) L.fine(cyl(0.013, 0.014, h, 8), 'cinnabar', [sx * (w / 2 + 0.004), y + h / 2, sz * (d / 2 + 0.004)])
}
// 簷角的四盞紅燈籠；w × d 為簷口尺寸
function eaveLanterns(L, y, w, d, size = 1.35) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) silkLantern(L, [sx * (w / 2 - 0.035), y + 0.02, sz * (d / 2 - 0.035)], size)
}
// 三層主樓：粉牆底層（透光八角窗、金色樑枋彩畫）、兩層木構樓閣、腰簷與歇山頂
function innTower(L) {
  const [P, H1, W] = [0.05, 0.23, 0.56]
  L.fine(rbox(0.7, P, 0.7, 0.008), 'rockLight', [0, P / 2, 0])
  L.fine(box(0.706, 0.012, 0.706), 'taihu', [0, P - 0.008, 0])
  L.fine(box(W, H1, W), 'templeWall', [0, P + H1 / 2, 0])
  L.fine(box(W + 0.014, 0.035, W + 0.014), 'rockLight', [0, P + 0.017, 0])
  const y2 = P + H1
  for (let i = 0; i < 4; i += 1) {
    const F = placed(L, [0, 0, 0], (i * Math.PI) / 2)
    stoneRail(F, [-0.335, 0.335], [0.335, 0.335], P, 0.05)
    for (const x of [-0.17, 0, 0.17]) {
      // 八角窗：朱紅窗框、暖色窗紙與格子
      const O = placed(F, [x, P + 0.12, W / 2])
      O.fine(polyPrism(8, 0.05, 0.012).rotateX(Math.PI / 2), 'cinnabar')
      O.fine(polyPrism(8, 0.039, 0.015).rotateX(Math.PI / 2), 'window')
      for (const t of [-0.016, 0.016]) {
        O.fine(box(0.004, 0.072, 0.004), 'cinnabar', [t, 0, 0.008])
        O.fine(box(0.072, 0.004, 0.004), 'cinnabar', [0, t, 0.008])
      }
    }
    F.fine(box(W + 0.02, 0.03, 0.016), 'gold', [0, y2 - 0.034, W / 2 + 0.002])
    for (let k = 0; k < 9; k += 1) F.fine(box(0.034, 0.014, 0.02), k % 2 ? 'cream' : 'cinnabar', [-0.24 + k * 0.06, y2 - 0.034, W / 2 + 0.002])
    brackets(F, [0, y2 - 0.012, W / 2 + 0.012], W - 0.02, 11)
  }
  innStorey(L, y2 + 0.008, 0.5, 0.5, 0.22, { railOut: 0.055 })
  const e1 = y2 + 0.235
  for (let i = 0; i < 4; i += 1) brackets(placed(L, [0, 0, 0], (i * Math.PI) / 2), [0, e1 - 0.006, 0.272], 0.52, 9)
  skirtRoof(L, [0, e1, 0], 0.92, 0.92, 0.22, 0.1, { lift: 0.06, pitch: 0.044 })
  eaveLanterns(L, e1, 0.92, 0.92)
  const y3 = e1 + 0.1
  innStorey(L, y3, 0.41, 0.41, 0.215, { railOut: 0.042 })
  const e2 = y3 + 0.225
  for (let i = 0; i < 4; i += 1) brackets(placed(L, [0, 0, 0], (i * Math.PI) / 2), [0, e2 - 0.006, 0.227], 0.43, 8)
  xieshanRoof(retoken(L, RED_GABLE), [0, e2, 0], 0.78, 0.7, 0.235, { lift: 0.065, out: 0.032, ornament: 1, pitch: 0.044 })
  eaveLanterns(L, e2, 0.78, 0.7)
}
// 左側兩層樓閣（正面朝 +z）：石台基與台階、四周簷廊、重簷歇山頂
function innPavilion(L) {
  const P = 0.06
  L.fine(rbox(0.86, P, 0.72, 0.008), 'rockLight', [0, P / 2, 0])
  L.fine(box(0.866, 0.012, 0.726), 'taihu', [0, P - 0.008, 0])
  stoneSteps(L, [0, 0.36], 0.24, P, 3, 0.034)
  for (const s of [-1, 1]) {
    stoneRail(L, [s * 0.155, 0.345], [s * 0.415, 0.345], P, 0.045)
    stoneRail(L, [s * 0.415, 0.345], [s * 0.415, -0.345], P, 0.045)
  }
  innStorey(L, P, 0.54, 0.4, 0.245, { open: 0.13 })
  const e1 = P + 0.255
  // 簷廊：一圈朱柱、額枋與木欄杆
  const [CX, CZ] = [0.355, 0.285]
  for (const [x, z] of [...[-CX, -0.13, 0.13, CX].flatMap((x) => [[x, CZ], [x, -CZ]]), [-CX, 0], [CX, 0]]) {
    L.fine(cyl(0.012, 0.013, 0.255, 8), 'cinnabar', [x, P + 0.127, z])
    L.fine(cyl(0.018, 0.021, 0.014, 8), 'flagstone', [x, P + 0.007, z])
  }
  for (const s of [-1, 1]) {
    L.fine(box(CX * 2, 0.02, 0.014), 'cinnabar', [0, e1 - 0.02, s * CZ])
    L.fine(box(0.014, 0.02, CZ * 2), 'cinnabar', [s * CX, e1 - 0.02, 0])
    cedarRail(L, [s * 0.2425, P, CZ], 0.215, 0.04)
    cedarRail(placed(L, [s * CX, P, 0], Math.PI / 2), [0, 0, 0], CZ * 2, 0.04)
  }
  skirtRoof(L, [0, e1, 0], 0.92, 0.78, 0.215, 0.095, { lift: 0.06, pitch: 0.044 })
  eaveLanterns(L, e1, 0.92, 0.78)
  const y2 = e1 + 0.095
  innStorey(L, y2, 0.45, 0.31, 0.21, { railOut: 0.04 })
  const e2 = y2 + 0.22
  xieshanRoof(retoken(L, RED_GABLE), [0, e2, 0], 0.8, 0.62, 0.215, { lift: 0.065, out: 0.032, ornament: 0.95, pitch: 0.044 })
  eaveLanterns(L, e2, 0.8, 0.62)
}
// 二樓飛廊（沿 x）：底下立柱、木樓板與雙側欄杆、兩坡瓦頂；F 為樓板高度
function innGallery(L, length, F, D = 0.2) {
  const H = 0.155
  const count = Math.max(1, Math.round(length / 0.15))
  L.fine(box(length, 0.022, D), 'cinnabar', [0, F, 0])
  for (const s of [-1, 1]) {
    for (let i = 0; i <= count; i += 1) {
      const x = -length / 2 + 0.012 + ((length - 0.024) / count) * i
      L.fine(cyl(0.01, 0.011, F + H, 7), 'cinnabar', [x, (F + H) / 2, s * (D / 2 - 0.012)])
      L.fine(cyl(0.016, 0.019, 0.014, 8), 'flagstone', [x, 0.007, s * (D / 2 - 0.012)])
    }
    cedarRail(L, [0, F + 0.01, s * (D / 2 - 0.012)], length, 0.052)
    L.fine(box(length, 0.022, 0.014), 'cinnabar', [0, F + H - 0.012, s * (D / 2 - 0.012)])
    for (let i = 0; i < Math.round(length / 0.025); i += 1) L.fine(box(0.003, 0.022, 0.005), 'cinnabar', [-length / 2 + 0.0125 + i * 0.025, F + H - 0.034, s * (D / 2 - 0.012)])
  }
  tiledGable(L, [0, F + H + 0.006, 0], length + 0.03, D + 0.12, 0.075, 0.036)
}
// 客房樓（正面朝 +z）：一樓簷廊與格扇門、二樓外廊欄杆、兩端白粉山牆、兩坡瓦頂；gable 為開小窗的山牆（±1，0 = 沒有）
function innWing(L, w, H, gable = 0) {
  const [D, F] = [0.38, H * 0.52]
  const face = 0.06
  L.fine(box(w, H, D / 2 + face), 'templeWall', [0, H / 2, (face - D / 2) / 2])
  for (const s of [-1, 1]) L.fine(box(0.03, H, D), 'templeWall', [s * (w / 2 - 0.015), H / 2, 0])
  L.fine(box(w + 0.01, 0.022, D + 0.05), 'rockLight', [0, 0.011, 0.02])
  const inner = w - 0.07
  const panels = Math.round(inner / 0.075)
  cedarLattice(L, [0, 0.022, face + 0.006], inner, F - 0.045, panels, 0.32)
  L.fine(box(0.1, F - 0.05, 0.022), 'shrine', [0, 0.022 + (F - 0.05) / 2, face + 0.006])
  L.fine(box(0.062, (F - 0.05) * 0.66, 0.025), 'window', [0, 0.022 + (F - 0.05) * 0.45, face + 0.006])
  cedarLattice(L, [0, F + 0.014, face + 0.006], inner, H - F - 0.045, panels, 0.3)
  L.fine(box(w - 0.02, 0.022, D / 2 - face + 0.01), 'cinnabar', [0, F, (D / 2 + face) / 2 + 0.005])
  const front = D / 2 - 0.004
  const posts = Math.round(w / 0.17)
  for (let i = 0; i <= posts; i += 1) L.fine(cyl(0.01, 0.011, H, 7), 'cinnabar', [-w / 2 + 0.04 + ((w - 0.08) / posts) * i, H / 2, front])
  cedarRail(L, [0, F + 0.012, front], w - 0.06, 0.052)
  for (const y of [F - 0.022, H - 0.014]) L.fine(box(w - 0.05, 0.02, 0.014), 'cinnabar', [0, y, front])
  for (const s of [-1, 1]) silkLantern(L, [s * w * 0.25, F - 0.012, front - 0.03], 1)
  if (gable) for (const [y, t] of [[H * 0.62, -0.02], [H * 0.2, -0.08]]) eaveWindow(placed(L, [0, 0, 0], (gable * Math.PI) / 2), [t, y, w / 2 + 0.004], 0.065, 0.075)
  inkRoof(L, [0, H, 0], w, D, 0.17, { over: 0.06, side: 0.028 })
}
// 拱門牆身（面向 +z）：寬 w、高 h、厚 d，正中挖出半徑 r、拱腳高 spring 的門洞，前後都有門框
function innArch(L, w, h, d, r, spring) {
  const face = new Shape().moveTo(-w / 2, 0).lineTo(-r, 0).lineTo(-r, spring)
  face.absarc(0, spring, r, Math.PI, 0, true).lineTo(r, 0).lineTo(w / 2, 0).lineTo(w / 2, h).lineTo(-w / 2, h)
  L.fine(new ExtrudeGeometry(face, { depth: d, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -d / 2), 'templeWall')
  const [a, b] = [r + 0.024, r - 0.004]
  const trim = new Shape().moveTo(-a, 0).lineTo(-a, spring)
  trim.absarc(0, spring, a, Math.PI, 0, true).lineTo(a, 0).lineTo(b, 0).lineTo(b, spring)
  trim.absarc(0, spring, b, 0, Math.PI, false).lineTo(-b, 0)
  L.fine(new ExtrudeGeometry(trim, { depth: d + 0.02, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -(d + 0.02) / 2), 'gateRose')
}
// 大門（正面朝 +z）：中間高、兩側低的三段瓦頂，拱門洞、匾額、紅燈籠與往內開的木門
function innGate(L) {
  const D = 0.17
  innArch(L, 0.32, 0.31, D, 0.082, 0.12)
  for (const s of [-1, 1]) {
    L.fine(box(0.13, 0.225, D - 0.03), 'templeWall', [s * 0.222, 0.1125, 0])
    L.fine(box(0.014, 0.2, 0.075), 'cinnabarDeep', [s * 0.072, 0.1, -D / 2 - 0.045])
    xieshanRoof(L, [s * 0.235, 0.235, 0], 0.27, 0.27, 0.095, { lift: 0.035, out: 0.018, ornament: 0.65, pitch: 0.034 })
  }
  for (const rot of [0, Math.PI]) {
    const F = placed(L, [0, 0, 0], rot)
    hallPlaque(F, [0, 0.26, D / 2 + 0.01], 0.14, 0.048, 0)
    brackets(F, [0, 0.305, D / 2 + 0.006], 0.29, 6)
    for (const s of [-1, 1]) silkLantern(F, [s * 0.135, 0.29, D / 2 + 0.05], 1.5)
  }
  xieshanRoof(L, [0, 0.325, 0], 0.5, 0.36, 0.15, { lift: 0.05, out: 0.025, ornament: 0.85, pitch: 0.036 })
}
// 小側門（正面朝 +z）：方形門洞、玫瑰色門框、高出圍牆的瓦頂與門外石階
function innSideDoor(L) {
  const [W, H, r] = [0.28, 0.27, 0.06]
  for (const s of [-1, 1]) {
    L.fine(box(W / 2 - r, H, 0.09), 'templeWall', [(s * (W / 2 + r)) / 2, H / 2, 0])
    L.fine(box(0.018, 0.2, 0.11), 'gateRose', [s * (r - 0.004), 0.1, 0])
    L.fine(box(0.01, 0.18, 0.05), 'cinnabarDeep', [s * (r - 0.018), 0.09, -0.07])
  }
  L.fine(box(r * 2, H - 0.2, 0.09), 'templeWall', [0, (H + 0.2) / 2, 0])
  L.fine(box(r * 2 + 0.01, 0.018, 0.11), 'gateRose', [0, 0.196, 0])
  tiledGable(L, [0, H + 0.002, 0], W + 0.08, 0.2, 0.07, 0.036)
  for (let i = 0; i < 3; i += 1) L.fine(box(0.2, 0.014 * (3 - i), 0.034), i % 2 ? 'flagstone' : 'rockLight', [0, 0.007 * (3 - i), 0.062 + i * 0.034])
}
// 竹叢：幾根微彎的竹竿與高處蓬鬆的竹葉
const bambooGrove = tagged('prop', function bambooGrove(L, [x, z], size = 1) {
  const s = size
  for (let i = 0; i < 7; i += 1) {
    const a = i * 2.4
    const [dx, dz] = [Math.cos(a) * 0.03 * s, Math.sin(a) * 0.05 * s]
    const h = (0.5 + (i % 3) * 0.07) * s
    L.fine(taperTube(smoothLine([[dx, 0, dz], [dx * 1.3, h * 0.55, dz * 1.3], [dx * 2.2, h, dz * 2.2]], 6), (t) => (0.008 - 0.004 * t) * s, { sides: 5 }), 'willowLeaf', [x, 0, z])
    foliage(L, [x + dx * 1.9, h * 0.86, z + dz * 2.2], [0.06 * s, 0.09 * s, 0.075 * s], 13, 0.026 * s, ['moss', 'sage', 'willowLeaf'], i + 1)
    foliage(L, [x + dx * 1.4, h * 0.6, z + dz * 2], [0.05 * s, 0.05 * s, 0.07 * s], 6, 0.022 * s, ['sage', 'moss'], i + 3)
  }
})
// 水上花缽：浮在水面的石缽，種著一圈花
const floatingPlanter = tagged('prop', function floatingPlanter(L, [x, z], y) {
  L.fine(new LatheGeometry([[0.001, 0], [0.045, 0], [0.066, 0.022], [0.062, 0.028], [0.001, 0.024]].map(([r, h]) => new Vector2(r, h)), 16), 'rockLight', [x, y, z])
  foliage(L, [x, y + 0.034, z], [0.042, 0.012, 0.042], 14, 0.012, ['moss', 'blossom', 'sage', 'petal'], 3)
})

function chineseHotel(b) {
  withTiles('azureTile', 'azureRidge', () => chineseHotelScene(b))
}
function chineseHotelScene(b) {
  const ground = plinth(b, '中式旅館', 3.0, 1.5, { ornate: 0.25 })
  b.outline = 'soft'
  const L = retoken({ ...ground, add: ground.fine, strut: (from, to, radius, token, _outline, segments) => ground.strut(from, to, radius, token, false, segments) }, INN_WOOD)
  const S = retoken(L, { white: 'rockLight', stone: 'flagstone', creamDeep: 'taihu' }) // 灰白石料
  // 地面：外圈石板步道 → 院內石板鋪面
  L.fine(roundedSlab(2.92, 0.16, 0.013), 'flagstone')
  for (let i = 0; i < 23; i += 1) for (const side of [-1, 1]) {
    const t = -1.21 + i * 0.11
    L.fine(box(0.004, 0.003, 0.2), 'joint', [t, 0.013, side * 1.34])
    L.fine(box(0.2, 0.003, 0.004), 'joint', [side * 1.34, 0.013, t])
  }
  for (const side of [-1, 1]) {
    L.fine(box(2.7, 0.003, 0.004), 'joint', [0, 0.013, side * 1.35])
    L.fine(box(0.004, 0.003, 2.7), 'joint', [side * 1.35, 0.013, 0])
  }
  const W = 1.22
  const G = 0.022
  L.fine(flatSlab([[-W, -W], [-W, 0.62], [-0.62, W], [W, W], [W, -W]], G), 'flagstone')
  for (let j = 0; j < 24; j += 1) {
    const z = -1.12 + j * 0.1
    const from = z > 0.6 ? z - 1.8 : -1.18
    L.fine(box(1.18 - from, 0.002, 0.004), 'joint', [(1.18 + from) / 2, G, z])
    for (let x = -1.18 + (j % 2 ? 0.07 : 0.14); x < 1.16; x += 0.14) if (x > from) L.fine(box(0.004, 0.002, 0.1), 'joint', [x, G, z + 0.05])
  }

  // 建築
  innPavilion(placed(S, [-0.46, G - 0.01, -0.76]))
  innTower(placed(S, [0.6, G - 0.01, -0.78]))
  innGallery(placed(L, [0.155, G - 0.01, -0.86]), 0.33, 0.29)
  innGallery(placed(L, [0.88, G - 0.01, -0.32], -Math.PI / 2), 0.34, 0.27, 0.17)
  innWing(placed(L, [0.98, G - 0.01, 0.12], -Math.PI / 2), 0.56, 0.45)
  innWing(placed(L, [1.0, G - 0.01, 0.74], -Math.PI / 2), 0.64, 0.41, 1)
  innGate(placed(L, [0.25, 0.01, W]))
  innSideDoor(placed(L, [-W, 0.01, 0.2], -Math.PI / 2))
  // 粉牆：左前角切斜角
  gardenWall(L, [-W, -W], [-W, 0.06], { windows: [0.3] })
  gardenWall(L, [-W, 0.34], [-W, 0.62])
  gardenWall(L, [-W, 0.62], [-0.62, W])
  gardenWall(L, [-0.62, W], [-0.03, W], { windows: [0.2, 0.62] })
  gardenWall(L, [0.53, W], [W, W], { windows: [0.36, 0.74] })
  gardenWall(L, [W, W], [W, -W], { windows: [0.72] })
  gardenWall(L, [W, -W], [-W, -W], { windows: [0.14, 0.34, 0.54, 0.74, 0.9] })

  // 曲池：主樓前的大池 → 橋下的窄水道 → 左前方的池子
  const POND = [[-0.02, -0.34], [0.18, -0.4], [0.4, -0.39], [0.52, -0.26], [0.42, -0.08], [0.2, 0.03], [0.02, 0.14], [-0.02, 0.3], [0.03, 0.48], [0.1, 0.66], [0.02, 0.86], [-0.2, 0.98], [-0.48, 1.0], [-0.7, 0.86], [-0.74, 0.66], [-0.62, 0.48], [-0.58, 0.3], [-0.5, 0.12], [-0.28, -0.02], [-0.12, -0.16]]
  const grow = (k) => POND.map(([x, z], i) => {
    const [ax, az] = POND[(i + POND.length - 1) % POND.length]
    const [bx, bz] = POND[(i + 1) % POND.length]
    const n = Math.hypot(bx - ax, bz - az)
    return [x + ((bz - az) / n) * k, z - ((bx - ax) / n) * k]
  })
  const WATER = 0.032
  const BZ = 0.3 // 石橋的 z
  L.fine(gardenSlab(grow(0.07), 0.026), 'lawn')
  L.fine(gardenSlab(POND, WATER), 'jadePond')
  const nearBridge = (x, z) => Math.abs(z - BZ) < 0.12
  rockEdge(L, POND, 0.066, 0.03, nearBridge)
  archBridge(S, [-0.3, BZ], 0.86, 0.17, 0, 0.022, 0.095, 0.29, 7)
  for (const x of [-0.2, 0.33]) floatingPlanter(L, [x, x > 0 ? -0.26 : 0.84], WATER)
  lotusPads(L, WATER, [[0.05, -0.27], [0.11, -0.31, 0.022], [0.44, -0.22, 0.024], [0.06, 0.02, 0.022], [-0.06, 0.6], [0.0, 0.66, 0.022], [-0.02, 0.54, 0.02], [-0.62, 0.82], [-0.56, 0.88, 0.022], [-0.64, 0.74, 0.02], [-0.4, 0.94, 0.024]], [[0.07, -0.285, 1.3], [-0.04, 0.615, 1.3], [-0.6, 0.835, 1.4]])
  // 錦鯉：前後兩池各一群，沿橢圓慢慢游（swim）
  for (const [cx, cz, rx, rz, phase, dir, t] of [[0.16, -0.13, 0.13, 0.05, 0.3, 1, 'rose'], [0.16, -0.13, 0.13, 0.05, 3.4, 1, 'white'], [-0.4, 0.7, 0.16, 0.09, 0.4, -1, 'rose'], [-0.4, 0.7, 0.16, 0.09, 1.6, -1, 'white'], [-0.4, 0.7, 0.16, 0.09, 3.2, -1, 'gold'], [-0.4, 0.7, 0.08, 0.04, 4.9, 1, 'rose']]) {
    const motion = { type: 'swim', cx, cz, rx, rz, phase, dir, laps: 1, ms: 20000 }
    const { x, z } = swimPose(motion, 0)
    const K = L.rig([x, WATER + 0.001, z], motion)
    K.fine(ball(0.015, 8, 6), t, [0, 0, 0], [0, 0, 0], [1.9, 0.4, 0.8])
    K.fine(cone(0.011, 0.02, 4).rotateZ(Math.PI / 2), t, [-0.032, 0, 0], [0, 0, 0], [1, 0.4, 1])
  }
  // 主樓右側的石欄杆與池邊護欄
  stoneRail(S, [0.56, -0.2], [0.4, 0.02], G)
  stoneRail(S, [0.4, 0.02], [0.2, 0.14], G)

  // 院內花木：太湖石與古松（左後）、池畔大松、門內矮松與花叢
  const bed = (points) => L.fine(gardenSlab(points, 0.03), 'lawn')
  bed([[-1.18, -1.1], [-0.97, -1.1], [-0.95, -0.6], [-0.96, -0.22], [-1.1, -0.12], [-1.18, -0.3]])
  ancientPine(L, [-1.08, -0.88], 0.72, 0.6)
  taihuRock(L, [-1.03, -0.4], 0.85, 0)
  azalea(L, [-1.08, -0.16], 0.55, 'blossom')
  bed([[0.56, -0.26], [0.74, -0.28], [0.8, -0.1], [0.7, 0.04], [0.56, -0.04]])
  ancientPine(L, [0.63, -0.13], 0.7, 1.4)
  standingStones(L, [0.62, 0.0], 0.62, 2)
  bed([[0.2, 0.46], [0.36, 0.5], [0.38, 0.76], [0.24, 0.92], [0.14, 0.84], [0.17, 0.62]])
  ancientPine(L, [0.27, 0.6], 0.5, 0.2, ['moss', 'sage', 'moss'])
  azalea(L, [0.25, 0.77], 0.7)
  azalea(L, [0.2, 0.88], 0.55, 'blossom')
  bed([[0.52, 0.62], [0.68, 0.6], [0.72, 0.82], [0.6, 0.92], [0.5, 0.8]])
  ancientPine(L, [0.6, 0.76], 0.66, 2.4)
  bed([[-0.95, 0.5], [-0.8, 0.46], [-0.78, 0.66], [-0.86, 0.8], [-1.02, 0.66]])
  ancientPine(L, [-0.89, 0.63], 0.5, 1)
  bed([[-0.94, 0.02], [-0.72, -0.02], [-0.66, 0.1], [-0.8, 0.14], [-0.94, 0.12]])
  azalea(L, [-0.86, 0.07], 0.6, 'petal')
  azalea(L, [-0.74, 0.05], 0.5)
  bed([[0.9, 1.1], [1.16, 1.1], [1.16, 1.17], [0.9, 1.17]])
  hexLantern(S, [-0.72, -0.2], 0.85)
  hexLantern(S, [-0.2, -0.26], 0.85)
  hexLantern(S, [0.02, 1.08], 0.85)
  for (const [x, z, s, f] of [[0.72, 0.36, 0.9, null], [0.72, 0.48, 0.8, 'blossom'], [0.46, 1.08, 0.9, 'petal'], [0.6, 1.1, 0.85, null], [-1.12, 0.42, 0.85, 'blossom'], [-1.12, -0.0, 0.8, null]]) pottedPlant(L, [x, z], s, f, f ? 'clay' : 'slate')

  // 牆外：左前角的大松與湖石、沿牆花圃、門前石獅與盆栽、右側竹叢
  const strip = (x, z, w, d) => {
    L.fine(rbox(w, 0.022, d, 0.006), 'rockLight', [x, 0.012, z])
    L.fine(rbox(w - 0.022, 0.01, d - 0.022, 0.004), 'lawn', [x, 0.022, z])
  }
  bed([[-1.34, 0.98], [-1.14, 0.94], [-0.98, 1.08], [-0.94, 1.2], [-1.02, 1.32], [-1.22, 1.3], [-1.34, 1.18]])
  ancientPine(L, [-1.14, 1.12], 0.8, 0.8)
  azalea(L, [-1.27, 1.03], 0.5, 'blossom')
  taihuRock(L, [-0.78, 1.345], 0.62, 0.1)
  standingStones(L, [-1.36, 0.86], 0.7, 1)
  standingStones(L, [-1.02, 1.36], 0.75, 3)
  standingStones(L, [-1.35, -1.0], 0.85, 2)
  strip(-1.335, -0.42, 0.13, 0.5)
  strip(-1.335, 0.56, 0.13, 0.35)
  for (const [i, z] of [-0.6, -0.48, -0.36, -0.24, 0.45, 0.56, 0.67].entries()) azalea(L, [-1.335, z], 0.72, i % 3 === 2 ? null : i % 2 ? 'ginkgo' : 'blossom')
  strip(-0.36, 1.345, 0.36, 0.12)
  for (const [i, x] of [-0.47, -0.36, -0.25].entries()) azalea(L, [x, 1.345], 0.72, i === 1 ? 'blossom' : null)
  strip(1.0, 1.345, 0.36, 0.12)
  for (const [i, x] of [0.89, 1.0, 1.11].entries()) azalea(L, [x, 1.345], 0.74, i === 1 ? 'petal' : null)
  for (const x of [0.09, 0.41]) guardLion(L, [x, 1.385])
  for (const [x, f, pot] of [[-0.1, 'blossom', 'clay'], [0.0, null, 'slate'], [0.55, 'petal', 'clay'], [0.67, null, 'clay']]) pottedPlant(L, [x, 1.37], 1.05, f, pot)
  bambooGrove(L, [1.34, -0.46], 1.0)
  bambooGrove(L, [1.34, -0.8], 0.85)
  strip(1.335, 0.3, 0.13, 0.6)
  for (const [i, z] of [0.08, 0.2, 0.32, 0.44, 0.54].entries()) azalea(L, [1.335, z], 0.7, i % 2 ? 'blossom' : null)
  strip(-0.1, -1.345, 0.8, 0.12)
  for (let i = 0; i < 7; i += 1) azalea(L, [-0.44 + i * 0.115, -1.345], 0.68, ['blossom', null, 'petal'][i % 3])
  cherryTree(L, [-0.95, -1.34], 0.7)
  cherryTree(L, [0.8, -1.34], 0.7)
  // 住客與遊人：橋頭、樓閣前、院子與大門口
  people(L, [
    [-0.82, 0.26, G, 'ochre'], [-0.6, -0.1, G, 'jade'], [-0.88, -0.1, G, 'pinkDeep'], [-0.4, -0.18, G, 'slate'],
    [0.36, 0.3, G, 'jade'], [0.5, 0.2, G, 'slate'], [0.54, 0.46, G, 'pinkDeep'], [0.44, 0.94, G, 'ochre'], [0.25, 1.42, 0.013, 'slate'],
  ])
}

// ---------- 寒山寺：江畔古剎，五層普明寶塔、重簷大殿與鐘樓 ----------
// 參考使用者提供的兩張等角插畫（前、後兩個方向），取代先前左右對稱的版本：
// 名牌面（+z）是河道與石砌碼頭，黃牆山門面向河，左端（−x）石拱橋與垂柳；左側（−x）為前後都有台階的重簷大殿，
// 右側中間為五層寶塔，右前方為八角鐘樓與錦鯉池，右側（+x）與後方（−z）各一座小門樓，黃牆四角切斜角
const TEMPLE_WOOD = { pillar: 'cinnabar', cedar: 'cinnabar', cedarDeep: 'cinnabarDeep', roseTileDeep: 'cinnabarDeep', white: 'rockLight', stone: 'flagstone' }
// 五層寶塔：兩層石台基、粉牆底層（青窗與木門），往上四層木構樓閣（外廊朱欄），逐層收分；攢尖頂、金色塔剎與四條垂鏈
function pumingPagoda(L) {
  const P = 0.09
  L.fine(rbox(0.8, 0.04, 0.8, 0.006), 'flagstone', [0, 0.02, 0])
  L.fine(rbox(0.72, P, 0.72, 0.006), 'rockLight', [0, P / 2, 0])
  L.fine(box(0.726, 0.012, 0.726), 'taihu', [0, P - 0.008, 0])
  const [W, H1] = [0.46, 0.22]
  L.fine(box(W, H1, W), 'cream', [0, P + H1 / 2, 0])
  L.fine(box(W + 0.016, 0.03, W + 0.016), 'taihu', [0, P + 0.015, 0])
  const e1 = P + H1 + 0.012
  for (let i = 0; i < 4; i += 1) {
    const F = placed(L, [0, 0, 0], (i * Math.PI) / 2)
    stoneSteps(F, [0, 0.36], 0.17, P, 4, 0.03)
    for (const s of [-1, 1]) {
      stoneRail(F, [s * 0.12, 0.345], [s * 0.345, 0.345], P, 0.05)
      // 青綠小窗：朱紅窗框、暖色窗紙與直櫺
      F.fine(box(0.082, 0.1, 0.012), 'cinnabar', [s * 0.15, P + 0.115, W / 2 + 0.002])
      F.fine(box(0.066, 0.084, 0.014), 'azureRidge', [s * 0.15, P + 0.115, W / 2 + 0.003])
      F.fine(box(0.05, 0.068, 0.016), 'window', [s * 0.15, P + 0.115, W / 2 + 0.004])
      for (const t of [-0.012, 0.012]) F.fine(box(0.004, 0.07, 0.018), 'cinnabar', [s * 0.15 + t, P + 0.115, W / 2 + 0.004])
      latticeDoor(F, [s * 0.036, P, W / 2 + 0.008], 0.066, 0.17)
      F.fine(cyl(0.013, 0.015, H1, 8), 'cinnabar', [s * 0.09, P + H1 / 2, W / 2 + 0.006])
      F.fine(cyl(0.014, 0.016, H1, 8), 'cinnabar', [s * (W / 2), P + H1 / 2, W / 2])
    }
    F.fine(box(W + 0.03, 0.026, 0.02), 'cinnabar', [0, P + H1 - 0.018, W / 2 + 0.008])
    F.fine(box(W + 0.032, 0.006, 0.023), 'gold', [0, P + H1 - 0.034, W / 2 + 0.008])
    brackets(F, [0, e1 - 0.008, W / 2 + 0.014], W, 8)
  }
  const eave = (y, out, inner) => {
    skirtRoof(L, [0, y, 0], out, out, (out - inner) / 2, 0.07, { lift: 0.04, out: 0.026, pitch: 0.042 })
    eaveLanterns(L, y, out, out, 1.3)
    for (let i = 0; i < 4; i += 1) silkLantern(placed(L, [0, 0, 0], (i * Math.PI) / 2), [0, y - 0.004, out / 2 - 0.03], 1.1)
  }
  eave(e1, 0.82, 0.5)
  let y = e1 + 0.073
  const widths = [0.39, 0.355, 0.32, 0.285]
  widths.forEach((w, i) => {
    const h = 0.156 - i * 0.003
    innStorey(L, y, w, w, h, { railOut: 0.045, skirt: 0.25 })
    for (let k = 0; k < 4; k += 1) brackets(placed(L, [0, 0, 0], (k * Math.PI) / 2), [0, y + h - 0.002, w / 2 + 0.014], w, 6)
    y += h + 0.012
    if (i < 3) {
      eave(y, 0.71 - i * 0.045, widths[i + 1] + 0.11)
      y += 0.073
    }
  })
  polyRoof(L, [0, y, 0], 4, 0.295, 0.16, { lift: 0.045, out: 0.028, pitch: 0.042 })
  eaveLanterns(L, y, 0.59, 0.59, 1.3)
  // 塔剎：方座、覆缽、七重相輪、寶蓋與寶珠；四條垂鏈接到戧脊
  const tip = y + 0.148
  L.fine(rbox(0.07, 0.022, 0.07, 0.005), 'gold', [0, tip + 0.006, 0])
  L.fine(ball(0.032, 12, 8), 'gold', [0, tip + 0.026, 0], [0, 0, 0], [1, 0.7, 1])
  L.fine(cyl(0.004, 0.011, 0.22, 8), 'gold', [0, tip + 0.14, 0])
  for (let i = 0; i < 7; i += 1) L.fine(new TorusGeometry(0.023 - i * 0.0016, 0.0062, 6, 14), 'gold', [0, tip + 0.056 + i * 0.0175, 0], [Math.PI / 2, 0, 0])
  L.fine(cone(0.018, 0.02, 10), 'gold', [0, tip + 0.187, 0])
  L.fine(ball(0.013, 10, 8), 'gold', [0, tip + 0.212, 0], [0, 0, 0], [1, 1.25, 1])
  L.fine(cone(0.006, 0.034, 8), 'gold', [0, tip + 0.262, 0])
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const chain = smoothLine([[sx * 0.008, tip + 0.184, sz * 0.008], [sx * 0.06, tip + 0.086, sz * 0.06], [sx * 0.14, tip - 0.025, sz * 0.14], [sx * 0.225, y + 0.06, sz * 0.225]], 6)
    L.fine(taperTube(chain, () => 0.0026, { sides: 4 }), 'gold')
    for (const i of [5, 9, 13]) if (chain[i]) L.fine(ball(0.0055, 6, 4), 'gold', [chain[i].x, chain[i].y - 0.005, chain[i].z])
  }
}
// 八角鐘樓：石台基、白牆圓窗的底層、腰簷，上層開敞（看得見銅鐘）、朱欄與八角攢尖頂；台階朝 −z
function bellTower(L) {
  const [P, R, r] = [0.07, 0.245, 0.15]
  const corner = (radius, i) => {
    const a = ((i + 0.5) / 8) * Math.PI * 2
    const c = radius / Math.cos(Math.PI / 8)
    return [Math.sin(a) * c, Math.cos(a) * c]
  }
  L.fine(polyPrism(8, R, P), 'rockLight', [0, P / 2, 0])
  L.fine(polyPrism(8, R + 0.004, 0.012), 'taihu', [0, P - 0.01, 0])
  for (let i = 0; i < 8; i += 1) if ((i + 1) % 8 !== 4) stoneRail(L, corner(R - 0.013, i), corner(R - 0.013, i + 1), P, 0.045)
  stoneSteps(placed(L, [0, 0, 0], Math.PI), [0, R], 0.12, P, 3, 0.03)
  const H1 = 0.17
  L.fine(polyPrism(8, r, H1), 'cream', [0, P + H1 / 2, 0])
  L.fine(polyPrism(8, r + 0.006, 0.026), 'taihu', [0, P + 0.013, 0])
  for (let i = 0; i < 8; i += 1) {
    const [x, z] = corner(r + 0.003, i)
    L.fine(cyl(0.01, 0.011, H1, 8), 'cinnabar', [x, P + H1 / 2, z])
    const F = placed(L, [0, P, 0], (i / 8) * Math.PI * 2)
    if (i === 4) latticeDoor(F, [0, 0, r + 0.004], 0.08, 0.13)
    else if (i % 2) F.fine(box(0.05, 0.075, 0.008), 'cinnabar', [0, 0.085, r + 0.002])
    if (i % 2) F.fine(box(0.036, 0.06, 0.011), 'window', [0, 0.085, r + 0.002])
    else if (i !== 4) roundWindow(placed(F, [0, 0.088, r]), 0.034)
    F.fine(box(0.122, 0.018, 0.012), 'cinnabar', [0, H1 - 0.012, r + 0.004])
    brackets(F, [0, H1 + 0.002, r + 0.008], 0.09, 3)
  }
  const e1 = P + H1 + 0.012
  polyRoof(L, [0, e1, 0], 8, 0.25, 0.068, { inner: 0.115, lift: 0.032, pitch: 0.036 })
  const y2 = e1 + 0.068
  const H2 = 0.18
  L.fine(polyPrism(8, 0.158, 0.018), 'cinnabar', [0, y2 + 0.009, 0])
  for (let i = 0; i < 8; i += 1) {
    const [[ax, az], [bx, bz]] = [corner(0.15, i), corner(0.15, i + 1)]
    for (const h of [0.034, 0.064]) L.strut([ax, y2 + h, az], [bx, y2 + h, bz], 0.004, 'cinnabar', false, 5)
    for (const t of [0, 0.25, 0.5, 0.75]) L.fine(box(0.006, 0.05, 0.006), 'cinnabar', [ax + (bx - ax) * t, y2 + 0.042, az + (bz - az) * t])
    const [x, z] = corner(0.12, i)
    const [nx, nz] = corner(0.12, i + 1)
    L.fine(cyl(0.009, 0.01, H2, 8), 'cinnabar', [x, y2 + 0.016 + H2 / 2, z])
    for (const [h, t] of [[H2 + 0.006, 0.009], [H2 - 0.022, 0.0035]]) L.strut([x, y2 + h, z], [nx, y2 + h, nz], t, 'cinnabar', false, 5)
    const F = placed(L, [0, 0, 0], (i / 8) * Math.PI * 2)
    if (i % 2) silkLantern(F, [0, e1 + 0.012, 0.222], 1.15)
    else silkLantern(F, [0, y2 + H2 + 0.03, 0.2], 1.15)
  }
  // 銅鐘：鐘身、鐘口的圈與鐘鈕，掛在橫樑下
  const bell = [[0.001, 0.09], [0.024, 0.086], [0.036, 0.07], [0.04, 0.03], [0.05, 0], [0.044, 0], [0.034, 0.03], [0.001, 0.07]].map(([br, by]) => new Vector2(br, by))
  L.fine(new LatheGeometry(bell, 16), 'bronze', [0, y2 + 0.046, 0])
  for (const by of [0.008, 0.045]) L.fine(new TorusGeometry(by < 0.02 ? 0.048 : 0.039, 0.0035, 5, 16), 'gold', [0, y2 + 0.046 + by, 0], [Math.PI / 2, 0, 0])
  L.fine(cyl(0.005, 0.005, 0.07, 6), 'bronze', [0, y2 + 0.165, 0])
  L.fine(polyPrism(8, 0.128, 0.012), 'cinnabarDeep', [0, y2 + H2 + 0.016, 0])
  const y3 = y2 + H2 + 0.022
  polyRoof(L, [0, y3, 0], 8, 0.226, 0.15, { lift: 0.036, pitch: 0.036 })
  L.fine(cyl(0.013, 0.024, 0.026, 10), 'gold', [0, y3 + 0.153, 0])
  L.fine(ball(0.024, 12, 8), 'gold', [0, y3 + 0.181, 0], [0, 0, 0], [1, 1.1, 1])
  L.fine(cone(0.006, 0.024, 8), 'gold', [0, y3 + 0.217, 0])
}
// 小門樓（正面朝 +z）：石台基、前後簷廊朱柱、中間敞開的大門與兩側格扇，歇山頂
function wallGatehouse(L, w = 0.52) {
  const [P, H, D] = [0.04, 0.23, 0.14]
  L.fine(rbox(w + 0.06, P, 0.34, 0.006), 'rockLight', [0, P / 2, 0])
  stoneSteps(L, [0, 0.17], 0.2, P, 2, 0.036)
  for (const s of [-1, 1]) L.fine(box(0.07, H, D), 'templeOchre', [s * (w / 2 - 0.035), P + H / 2, 0])
  L.fine(box(w - 0.1, H, 0.05), 'templeOchre', [0, P + H / 2, 0])
  const half = (w - 0.14 - 0.12) / 2
  for (const rot of [0, Math.PI]) {
    const F = placed(L, [0, 0, 0], rot)
    F.fine(box(0.12, 0.185, 0.06), 'shrine', [0, P + 0.0925, 0])
    F.fine(box(0.07, 0.12, 0.064), 'window', [0, P + 0.075, 0])
    F.fine(box(0.14, 0.012, 0.07), 'cinnabar', [0, P + 0.19, 0])
    for (const s of [-1, 1]) {
      F.fine(box(0.008, 0.18, 0.055), 'cinnabarDeep', [s * 0.062, P + 0.09, 0.055])
      latticeDoor(F, [s * (0.065 + half / 2), P, 0.034], half - 0.006, 0.185)
      for (const x of [0.075, w / 2 - 0.012]) {
        F.fine(cyl(0.011, 0.012, H, 8), 'cinnabar', [s * x, P + H / 2, 0.135])
        F.fine(cyl(0.017, 0.02, 0.012, 8), 'taihu', [s * x, P + 0.006, 0.135])
      }
      silkLantern(F, [s * (w / 2 - 0.09), P + H - 0.012, 0.15], 1.35)
    }
    F.fine(box(w, 0.024, 0.016), 'cinnabar', [0, P + H - 0.02, 0.135])
    F.fine(box(w + 0.002, 0.006, 0.019), 'gold', [0, P + H - 0.036, 0.135])
    brackets(F, [0, P + H - 0.004, 0.135], w - 0.02, 7)
  }
  hallPlaque(L, [0, P + H - 0.014, 0.158], 0.1, 0.042)
  xieshanRoof(retoken(L, RED_GABLE), [0, P + H + 0.012, 0], w + 0.16, 0.44, 0.17, { lift: 0.045, out: 0.024, ornament: 0.85, pitch: 0.04 })
}
// 大樹：分叉的粗枝與蓬鬆開展的圓樹冠（後院角落的老樹）
const broadTree = tagged('prop', function broadTree(L, [x, z], size = 1) {
  const s = size
  L.fine(taperTube(smoothLine([[0, 0, 0], [0.012 * s, 0.12 * s, 0], [0, 0.26 * s, 0.006 * s]], 6), (t) => (0.03 - 0.014 * t) * s, { sides: 7 }), 'bark', [x, 0, z])
  for (let i = 0; i < 6; i += 1) {
    const a = i * 1.047 + 0.3
    const [c, d] = [Math.cos(a), Math.sin(a)]
    const top = (0.38 + (i % 3) * 0.04) * s
    L.fine(taperTube(smoothLine([[0, 0.18 * s, 0], [c * 0.05 * s, 0.28 * s, d * 0.05 * s], [c * 0.12 * s, top, d * 0.12 * s]], 5), (t) => (0.014 - 0.009 * t) * s, { sides: 5 }), 'bark', [x, 0, z])
    foliage(L, [x + c * 0.12 * s, top, z + d * 0.12 * s], [0.085 * s, 0.05 * s, 0.085 * s], 17, 0.029 * s, ['willowLeaf', 'moss', 'sage', 'willowLeaf'], i + 1)
  }
  foliage(L, [x, 0.5 * s, z], [0.11 * s, 0.06 * s, 0.11 * s], 26, 0.031 * s, ['sage', 'willowLeaf', 'willowLeaf', 'moss'], 4)
})
// 香案：朱漆供桌，桌上小香爐與供果
const offeringTable = tagged('prop', function offeringTable(L, [x, z], rotY = 0) {
  const T = placed(L, [x, 0, z], rotY)
  T.fine(box(0.13, 0.01, 0.06), 'cinnabar', [0, 0.062, 0])
  T.fine(box(0.115, 0.014, 0.048), 'cinnabarDeep', [0, 0.05, 0])
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) T.fine(box(0.009, 0.058, 0.009), 'cinnabar', [sx * 0.054, 0.029, sz * 0.022])
  T.fine(cyl(0.015, 0.011, 0.018, 10), 'bronze', [0, 0.076, 0])
  for (const dx of [-0.005, 0, 0.005]) T.fine(cyl(0.0012, 0.0012, 0.03, 4), 'cinnabar', [dx, 0.098, 0])
  for (const s of [-1, 1]) {
    T.fine(cyl(0.013, 0.008, 0.006, 10), 'cream', [s * 0.038, 0.07, 0])
    for (const [dx, dy, dz] of [[-0.005, 0.076, 0.003], [0.005, 0.076, 0.002], [0, 0.076, -0.005], [0, 0.083, 0]]) T.fine(ball(0.005, 6, 4), 'monk', [s * 0.038 + dx, dy, dz])
  }
})
// 告示牌：兩根木柱、木板與小瓦頂（面向 +z）
const noticeBoard = tagged('prop', function noticeBoard(L, [x, z]) {
  for (const s of [-1, 1]) L.fine(cyl(0.007, 0.008, 0.16, 7), 'cedar', [x + s * 0.066, 0.08, z])
  L.fine(box(0.13, 0.075, 0.012), 'cedarDeep', [x, 0.1, z])
  L.fine(box(0.112, 0.058, 0.015), 'cream', [x, 0.1, z])
  for (let i = 0; i < 6; i += 1) L.fine(box(0.004, 0.042, 0.017), 'slate', [x - 0.04 + i * 0.016, 0.1, z])
  tiledGable(L, [x, 0.162, z], 0.17, 0.085, 0.034, 0.034)
})
// 小石塔：方座、逐層收小的石簷與寶珠
const stoneStupa = tagged('prop', function stoneStupa(L, [x, z], size = 1) {
  const s = size
  L.fine(polyPrism(8, 0.05 * s, 0.02 * s), 'taihu', [x, 0.01 * s, z])
  L.fine(polyPrism(8, 0.036 * s, 0.026 * s), 'rockLight', [x, 0.033 * s, z])
  for (let i = 0; i < 4; i += 1) {
    const [r, y] = [(0.028 - i * 0.004) * s, (0.06 + i * 0.042) * s]
    L.fine(polyPrism(6, r, 0.03 * s), 'rockLight', [x, y, z])
    L.fine(polyPrism(6, r + 0.017 * s, 0.013 * s, r + 0.004 * s), 'taihu', [x, y + 0.021 * s, z])
  }
  L.fine(cone(0.01 * s, 0.05 * s, 8), 'rockLight', [x, 0.24 * s, z])
  L.fine(ball(0.009 * s, 8, 6), 'taihu', [x, 0.222 * s, z])
})
// 敞篷小木船（繫在碼頭邊）
const rowboat = tagged('vehicle', function rowboat(L, [x, y, z], angle) {
  const V = placed(L, [x, y, z], angle)
  const side = new Shape().moveTo(-0.125, 0.04)
  side.quadraticCurveTo(-0.09, 0.004, -0.03, 0.002).lineTo(0.03, 0.002)
  side.quadraticCurveTo(0.09, 0.004, 0.13, 0.043).quadraticCurveTo(0.08, 0.03, 0.03, 0.028).lineTo(-0.03, 0.028)
  side.quadraticCurveTo(-0.08, 0.029, -0.125, 0.04)
  V.fine(new ExtrudeGeometry(side, { depth: 0.045, bevelEnabled: true, bevelThickness: 0.009, bevelSize: 0.004, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, -0.0225), 'cedar')
  V.fine(box(0.15, 0.004, 0.042), 'cedarDeep', [0, 0.032, 0])
  for (const s of [-1, 1]) V.fine(box(0.16, 0.009, 0.006), 'cedar', [0, 0.036, s * 0.027])
  for (const dx of [-0.045, 0.03]) V.fine(box(0.018, 0.005, 0.056), 'straw', [dx, 0.04, 0])
  V.strut([-0.08, 0.043, 0.012], [0.06, 0.046, -0.014], 0.0028, 'straw', false, 5)
})

function hanshan(b) {
  withTiles('azureTile', 'azureRidge', () => hanshanScene(b))
}
function hanshanScene(b) {
  const ground = plinth(b, '寒山寺', 3.0, 1.5, { ornate: 0.2 })
  b.outline = 'soft'
  const plain = { ...ground, add: ground.fine, strut: (from, to, radius, token, _outline, segments) => ground.strut(from, to, radius, token, false, segments) }
  const L = retoken(plain, TEMPLE_WOOD)
  const WATER = 0.018
  const G = 0.055 // 岸上地面高度
  const arc = (cx, cz, r, from, to) => Array.from({ length: 7 }, (_, i) => {
    const a = from + ((to - from) * i) / 6
    return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]
  })
  const Q = 1.1 // 碼頭邊緣
  const E = 1.46
  // 河水：名牌面前方與左前角；岸地蓋在上面
  L.fine(flatSlab([[-E, 0.5], [1.25, 0.5], [1.25, E], ...arc(-E + 0.16, E - 0.16, 0.16, Math.PI / 2, Math.PI)], WATER), 'jadePond')
  const LAND = [
    ...arc(-E + 0.16, -E + 0.16, 0.16, Math.PI, Math.PI * 1.5), ...arc(E - 0.16, -E + 0.16, 0.16, -Math.PI / 2, 0), ...arc(E - 0.16, E - 0.16, 0.16, 0, Math.PI / 2),
    [1.18, E], ...arc(1.18 - 0.14, 1.3, 0.14, 0, -Math.PI / 2).map(([x, z]) => [x, z - 0.06]),
    ...arc(-1.24, Q - 0.1, 0.1, Math.PI / 2, Math.PI), [-1.34, 0.72], [-E, 0.6],
  ]
  L.fine(flatSlab(LAND, G), 'rockLight')
  const inset = LAND.map(([x, z]) => [x * 0.986, z > 0.9 && x < 1.1 ? z - 0.02 : z * 0.986])
  L.fine(flatSlab(inset, 0.004), 'flagstone', [0, G, 0])
  // 橋頭：河對岸的石砌小平台
  L.fine(box(0.3, G + 0.004, 0.12), 'rockLight', [-1.02, (G + 0.004) / 2, E - 0.06])
  // 岸邊的水面陰影（半透明，不投影）
  for (const [w, step] of [[0.03, 0.001], [0.07, 0.0005]]) L.fine(box(2.2, 0.001, w), 'shade', [-0.12, WATER + step, Q + w / 2])

  const T = placed(L, [0, G + 0.004, 0]) // 岸上的座標
  // 院內石板鋪面與接縫
  const [X, B, F] = [1.2, -1.16, 0.78]
  const YARD = [[-X, -0.86], [-0.9, B], [0.9, B], [X, -0.86], [X, 0.5], [0.92, F], [-X, F]]
  const FLOOR = 0.006
  T.fine(flatSlab(YARD, FLOOR), 'rockLight')
  for (let j = 0; j < 19; j += 1) {
    const z = -1.06 + j * 0.1
    const edge = 1.16 - Math.max(0, z - 0.5) - Math.max(0, -0.86 - z)
    T.fine(box(edge * 2, 0.002, 0.004), 'joint', [0, FLOOR, z])
    for (let x = -1.12 + (j % 2) * 0.07; x < edge; x += 0.14) if (x > -edge) T.fine(box(0.004, 0.002, 0.1), 'joint', [x, FLOOR, z + 0.05])
  }
  // 碼頭與外圈步道的石板縫
  for (let x = -1.2; x < 1.0; x += 0.12) T.fine(box(0.004, 0.002, 0.2), 'joint', [x, 0, 0.96])
  T.fine(box(2.3, 0.002, 0.004), 'joint', [-0.1, 0, 0.95])
  for (let t = -1.2; t < 1.25; t += 0.12) {
    T.fine(box(0.004, 0.002, 0.16), 'joint', [t, 0, -1.33])
    T.fine(box(0.16, 0.002, 0.004), 'joint', [1.33, 0, t])
    if (t < 0.55) T.fine(box(0.16, 0.002, 0.004), 'joint', [-1.33, 0, t])
  }

  // 建築
  const Y = retoken(T, { templeWall: 'templeOchre' })
  const [HX, HZ] = [-0.82, -0.16]
  greatHall(placed(retoken(Y, { creamDeep: 'gold' }), [HX, 0, HZ], Math.PI / 2))
  for (const s of [-1, 1]) for (const z of [-0.6, -0.25, 0.25, 0.6]) silkLantern(T, [HX + s * 0.36, 0.38, HZ + z], 1.5)
  pumingPagoda(placed(T, [0.46, 0, -0.42]))
  bellTower(placed(T, [0.64, 0, 0.4]))
  const [GX, GD] = [-0.14, 0.27]
  archGate(placed(Y, [GX, 0, F]))
  for (const s of [-1, 1]) for (const e of [-1, 1]) roundWindow(placed(T, [GX + s * 0.19, 0.17, F + (e * GD) / 2], e > 0 ? 0 : Math.PI), 0.04)
  stoneSteps(T, [GX, F + GD / 2], 0.22, 0.03, 2, 0.03)
  wallGatehouse(placed(T, [X - 0.06, 0, -0.28], Math.PI / 2), 0.46)
  wallGatehouse(placed(T, [0.24, 0, B + 0.03], Math.PI), 0.56)
  // 迴廊：後牆內側、右後方、大殿前側
  templeCorridor(placed(T, [-0.37, 0, B + 0.13]), 0.58)
  templeCorridor(placed(T, [0.7, 0, B + 0.13]), 0.24)
  templeCorridor(placed(T, [-0.68, 0, F - 0.13], Math.PI), 0.36)
  for (const x of [-0.56, -0.37, -0.18, 0.7]) silkLantern(T, [x, 0.19, B + 0.245], 1.2)
  for (const x of [-0.78, -0.58]) silkLantern(T, [x, 0.19, F - 0.245], 1.2)
  // 黃牆：四角切斜角
  gardenWall(Y, [-X, 0.52], [-X, F])
  gardenWall(Y, [-X, F], [GX - GD, F])
  gardenWall(Y, [GX + GD, F], [0.92, F])
  gardenWall(Y, [0.92, F], [X, 0.5])
  gardenWall(Y, [X, 0.5], [X, 0.0])
  gardenWall(Y, [X, -0.56], [X, -0.86])
  gardenWall(Y, [X, -0.86], [0.9, B])
  gardenWall(Y, [0.9, B], [0.55, B])
  gardenWall(Y, [-0.07, B], [-0.9, B])
  gardenWall(Y, [-0.9, B], [-X, -0.86])
  // 臨河牆面的圓形花窗
  for (const x of [-1.04, -0.8, -0.56, 0.3, 0.5, 0.7]) for (const e of [-1, 1]) roundWindow(placed(T, [x, 0.112, F + e * 0.026], e > 0 ? 0 : Math.PI), 0.038)

  // 碼頭：望柱欄杆、山門正前方走下河的寬石階、小船旁的窄石階
  stoneRail(T, [-0.84, Q - 0.015], [GX - 0.17, Q - 0.015], 0)
  stoneRail(T, [GX + 0.17, Q - 0.015], [0.36, Q - 0.015], 0)
  stoneRail(T, [0.54, Q - 0.015], [1.04, Q - 0.015], 0)
  for (const [x, w] of [[GX, 0.3], [0.45, 0.15]]) for (let i = 0; i < 4; i += 1) L.fine(box(w, G - i * 0.011, 0.035), i % 2 ? 'flagstone' : 'rockLight', [x, (G - i * 0.011) / 2, Q + 0.0175 + i * 0.035])
  // 石拱橋：沿 z 跨過河道，兩端落在碼頭與對岸平台
  archBridge(L, [-1.02, 1.19], 0.5, 0.2, Math.PI / 2, G - 0.016, 0.085, 0.15, 6)
  sampan(plain, [0.42, WATER - 0.004, 1.38], Math.PI, [-0.45, 0.85])
  rowboat(plain, [0.13, WATER - 0.004, 1.17], 0.04)
  rowboat(plain, [0.8, WATER - 0.004, 1.17], Math.PI)

  // 錦鯉池：鐘樓右側、大殿與寶塔之間的後院
  const pool = (points) => {
    const [cx, cz] = points.reduce(([a, c], [x, z]) => [a + x / points.length, c + z / points.length], [0, 0])
    T.fine(gardenSlab(points.map(([x, z]) => [x + (x - cx) * 0.2, z + (z - cz) * 0.2]), 0.012), 'lawn')
    T.fine(gardenSlab(points, 0.018), 'jadePond')
    rockEdge(T, points, 0.05, 0.022)
  }
  pool([[0.98, 0.02], [1.09, 0.03], [1.12, 0.2], [1.1, 0.36], [1.0, 0.44], [0.94, 0.36], [0.95, 0.18]])
  pool([[-0.28, -0.84], [-0.1, -0.86], [0.0, -0.74], [-0.02, -0.58], [-0.18, -0.52], [-0.3, -0.64]])
  lotusPads(T, 0.018, [[1.07, 0.09, 0.02], [1.04, 0.36, 0.022], [-0.22, -0.78, 0.022], [-0.17, -0.81, 0.018], [-0.06, -0.62, 0.022]], [[1.06, 0.1, 1.1], [-0.2, -0.79, 1.2]])
  const koi = (Base, y, [cx, cz, rx, rz, phase, dir, t]) => {
    const motion = { type: 'swim', cx, cz, rx, rz, phase, dir, laps: 1, ms: 20000 }
    const { x, z } = swimPose(motion, 0)
    const K = Base.rig([x, y + 0.001, z], motion)
    K.fine(ball(0.011, 8, 6), t, [0, 0, 0], [0, 0, 0], [1.9, 0.4, 0.8])
    K.fine(cone(0.008, 0.015, 4).rotateZ(Math.PI / 2), t, [-0.024, 0, 0], [0, 0, 0], [1, 0.4, 1])
  }
  for (const k of [[1.03, 0.22, 0.03, 0.08, 0.3, 1, 'rose'], [1.03, 0.22, 0.03, 0.08, 3.4, 1, 'white'], [-0.15, -0.69, 0.07, 0.06, 0.4, -1, 'rose'], [-0.15, -0.69, 0.07, 0.06, 2.5, -1, 'gold'], [-0.15, -0.69, 0.07, 0.06, 4.6, -1, 'white']]) koi(T, 0.018, k)
  for (const k of [[-0.68, 1.29, 0.12, 0.05, 0.2, 1, 'rose'], [-0.68, 1.29, 0.12, 0.05, 2.3, 1, 'monk'], [-0.68, 1.29, 0.12, 0.05, 4.4, 1, 'white']]) koi(L, WATER, k)

  // 庭院：銅香爐（香煙裊裊）、小石塔、石碑、石燈籠、太湖石與花圃
  templeCenser(T, [-0.18, -0.12])
  for (const [dx, laps] of [[0, 2], [0.012, 3]]) {
    const S = T.rig([-0.18 + dx, 0.28, -0.12], { type: 'drift', height: 0.22, laps, grow: 1.2 })
    S.fine(ball(0.016, 8, 6), 'steam', [0, 0, 0], [0, 0, 0], [1, 1.3, 1])
    S.fine(ball(0.012, 8, 6), 'steam', [0.01, 0.035, 0.004])
  }
  stoneStupa(T, [-0.34, -0.42], 1.05)
  stele(T, [0.3, 0.24])
  for (const [x, z] of [[-0.32, 0.2], [0.02, 0.5]]) hexLantern(T, [x, z], 0.8)
  const bed = (points) => T.fine(gardenSlab(points, 0.02), 'lawn')
  bed([[-1.16, -0.86], [-0.94, -1.1], [-0.72, -1.1], [-0.7, -0.9], [-0.9, -0.86]])
  broadTree(T, [-0.93, -0.965], 0.7)
  azalea(T, [-0.76, -0.93], 0.5)
  bed([[-1.17, 0.54], [-0.94, 0.54], [-0.92, 0.74], [-1.17, 0.74]])
  ancientPine(T, [-1.04, 0.655], 0.8, 0.6)
  bed([[0.86, -1.1], [1.0, -1.0], [1.16, -0.82], [1.14, -0.62], [0.98, -0.64], [0.88, -0.86]])
  ancientPine(T, [1.04, -0.88], 0.85, 2.4)
  taihuRock(T, [1.05, -0.65], 0.42, 0.4)
  taihuRock(T, [-0.31, -0.89], 0.3, 0)
  bed([[0.28, 0.54], [0.4, 0.62], [0.42, 0.72], [0.2, 0.73], [0.17, 0.62]])
  ancientPine(T, [0.31, 0.64], 0.55, 0.2)
  azalea(T, [0.38, 0.7], 0.45, 'blossom')
  azalea(T, [0.93, 0.6], 0.6)
  azalea(T, [-0.44, 0.7], 0.4, 'petal')
  azalea(T, [-0.38, -0.95], 0.45)

  // 碼頭：石獅、香案、告示牌、石碑、垂柳與盆栽
  for (const s of [-1, 1]) guardLion(T, [GX + s * 0.2, 0.99])
  offeringTable(T, [-0.58, 0.98])
  offeringTable(T, [0.28, 0.96])
  noticeBoard(T, [0.62, 0.95])
  for (const x of [0.8, 0.92]) stele(T, [x, 0.95])
  weepingWillow(T, [-1.23, 0.985], 0.72)
  weepingWillow(T, [-0.76, 0.96], 0.8)
  for (const [x, z, f] of [[0.45, 0.88, null], [1.1, 0.98, 'blossom'], [1.32, -0.02, 'petal'], [1.3, -0.56, null], [-0.1, -1.27, null], [0.59, -1.27, 'blossom']]) pottedPlant(T, [x, z], 1.25, f, 'slate')
  for (const [x, z, s, f] of [
    [1.2, 0.72, 0.7, null], [1.09, 0.8, 0.55, 'petal'], [1.15, -1.16, 0.7, 'petal'], [1.26, -1.06, 0.6, null], [-1.16, -1.1, 0.65, 'petal'], [-1.26, -0.98, 0.6, null], [1.21, 1.08, 0.6, null], [1.33, 1.24, 0.5, 'blossom'],
  ]) azalea(T, [x, z], s, f)
  standingStones(T, [1.34, 1.1], 0.6, 2)
  standingStones(T, [-1.06, -1.24], 0.6, 4)
  cherryTree(T, [1.31, -1.28], 0.75)
  cherryTree(T, [-1.3, -1.28], 0.75)
  cherryTree(T, [1.32, 0.86], 0.7)
  // 牆外的草地花帶：沿右牆、後牆與大殿外側，修剪過的灌木與花叢
  for (const [x, z, w, d] of [[1.29, 0.26, 0.1, 0.36], [1.29, -0.82, 0.1, 0.34], [-0.5, -1.27, 0.72, 0.1], [0.78, -1.27, 0.3, 0.1], [-1.32, -0.62, 0.12, 0.44]]) {
    T.fine(rbox(w, 0.016, d, 0.006), 'taihu', [x, 0.006, z])
    T.fine(rbox(w - 0.018, 0.012, d - 0.018, 0.005), 'lawn', [x, 0.012, z])
    const count = Math.round(Math.max(w, d) / 0.105)
    for (let i = 0; i < count; i += 1) {
      const t = (i + 0.5) / count - 0.5
      azalea(T, w > d ? [x + t * w, z] : [x, z + t * d], 0.52, [null, 'blossom', null, 'petal'][i % 4])
    }
  }
  // 僧人（橘色僧袍）、香客與遊人
  people(T, [
    [-0.2, 0.12, FLOOR, 'monk'], [-0.06, 0.24, FLOOR, 'slate'], [-0.3, 0.4, FLOOR, 'monk'], [0.12, 0.1, FLOOR, 'jade'], [-0.04, -0.3, FLOOR, 'monk'], [0.24, 0.42, FLOOR, 'slate'],
    [GX, 1.02, 0, 'slate'], [0.42, 1.0, 0], [1.1, 1.2, 0, 'jade'], [1.36, 0.2, 0, 'slate'], [1.4, -0.52, 0], [-1.36, 0.16, 0, 'monk'], [0.0, -1.36, 0, 'slate'],
  ])
}

// ---------- 都市飯店：轉角 L 形高層飯店 ----------
// 參考使用者提供的等角插畫：兩翼沿後方（−z）與左側（−x）排開，內角切斜面朝右前方；兩翼之間是斜向的大門廳與金色雨棚，
// 門前落客車道環抱轉角的噴水池綠島；馬路沿 +z 與 +x 兩邊、在右前角相接。屋頂有泳池、涼亭躺椅、頂樓酒吧與木棚架餐廳
// 多邊形往外（d < 0 往內）平移 d：每個角用斜接，轉角連續不斷開；輪廓依「後 → 右 → 前 → 左」的順序
function offsetPolygon(points, d) {
  const normal = ([x1, z1], [x2, z2]) => {
    const len = Math.hypot(x2 - x1, z2 - z1)
    return [(z2 - z1) / len, -(x2 - x1) / len]
  }
  return points.map((p, i) => {
    const [ax, az] = normal(points[(i + points.length - 1) % points.length], p)
    const [bx, bz] = normal(p, points[(i + 1) % points.length])
    const k = d / (1 + ax * bx + az * bz)
    return [p[0] + (ax + bx) * k, p[1] + (az + bz) * k]
  })
}
// 多邊形第 i 面牆的座標：原點在牆面中央、+z 朝外，另外回傳牆長
function wallOf(L, points, i, y = 0) {
  const [[x1, z1], [x2, z2]] = [points[i], points[(i + 1) % points.length]]
  const w = Math.hypot(x2 - x1, z2 - z1)
  return [placed(L, [(x1 + x2) / 2, y, (z1 + z2) / 2], Math.atan2(z2 - z1, -(x2 - x1))), w]
}
// 一格客房窗：古銅色窗框、透著燈光的房間、窗簾與床；(x, y) 為左下角
function suiteWindow(F, x, y, w, h, seed, { bed = true, mullions = 1 } = {}) {
  const lit = (seed * 7 + (seed >> 2) * 3) % 5 < 3
  F.fine(box(w, h, 0.008), 'bronzeDeep', [x + w / 2, y + h / 2, 0.002])
  F.fine(box(w - 0.012, h - 0.014, 0.011), lit ? 'suiteLit' : 'suiteDim', [x + w / 2, y + h / 2, 0.002])
  const side = seed % 2 ? 1 : -1
  F.fine(box(w * 0.2, h - 0.016, 0.013), 'linen', [x + w / 2 + side * (w * 0.4 - 0.008), y + h / 2, 0.002])
  if (bed) F.fine(box(w * 0.42, h * 0.14, 0.013), 'linen', [x + w / 2 - side * w * 0.1, y + h * 0.16, 0.002])
  for (let i = 1; i <= mullions; i += 1) F.fine(box(0.005, h - 0.01, 0.016), 'bronzeDeep', [x + (w * i) / (mullions + 1), y + h / 2, 0.002])
  F.fine(box(w - 0.01, 0.004, 0.018), 'bronze', [x + w / 2, y + h * 0.32, 0.002])
}
// 一面客房外牆：zones 由左到右，grid 為石柱窗格、glass 為整片轉角玻璃、louver 為直條格柵
function suiteWall(F, w, floors, h, zones, seed = 1) {
  const fixed = zones.reduce((sum, [, size]) => sum + (size ?? 0), 0)
  let x = -w / 2
  zones.forEach(([type, size], zone) => {
    const width = size ?? w - fixed
    if (type === 'louver') {
      F.fine(box(width, floors * h, 0.012), 'bronzeDeep', [x + width / 2, (floors * h) / 2, 0.008])
      const count = Math.round(width / 0.014)
      for (let i = 0; i < count; i += 1) F.fine(box(0.006, floors * h, 0.012), 'bronze', [x + (width / count) * (i + 0.5), (floors * h) / 2, 0.018])
    } else {
      const bays = type === 'glass' ? 1 : Math.max(1, Math.round(width / 0.145))
      const bay = width / bays
      for (let i = 0; i < bays; i += 1) for (let f = 0; f < floors; f += 1) {
        suiteWindow(F, x + bay * i + 0.004, f * h + 0.01, bay - 0.008, h - 0.014, seed * 11 + zone * 5 + i * 3 + f * 4 + ((i * f) % 3), { mullions: type === 'glass' ? Math.max(1, Math.round(width / 0.085) - 1) : 1 })
      }
      if (type === 'grid') for (let i = 0; i <= bays; i += 1) F.fine(box(0.026, floors * h, 0.026), 'limestone', [Math.min(w / 2 - 0.008, Math.max(-w / 2 + 0.008, x + bay * i)), (floors * h) / 2, 0.008])
    }
    x += width
  })
}
// 裙樓外牆：粗石柱與兩層高的落地窗，柱上有暖色壁燈
function podiumWall(F, w, h, seed = 0) {
  const bays = Math.max(1, Math.round(w / 0.17))
  const bay = w / bays
  for (let i = 0; i < bays; i += 1) {
    const x = -w / 2 + bay * (i + 0.5)
    const [gw, gh] = [bay - 0.04, h - 0.045]
    F.fine(box(gw, gh, 0.01), 'bronzeDeep', [x, gh / 2 + 0.012, 0.002])
    for (const [y, tall, k] of [[0.016, gh * 0.54, 0], [gh * 0.54 + 0.032, gh * 0.4, 1]]) {
      F.fine(box(gw - 0.012, tall, 0.013), (i + k + seed) % 4 ? 'suiteLit' : 'suiteDim', [x, y + tall / 2, 0.002])
      for (const t of [-0.25, 0, 0.25]) F.fine(box(0.004, tall, 0.017), 'bronzeDeep', [x + gw * t, y + tall / 2, 0.002])
    }
    F.fine(box(gw - 0.01, 0.004, 0.018), 'bronze', [x, gh * 0.4, 0.002])
  }
  for (let i = 0; i <= bays; i += 1) {
    const x = Math.min(w / 2 - 0.012, Math.max(-w / 2 + 0.012, -w / 2 + bay * i))
    F.fine(box(0.044, h, 0.03), 'limestone', [x, h / 2, 0.006])
    F.fine(box(0.008, 0.026, 0.01), 'lamp', [x, 0.12, 0.026])
  }
}
// 玻璃欄杆：玻璃板、金屬扶手與立柱；points 為折線
function glassRail(L, points, y, h = 0.045) {
  for (let i = 1; i < points.length; i += 1) {
    const [[x1, z1], [x2, z2]] = [points[i - 1], points[i]]
    const w = Math.hypot(x2 - x1, z2 - z1)
    const R = placed(L, [(x1 + x2) / 2, y, (z1 + z2) / 2], -Math.atan2(z2 - z1, x2 - x1))
    R.fine(box(w, h - 0.008, 0.003), 'railGlass', [0, h / 2, 0])
    R.fine(box(w, 0.005, 0.007), 'bronze', [0, h, 0])
    const count = Math.max(1, Math.round(w / 0.12))
    for (let k = 0; k <= count; k += 1) R.fine(box(0.004, h, 0.005), 'bronze', [-w / 2 + (w / count) * k, h / 2, 0])
  }
}
// 樹籬：修剪過的長條綠籬，頂上鋪一層細葉（flower 為點綴的花色）
const hedgeRow = tagged('prop', function hedgeRow(L, [x1, z1], [x2, z2], y = 0, h = 0.045, d = 0.05, flower = null) {
  const w = Math.hypot(x2 - x1, z2 - z1)
  const H = placed(L, [(x1 + x2) / 2, y, (z1 + z2) / 2], -Math.atan2(z2 - z1, x2 - x1))
  H.fine(box(w, 0.012, d + 0.014), 'limestone', [0, 0.006, 0])
  H.fine(rbox(w - 0.006, h, d, 0.012), 'moss', [0, h / 2 + 0.008, 0])
  const count = Math.max(2, Math.round(w / 0.026))
  for (let i = 0; i < count; i += 1) for (const s of [-1, 1]) {
    H.fine(ball(0.015, 6, 4), flower && (i + (s > 0 ? 1 : 0)) % 3 === 0 ? flower : i % 2 ? 'sage' : 'moss', [-w / 2 + (w / count) * (i + 0.5), h + 0.006 + ((i * 5) % 3) * 0.003, s * d * 0.24], [0, i, 0], [1.1, 0.8, 1.1])
  }
})
// 行道樹：方形樹穴、細樹幹、分枝與蓬鬆的圓樹冠；pot 為真時種在方形花盆裡（屋頂）
const cityTree = tagged('prop', function cityTree(L, [x, z], size = 1, y = 0, pot = false) {
  const s = size
  if (pot) L.fine(rbox(0.07 * s, 0.05 * s, 0.07 * s, 0.006), 'limestone', [x, y + 0.025 * s, z])
  else {
    L.fine(box(0.1, 0.01, 0.1), 'limestone', [x, y + 0.005, z])
    L.fine(rbox(0.084, 0.022, 0.084, 0.01), 'moss', [x, y + 0.012, z])
  }
  const T = placed(L, [x, y, z], x * 7 + z * 3)
  T.fine(taperTube(smoothLine([[0, 0, 0], [0.006 * s, 0.08 * s, 0], [0, 0.17 * s, 0]], 5), (t) => (0.011 - 0.004 * t) * s, { sides: 6 }), 'bark')
  for (const [dx, dy, dz, r, count] of [[0.035, 0.18, 0.02, 0.055, 13], [-0.035, 0.19, 0.022, 0.052, 13], [0, 0.185, -0.04, 0.052, 13], [0, 0.25, 0, 0.05, 15]]) {
    T.fine(taperTube(smoothLine([[0, 0.11 * s, 0], [dx * 0.5 * s, 0.15 * s, dz * 0.5 * s], [dx * s, dy * s, dz * s]], 4), () => 0.004 * s, { sides: 4 }), 'bark')
    foliage(T, [dx * s, dy * s, dz * s], [r * s, 0.034 * s, r * s], count, 0.022 * s, ['moss', 'sage', 'willowLeaf', 'moss'], count + dx * 40)
  }
})
// 轎車：低矮流線車身、玻璃座艙、輪胎與車燈；車頭朝 angle 方向，drive 同 car()
const sedan = tagged('vehicle', function sedan(L, [x, z], angle = 0, token = 'pearl', drive = null, y = 0) {
  // drive 為 [最小, 最大] 時沿直線來回；也可直接給一段動作（例如沿著整圈馬路的 track）
  const base = drive ? L.rig([x, y, z], drive.type ? drive : driving(angle, drive)) : placed(L, [x, y, z])
  const V = placed(base, [0, 0, 0], angle)
  if (token === 'taxi') V.fine(box(0.016, 0.01, 0.03), 'lamp', [-0.01, 0.081, 0])
  const side = (list) => {
    const shape = new Shape(new CatmullRomCurve3(list.map(([a, b]) => v3(a, b, 0)), true, 'centripetal').getPoints(36).map((p) => new Vector2(p.x, p.y)))
    return (w) => new ExtrudeGeometry(shape, { depth: w - 0.012, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.003, bevelSegments: 2 }).translate(0, 0, -(w - 0.012) / 2)
  }
  V.fine(side([[-0.112, 0.014], [-0.116, 0.034], [-0.108, 0.045], [-0.05, 0.05], [0.04, 0.048], [0.1, 0.038], [0.114, 0.028], [0.112, 0.014], [0, 0.011]])(0.088), token)
  V.fine(side([[-0.086, 0.044], [-0.05, 0.068], [-0.01, 0.072], [0.025, 0.066], [0.062, 0.044], [-0.01, 0.042]])(0.074), 'autoGlass')
  V.fine(side([[-0.052, 0.067], [-0.04, 0.0725], [-0.008, 0.0755], [0.018, 0.071], [0.022, 0.067], [-0.01, 0.068]])(0.068), token)
  for (const s of [-1, 1]) {
    for (const wx of [-0.068, 0.068]) {
      V.fine(cyl(0.0175, 0.0175, 0.012, 14).rotateX(Math.PI / 2), 'bronzeDeep', [wx, 0.0175, s * 0.041])
      V.fine(cyl(0.01, 0.01, 0.014, 10).rotateX(Math.PI / 2), 'rockLight', [wx, 0.0175, s * 0.0415])
    }
    V.fine(box(0.006, 0.007, 0.018), 'lamp', [0.112, 0.032, s * 0.027])
    V.fine(box(0.006, 0.007, 0.02), 'lanternRed', [-0.115, 0.036, s * 0.027])
    V.fine(box(0.008, 0.006, 0.01), token, [0.042, 0.052, s * 0.044])
  }
})
// 街燈：細高燈桿與往馬路伸的燈臂（arm 為燈臂方向）
const streetLight = tagged('prop', function streetLight(L, [x, z], arm = 0) {
  const T = placed(L, [x, 0, z], arm)
  T.fine(cyl(0.011, 0.013, 0.018, 8), 'bronzeDeep', [0, 0.009, 0])
  T.fine(cyl(0.0045, 0.007, 0.34, 8), 'bronzeDeep', [0, 0.17, 0])
  T.fine(box(0.07, 0.006, 0.008), 'bronzeDeep', [0.032, 0.34, 0])
  T.fine(box(0.034, 0.006, 0.014), 'lamp', [0.054, 0.335, 0])
})
// 躺椅（頭朝 angle 方向，椅背微微立起）
const sunbed = tagged('prop', function sunbed(L, [x, z], angle, y) {
  const T = placed(L, [x, y, z], angle)
  T.fine(box(0.075, 0.008, 0.034), 'teak', [-0.012, 0.011, 0])
  T.fine(rbox(0.07, 0.009, 0.031, 0.003), 'linen', [-0.012, 0.018, 0])
  T.fine(rbox(0.036, 0.009, 0.031, 0.003), 'linen', [0.036, 0.028, 0], [0, 0, 0.7])
})
// 池畔涼亭：木框、白色布幔與裡面的大躺床
const cabana = tagged('prop', function cabana(L, [x, z], angle, y, size = 1) {
  const T = placed(L, [x, y, z], angle)
  const [w, h] = [0.12 * size, 0.125 * size]
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    T.fine(box(0.008, h, 0.008), 'teak', [(sx * w) / 2, h / 2, (sz * w) / 2])
    T.fine(cyl(0.007, 0.004, h * 0.8, 6), 'linen', [sx * (w / 2 - 0.01), h * 0.56, sz * (w / 2 - 0.01)])
  }
  T.fine(box(w + 0.02, 0.01, w + 0.02), 'teak', [0, h, 0])
  T.fine(rbox(w + 0.004, 0.012, w + 0.004, 0.004), 'linen', [0, h + 0.008, 0])
  T.fine(rbox(w * 0.74, 0.022, w * 0.74, 0.005), 'linen', [0, 0.016, 0])
  for (const s of [-1, 1]) T.fine(rbox(0.014, 0.016, w * 0.28, 0.004), 'dusty', [-w * 0.28, 0.034, s * w * 0.18])
})
// 木棚架：四柱與一排木條
const timberPergola = tagged('prop', function timberPergola(L, [x, z], w, d, y, h = 0.13) {
  const T = placed(L, [x, y, z])
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) T.fine(box(0.01, h, 0.01), 'teak', [sx * (w / 2 - 0.012), h / 2, sz * (d / 2 - 0.012)])
  for (const s of [-1, 1]) T.fine(box(w, 0.012, 0.01), 'teak', [0, h, s * (d / 2 - 0.012)])
  const count = Math.round(w / 0.024)
  for (let i = 0; i <= count; i += 1) T.fine(box(0.007, 0.01, d + 0.02), 'teak', [-w / 2 + (w / count) * i, h + 0.01, 0])
})
// 露台沙發組：沙發、單椅與茶几
const loungeSet = tagged('prop', function loungeSet(L, [x, z], angle, y) {
  const T = placed(L, [x, y, z], angle)
  T.fine(rbox(0.082, 0.018, 0.032, 0.005), 'linen', [0, 0.014, -0.036])
  T.fine(rbox(0.082, 0.022, 0.01, 0.004), 'linen', [0, 0.027, -0.05])
  T.fine(rbox(0.03, 0.018, 0.03, 0.005), 'dusty', [-0.022, 0.014, 0.036])
  T.fine(rbox(0.03, 0.018, 0.03, 0.005), 'dusty', [0.024, 0.014, 0.036])
  T.fine(rbox(0.042, 0.007, 0.022, 0.003), 'teak', [0, 0.014, 0])
})
// 餐桌椅：小圓桌與兩張椅子
function drawCafeTable(L, [x, z], angle, y) {
  const T = placed(L, [x, y, z], angle)
  T.fine(cyl(0.021, 0.021, 0.005, 14), 'linen', [0, 0.034, 0])
  T.fine(cyl(0.003, 0.009, 0.034, 6), 'bronzeDeep', [0, 0.017, 0])
  T.fine(ball(0.005, 6, 4), 'blossom', [0, 0.041, 0])
  for (const s of [-1, 1]) {
    T.fine(rbox(0.022, 0.006, 0.024, 0.002), 'teak', [s * 0.038, 0.02, 0])
    T.fine(box(0.004, 0.026, 0.024), 'teak', [s * 0.049, 0.033, 0])
    T.fine(box(0.016, 0.018, 0.018), 'bronzeDeep', [s * 0.038, 0.009, 0])
  }
}
const cafeTable = tagged('prop', drawCafeTable)
// 行李：立著的行李箱
const suitcase = tagged('prop', function suitcase(L, [x, z], token, y) {
  L.fine(rbox(0.018, 0.028, 0.011, 0.003), token, [x, y + 0.017, z])
  L.fine(box(0.01, 0.014, 0.003), 'bronzeDeep', [x, y + 0.037, z])
})

function hotel(b) {
  const ground = plinth(b, '都市飯店', 3.0, 1.5, { ornate: 0 })
  b.outline = 'soft'
  const L = { ...ground, add: ground.fine, strut: (from, to, radius, token, _outline, segments) => ground.strut(from, to, radius, token, false, segments) }
  const arc = (cx, cz, r, from, to, n = 8) => Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n
    return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]
  })
  // ---- 地面：整片路面 → 落客車道鋪石 → 抬高的人行道（建築這側）與轉角綠島 ----
  const E = 1.46
  const [C, S] = [1.1, 0.034] // 路緣位置、人行道高度
  const ROAD = (E + C) / 2 // 兩條馬路的中線
  L.fine(roundedSlab(E * 2, 0.16, 0.012), 'asphalt')
  L.fine(flatSlab([[-0.5, -0.5], [C, -0.5], [C, 0.3], [0.3, C], [-0.5, C]], 0.0135), 'taihu')
  const SIDE = [
    ...arc(-E + 0.16, -E + 0.16, 0.16, Math.PI, Math.PI * 1.5), [C, -E], ...arc(C - 0.08, -0.5, 0.08, 0, HALF), [0.24, -0.42],
    ...arc(0.24, -0.28, 0.14, -HALF, -Math.PI * 0.75, 4), ...arc(-0.28, 0.24, 0.14, -Math.PI * 0.75, -Math.PI, 4), ...arc(-0.5, C - 0.08, 0.08, 0, HALF), [-E, C],
  ]
  const ISLAND = [...arc(0.37, 0.37, 0.37, Math.PI, Math.PI * 1.5), ...arc(C - 0.08, 0.08, 0.08, -HALF, 0), ...arc(C - 0.16, C - 0.16, 0.16, 0, HALF), ...arc(0.08, C - 0.08, 0.08, HALF, Math.PI)]
  for (const shape of [SIDE, ISLAND]) {
    L.fine(flatSlab(shape, S - 0.004), 'rockLight')
    L.fine(flatSlab(offsetPolygon(shape, -0.012), S), 'pavement')
  }
  // 鋪面接縫：車道扇形石縫與人行道方格
  for (const r of [0.44, 0.53, 0.62]) {
    const line = arc(0.37, 0.37, r, Math.PI, Math.PI * 1.5, 14)
    for (let i = 1; i < line.length; i += 1) {
      const [[x1, z1], [x2, z2]] = [line[i - 1], line[i]]
      L.fine(box(Math.hypot(x2 - x1, z2 - z1), 0.002, 0.004), 'joint', [(x1 + x2) / 2, 0.0135, (z1 + z2) / 2], [0, -Math.atan2(z2 - z1, x2 - x1), 0])
    }
  }
  for (let i = 0; i < 16; i += 1) {
    const t = 0.42 + i * 0.045
    if (t < 1.08) for (const swap of [false, true]) L.fine(box(swap ? 0.003 : 0.34, 0.002, swap ? 0.34 : 0.003), 'joint', swap ? [t, 0.0135, -0.21] : [-0.21, 0.0135, t])
  }
  for (let t = -1.38; t < 1.08; t += 0.11) {
    if (t < -0.52) L.fine(box(0.003, 0.002, 0.32), 'joint', [t, S, 0.92])
    if (t < -0.52) L.fine(box(0.24, 0.002, 0.003), 'joint', [0.96, S, t])
    if (t > 0.06) {
      const cut = Math.max(0, 0.38 - Math.sqrt(Math.max(0, 0.37 ** 2 - Math.max(0, 0.37 - t) ** 2)))
      L.fine(box(1.07 - cut - 0.03, 0.002, 0.003), 'joint', [(1.07 + cut + 0.03) / 2, S, t])
      L.fine(box(0.003, 0.002, 1.07 - cut - 0.03), 'joint', [t, S, (1.07 + cut + 0.03) / 2])
    }
  }
  // 車道線與四道斑馬線（落客車道兩側、轉角兩側）
  for (const alongX of [true, false]) {
    dashes(L, ROAD, -1.36, -0.96, alongX)
    dashes(L, ROAD, -0.4, 0.6, alongX)
    for (const t of [-0.66, 0.82]) zebra(L, alongX ? [t, ROAD] : [ROAD, t], alongX, E - C)
  }

  // ---- 建築 ----
  const T = placed(L, [0, S, 0])
  const [O, N, X] = [-1.19, -0.6, 0.66] // 外牆、內牆、翼端
  const TOWER = [[O, O], [X, O], [X, N], [N + 0.13, N], [N, N + 0.13], [N, X], [O, X]]
  const PODIUM = [[O - 0.03, O - 0.03], [X + 0.16, O - 0.03], [X + 0.16, N + 0.03], [N + 0.03, N + 0.03], [N + 0.03, X + 0.03], [O - 0.03, X + 0.03]]
  const PH = 0.27
  T.fine(flatSlab(PODIUM, PH), 'bronzeDeep')
  for (let i = 0; i < PODIUM.length; i += 1) podiumWall(...((w) => [w[0], w[1], PH, i])(wallOf(T, PODIUM, i)))
  T.fine(flatSlab(offsetPolygon(PODIUM, 0.022), 0.022), 'limestone', [0, PH - 0.012, 0])
  T.fine(flatSlab(offsetPolygon(PODIUM, 0.014), 0.018), 'rockLight')
  // 客房五層：轉角玻璃、直條格柵、石柱窗格，每層一圈石材樓板線
  const [FLOORS, FH, Y1] = [5, 0.128, PH + 0.01]
  T.fine(flatSlab(TOWER, FLOORS * FH), 'limestone', [0, Y1, 0])
  const ENDS = { 1: [['glass', 0.24], ['louver', 0.085], ['glass']], 2: [['grid'], ['glass', 0.17]], 3: [['glass']], 4: [['glass', 0.17], ['grid']], 5: [['glass'], ['louver', 0.085], ['glass', 0.24]] }
  for (let i = 0; i < TOWER.length; i += 1) {
    const [F, w] = wallOf(T, TOWER, i, Y1)
    suiteWall(F, w, FLOORS, FH, ENDS[i] ?? [['grid']], i + 1)
  }
  for (let f = 1; f <= FLOORS; f += 1) T.fine(flatSlab(offsetPolygon(TOWER, f === FLOORS ? 0.034 : 0.02), f === FLOORS ? 0.02 : 0.01), 'limestone', [0, Y1 + f * FH - 0.008, 0])
  // 頂層套房：兩端往內退縮成露台
  const Y2 = Y1 + FLOORS * FH + 0.012
  const BACK = 0.23
  const SUITE = [[O + 0.03, O + 0.03], [X - BACK, O + 0.03], [X - BACK, N - 0.02], [N + 0.12, N - 0.02], [N - 0.02, N + 0.12], [N - 0.02, X - BACK], [O + 0.03, X - BACK]]
  const SH = 0.13
  T.fine(flatSlab(SUITE, SH), 'bronzeDeep', [0, Y2, 0])
  for (let i = 0; i < SUITE.length; i += 1) {
    const [F, w] = wallOf(T, SUITE, i, Y2)
    suiteWall(F, w, 1, SH, [['grid']], i + 9)
  }
  const Y3 = Y2 + SH
  T.fine(flatSlab(offsetPolygon(SUITE, 0.05), 0.024), 'bronze', [0, Y3 - 0.006, 0])
  T.fine(flatSlab(offsetPolygon(SUITE, 0.035), 0.006), 'pavement', [0, Y3 + 0.016, 0])
  const R = Y3 + 0.022 // 屋頂地面
  const EDGE = offsetPolygon(SUITE, 0.036)
  glassRail(T, [...EDGE, EDGE[0]], R, 0.045)
  // 兩端露台：玻璃欄杆、綠籬、沙發、涼亭與盆樹
  const A = Y2 // 露台地面
  const LIP = offsetPolygon(TOWER, 0.02)
  glassRail(T, [[X - BACK + 0.04, LIP[1][1]], LIP[1], LIP[2], [X - BACK + 0.04, LIP[2][1]]], A)
  glassRail(T, [[LIP[5][0], X - BACK + 0.04], LIP[5], LIP[6], [LIP[6][0], X - BACK + 0.04]], A)
  hedgeRow(T, [0.62, -1.02], [0.62, -0.68], A, 0.026, 0.034)
  hedgeRow(T, [-1.02, 0.62], [-0.68, 0.62], A, 0.026, 0.034)
  for (const z of [-0.99, -0.81]) loungeSet(T, [0.53, z], -HALF, A)
  cityTree(T, [0.6, -1.12], 0.5, A, true)
  cityTree(T, [0.57, -0.63], 0.42, A, true)
  cabana(T, [-1.09, 0.54], 0, A, 0.8)
  loungeSet(T, [-0.92, 0.53], Math.PI, A)
  loungeSet(T, [-0.78, 0.53], Math.PI, A)
  cityTree(T, [-0.65, 0.57], 0.46, A, true)

  // ---- 屋頂：泳池、涼亭、躺椅、頂樓酒吧與木棚架餐廳 ----
  const pool = (w, h, d) => rbox(w, h, d, 0.005)
  T.fine(pool(0.25, 0.024, 0.68), 'limestone', [-0.765, R + 0.012, 0.03])
  T.fine(box(0.218, 0.006, 0.648), 'lagoon', [-0.765, R + 0.0225, 0.03])
  for (let i = 0; i < 3; i += 1) T.fine(box(0.05, 0.004, 0.026), 'poolStep', [-0.84, R + 0.0245, -0.28 + i * 0.03])
  for (let i = 0; i < 3; i += 1) cabana(T, [-1.09, -0.32 + i * 0.2], 0, R)
  for (let i = 0; i < 6; i += 1) sunbed(T, [-0.95, -0.27 + i * 0.105], Math.PI, R)
  for (let i = 0; i < 4; i += 1) sunbed(T, [-0.85 + i * 0.055, -0.4], HALF, R)
  cityTree(T, [-1.09, 0.33], 0.55, R, true)
  hedgeRow(T, [-1.03, 0.4], [-0.68, 0.4], R, 0.024, 0.03)
  // 頂樓酒吧：石牆、敞開的吧台、落地玻璃與挑出的大屋頂
  const [bx, bz, bw, bd, bh] = [-0.68, -0.98, 0.94, 0.3, 0.155]
  const K = placed(T, [bx, R, bz])
  K.fine(box(bw, bh, bd), 'limestone', [0, bh / 2, 0])
  const front = bd / 2
  K.fine(box(0.3, bh - 0.03, 0.008), 'bronzeDeep', [-0.02, (bh - 0.03) / 2, front])
  K.fine(box(0.28, bh - 0.05, 0.011), 'suiteLit', [-0.02, (bh - 0.03) / 2, front])
  for (const y of [0.06, 0.085, 0.11]) {
    K.fine(box(0.24, 0.003, 0.02), 'teak', [-0.02, y, front + 0.004])
    for (let i = 0; i < 11; i += 1) K.fine(box(0.007, 0.012 + (i % 3) * 0.002, 0.007), ['ginkgo', 'rose', 'jade', 'linen'][(i + Math.round(y * 200)) % 4], [-0.13 + i * 0.022, y + 0.008, front + 0.009])
  }
  K.fine(box(0.27, 0.04, 0.03), 'teak', [-0.02, 0.02, front + 0.075])
  K.fine(box(0.285, 0.006, 0.042), 'linen', [-0.02, 0.043, front + 0.075])
  for (let i = 0; i < 6; i += 1) {
    K.fine(cyl(0.009, 0.009, 0.006, 8), 'dusty', [-0.13 + i * 0.044, 0.03, front + 0.118])
    K.fine(cyl(0.0025, 0.006, 0.028, 5), 'bronzeDeep', [-0.13 + i * 0.044, 0.014, front + 0.118])
  }
  const [G0, gw] = [placed(K, [0, 0, front]), 0.081]
  for (let i = 0; i < 4; i += 1) suiteWindow(G0, 0.142 + i * gw, 0.006, gw - 0.003, bh - 0.022, [0, 3, 5, 8][i], { bed: false })
  const end = placed(K, [bw / 2, 0, 0], HALF)
  for (let i = 0; i < 3; i += 1) suiteWindow(end, -0.14 + i * 0.094, 0.006, 0.09, bh - 0.022, i * 5, { bed: false })
  K.fine(box(0.05, 0.1, 0.008), 'bronze', [-0.32, 0.05, front + 0.002])
  K.fine(box(bw + 0.06, 0.018, bd + 0.12), 'bronze', [0.02, bh + 0.006, 0.04])
  K.fine(box(bw + 0.036, 0.008, bd + 0.096), 'rockLight', [0.02, bh + 0.018, 0.04])
  // 空調機組
  K.fine(box(0.26, 0.034, 0.15), 'taihu', [0.05, bh + 0.036, 0])
  for (const dx of [-0.08, 0, 0.08]) {
    K.fine(cyl(0.032, 0.032, 0.004, 16), 'bronzeDeep', [0.05 + dx, bh + 0.054, 0])
    for (const a of [0, 1.05, 2.1]) K.fine(box(0.058, 0.003, 0.007), 'rockLight', [0.05 + dx, bh + 0.057, 0], [0, a, 0])
  }
  for (const x of [-1.07, -0.98]) pottedPlant(placed(T, [0, R, 0]), [x, -0.78], 1.15, null, 'limestone')
  timberPergola(T, [0.06, -0.97], 0.34, 0.26, R)
  for (const [x, z, a] of [[-0.03, -1.03, 0], [0.12, -1.03, 0], [-0.03, -0.91, 0], [0.12, -0.91, 0], [0.32, -0.98, HALF], [0.32, -0.82, HALF], [0.18, -0.72, 0], [0.02, -0.72, 0]]) cafeTable(T, [x, z], a, R)
  loungeSet(T, [-0.2, -0.72], Math.PI, R)
  cityTree(T, [0.36, -1.1], 0.5, R, true)
  pottedPlant(placed(T, [0, R, 0]), [0.36, -0.68], 1, null, 'limestone')

  // ---- 大門廳（斜向）：落地玻璃、旋轉門、金色雨棚，屋頂是空中花園 ----
  const LOBBY = [[N, N], [0.1, N], [0.1, N + 0.04], [N + 0.04, 0.1], [N, 0.1]]
  const LH = 0.235
  T.fine(flatSlab(LOBBY, LH), 'limestone')
  T.fine(flatSlab(offsetPolygon(LOBBY, 0.018), 0.02), 'limestone', [0, LH, 0])
  const [D, dw] = wallOf(T, LOBBY, 2) // 門面座標：+z 朝轉角廣場
  const glassW = dw - 0.1
  D.fine(box(glassW, LH - 0.03, 0.01), 'bronzeDeep', [0, (LH - 0.03) / 2, 0.002])
  for (let i = 0; i < 8; i += 1) {
    const x = -glassW / 2 + (glassW / 8) * (i + 0.5)
    for (const [y, h] of [[0.008, 0.125], [0.165, 0.032]]) D.fine(box(glassW / 8 - 0.008, h, 0.014), 'suiteLit', [x, y + h / 2, 0.002])
    D.fine(box(0.004, 0.125, 0.018), 'bronzeDeep', [x, 0.07, 0.002])
  }
  for (const x of [-0.42, -0.21, 0.21, 0.42]) {
    D.fine(box(0.034, LH, 0.03), 'limestone', [x, LH / 2, 0.012])
    D.fine(box(0.008, 0.028, 0.01), 'lamp', [x, 0.095, 0.031])
  }
  // 旋轉門：圓筒玻璃、三片門扇（慢慢轉動）
  D.fine(cyl(0.068, 0.068, 0.014, 24), 'bronze', [0, 0.132, 0.045])
  D.fine(cyl(0.066, 0.066, 0.004, 24), 'teak', [0, 0.002, 0.045])
  for (const a of [-1.15, -0.75, 0.75, 1.15]) D.fine(box(0.03, 0.125, 0.005), 'bronze', [Math.sin(a) * 0.064, 0.064, 0.045 + Math.cos(a) * 0.064], [0, a, 0])
  const door = D.rig([0, 0.064, 0.045], { type: 'spin', axis: 'y', turns: 1 })
  for (let i = 0; i < 3; i += 1) {
    const a = (i * Math.PI) / 3
    door.fine(box(0.112, 0.12, 0.004), 'suiteLit', [0, 0, 0], [0, a, 0])
    door.fine(box(0.116, 0.006, 0.006), 'bronzeDeep', [0, 0.058, 0], [0, a, 0])
  }
  // 雨棚：梯形挑簷、金色收邊與底面嵌燈
  const CANOPY = [[-0.46, 0], [0.46, 0], [0.46, 0.13], [0.38, 0.2], [-0.38, 0.2], [-0.46, 0.13]].map(([x, z]) => [-x, z]).reverse()
  D.fine(flatSlab(CANOPY, 0.024), 'bronze', [0, 0.146, 0])
  D.fine(flatSlab(CANOPY.map(([x, z]) => [x * 1.012, z * 1.03]), 0.006), 'ochre', [0, 0.152, 0])
  D.fine(flatSlab(CANOPY.map(([x, z]) => [x * 0.96, z * 0.94]), 0.004), 'champagneMatte', [0, 0.169, 0])
  for (let i = 0; i < 9; i += 1) D.fine(box(0.028, 0.004, 0.028), 'lamp', [-0.36 + i * 0.09, 0.1455, 0.12])
  for (const x of [-0.4, 0.4]) D.fine(cyl(0.008, 0.009, 0.146, 10), 'bronze', [x, 0.073, 0.15])
  for (const x of [-0.31, 0.31]) pottedPlant(D, [x, 0.07], 1.3, null, 'bronzeDeep')
  // 空中花園：綠籬圍邊、花圃與沙發
  const Q = LH + 0.02
  const garden = placed(D, [0, Q, 0])
  hedgeRow(garden, [-0.44, -0.03], [0.44, -0.03], 0, 0.036, 0.045)
  hedgeRow(garden, [-0.3, -0.13], [-0.16, -0.27], 0, 0.036, 0.04, 'blossom')
  hedgeRow(garden, [0.16, -0.27], [0.3, -0.13], 0, 0.036, 0.04, 'blossom')
  for (const x of [-0.13, 0, 0.13]) loungeSet(garden, [x, -0.13], x ? Math.PI : 0, 0)

  // ---- 右翼端與沿街的餐廳：玻璃雨遮、戶外座位與花圃 ----
  for (const [x, z, a, w] of [[X + 0.16, -0.86, HALF, 0.42], [0.62, N + 0.03, 0, 0.2]]) {
    const F = placed(T, [x, 0, z], a)
    F.fine(box(w, 0.005, 0.11), 'railGlass', [0, 0.168, 0.075], [0.12, 0, 0])
    F.fine(box(w + 0.01, 0.01, 0.008), 'bronze', [0, 0.163, 0.13])
    for (let i = 0; i <= 4; i += 1) F.fine(box(0.006, 0.008, 0.12), 'bronze', [-w / 2 + (w / 4) * i, 0.171, 0.072], [0.12, 0, 0])
  }
  for (const z of [-1.0, -0.86, -0.72]) cafeTable(T, [0.9, z], HALF, 0)
  hedgeRow(T, [0.985, -1.1], [0.985, -0.62], 0, 0.034, 0.04, 'blossom')
  for (const x of [0.34, 0.47]) cafeTable(T, [x, -0.5], 0, 0)
  hedgeRow(T, [0.29, -0.446], [0.34, -0.446], 0, 0.03, 0.022, 'blossom')
  hedgeRow(T, [0.55, -0.446], [0.78, -0.446], 0, 0.03, 0.022, 'blossom')
  hedgeRow(T, [X + 0.1, O + 0.02], [X + 0.1, N - 0.06], PH + 0.01, 0.03, 0.05)

  // ---- 綠島：噴水池、花圃與四棵樹 ----
  const [fx, fz] = [0.55, 0.55]
  const I = placed(T, [fx, 0, fz], Math.PI / 4)
  const BASIN = [[-0.2, -0.09], [0, -0.13], [0.2, -0.09], [0.22, 0.02], [0.13, 0.11], [0, 0.13], [-0.13, 0.11], [-0.22, 0.02]]
  const scaled = (k) => BASIN.map(([x, z]) => [x * k, z * k])
  I.fine(gardenSlab(scaled(1.32), 0.02), 'moss')
  I.fine(gardenSlab(scaled(1), 0.04), 'limestone')
  I.fine(gardenSlab(scaled(0.86), 0.043), 'lagoon')
  for (let i = 0; i < 40; i += 1) {
    const a = (i / 40) * Math.PI * 2
    I.fine(ball(0.013, 6, 4), ['blossom', 'moss', 'sage', 'petal'][i % 4], [Math.cos(a) * 0.242 * (1 - 0.04 * Math.sin(a) ** 2), 0.026, Math.sin(a) * 0.152])
  }
  I.fine(cyl(0.03, 0.04, 0.016, 14), 'limestone', [0, 0.05, 0])
  // 水柱：中央高、周圍一圈小水柱，水花上下跳動
  for (const [x, z, h] of [[0, 0, 0.12], ...Array.from({ length: 6 }, (_, i) => [Math.cos(i * 1.047) * 0.05, Math.sin(i * 1.047) * 0.05, 0.055])]) {
    I.fine(cyl(0.003, 0.0065, h, 7), 'steam', [x, 0.044 + h / 2, z])
    const J = I.rig([x, 0.044 + h, z], { type: 'bob', times: x || z ? 9 : 7, height: h * 0.25 })
    J.fine(ball(x || z ? 0.007 : 0.013, 8, 6), 'white', [0, 0, 0], [0, 0, 0], [1, 1.3, 1])
  }
  for (const [x, z] of [[0.22, 0.75], [0.42, 0.93], [0.75, 0.22], [0.93, 0.42]]) cityTree(T, [x, z], 0.95)
  hedgeRow(T, [0.6, 0.96], [0.84, 0.96], 0, 0.03, 0.045, 'blossom')
  hedgeRow(T, [0.96, 0.6], [0.96, 0.84], 0, 0.03, 0.045, 'blossom')

  // ---- 沿街：行道樹、街燈、防撞柱與後側綠地 ----
  for (const [x, z] of [[-1.34, 0.97], [-1.08, 0.97], [-0.8, 0.97], [0.98, -1.33], [1.0, -0.56]]) cityTree(T, [x, z], 1)
  for (const [x, z, a] of [[-1.21, 1.055, -HALF], [-0.54, 1.055, -HALF], [0.08, 1.055, -HALF], [1.055, -1.21, 0], [1.055, -0.47, 0], [1.055, 0.08, 0]]) streetLight(T, [x, z], a)
  const bollard = tagged('prop', (x, z) => {
    T.fine(cyl(0.007, 0.007, 0.042, 8), 'bronzeDeep', [x, 0.021, z])
    T.fine(cyl(0.0075, 0.0075, 0.005, 8), 'lamp', [x, 0.036, z])
  })
  for (const t of [0.2, 0.4, 0.6, 0.76, 0.9]) {
    if (t < 0.76 || t > 0.8) {
      bollard(t, 1.06)
      bollard(1.06, t)
    }
  }
  for (const t of [-0.44, -0.36]) {
    bollard(-0.52, -t + 0.02)
    bollard(-t + 0.02, -0.435)
  }
  for (const swap of [false, true]) {
    const at = (x, z) => (swap ? [z, x] : [x, z])
    for (const [from, to] of [[-1.1, -0.55], [-0.4, 0.2]]) hedgeRow(T, at(from, -1.32), at(to, -1.32), 0, 0.04, 0.06, 'blossom')
    for (const t of [-0.475, 0.32]) cityTree(T, at(t, -1.345), 0.72)
    if (!swap) hedgeRow(T, at(0.42, -1.32), at(0.84, -1.32), 0, 0.04, 0.06)
    else hedgeRow(T, at(0.42, -1.32), at(0.78, -1.32), 0, 0.04, 0.06)
  }
  azalea(T, [-0.52, 0.72], 0.5)
  for (const x of [-1.1, -0.9, -0.7]) hedgeRow(T, [x - 0.06, 0.75], [x + 0.06, 0.75], 0, 0.028, 0.03)

  // ---- 車與人：兩條馬路來往的車、門前落客的車、旅客與行李 ----
  const lane = (E - C) / 4
  sedan(L, [-0.95, ROAD + lane], 0, 'champagne', [-0.35, 1.5], 0.012)
  sedan(L, [0.2, ROAD - lane], Math.PI, 'pearl', [-0.35, 1.45], 0.012)
  sedan(L, [ROAD - lane, -0.95], -HALF, 'pearl', [-0.35, 1.5], 0.012)
  sedan(L, [ROAD + lane, 0.2], HALF, 'graphite', [-0.35, 1.45], 0.012)
  sedan(L, [0.035, 0.035], Math.PI * 0.25, 'graphite', null, 0.0135)
  sedan(L, [-0.2, 0.5], HALF * 1.08, 'slate', null, 0.0135)
  sedan(L, [0.5, -0.2], Math.PI * 0.96, 'graphite', null, 0.0135)
  people(L, [
    [-0.29, 0.02, S, 'slate'], [0.1, -0.32, S, 'graphite'], [0.13, -0.47, S], [-0.46, 0.22, S, 'champagne'],
    [-0.96, 0.88, S, 'slate'], [-0.66, 0.9, S], [0.2, 0.5, S, 'graphite'], [0.5, 0.17, S, 'dusty'], [0.72, 1.02, S, 'slate'], [1.02, 0.7, S],
    [0.98, -0.51, S, 'graphite'], [-0.68, 1.04, S, 'jade'],
  ])
  suitcase(T, [-0.23, -0.06], 'dusty', 0)
  suitcase(T, [-0.06, -0.23], 'cinnabar', 0)
}

// ---------- 歐式都市酒店：奧斯曼風格的石砌大飯店 ----------
// 參考使用者提供的兩張等角插畫（前、後兩個方向）：主樓沿後方橫排、正面（+z）中央為山牆門廊與扇形雨棚，右翼（+x）往前後兩邊延伸；
// 前庭（+z）為圓形噴水池迴車道與兩座柵門，右前方為露台餐座與兩座刺繡花壇；後院（−z）有第二座山牆門廊、噴水池、花壇與石牆柵門；
// 四周鐵欄杆，外圈石板人行道有行道樹、街燈與長椅
const HOTEL_FLOORS = [0.2, 0.19, 0.18, 0.165, 0.15] // 一樓拱窗、二～五樓
const HOTEL_H = HOTEL_FLOORS.reduce((sum, h) => sum + h, 0)
const MANSARD_H = 0.24
const MANSARD_IN = 0.085
// 半圓拱窗板（底部中央為原點、面向 +z）
function archPane(w, h, depth) {
  const r = w / 2
  const shape = new Shape().moveTo(-r, 0).lineTo(r, 0).lineTo(r, h - r)
  shape.absarc(0, h - r, r, 0, Math.PI, false).lineTo(-r, 0)
  return new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 8 })
}
// 三角山牆板（底邊中央為原點、面向 +z）
const pedimentPlate = (w, h, depth) => new ExtrudeGeometry(new Shape().moveTo(-w / 2, 0).lineTo(w / 2, 0).lineTo(0, h).closePath(), { depth, bevelEnabled: false })
// 四面內縮的方台：每一邊都往內收同樣距離（孟莎屋頂）
function insetBlock(w, h, d, inset) {
  const geometry = new BoxGeometry(w, h, d).toNonIndexed()
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i += 1) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) - Math.sign(p.getX(i)) * inset, p.getY(i), p.getZ(i) - Math.sign(p.getZ(i)) * inset)
  geometry.translate(0, h / 2, 0)
  geometry.computeVertexNormals()
  return geometry
}
// 鑄鐵小陽台：石板、欄杆與上下橫桿
function ironBalcony(F, x, y, w, out = 0.026) {
  F.fine(box(w + 0.006, 0.007, out), 'lutetiaLight', [x, y - 0.003, out / 2])
  for (const dy of [0.006, 0.036]) F.fine(box(w, 0.003, 0.003), 'euroRail', [x, y + dy, out - 0.002])
  const count = Math.round(w / 0.0105)
  for (let i = 0; i <= count; i += 1) F.fine(box(0.0022, 0.034, 0.0022), 'euroRail', [x - w / 2 + (w / count) * i, y + 0.02, out - 0.002])
  for (const s of [-1, 1]) F.fine(box(0.0025, 0.036, out), 'euroRail', [x + (s * w) / 2, y + 0.02, out / 2])
}
// 一扇落地窗：石框、透光窗、窗簾與窗櫺；hood：'pediment' 三角楣、'hood' 平楣
function frenchWindow(F, x, y, w, h, { hood = null, lit = true } = {}) {
  F.fine(box(w + 0.018, h + 0.012, 0.012), 'lutetiaLight', [x, y + h / 2, 0.002])
  F.fine(box(w, h, 0.016), lit ? 'suiteLit' : 'suiteDim', [x, y + h / 2, 0.002])
  for (const s of [-1, 1]) F.fine(box(w * 0.17, h - 0.004, 0.0175), 'linen', [x + s * w * 0.4, y + h / 2, 0.002])
  F.fine(box(0.004, h, 0.02), 'lutetiaLight', [x, y + h / 2, 0.002])
  F.fine(box(w, 0.004, 0.02), 'lutetiaLight', [x, y + h * 0.7, 0.002])
  if (!hood) return
  F.fine(box(w + 0.034, 0.008, 0.026), 'lutetiaLight', [x, y + h + 0.013, 0.006])
  if (hood === 'pediment') F.fine(pedimentPlate(w + 0.034, 0.02, 0.016), 'lutetiaLight', [x, y + h + 0.017, 0])
}
function archWindow(F, x, w, h, y = 0.03) {
  F.fine(archPane(w + 0.022, h + 0.011, 0.009), 'lutetiaLight', [x, y, 0])
  F.fine(archPane(w, h, 0.012), 'suiteLit', [x, y, 0])
  F.fine(box(0.004, h, 0.014), 'lutetiaLight', [x, y + h / 2, 0.007])
  F.fine(box(w, 0.004, 0.014), 'lutetiaLight', [x, y + h - w / 2, 0.007])
  F.fine(box(0.012, 0.018, 0.02), 'lutetiaLight', [x, y + h + 0.008, 0.004]) // 拱心石
}
const wallLamp = (F, x, y) => {
  F.fine(box(0.005, 0.005, 0.02), 'euroIron', [x, y + 0.012, 0.012])
  F.fine(cyl(0.0065, 0.0045, 0.016, 6), 'lamp', [x, y, 0.022])
  F.fine(cone(0.008, 0.007, 6), 'euroIron', [x, y + 0.011, 0.022])
}
// 一整面外牆（F 的原點在牆腳中央、面向 +z）；ground 為 false 時不畫一樓；long 為二樓連續長陽台的窗格 [起, 迄]
function parisWall(F, w, bays, { ground = true, long = null, seed = 0, lamps = false } = {}) {
  const bay = w / bays
  const xs = Array.from({ length: bays }, (_, i) => -w / 2 + bay * (i + 0.5))
  if (ground) {
    for (let k = 1; k < 7; k += 1) F.fine(box(w, 0.0035, 0.003), 'lutetiaDeep', [0, k * 0.028, 0])
    xs.forEach((x, i) => {
      archWindow(F, x, 0.048, 0.125)
      if (lamps && i) wallLamp(F, x - bay / 2, 0.115)
    })
  }
  let y = HOTEL_FLOORS[0]
  for (let f = 1; f < HOTEL_FLOORS.length; f += 1) {
    const h = HOTEL_FLOORS[f]
    xs.forEach((x, i) => {
      frenchWindow(F, x, y + 0.02, 0.044, h - 0.07, { hood: f === 1 ? (i % 2 ? 'hood' : 'pediment') : f === 2 ? 'hood' : null, lit: (i * 5 + f * 3 + seed) % 7 !== 2 })
      if (!(long && f === 1 && i >= long[0] && i <= long[1])) ironBalcony(F, x, y + 0.018, 0.064, f === 1 ? 0.028 : 0.022)
    })
    if (long && f === 1) {
      const [a, z] = [xs[long[0]], xs[long[1]]]
      ironBalcony(F, (a + z) / 2, y + 0.018, z - a + 0.08, 0.036)
      for (let i = long[0]; i <= long[1]; i += 1) for (const s of [-1, 1]) F.fine(box(0.009, 0.022, 0.026), 'lutetiaLight', [xs[i] + s * 0.028, y + 0.001, 0.013]) // 托石
    }
    y += h
  }
}
// 老虎窗（下排，弧形鋅皮頂）與牛眼窗（上排）：F 為牆面座標，屋頂從 y = HOTEL_H 往內斜
function mansardWindows(F, w, bays, { upper = true } = {}) {
  const bay = w / bays
  const y = HOTEL_H + 0.03
  for (let i = 0; i < bays; i += 1) {
    const x = -w / 2 + bay * (i + 0.5)
    F.fine(box(0.054, 0.082, 0.07), 'lutetiaLight', [x, y + 0.041, -0.05])
    F.fine(box(0.034, 0.06, 0.07), 'suiteLit', [x, y + 0.042, -0.047])
    F.fine(box(0.003, 0.06, 0.07), 'lutetiaLight', [x, y + 0.042, -0.045])
    F.fine(new CylinderGeometry(0.036, 0.036, 0.084, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), 'zinc', [x, y + 0.08, -0.048], [0, 0, 0], [1, 0.62, 1])
    if (!upper || i === bays - 1) continue
    const uy = HOTEL_H + 0.19
    const uz = -0.012 - (0.18 / MANSARD_H) * MANSARD_IN
    F.fine(cyl(0.018, 0.018, 0.04, 14), 'zinc', [x + bay / 2, uy, uz], [Math.PI / 2, 0, 0])
    F.fine(cyl(0.0115, 0.0115, 0.044, 12), 'suiteLit', [x + bay / 2, uy, uz], [Math.PI / 2, 0, 0])
    F.fine(box(0.003, 0.022, 0.046), 'zinc', [x + bay / 2, uy, uz])
  }
}
// 屋頂鑄鐵花邊
function cresting(T, [x0, x1, z0, z1], y) {
  for (const [ax, az, bx, bz] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]) {
    const w = Math.hypot(bx - ax, bz - az)
    const F = placed(T, [(ax + bx) / 2, y, (az + bz) / 2], -Math.atan2(bz - az, bx - ax))
    for (const dy of [0.004, 0.02]) F.fine(box(w, 0.0025, 0.0025), 'euroCrest', [0, dy, 0])
    const count = Math.round(w / 0.016)
    for (let i = 0; i <= count; i += 1) F.fine(box(0.002, i % 2 ? 0.024 : 0.034, 0.002), 'euroCrest', [-w / 2 + (w / count) * i, i % 2 ? 0.012 : 0.017, 0])
  }
}
// 孟莎屋頂：陡峭的石板瓦坡（一排排瓦線）、鋅皮平頂與立縫
function mansard(T, [x0, x1, z0, z1], y) {
  const [w, d, cx, cz] = [x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2]
  T.fine(insetBlock(w, MANSARD_H, d, MANSARD_IN), 'mansard', [cx, y, cz])
  for (let k = 1; k < 13; k += 1) {
    const inset = (MANSARD_IN * k) / 13
    T.fine(box(w - inset * 2 + 0.003, 0.0025, d - inset * 2 + 0.003), 'mansardDeep', [cx, y + (MANSARD_H * k) / 13, cz])
  }
  const [tw, td, ty] = [w - MANSARD_IN * 2, d - MANSARD_IN * 2, y + MANSARD_H]
  T.fine(box(tw + 0.022, 0.011, td + 0.022), 'zinc', [cx, ty + 0.003, cz])
  const half = Math.min(tw, td) / 2
  const rise = 0.045
  T.fine(insetBlock(tw, rise, td, half - 0.004), 'zinc', [cx, ty + 0.007, cz])
  const alongX = tw > td
  const span = (alongX ? tw : td) - half * 2
  const count = Math.max(1, Math.round(span / 0.05))
  for (let i = 0; i <= count; i += 1) for (const s of [-1, 1]) {
    const t = -span / 2 + (span / count) * i
    const at = (a, b, h) => (alongX ? [cx + a, ty + 0.009 + h, cz + b] : [cx + b, ty + 0.009 + h, cz + a])
    T.strut(at(t, s * half, 0), at(t, 0, rise), 0.0022, 'zincDeep', false, 4)
  }
}
// 煙囪：石砌煙囪座、壓頂與一排紅陶煙管
function chimneyStack(T, [x, z], y, alongX = true) {
  const C = placed(T, [x, y, z], alongX ? 0 : Math.PI / 2)
  C.fine(box(0.082, 0.1, 0.042), 'lutetia', [0, 0.05, 0])
  C.fine(box(0.094, 0.01, 0.054), 'lutetiaLight', [0, 0.1, 0])
  for (const dx of [-0.028, 0, 0.028]) C.fine(cyl(0.0075, 0.0095, 0.03, 8), 'clay', [dx, 0.12, 0])
}
// 中央門樓的一面：三開間、兩層高巨柱、五樓女像柱與雕刻山牆（F 為牆面座標）
function pavilionFront(F, w) {
  const bay = w / 3
  parisWall(F, w, 3, { ground: false, seed: 3 })
  const [y0, y1] = [HOTEL_FLOORS[0], HOTEL_FLOORS[0] + HOTEL_FLOORS[1] + HOTEL_FLOORS[2]]
  for (let k = 1; k < 7; k += 1) F.fine(box(w, 0.0035, 0.003), 'lutetiaDeep', [0, k * 0.028, 0])
  for (let i = 0; i <= 3; i += 1) {
    const x = -w / 2 + 0.018 + ((w - 0.036) / 3) * i
    F.fine(box(0.032, 0.026, 0.036), 'lutetiaLight', [x, y0 + 0.013, 0.016])
    F.fine(cyl(0.0105, 0.0125, y1 - y0 - 0.056, 12), 'lutetiaLight', [x, (y0 + y1) / 2 + 0.002, 0.02])
    F.fine(box(0.03, 0.013, 0.034), 'lutetiaLight', [x, y1 - 0.02, 0.018])
    for (const s of [-1, 1]) F.fine(ball(0.006, 6, 4), 'lutetiaLight', [x + s * 0.011, y1 - 0.029, 0.034])
    // 女像柱
    F.fine(box(0.026, 0.018, 0.03), 'lutetiaLight', [x, y1 + 0.02, 0.018])
    F.fine(cyl(0.0065, 0.0115, 0.058, 8), 'lutetiaLight', [x, y1 + 0.058, 0.02])
    F.fine(ball(0.0105, 8, 6), 'lutetiaLight', [x, y1 + 0.084, 0.02], [0, 0, 0], [1.1, 0.8, 0.9])
    F.fine(ball(0.0085, 8, 6), 'lutetiaLight', [x, y1 + 0.101, 0.02])
    F.fine(box(0.026, HOTEL_FLOORS[4] - 0.02, 0.016), 'lutetiaLight', [x, HOTEL_H - HOTEL_FLOORS[4] / 2, 0.004])
  }
  F.fine(box(w + 0.02, 0.018, 0.044), 'lutetiaLight', [0, y1 + 0.002, 0.016])
  // 山牆：外框、淺凹的三角面與浮雕
  const y = HOTEL_H + 0.03
  F.fine(pedimentPlate(w + 0.05, 0.13, 0.05), 'lutetiaLight', [0, y, -0.02])
  F.fine(pedimentPlate(w - 0.05, 0.098, 0.004), 'lutetiaDeep', [0, y + 0.012, 0.03])
  F.fine(cyl(0.02, 0.02, 0.012, 14), 'lutetiaLight', [0, y + 0.046, 0.034], [Math.PI / 2, 0, 0])
  F.fine(ball(0.012, 8, 6), 'gilt', [0, y + 0.046, 0.04], [0, 0, 0], [1, 1, 0.5])
  for (let i = 0; i < 14; i += 1) {
    const s = i % 2 ? 1 : -1
    const t = 0.03 + (Math.floor(i / 2) / 7) * (w * 0.36)
    F.fine(ball(0.0125 - (i / 14) * 0.004, 7, 5), 'lutetiaLight', [s * t, y + 0.022 + (1 - t / (w * 0.5)) * 0.024 * (1 + (i % 3) * 0.5), 0.034], [0, 0, i], [1.4, 0.9, 0.6])
  }
  return bay
}
// 刺繡花壇：低矮黃楊木外框與對稱的卷草紋
const broderie = tagged('prop', function broderie(L, [x, z], w, d, center = true) {
  const P = placed(L, [x, 0, z])
  P.fine(box(w, 0.018, d), 'promenade', [0, 0.009, 0])
  for (const s of [-1, 1]) {
    P.fine(rbox(w, 0.036, 0.022, 0.006), 'parkLeafDeep', [0, 0.026, s * (d / 2 - 0.011)])
    P.fine(rbox(0.022, 0.036, d, 0.006), 'parkLeafDeep', [s * (w / 2 - 0.011), 0.026, 0])
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const curve = smoothLine([[0.03, 0, 0.055], [0.1, 0, 0.03], [0.32, 0, 0.1], [0.36, 0, 0.32], [0.22, 0, 0.37], [0.15, 0, 0.27], [0.22, 0, 0.21]].map(([a, , c]) => [sx * a * w, 0.026, sz * c * d]), 18)
    P.fine(taperTube(curve, (t) => 0.0115 - 0.003 * t, { sides: 6 }), 'parkLeafDeep')
    P.fine(ball(0.015, 8, 6), 'parkLeaf', [sx * w * 0.38, 0.034, sz * d * 0.4])
    P.fine(ball(0.009, 6, 4), 'blossom', [sx * w * 0.25, 0.026, sz * d * 0.29])
    P.fine(ball(0.009, 6, 4), 'petal', [sx * w * 0.07, 0.026, sz * d * 0.3])
  }
  if (center) P.fine(ball(0.022, 10, 7), 'parkLeaf', [0, 0.034, 0])
})
// 三層石雕噴水池，外圈一環花叢（flowers）
function grandFountain(L, [x, z], r, flowers = true) {
  const F = placed(L, [x, 0, z])
  const k = r / 0.16
  if (flowers) {
    F.fine(cyl(r + 0.05, r + 0.055, 0.02, 32), 'moss', [0, 0.01, 0])
    const count = Math.round(r * 230)
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2
      F.fine(ball(0.013, 6, 4), ['parkLeaf', 'blossom', 'moss', 'petal', 'parkLeafDeep'][i % 5], [Math.cos(a) * (r + 0.028), 0.026, Math.sin(a) * (r + 0.028)])
    }
  }
  F.fine(new LatheGeometry([[0.001, 0], [r, 0], [r * 1.03, 0.012], [r * 0.96, 0.026], [r * 1.02, 0.042], [r * 0.9, 0.044], [r * 0.88, 0.034], [0.001, 0.034]].map(([a, b]) => new Vector2(a, b)), 32), 'lutetiaLight', [0, 0.006, 0])
  F.fine(cyl(r * 0.89, r * 0.89, 0.004, 32), 'basin', [0, 0.044, 0])
  const dish = (y, R) => {
    F.fine(new LatheGeometry([[0.001, 0], [R * 0.3, 0], [R * 0.85, 0.012 * k], [R, 0.024 * k], [R * 0.9, 0.024 * k], [0.001, 0.018 * k]].map(([a, b]) => new Vector2(a, b)), 20), 'lutetiaLight', [0, y, 0])
    F.fine(cyl(R * 0.88, R * 0.88, 0.003, 20), 'basin', [0, y + 0.022 * k, 0])
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2
      F.fine(cyl(0.0014, 0.0022, 0.036 * k, 4), 'parkFoam', [Math.cos(a) * R * 1.03, y + 0.008 * k, Math.sin(a) * R * 1.03])
    }
  }
  F.fine(cyl(0.018 * k, 0.028 * k, 0.06 * k, 12), 'lutetiaLight', [0, 0.044 + 0.03 * k, 0])
  dish(0.044 + 0.056 * k, 0.082 * k)
  F.fine(cyl(0.01 * k, 0.016 * k, 0.056 * k, 10), 'lutetiaLight', [0, 0.044 + 0.1 * k, 0])
  dish(0.044 + 0.122 * k, 0.048 * k)
  F.fine(cyl(0.006 * k, 0.01 * k, 0.034 * k, 8), 'lutetiaLight', [0, 0.044 + 0.155 * k, 0])
  F.rig([0, 0.044 + 0.185 * k, 0], { type: 'bob', times: 8, height: 0.022 * k }).fine(ball(0.011 * k, 8, 6), 'white', [0, 0, 0], [0, 0, 0], [1, 1.5, 1])
}
// 鐵欄杆：矮石基座、上下橫桿與尖頭立桿；points 為折線
function ironFence(L, points, h = 0.115) {
  for (let i = 1; i < points.length; i += 1) {
    const [[x1, z1], [x2, z2]] = [points[i - 1], points[i]]
    const w = Math.hypot(x2 - x1, z2 - z1)
    const F = placed(L, [(x1 + x2) / 2, 0, (z1 + z2) / 2], -Math.atan2(z2 - z1, x2 - x1))
    F.fine(box(w + 0.004, 0.03, 0.026), 'lutetia', [0, 0.015, 0])
    for (const y of [0.042, h - 0.012]) F.fine(box(w, 0.0035, 0.0035), 'euroIron', [0, y, 0])
    const count = Math.max(1, Math.round(w / 0.021))
    for (let k = 0; k < count; k += 1) {
      const x = -w / 2 + (w / count) * (k + 0.5)
      F.fine(box(0.0026, h - 0.03, 0.0026), 'euroIron', [x, 0.03 + (h - 0.03) / 2, 0])
      F.fine(cone(0.0035, 0.01, 4), 'euroIron', [x, h + 0.004, 0])
    }
  }
}
// 石牆：牆身、壓頂與間隔石柱
function hotelWall(L, points, h = 0.12) {
  points.forEach(([x, z], i) => {
    if (!i) return
    const [px, pz] = points[i - 1]
    const w = Math.hypot(x - px, z - pz)
    const F = placed(L, [(x + px) / 2, 0, (z + pz) / 2], -Math.atan2(z - pz, x - px))
    F.fine(box(w + 0.006, h, 0.03), 'lutetia', [0, h / 2, 0])
    F.fine(box(w + 0.01, 0.01, 0.042), 'lutetiaLight', [0, h, 0])
    F.fine(box(w + 0.008, 0.018, 0.036), 'lutetiaDeep', [0, 0.009, 0])
  })
}
// 門柱：石柱、壓頂與燈籠（和欄杆、石牆接成一體，屬於圍牆的一部分）
function gatePier(L, [x, z], lantern = true, h = 0.16) {
  L.fine(box(0.056, h, 0.056), 'lutetia', [x, h / 2, z])
  L.fine(box(0.064, 0.02, 0.064), 'lutetiaDeep', [x, 0.01, z])
  for (const y of [0.4, 0.7]) L.fine(box(0.058, 0.004, 0.058), 'lutetiaDeep', [x, h * y, z])
  L.fine(box(0.072, 0.012, 0.072), 'lutetiaLight', [x, h + 0.004, z])
  if (!lantern) {
    L.fine(ball(0.018, 10, 7), 'lutetiaLight', [x, h + 0.026, z])
    return
  }
  L.fine(cyl(0.007, 0.011, 0.014, 8), 'euroIron', [x, h + 0.016, z])
  L.fine(cyl(0.0135, 0.0095, 0.03, 6), 'lamp', [x, h + 0.037, z])
  L.fine(cone(0.0175, 0.014, 6), 'euroIron', [x, h + 0.059, z])
  L.fine(ball(0.003, 6, 4), 'euroIron', [x, h + 0.068, z])
}
// 打開的柵門扇：從鉸鏈 (x, z) 往 angle 方向伸出，頂緣是往門柱揚起的弧線
function gateLeaf(L, [x, z], angle, w = 0.13) {
  const F = placed(L, [x, 0, z], angle)
  const count = 8
  for (let i = 0; i <= count; i += 1) {
    const t = i / count
    const h = 0.105 + 0.045 * (1 - t) ** 2
    F.fine(box(0.003, h, 0.003), 'euroIron', [0.012 + w * t, 0.012 + h / 2, 0])
    F.fine(cone(0.0035, 0.009, 4), 'euroIron', [0.012 + w * t, 0.016 + h, 0])
  }
  for (const y of [0.02, 0.06, 0.105]) F.fine(box(w, 0.0035, 0.0035), 'euroIron', [0.012 + w / 2, y, 0])
  for (const t of [0.28, 0.72]) F.fine(ring(0.015, 0.002), 'euroIron', [0.012 + w * t, 0.083, 0])
}
// 巴黎街燈：鑄鐵燈柱與六角燈籠
const parisLamp = tagged('prop', function parisLamp(L, [x, z], h = 0.21) {
  L.fine(cyl(0.009, 0.013, 0.026, 8), 'euroIron', [x, 0.013, z])
  L.fine(cyl(0.0036, 0.0058, h, 8), 'euroIron', [x, h / 2, z])
  L.fine(cyl(0.007, 0.007, 0.005, 8), 'euroIron', [x, h * 0.42, z])
  L.fine(cyl(0.0125, 0.008, 0.028, 6), 'lamp', [x, h + 0.013, z])
  L.fine(cone(0.0165, 0.013, 6), 'euroIron', [x, h + 0.034, z])
  L.fine(ball(0.0028, 6, 4), 'euroIron', [x, h + 0.043, z])
})
// 圓錐樹：修剪整齊的黃楊；pot 為真時種在石盆裡
const coneTree = tagged('prop', function coneTree(L, [x, z], size = 1, y = 0, pot = false) {
  const base = pot ? 0.036 * size : 0.004
  if (pot) L.fine(cyl(0.026 * size, 0.02 * size, 0.036 * size, 10), 'lutetiaLight', [x, y + 0.018 * size, z])
  for (let i = 0; i < 6; i += 1) {
    const r = (0.034 - i * 0.0052) * size
    L.fine(ball(r, 9, 6), i % 2 ? 'parkLeaf' : 'parkLeafDeep', [x, y + base + (0.02 + i * 0.021) * size, z], [0, i, 0], [1, 0.72, 1])
  }
})
// 石甕花盆
const stoneUrn = tagged('prop', function stoneUrn(L, [x, z], y = 0) {
  L.fine(new LatheGeometry([[0.001, 0], [0.013, 0], [0.013, 0.006], [0.006, 0.012], [0.017, 0.03], [0.02, 0.036], [0.001, 0.036]].map(([a, b]) => new Vector2(a, b)), 12), 'lutetiaLight', [x, y, z])
  foliage(L, [x, y + 0.042, z], [0.014, 0.012, 0.014], 8, 0.0095, ['blossom', 'parkLeaf', 'petal'], x * 7 + z * 5)
})
// 石欄杆：上下石條與一根根瓶形小柱
function stoneBalusters(L, [x1, z1], [x2, z2], y, h = 0.045) {
  const w = Math.hypot(x2 - x1, z2 - z1)
  const F = placed(L, [(x1 + x2) / 2, y, (z1 + z2) / 2], -Math.atan2(z2 - z1, x2 - x1))
  F.fine(box(w, 0.008, 0.018), 'lutetiaLight', [0, 0.004, 0])
  F.fine(box(w, 0.008, 0.02), 'lutetiaLight', [0, h - 0.004, 0])
  const count = Math.max(1, Math.round(w / 0.0165))
  const post = Math.max(1, Math.round(count / 8))
  for (let i = 0; i <= count; i += 1) {
    const px = -w / 2 + (w / count) * i
    if (i % Math.round(count / post) === 0) F.fine(box(0.015, h, 0.019), 'lutetiaLight', [px, h / 2, 0])
    else F.fine(cyl(0.0034, 0.005, h - 0.014, 5), 'lutetiaLight', [px, h / 2, 0])
  }
}
// 露天餐座的陽傘（和餐桌同一組）
const parasolTable = tagged('prop', function parasolTable(L, [x, z], angle, y) {
  drawCafeTable(L, [x, z], angle, y)
  L.fine(cyl(0.0024, 0.0024, 0.115, 6), 'teak', [x, y + 0.058, z])
  L.fine(new CylinderGeometry(0.004, 0.066, 0.028, 8), 'linen', [x, y + 0.116, z])
  L.fine(ball(0.004, 6, 4), 'gilt', [x, y + 0.133, z])
})
// 古董車（車頭朝 +x 的零件，放在 V 的原點）：長引擎蓋、弧形葉子板、踏板與鍍鉻水箱罩；open 為敞篷旅行車
function drawAntiqueCar(V, token, open = false) {
  V.fine(rbox(0.2, 0.026, 0.05, 0.008), token, [0, 0.036, 0])
  V.fine(rbox(0.082, 0.026, 0.04, 0.009), token, [0.056, 0.054, 0])
  V.fine(box(0.006, 0.032, 0.034), 'rockLight', [0.099, 0.05, 0])
  V.fine(box(0.008, 0.007, 0.076), 'rockLight', [0.112, 0.027, 0])
  if (open) {
    V.fine(rbox(0.096, 0.022, 0.054, 0.007), token, [-0.045, 0.056, 0])
    for (const dx of [-0.02, -0.064]) V.fine(rbox(0.02, 0.02, 0.042, 0.005), 'cinnabar', [dx - 0.008, 0.068, 0])
    V.fine(box(0.003, 0.024, 0.044), 'railGlass', [0.012, 0.079, 0], [0, 0, 0.25])
    V.fine(rbox(0.02, 0.016, 0.054, 0.006), 'linen', [-0.096, 0.071, 0])
  } else {
    V.fine(rbox(0.108, 0.05, 0.056, 0.012), token, [-0.042, 0.068, 0])
    V.fine(box(0.09, 0.02, 0.058), 'autoGlass', [-0.042, 0.075, 0])
    V.fine(box(0.11, 0.018, 0.044), 'autoGlass', [-0.042, 0.075, 0])
    for (const dx of [-0.05, -0.008]) V.fine(box(0.005, 0.022, 0.059), token, [dx, 0.075, 0])
  }
  V.fine(box(0.012, 0.024, 0.036), token, [-0.106, 0.045, 0])
  for (const s of [-1, 1]) {
    V.fine(box(0.076, 0.005, 0.016), 'bronzeDeep', [-0.002, 0.021, s * 0.036])
    for (const wx of [-0.066, 0.07]) {
      V.fine(cyl(0.021, 0.021, 0.011, 16).rotateX(Math.PI / 2), 'bronzeDeep', [wx, 0.021, s * 0.036])
      V.fine(cyl(0.013, 0.013, 0.013, 12).rotateX(Math.PI / 2), open ? 'linen' : 'rockLight', [wx, 0.021, s * 0.0365])
      V.fine(new TorusGeometry(0.0245, 0.0062, 6, 12, Math.PI * 0.95), token, [wx, 0.022, s * 0.036], [0, 0, 0.08], [1, 1, 1.5])
    }
    V.fine(ball(0.0085, 8, 6), 'lamp', [0.103, 0.056, s * 0.026])
    V.fine(box(0.004, 0.006, 0.007), 'lanternRed', [-0.113, 0.042, s * 0.02])
  }
}
const antiqueCar = tagged('vehicle', (L, [x, z], angle, token, y, open) => drawAntiqueCar(placed(L, [x, y, z], angle), token, open))
// 沿封閉曲線一直繞行的古董車
const circlingCar = tagged('prop', (L, curve, at, y, token, open) => {
  const p = curve.getPointAt(at)
  drawAntiqueCar(L.rig([p.x, y, p.z], { type: 'track', curve, at, laps: 1, ms: 15000 }), token, open)
})
// 行李推車：黃銅拱架與三件行李
const luggageCart = tagged('prop', function luggageCart(L, [x, z], angle, y) {
  const C = placed(L, [x, y, z], angle)
  C.fine(rbox(0.062, 0.006, 0.032, 0.002), 'cinnabar', [0, 0.013, 0])
  for (const s of [-1, 1]) {
    C.fine(cyl(0.0016, 0.0016, 0.062, 5), 'gilt', [s * 0.029, 0.046, 0])
    for (const dz of [-0.011, 0.011]) C.fine(ball(0.005, 6, 4), 'bronzeDeep', [s * 0.024, 0.005, dz])
  }
  C.fine(cyl(0.0016, 0.0016, 0.058, 5), 'gilt', [0, 0.077, 0], [0, 0, Math.PI / 2])
  C.fine(rbox(0.03, 0.02, 0.022, 0.003), 'bronze', [-0.011, 0.027, 0])
  C.fine(rbox(0.018, 0.028, 0.02, 0.003), 'dusty', [0.015, 0.031, 0])
  C.fine(rbox(0.024, 0.013, 0.018, 0.003), 'champagne', [-0.011, 0.044, 0])
})

function europeanHotel(b) {
  const L = plinth(b, '歐式都市酒店', 3.0, 1.5, { ornate: 0 })
  b.outline = 'soft'
  const S = 0.014 // 鋪面頂端（人車站立高度）
  const E = 1.22 // 欄杆位置
  // ---- 地面：石板人行道、庭園草地、前後庭的石磚 ----
  L.fine(roundedSlab(2.9, 0.26, 0.01), 'flagstone')
  for (let i = 0; i < 4; i += 1) {
    const F = placed(L, [0, 0, 0], i * HALF)
    for (const z of [1.275, 1.325, 1.375]) F.fine(box(2.44, 0.002, 0.003), 'joint', [0, 0.0105, z])
    for (let k = 0; k <= 48; k += 1) F.fine(box(0.003, 0.002, 0.05), 'joint', [-1.2 + k * 0.05, 0.0105, 1.25 + (k % 4) * 0.05])
  }
  const corner = (sx, sz, r = 0.22) => Array.from({ length: 7 }, (_, i) => [sx * (E - r + Math.sin((i / 6) * HALF) * r), sz * (E - r + Math.cos((i / 6) * HALF) * r)]) // 由 ±z 邊繞到 ±x 邊
  const lot = [...corner(-1, 1).reverse(), ...corner(1, 1), ...corner(1, -1).reverse(), ...corner(-1, -1)]
  L.fine(flatSlab(lot, 0.012), 'parkLawn')
  const FOUNT = [-0.32, 0.53]
  const REAR = [-0.32, -0.93]
  const court = [[-1.02, -0.12], [0.2, -0.12], [0.2, 1.2], [-0.52, 1.2], [-0.58, 1.04], [-0.72, 0.9], [-0.92, 0.82], [-1.2, 0.79], [-1.2, 0.36], [-1.02, 0.3]]
  L.fine(flatSlab(court, S), 'castleStoneLight')
  L.fine(flatSlab([[0.2, 0.08], [1.0, 0.08], [1.0, 1.18], [0.2, 1.18]], S), 'promenade')
  L.fine(flatSlab([[-0.62, -0.6], [-0.62, -1.2], [0.42, -1.2], [0.42, -0.6]], S), 'castleStoneLight')
  L.fine(flatSlab([[-1.1, -0.72], [-0.6, -0.72], [-0.6, -1.17], [-1.1, -1.17]], S), 'promenade')
  L.fine(box(0.34, 0.016, 0.14), 'flagstone', [-0.28, 0.008, 1.24])
  L.fine(box(0.14, 0.016, 0.34), 'flagstone', [-1.24, 0.008, 0.58])
  L.fine(box(0.3, 0.016, 0.1), 'flagstone', [REAR[0], 0.008, -1.23])
  // 同心圓石磚：以噴水池為中心一圈一圈往外鋪
  const insidePoly = (poly, x, z) => poly.reduce((hit, [x1, z1], i) => {
    const [x2, z2] = poly[(i + 1) % poly.length]
    return (z1 > z) !== (z2 > z) && x < ((x2 - x1) * (z - z1)) / (z2 - z1) + x1 ? !hit : hit
  }, false)
  const cobble = ([cx, cz], from, to, ok) => {
    for (let r = from; r < to; r += 0.042) {
      const count = Math.round((Math.PI * 2 * r) / 0.05)
      for (let i = 0; i < count; i += 1) {
        const a = ((i + (Math.round(r / 0.042) % 2) * 0.5) / count) * Math.PI * 2
        const [x, z] = [cx + Math.cos(a) * r, cz + Math.sin(a) * r]
        if (ok(x, z)) L.fine(box(0.034, 0.003, 0.042), (i * 7 + Math.round(r * 100)) % 5 < 2 ? 'castleStone' : 'flagstone', [x, S, z], [0, -a, 0])
      }
    }
  }
  const inner = offsetPolygon([...court].reverse(), 0)
  cobble(FOUNT, 0.23, 1.0, (x, z) => insidePoly(inner, x, z) && x < 0.18 && x > -1.18 && z < 1.18 && z > -0.08)
  cobble(REAR, 0.19, 0.8, (x, z) => x > -0.6 && x < 0.4 && z > -1.18 && z < -0.64)

  // ---- 主樓：一整圈外牆、樓層線腳、簷口與女兒牆 ----
  const walls = [
    [-1.02, -0.74], [-0.68, -0.74], [-0.68, -0.62], [-0.56, -0.62], [-0.56, -0.68], [-0.08, -0.68], [-0.08, -0.62], [0.56, -0.62], [0.56, -1.0], [1.0, -1.0],
    [1.0, 0.28], [1.03, 0.28], [1.03, 0.78], [0.53, 0.78], [0.53, 0.28], [0.56, 0.28], [0.56, -0.1], [-0.08, -0.1], [-0.08, -0.04], [-0.56, -0.04], [-0.56, -0.1], [-1.02, -0.1],
  ]
  L.fine(flatSlab(walls, HOTEL_H), 'lutetia')
  const band = (d, y, h, token = 'lutetiaLight') => L.fine(flatSlab(offsetPolygon(walls, d), h), token, [0, y, 0])
  band(0.014, 0, 0.026, 'lutetiaDeep')
  let level = 0
  HOTEL_FLOORS.forEach((h, f) => {
    level += h
    band(f === 0 ? 0.014 : 0.007, level - 0.006, f === 0 ? 0.014 : 0.008)
  })
  band(0.02, HOTEL_H - 0.018, 0.01)
  band(0.034, HOTEL_H - 0.008, 0.014)
  const parapet = offsetPolygon(walls, 0.016)
  parapet.forEach((p, i) => stoneBalusters(L, p, parapet[(i + 1) % parapet.length], HOTEL_H + 0.006, 0.036))
  // 每面牆：[開間數, 選項]；沒列出的短牆只有石材
  const faces = {
    0: [3, { long: [0, 2] }], 6: [5, {}], 7: [3, {}], 8: [4, { long: [1, 2], seed: 2 }], 9: [11, { long: [4, 6], seed: 1, door: true }], 11: [4, { long: [0, 3], seed: 4 }],
    12: [4, { long: [0, 3], seed: 5 }], 13: [4, { seed: 2, lamps: true }], 15: [3, { seed: 3, lamps: true }], 16: [5, { seed: 6 }], 20: [4, { long: [1, 2], seed: 1, lamps: true }], 21: [5, { long: [1, 3], seed: 2 }],
  }
  walls.forEach((p, i) => {
    const [F, w] = wallOf(L, walls, i)
    const face = faces[i]
    if (face) {
      parisWall(F, w, face[0], face[1])
      mansardWindows(F, w, face[0], { upper: true })
    }
    // 轉角隅石（只畫外凸的角）
    const prev = walls[(i + walls.length - 1) % walls.length]
    const next = walls[(i + 1) % walls.length]
    const after = walls[(i + 2) % walls.length]
    const convex = (a, q, c) => (q[0] - a[0]) * (c[1] - q[1]) - (q[1] - a[1]) * (c[0] - q[0]) > 0
    if (w < 0.1) return
    for (const [ok, s] of [[convex(prev, p, next), 1], [convex(p, next, after), -1]]) {
      if (!ok) continue
      for (let k = 0; k < 19; k += 1) {
        const q = k % 2 ? 0.022 : 0.034
        F.fine(box(q, 0.034, 0.012), 'lutetiaLight', [s * (-w / 2 + q / 2 - 0.006), 0.05 + k * 0.0435, 0])
      }
    }
  })

  // ---- 屋頂：藍灰石板孟莎屋頂、鋅皮平頂、煙囪與鑄鐵花邊 ----
  const roofs = { main: [-0.8, 0.7, -0.612, -0.112], left: [-1.01, -0.69, -0.73, -0.11], wing: [0.57, 0.99, -0.99, 0.5], end: [0.54, 1.02, 0.29, 0.77] }
  for (const rect of Object.values(roofs)) mansard(L, rect, HOTEL_H + 0.006)
  const TOP = HOTEL_H + MANSARD_H + 0.012
  cresting(L, [-0.915, -0.785, -0.64, -0.21], TOP)
  cresting(L, [0.64, 0.92, 0.39, 0.67], TOP)
  for (const [x, z, a] of [[-0.95, -0.36, false], [-0.69, -0.46, false], [-0.62, -0.24, true], [0.04, -0.24, true], [0.1, -0.48, true], [0.4, -0.36, false], [0.66, -0.62, false], [0.9, -0.8, false], [0.78, -0.9, true], [0.9, -0.1, false], [0.66, 0.12, false], [0.9, 0.34, false]]) chimneyStack(L, [x, z], TOP - 0.02, a)
  // 中央方形圓頂：弧形石板坡、平頂花邊、小尖頂與避雷針
  const [dw, dd, dz] = [0.47, 0.63, -0.36]
  let [insetSum, dy] = [0, HOTEL_H + 0.006]
  for (let k = 0; k < 8; k += 1) {
    const at = (t) => 0.13 * (1 - Math.sqrt(1 - (t * 0.94) ** 2)) / (1 - Math.sqrt(1 - 0.94 ** 2))
    const step = at((k + 1) / 8) - at(k / 8)
    L.fine(insetBlock(dw - insetSum * 2, 0.043, dd - insetSum * 2, step), 'mansard', [-0.32, dy, dz])
    insetSum += step
    dy += 0.043
    if (k < 7) L.fine(box(dw - insetSum * 2 + 0.004, 0.003, dd - insetSum * 2 + 0.004), 'mansardDeep', [-0.32, dy, dz])
  }
  const [cw, cd] = [dw - insetSum * 2, dd - insetSum * 2]
  L.fine(box(cw + 0.03, 0.014, cd + 0.03), 'zinc', [-0.32, dy + 0.004, dz])
  L.fine(insetBlock(cw, 0.055, cd, cw / 2 - 0.004), 'zinc', [-0.32, dy + 0.01, dz])
  cresting(L, [-0.32 - cw / 2 - 0.008, -0.32 + cw / 2 + 0.008, dz - cd / 2 - 0.008, dz + cd / 2 + 0.008], dy + 0.01)
  L.fine(cyl(0.0015, 0.004, 0.075, 6), 'euroIron', [-0.32, dy + 0.1, dz])
  L.fine(ball(0.006, 8, 6), 'gilt', [-0.32, dy + 0.068, dz])
  for (const s of [-1, 1]) for (const oz of [-0.13, 0, 0.13]) {
    const O = placed(L, [-0.32 + s * (dw / 2 - 0.025), HOTEL_H + 0.17, dz + oz], s * HALF)
    O.fine(cyl(0.024, 0.024, 0.05, 14), 'zinc', [0, 0, 0], [HALF, 0, 0])
    O.fine(cyl(0.016, 0.016, 0.054, 12), 'suiteLit', [0, 0, 0], [HALF, 0, 0])
  }
  for (const s of [-1, 1]) for (const ox of [-0.095, 0.095]) {
    const O = placed(L, [-0.32 + ox, HOTEL_H + 0.2, dz + s * (dd / 2 - 0.03)], s > 0 ? 0 : Math.PI)
    O.fine(cyl(0.022, 0.022, 0.05, 14), 'zinc', [0, 0, 0], [HALF, 0, 0])
    O.fine(cyl(0.0145, 0.0145, 0.054, 12), 'suiteLit', [0, 0, 0], [HALF, 0, 0])
  }

  // ---- 前後兩面山牆門廊 ----
  const front = wallOf(L, walls, 18)[0]
  const back = wallOf(L, walls, 4)[0]
  const steps = (F, w) => {
    for (let k = 0; k < 3; k += 1) F.fine(box(w - k * 0.03, 0.01 * (k + 1), 0.09 - k * 0.022), 'lutetiaLight', [0, S + 0.005 * (k + 1), 0.045 - k * 0.011])
    F.fine(box(0.07, 0.003, 0.05), 'cinnabar', [0, S + 0.0315, 0.022])
    F.fine(box(0.07, 0.003, 0.19), 'cinnabar', [0, S + 0.002, 0.185])
  }
  for (const F of [front, back]) {
    pavilionFront(F, 0.48)
    for (const x of [-0.145, 0, 0.145]) {
      F.fine(archPane(0.092, 0.152, 0.01), 'lutetiaLight', [x, S + 0.03, 0])
      F.fine(archPane(0.072, 0.138, 0.014), 'suiteLit', [x, S + 0.03, 0])
      for (const dx of [-0.034, 0, 0.034]) F.fine(box(0.004, 0.1, 0.018), 'gilt', [x + dx, S + 0.08, 0.007])
      F.fine(box(0.072, 0.004, 0.018), 'gilt', [x, S + 0.13, 0.007])
    }
    for (const x of [-0.215, -0.0725, 0.0725, 0.215]) wallLamp(F, x, 0.13)
    // 扇形玻璃雨棚：淺淺的弧面、放射狀骨架與垂邊燈泡
    const [rx, rz] = F === front ? [0.27, 0.19] : [0.24, 0.12]
    const my = 0.196
    F.fine(new SphereGeometry(1, 24, 6, 0, Math.PI, 0, HALF).scale(rx, 0.045, rz), 'verdigris', [0, my, 0.004])
    const rim = (a, k = 1) => [Math.cos(a) * rx * k, Math.sin(a) * rz * k + 0.004]
    for (let i = 0; i < 18; i += 1) {
      const [[x1, z1], [x2, z2]] = [rim((i / 18) * Math.PI), rim(((i + 1) / 18) * Math.PI)]
      const E1 = placed(F, [(x1 + x2) / 2, my - 0.006, (z1 + z2) / 2], -Math.atan2(z2 - z1, x2 - x1))
      E1.fine(box(Math.hypot(x2 - x1, z2 - z1) + 0.002, 0.016, 0.005), 'bronze')
      E1.fine(ball(0.0042, 6, 4), 'lamp', [0, -0.011, 0])
      if (i && i % 2 === 0) {
        const line = Array.from({ length: 6 }, (_, k) => {
          const t = (k / 5) * HALF
          const [px, pz] = rim((i / 18) * Math.PI, Math.sin(t))
          return [px, my + Math.cos(t) * 0.046, pz]
        })
        F.fine(taperTube(smoothLine(line, 6), () => 0.0022, { sides: 4 }), 'bronze')
      }
    }
    F.fine(new SphereGeometry(1, 24, 4, 0, Math.PI, 0, HALF).scale(rx * 0.97, 0.01, rz * 0.97), 'lamp', [0, my - 0.012, 0.004])
    steps(F, 0.42)
  }
  for (const s of [-1, 1]) {
    front.fine(cyl(0.005, 0.006, 0.18, 10), 'bronze', [s * 0.2, S + 0.088, 0.135])
    front.strut([s * 0.1, 0.27, 0.02], [s * 0.14, 0.37, 0.12], 0.0026, 'euroIron', false, 5)
    front.fine(ball(0.005, 6, 4), 'gilt', [s * 0.14, 0.372, 0.12])
    // 旗幟：左邊深藍底金星、右邊白底徽章
    const flag = placed(front, [s * 0.128, 0.31, 0.092], s * 0.35)
    flag.fine(box(0.05, 0.078, 0.003), s < 0 ? 'euroBlue' : 'linen', [0, -0.006, 0], [0, 0, s * 0.12])
    if (s > 0) flag.fine(box(0.052, 0.01, 0.0045), 'cinnabar', [0, 0.031, 0], [0, 0, 0.12])
    if (s < 0) for (let i = 0; i < 12; i += 1) flag.fine(box(0.003, 0.003, 0.005), 'gilt', [Math.cos(i * 0.5236) * 0.015, -0.006 + Math.sin(i * 0.5236) * 0.015, 0])
    else {
      flag.fine(rbox(0.018, 0.024, 0.006, 0.002), 'cinnabar', [0, -0.006, 0])
      flag.fine(ball(0.005, 6, 4), 'gilt', [0, 0.012, 0])
    }
    coneTree(L, [-0.32 + s * 0.285, 0.155], 0.9, S, true)
    coneTree(L, [-0.32 + s * 0.275, -0.75], 0.85, S, true)
  }

  // ---- 右翼外側的側門 ----
  const side = placed(L, [1.0, 0, -0.36], HALF)
  side.fine(archPane(0.075, 0.15, 0.016), 'lutetiaLight', [0, 0.02, 0])
  side.fine(archPane(0.055, 0.136, 0.02), 'cedarDeep', [0, 0.022, 0])
  side.fine(box(0.003, 0.12, 0.024), 'bronze', [0, 0.08, 0.01])
  for (let k = 0; k < 3; k += 1) side.fine(box(0.13 - k * 0.012, 0.01 * (k + 1), 0.07 - k * 0.02), 'lutetiaLight', [0, 0.012 + 0.005 * (k + 1), 0.035 - k * 0.01])
  side.fine(box(0.1, 0.008, 0.1), 'flagstone', [0, 0.012, 0.13])
  for (const s of [-1, 1]) wallLamp(side, s * 0.056, 0.125)

  // ---- 內角的拱廊餐廳與屋頂露台、門前餐座 ----
  const LH = 0.2
  L.fine(box(0.6, LH, 0.2), 'lutetia', [0.26, LH / 2, 0.0])
  L.fine(box(0.624, 0.014, 0.224), 'lutetiaLight', [0.248, LH, 0.0])
  const loggia = placed(L, [0.26, 0, 0.1])
  for (let k = 1; k < 7; k += 1) loggia.fine(box(0.6, 0.0035, 0.003), 'lutetiaDeep', [0, k * 0.028, 0])
  for (let i = 0; i < 5; i += 1) {
    archWindow(loggia, -0.24 + i * 0.12, 0.07, 0.145, 0.022)
    if (i) wallLamp(loggia, -0.3 + i * 0.12, 0.12)
  }
  const terrace = LH + 0.007
  stoneBalusters(L, [-0.05, 0.1], [0.55, 0.1], terrace, 0.042)
  stoneBalusters(L, [-0.055, -0.03], [-0.055, 0.1], terrace, 0.042)
  for (const x of [0.06, 0.2, 0.34, 0.48]) cafeTable(L, [x, 0.03], x * 3, terrace)
  for (const x of [-0.01, 0.13, 0.27, 0.41]) pottedPlant(placed(L, [0, terrace, 0]), [x, 0.068], 0.95, null, 'lutetiaLight')
  parasolTable(L, [0.29, 0.19], 0.3, S)
  parasolTable(L, [0.45, 0.2], -0.4, S)
  cafeTable(L, [0.31, 0.32], 1.1, S)
  cafeTable(L, [0.46, 0.33], 0.2, S)

  // ---- 前庭：噴水池、迴車道上的古董車、石欄杆 ----
  grandFountain(L, FOUNT, 0.155)
  const loop = new CatmullRomCurve3(Array.from({ length: 24 }, (_, i) => v3(FOUNT[0] + Math.cos((i / 24) * Math.PI * 2) * 0.27, 0, FOUNT[1] - Math.sin((i / 24) * Math.PI * 2) * 0.27)), true, 'centripetal')
  circlingCar(L, loop, 0.62, S + 0.002, 'champagne', true)
  antiqueCar(L, [-0.84, 0.06], 0, 'graphite', S + 0.002)
  antiqueCar(L, [0.115, 0.3], HALF, 'graphite', S + 0.002)
  antiqueCar(L, [-0.28, 1.03], HALF, 'castleBlueDeep', S + 0.002)
  stoneBalusters(L, [0.2, 0.13], [0.2, 0.4], S, 0.045)
  stoneBalusters(L, [0.2, 0.52], [0.2, 1.16], S, 0.045)
  for (const z of [0.4, 0.52, 0.8]) stoneUrn(L, [0.2, z], S + 0.045)

  // ---- 右前花園：兩座刺繡花壇、小噴水池、壁龕花架牆 ----
  const garden = placed(L, [0, S, 0])
  broderie(garden, [0.37, 0.58], 0.26, 0.34)
  broderie(garden, [0.42, 0.98], 0.36, 0.32, false)
  broderie(garden, [0.72, 0.98], 0.2, 0.32)
  grandFountain(garden, [0.42, 0.98], 0.07, false)
  hotelWall(L, [[0.9, 0.79], [0.9, 1.17]], 0.19)
  const niche = placed(L, [0.885, 0, 0.98], -HALF)
  niche.fine(archPane(0.1, 0.165, 0.012), 'lutetiaLight', [0, 0.01, 0])
  niche.fine(archPane(0.072, 0.145, 0.015), 'lutetiaDeep', [0, 0.014, 0])
  niche.fine(box(0.03, 0.03, 0.026), 'lutetiaLight', [0, 0.03, 0.016])
  niche.fine(cyl(0.006, 0.0105, 0.05, 8), 'lutetiaLight', [0, 0.068, 0.018])
  niche.fine(ball(0.008, 8, 6), 'lutetiaLight', [0, 0.1, 0.018])
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i += 1) niche.fine(box(0.0035, 0.15, 0.004), 'teak', [s * (0.07 + i * 0.032), 0.095, 0.004])
    for (let i = 0; i < 26; i += 1) niche.fine(ball(0.0115, 6, 4), i % 6 === 0 ? 'blossom' : i % 2 ? 'parkLeaf' : 'parkLeafDeep', [s * (0.066 + ((i * 7) % 11) * 0.0105), 0.03 + ((i * 5) % 13) * 0.0115, 0.01])
  }
  for (const [x, z] of [[1.02, 0.86], [1.12, 1.0], [1.02, 1.1]]) coneTree(L, [x, z], 1.15, 0.01)

  // ---- 左前轉角花圃 ----
  hedgeRow(L, [-1.15, 0.9], [-1.15, 1.02], 0.01, 0.034, 0.05)
  hedgeRow(L, [-0.98, 1.15], [-0.62, 1.15], 0.01, 0.034, 0.05)
  coneTree(L, [-0.98, 0.98], 1.5, 0.01)
  for (const [x, z, s, c] of [[-0.84, 1.02, 0.6, 'blossom'], [-1.04, 0.87, 0.5, 'petal'], [-0.7, 1.05, 0.5, 'petal']]) azalea(L, [x, z], s, c)

  // ---- 後院：噴水池、花壇、餐座、步道旁的樹籬 ----
  grandFountain(L, REAR, 0.115)
  broderie(garden, [-0.86, -0.97], 0.38, 0.3)
  cafeTable(L, [0.06, -0.72], 0.4, S)
  cafeTable(L, [0.22, -0.73], -0.5, S)
  hedgeRow(L, [0.48, -1.15], [0.48, -0.72], 0.01, 0.04, 0.05, 'blossom')
  coneTree(L, [0.3, -1.12], 1.2, S)
  coneTree(L, [-0.62, -1.12], 1.1, S)
  coneTree(L, [-1.14, -0.76], 1.2, 0.01)

  // ---- 左右兩側的花圃 ----
  for (const [z0, z1] of [[-0.98, -0.5], [-0.22, 0.24], [0.32, 0.74]]) hedgeRow(L, [1.17, z0], [1.17, z1], 0.01, 0.036, 0.045, 'blossom')
  for (let i = 0; i < 9; i += 1) {
    const z = -0.92 + i * 0.2
    if (Math.abs(z + 0.36) > 0.14) azalea(L, [1.085, z], 0.42, i % 2 ? 'petal' : 'blossom')
  }
  hedgeRow(L, [-1.16, -0.6], [-1.16, 0.26], 0.01, 0.036, 0.045, 'blossom')
  for (const z of [-0.5, -0.32, -0.14]) azalea(L, [-1.085, z], 0.42, 'petal')

  // ---- 圍欄與柵門：前方與兩側鐵欄杆、後方石牆 ----
  const fl = corner(-1, 1)
  const fr = corner(1, 1)
  ironFence(L, [[-0.5, E], ...fl, [-E, 0.8]])
  ironFence(L, [[-0.06, E], ...fr, ...corner(1, -1).reverse().slice(0, 1)])
  ironFence(L, [[-E, 0.36], [-E, -0.98]])
  const bl = corner(-1, -1)
  const br = corner(1, -1)
  hotelWall(L, [[REAR[0] - 0.17, -E], ...bl])
  hotelWall(L, [[REAR[0] + 0.17, -E], [0.24, -E]])
  hotelWall(L, [[0.34, -E], ...br])
  for (const x of [0.24, 0.34]) gatePier(L, [x, -E], false, 0.14)
  L.fine(archPane(0.05, 0.115, 0.012), 'euroIron', [0.29, 0.01, -E - 0.006])
  const [gx, gz] = [-0.28, 0.58]
  for (const s of [-1, 1]) {
    gatePier(L, [gx + s * 0.2, E])
    gatePier(L, [-E, gz + s * 0.2])
    gatePier(L, [REAR[0] + s * 0.15, -E], false)
    gateLeaf(L, [gx + s * 0.17, E - 0.02], s > 0 ? HALF * 1.12 : HALF * 0.88, 0.13)
    gateLeaf(L, [-E + 0.02, gz + s * 0.17], s * -0.12, 0.13)
    gateLeaf(L, [REAR[0] + s * 0.122, -E], s > 0 ? Math.PI : 0, 0.1)
  }
  for (const [x, z] of [[-E, -0.98], [E, -1.0], [E, 1.0], [-1.0, E], [1.0, E]]) gatePier(L, [x, z], false, 0.135)

  // ---- 人行道：行道樹、街燈、長椅 ----
  for (const [x, z] of [[-1.35, -0.9], [-1.35, -0.42], [-1.35, 0.06], [-1.3, 1.3], [1.35, -0.72], [1.35, 0.1], [1.3, 1.28], [-0.95, -1.35], [0.85, -1.35]]) cityTree(L, [x, z], 1.05)
  for (const [x, z] of [[-1.29, -0.66], [-1.29, 0.3], [-0.66, 1.3], [0.24, 1.3], [0.98, 1.3], [1.29, -1.02], [1.29, -0.3], [1.29, 0.62], [-0.62, -1.3], [0.02, -1.3]]) parisLamp(L, [x, z])
  const walk = placed(L, [0, 0.01, 0])
  for (const [x, z, a] of [[-1.28, -0.16, -HALF], [-0.86, 1.29, 0], [0.5, 1.29, 0], [1.28, -0.5, HALF], [1.28, 0.36, HALF], [-0.78, -1.29, Math.PI], [0.5, -1.29, Math.PI]]) parkBench(walk, [x, z], a)

  // ---- 旅客、門房與行李 ----
  suitcase(L, [-0.68, 0.2], 'bronze', S)
  luggageCart(L, [0.03, 0.05 + 0.1], 0.5, S)
  people(L, [
    [-0.45, 0.13, S, 'graphite'], [-0.74, 0.28, S, 'slate'], [-0.18, 0.13, S, 'graphite'], [-0.98, 0.24, S, 'dusty'], [-0.78, 0.6, S, 'bronze'], [0.02, 0.9, S, 'slate'],
    [-0.5, 0.98, S, 'cinnabar'], [0.4, 1.385, 0.01, 'slate'], [0.72, 1.36, 0.01, 'cinnabar'], [-0.4, 1.36, 0.01, 'graphite'], [-1.36, 0.52, 0.01, 'dusty'],
    [1.36, -0.12, 0.01, 'slate'], [1.36, 0.8, 0.01, 'bronze'], [-0.08, -0.98, S, 'graphite'], [0.12, -0.95, S, 'dusty'], [0.3, -1.36, 0.01, 'slate'], [-0.3, -1.36, 0.01, 'cinnabar'],
  ])
}

// ---------- 迪士尼樂園：童話城堡、護城河、摩天輪、雲霄飛車、旋轉木馬、美國小鎮大街與環園小火車 ----------
// 參考使用者提供的兩張等角插畫（前、後兩個方向）：右前角（+x+z）為入口大門與圓形廣場，左後角（−x−z）為面向大門的城堡，
// 沿名牌面（+z）為高架車站與小火車、內側一排大街店屋；左側（−x）為木構小鎮，後方（−z）為摩天輪與咖啡杯，右後角為雲霄飛車與岩山
const PARK_Y = 0.04 // 園區地面高度（護城河低於地面）
// 四邊往上收的方台（孟莎屋頂）：k 為頂面相對底面的比例
function frustum(w, d, h, k) {
  const geometry = new CylinderGeometry(Math.SQRT1_2 * k, Math.SQRT1_2, h, 4).rotateY(Math.PI / 4).toNonIndexed()
  geometry.scale(w, 1, d)
  geometry.computeVertexNormals()
  return geometry
}
// 尖塔屋頂：簷口微微外撇的圓錐、金色滾邊與塔尖，flag 為旗子色票
function spireRoof(L, [x, y, z], r, h, { token = 'castleBlue', flag = null, tip = 0.05 } = {}) {
  L.fine(new LatheGeometry([[0.001, 0], [r * 1.22, 0], [r * 1.24, h * 0.03], [r * 0.95, h * 0.16], [r * 0.55, h * 0.5], [r * 0.2, h * 0.84], [0.001, h]].map(([a, b]) => new Vector2(a, b)), 16), token, [x, y, z])
  L.fine(cyl(r * 1.25, r * 1.25, 0.007, 16), 'gilt', [x, y + 0.002, z])
  L.fine(ball(0.007, 8, 6), 'gilt', [x, y + h, z])
  L.fine(cyl(0.0015, 0.003, tip, 5), 'gilt', [x, y + h + tip / 2, z])
  if (flag) L.fine(prismShape(0.02, 0.036, 0.002).rotateZ(0).rotateX(Math.PI / 2), flag, [x, y + h + tip * 0.75, z + 0.002], [0, 0, 0])
}
// 圓塔上的一圈砌石：隨機深淺的小石塊
function towerStones(L, [x, y, z], r, h, seed) {
  const rows = Math.round(h / 0.028)
  for (let i = 0; i < rows; i += 1) for (let k = 0; k < 7; k += 1) {
    const a = (k / 7) * Math.PI * 2 + i * 0.47 + seed
    if ((i * 5 + k * 3 + seed) % 7 > 4) continue
    L.fine(box(0.024, 0.013, 0.005), (i + k) % 2 ? 'castleStoneLight' : 'castleStoneDeep', [x + Math.sin(a) * r * 0.985, y + 0.014 + i * 0.028, z + Math.cos(a) * r * 0.985], [0, a, 0])
  }
}
// 一圈城垛
function battlement(L, [x, y, z], r, count, token) {
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2
    L.fine(box(((r * Math.PI * 2) / count) * 0.55, 0.018, 0.01), token, [x + Math.sin(a) * r, y + 0.009, z + Math.cos(a) * r], [0, a, 0])
  }
}
// 粉色塔樓：塔身、線腳、尖拱窗與外挑的瞭望台
function pinkTower(L, [x, y, z], r, h, roofH, { gold = false, flag = null, windows = 3, gallery = true } = {}) {
  L.fine(cyl(r, r, h, 14), 'castlePink', [x, y + h / 2, z])
  const levels = Math.max(1, Math.round(h / 0.12))
  for (let f = 0; f < levels; f += 1) {
    if (f) L.fine(cyl(r + 0.004, r + 0.004, 0.006, 14), 'castleTrim', [x, y + (h / levels) * f, z])
    for (let k = 0; k < windows; k += 1) {
      const a = (k / windows) * Math.PI * 2 + (f % 2) * 0.6
      const wy = y + (h / levels) * (f + 0.52)
      L.fine(box(r * 0.5, 0.036, 0.006), 'castleTrim', [x + Math.sin(a) * r * 0.99, wy, z + Math.cos(a) * r * 0.99], [0, a, 0])
      L.fine(box(r * 0.3, 0.028, 0.008), 'suiteLit', [x + Math.sin(a) * r * 0.99, wy, z + Math.cos(a) * r * 0.99], [0, a, 0])
    }
  }
  const top = y + h
  if (gallery) {
    L.fine(cyl(r * 1.32, r, r * 0.8, 14), 'castleTrim', [x, top - r * 0.1, z])
    battlement(L, [x, top + r * 0.3, z], r * 1.25, 10, 'castlePink')
    L.fine(cyl(r * 0.95, r * 0.95, 0.05, 14), 'castlePink', [x, top + r * 0.3 + 0.02, z])
    spireRoof(L, [x, top + r * 0.3 + 0.045, z], r * 0.95, roofH, { token: gold ? 'gilt' : 'castleBlue', flag })
  } else spireRoof(L, [x, top, z], r, roofH, { token: gold ? 'gilt' : 'castleBlue', flag })
}
// 山牆廳堂：粉牆、陡峭藍瓦與金色收邊，正面（+z）有尖拱大窗
function gabledHall(L, [x, y, z], w, d, h, roofH, { clock = false, rose = true } = {}) {
  const H = placed(L, [x, y, z])
  H.fine(box(w, h, d), 'castlePink', [0, h / 2, 0])
  const front = prismShape(w, roofH, d) // 屋脊沿 z
  front.rotateY(Math.PI / 2)
  H.fine(front, 'castlePink', [0, h, 0])
  const len = Math.hypot(w / 2, roofH)
  const tilt = Math.atan2(roofH, w / 2)
  for (const s of [-1, 1]) {
    H.fine(box(len + 0.012, 0.01, d + 0.014), 'castleBlue', [s * (w / 4 + 0.003), h + roofH / 2 + 0.002, 0], [0, 0, -s * tilt])
    for (const e of [-1, 1]) H.fine(box(len + 0.014, 0.014, 0.006), 'gilt', [s * (w / 4 + 0.003), h + roofH / 2 + 0.002, e * (d / 2 + 0.008)], [0, 0, -s * tilt])
  }
  H.fine(box(0.006, 0.01, d), 'gilt', [0, h + roofH + 0.004, 0])
  for (const e of [-1, 1]) H.fine(cone(0.006, 0.05, 6), 'gilt', [0, h + roofH + 0.03, e * (d / 2)])
  for (const e of [-1, 1]) {
    if (rose) {
      H.fine(box(w * 0.4, h * 0.62, 0.006), 'castleTrim', [0, h * 0.5, e * (d / 2 + 0.002)])
      for (const s of [-1, 1]) H.fine(box(w * 0.15, h * 0.54, 0.01), 'suiteLit', [s * w * 0.09, h * 0.5, e * (d / 2 + 0.002)])
      H.fine(halfDisc(w * 0.17, 0.005), 'suiteLit', [0, h * 0.81, e * (d / 2 + 0.002) - (e < 0 ? 0.005 : 0)])
    }
    if (clock) {
      H.fine(cyl(w * 0.15, w * 0.15, 0.008, 18), 'gilt', [0, h + roofH * 0.3, e * (d / 2 + 0.002)], [Math.PI / 2, 0, 0])
      H.fine(cyl(w * 0.12, w * 0.12, 0.012, 18), 'white', [0, h + roofH * 0.3, e * (d / 2 + 0.002)], [Math.PI / 2, 0, 0])
      H.fine(box(0.003, 0.016, 0.018), 'parkIron', [0, h + roofH * 0.3 + 0.006, e * (d / 2)])
      H.fine(box(0.011, 0.003, 0.018), 'parkIron', [e * 0.004, h + roofH * 0.3, e * (d / 2)])
    }
  }
}
// 整座城堡（原點為城堡中心、正門朝 +z）
function fairyCastle(L) {
  const WALL = [[-0.18, -0.52], [0.18, -0.52], [0.45, -0.22], [0.45, 0.15], [0.2, 0.4], [-0.2, 0.4], [-0.45, 0.15], [-0.45, -0.22]]
  const H = 0.24
  // 岩石基座
  const rocks = [...WALL, WALL[0]]
  for (let i = 0; i < WALL.length; i += 1) {
    const [[x1, z1], [x2, z2]] = [rocks[i], rocks[i + 1]]
    const count = Math.round(Math.hypot(x2 - x1, z2 - z1) / 0.055)
    for (let k = 0; k < count; k += 1) {
      const t = k / count
      const [x, z] = [x1 + (x2 - x1) * t, z1 + (z2 - z1) * t]
      if (Math.abs(x) < 0.13 && z > 0.3) continue
      const m = 1 + 0.045 / Math.hypot(x, z)
      const r = 0.032 + ((i * 3 + k * 5) % 4) * 0.007
      L.fine(ball(r, 6, 4), (i + k) % 3 ? 'parkRock' : 'parkRockLight', [x * m, -0.012 + (k % 2) * 0.012, z * m], [i, k * 1.7, 0.4], [1.2, 1.05, 1])
    }
  }
  // 石牆：砌石、城垛與走道
  L.fine(flatSlab(offsetPolygon(WALL, 0.012), 0.05), 'castleStoneDeep', [0, -0.026, 0])
  L.fine(flatSlab(WALL, H + 0.026), 'castleStone', [0, -0.026, 0])
  L.fine(flatSlab(offsetPolygon(WALL, 0.012), 0.014), 'castleStoneLight', [0, H - 0.02, 0])
  for (let i = 0; i < WALL.length; i += 1) {
    const [F, w] = wallOf(L, WALL, i)
    for (let row = 0; row < 7; row += 1) for (let k = 0; k * 0.052 < w - 0.05; k += 1) {
      if ((i * 3 + row * 5 + k * 4) % 7 > 3) continue
      F.fine(box(0.036, 0.015, 0.006), (row + k) % 2 ? 'castleStoneLight' : 'castleStoneDeep', [-w / 2 + 0.035 + k * 0.052 + (row % 2) * 0.02, 0.025 + row * 0.029, 0])
    }
    const teeth = Math.round(w / 0.036)
    for (let k = 0; k < teeth; k += 1) F.fine(box(0.02, 0.028, 0.014), 'castleStoneLight', [-w / 2 + (w / teeth) * (k + 0.5), H + 0.008, 0])
    if (i === 0) for (const s of [-1, 0, 1]) { // 背面城牆的亮窗
      F.fine(box(0.034, 0.044, 0.008), 'castleTrim', [s * 0.075, 0.13, 0])
      F.fine(box(0.022, 0.034, 0.011), 'suiteLit', [s * 0.075, 0.13, 0])
    }
  }
  // 八座石造圓塔：藍色尖頂與旗子（其中一座為開放的城垛平台）
  WALL.forEach(([x, z], i) => {
    const r = i === 3 || i === 6 ? 0.062 : 0.056
    const h = [0.33, 0.29, 0.34, 0.33, 0.36, 0.36, 0.33, 0.34][i]
    L.fine(cyl(r, r * 1.12, h + 0.026, 16), 'castleStone', [x, h / 2 - 0.013, z])
    towerStones(L, [x, 0.02, z], r * 1.04, h - 0.06, i)
    for (const a of [0.4, 2.5, 4.6]) L.fine(box(0.012, 0.034, 0.008), 'suiteLit', [x + Math.sin(a) * r, h * 0.68, z + Math.cos(a) * r], [0, a, 0])
    L.fine(cyl(r * 1.24, r, 0.035, 16), 'castleStoneLight', [x, h + 0.005, z])
    battlement(L, [x, h + 0.022, z], r * 1.17, 10, 'castleStoneLight')
    if (i === 1) return
    L.fine(cyl(r * 0.92, r * 0.92, 0.05, 14), 'castleTrim', [x, h + 0.045, z])
    for (let k = 0; k < 5; k += 1) L.fine(box(0.014, 0.024, 0.006), 'suiteLit', [x + Math.sin(k * 1.257) * r * 0.92, h + 0.05, z + Math.cos(k * 1.257) * r * 0.92], [0, k * 1.257, 0])
    spireRoof(L, [x, h + 0.068, z], r * 0.96, 0.17, { flag: i % 2 ? 'rose' : null })
  })
  // 門樓：拱門、金邊藍瓦山牆、時鐘與兩側小角塔
  const G = placed(L, [0, 0, 0.42])
  G.fine(box(0.2, 0.31, 0.13), 'castleTrim', [0, 0.142, 0])
  for (const s of [-1, 1]) {
    G.fine(box(0.028, 0.32, 0.14), 'castlePink', [s * 0.09, 0.147, 0])
    G.fine(box(0.012, 0.026, 0.01), 'lamp', [s * 0.06, 0.1, 0.072])
  }
  G.fine(box(0.092, 0.115, 0.008), 'gilt', [0, 0.053, 0.066])
  G.fine(halfDisc(0.046, 0.008), 'gilt', [0, 0.11, 0.062])
  G.fine(box(0.076, 0.112, 0.012), 'shrine', [0, 0.05, 0.066])
  G.fine(halfDisc(0.038, 0.01), 'shrine', [0, 0.106, 0.063])
  for (const s of [-1, 0, 1]) G.fine(box(0.004, 0.13, 0.004), 'gilt', [s * 0.02, 0.075, 0.0735])
  for (const s of [-1, 0, 1]) {
    G.fine(box(0.03, 0.06, 0.006), 'castlePink', [s * 0.045, 0.222, 0.067])
    G.fine(box(0.018, 0.048, 0.01), 'suiteLit', [s * 0.045, 0.222, 0.067])
  }
  gabledHall(G, [0, 0.297, 0], 0.19, 0.14, 0.03, 0.17, { clock: true, rose: false })
  for (const s of [-1, 1]) pinkTower(G, [s * 0.1, 0.27, 0.055], 0.019, 0.1, 0.09, { gallery: false, windows: 2 })
  // 粉色主堡：層層往上收，藍瓦山牆、角塔與金色尖塔
  const T = H - 0.01
  L.fine(box(0.54, 0.16, 0.4), 'castlePink', [0, T + 0.08, -0.08])
  L.fine(box(0.56, 0.012, 0.42), 'castleTrim', [0, T + 0.16, -0.08])
  for (const [n, len, at] of [[14, 0.56, (t) => [t, 0.12, 0]], [14, 0.56, (t) => [t, -0.28, 0]], [10, 0.4, (t) => [0.275, -0.08 + t, 1]], [10, 0.4, (t) => [-0.275, -0.08 + t, 1]]]) {
    for (let i = 0; i < n; i += 1) {
      const [x, z, side] = at(-len / 2 + (len / n) * (i + 0.5))
      L.fine(box(side ? 0.01 : 0.02, 0.022, side ? 0.02 : 0.01), 'castlePink', [x, T + 0.176, z])
    }
  }
  for (const s of [-1, 1]) for (const z of [-0.2, -0.08, 0.04]) {
    L.fine(box(0.008, 0.07, 0.04), 'castleTrim', [s * 0.27, T + 0.08, z])
    L.fine(box(0.012, 0.056, 0.026), 'suiteLit', [s * 0.27, T + 0.08, z])
  }
  for (const s of [-1, 1]) {
    gabledHall(L, [s * 0.18, T, 0.08], 0.14, 0.14, 0.17, 0.13)
    gabledHall(placed(L, [s * 0.27, T, -0.1], s * Math.PI * 0.5), [0, 0, 0], 0.16, 0.12, 0.15, 0.13)
    pinkTower(L, [s * 0.27, T, 0.1], 0.026, 0.2, 0.12, {})
    pinkTower(L, [s * 0.27, T, -0.27], 0.028, 0.22, 0.13, { flag: s > 0 ? null : 'rose' })
  }
  L.fine(box(0.34, 0.1, 0.16), 'castlePink', [0, T + 0.05, -0.34])
  L.fine(box(0.352, 0.01, 0.172), 'castleTrim', [0, T + 0.1, -0.34])
  for (const s of [-1, 1]) {
    for (const x of [0.08, 0.13]) {
      L.fine(box(0.03, 0.06, 0.006), 'castleTrim', [s * x, T + 0.05, -0.422])
      L.fine(box(0.018, 0.048, 0.01), 'suiteLit', [s * x, T + 0.05, -0.422])
    }
    pinkTower(L, [s * 0.165, T, -0.41], 0.024, 0.17, 0.11, { flag: s > 0 ? 'rose' : null })
  }
  gabledHall(L, [0, T, -0.32], 0.17, 0.2, 0.24, 0.18) // 背面大窗的山牆廳堂
  const U = T + 0.16
  L.fine(box(0.32, 0.17, 0.24), 'castlePink', [0, U + 0.085, -0.07])
  L.fine(box(0.336, 0.01, 0.256), 'castleTrim', [0, U + 0.17, -0.07])
  gabledHall(L, [0.0, U, 0.02], 0.15, 0.1, 0.17, 0.13)
  gabledHall(L, [0.0, U + 0.1, -0.08], 0.17, 0.2, 0.15, 0.16)
  for (const [x, z, h, r, gold] of [[-0.15, 0.04, 0.22, 0.024, false], [0.15, 0.04, 0.2, 0.024, false], [-0.15, -0.18, 0.32, 0.026, true]]) pinkTower(L, [x, U, z], r, h, 0.12, { gold })
  pinkTower(L, [-0.055, U + 0.2, 0.0], 0.038, 0.3, 0.18, { flag: 'rose', windows: 4 })
  pinkTower(L, [-0.1, U + 0.17, -0.1], 0.024, 0.25, 0.15, { gold: true })
  // 最高的主塔：多層瞭望台與細長的金色尖頂
  const [mx, mz] = [0.11, -0.1]
  pinkTower(L, [mx, U, mz], 0.05, 0.48, 0.05, { windows: 4 })
  const M = U + 0.49
  L.fine(cyl(0.04, 0.04, 0.12, 14), 'castlePink', [mx, M + 0.06, mz])
  for (let k = 0; k < 6; k += 1) L.fine(box(0.014, 0.05, 0.006), 'suiteLit', [mx + Math.sin(k * 1.047) * 0.04, M + 0.075, mz + Math.cos(k * 1.047) * 0.04], [0, k * 1.047, 0])
  L.fine(cyl(0.052, 0.04, 0.02, 14), 'castleTrim', [mx, M + 0.124, mz])
  battlement(L, [mx, M + 0.134, mz], 0.049, 10, 'castlePink')
  spireRoof(L, [mx, M + 0.134, mz], 0.034, 0.24, { token: 'gilt', tip: 0.06 })
  for (let k = 0; k < 4; k += 1) {
    const a = k * 1.571 + 0.785
    spireRoof(L, [mx + Math.sin(a) * 0.042, M + 0.134, mz + Math.cos(a) * 0.042], 0.009, 0.055, { token: 'gilt', tip: 0.012 })
  }
}
// 維多利亞式店屋（正面朝 +z）：一樓櫥窗與條紋遮陽棚、二樓窗戶、簷口托座，屋頂為 mansard（孟莎）或 parapet（女兒牆）
function marketShop(L, [x, z], w, d, h, { wall = 'castlePink', trim = 'castleTrim', awn = 'rose', roof = 'parapet', slate = 'castleBlue', ends = [], face = 0 } = {}) {
  const S = placed(L, [x, 0, z], face)
  const F1 = h * 0.45
  S.fine(box(w, h, d), wall, [0, h / 2, 0])
  S.fine(box(w + 0.006, 0.014, d + 0.006), 'castleStoneDeep', [0, 0.007, 0])
  const facade = (F, span, main) => {
    const bays = Math.max(1, Math.round(span / 0.085))
    const bay = span / bays
    for (let i = 0; i < bays; i += 1) {
      const wx = -span / 2 + bay * (i + 0.5)
      F.fine(box(bay * 0.78, F1 - 0.05, 0.006), trim, [wx, F1 / 2 - 0.006, 0.002])
      F.fine(box(bay * 0.64, F1 - 0.066, 0.01), 'suiteLit', [wx, F1 / 2 - 0.004, 0.002])
      F.fine(box(0.003, F1 - 0.066, 0.013), trim, [wx, F1 / 2 - 0.004, 0.002])
      F.fine(box(bay * 0.52, h * 0.27, 0.006), trim, [wx, h * 0.68, 0.002])
      F.fine(box(bay * 0.36, h * 0.22, 0.01), (i + Math.round(x * 20)) % 3 ? 'suiteLit' : 'suiteDim', [wx, h * 0.68, 0.002])
      F.fine(box(0.003, h * 0.22, 0.013), trim, [wx, h * 0.68, 0.002])
      F.fine(prismShape(0.02, 0.012, bay * 0.6), trim, [wx, h * 0.82, 0.004])
    }
    F.fine(box(span, 0.022, 0.012), main ? slate : trim, [0, F1 + 0.006, 0.004]) // 招牌橫楣
    F.fine(box(span + 0.012, 0.012, 0.03), trim, [0, h * 0.92, 0.008])
    const teeth = Math.round(span / 0.03)
    for (let i = 0; i < teeth; i += 1) F.fine(box(0.008, 0.014, 0.016), trim, [-span / 2 + (span / teeth) * (i + 0.5), h * 0.92 - 0.012, 0.01])
    if (!main) return
    F.fine(box(span * 0.5, 0.006, 0.014), 'gilt', [0, F1 + 0.006, 0.004])
    const stripes = Math.round(span / 0.022)
    for (let i = 0; i < stripes; i += 1) F.fine(box(span / stripes, 0.004, 0.062), i % 2 ? 'linen' : awn, [-span / 2 + (span / stripes) * (i + 0.5), F1 - 0.022, 0.032], [0.5, 0, 0])
  }
  facade(placed(S, [0, 0, d / 2]), w, true)
  facade(placed(S, [0, 0, -d / 2], Math.PI), w, false)
  for (const e of ends) facade(placed(S, [(e * w) / 2, 0, 0], (e * Math.PI) / 2), d, true)
  if (roof === 'mansard') {
    S.fine(box(w + 0.02, 0.012, d + 0.02), trim, [0, h, 0])
    S.fine(frustum(w + 0.004, d + 0.004, 0.075, 0.78), slate, [0, h + 0.043, 0])
    S.fine(box(w * 0.8, 0.01, d * 0.8), 'castleStoneLight', [0, h + 0.084, 0])
    const n = Math.max(1, Math.round(w / 0.11))
    for (const s of [-1, 1]) for (let i = 0; i < n; i += 1) {
      const dx = -w / 2 + (w / n) * (i + 0.5)
      S.fine(box(0.036, 0.044, 0.03), trim, [dx, h + 0.036, s * (d / 2 - 0.016)])
      S.fine(box(0.022, 0.03, 0.034), 'suiteLit', [dx, h + 0.034, s * (d / 2 - 0.016)])
      S.fine(prismShape(0.05, 0.02, 0.04).rotateY(Math.PI / 2), slate, [dx, h + 0.058, s * (d / 2 - 0.016)])
    }
    for (let i = 0; i <= 8; i += 1) S.fine(cyl(0.0015, 0.0015, 0.018, 4), 'gilt', [-w * 0.39 + (w * 0.78 * i) / 8, h + 0.096, d * 0.38])
  } else {
    for (const s of [-1, 1]) {
      S.fine(box(w, 0.034, 0.012), wall, [0, h + 0.014, s * (d / 2 - 0.006)])
      S.fine(box(w + 0.008, 0.007, 0.02), trim, [0, h + 0.033, s * (d / 2 - 0.006)])
      S.fine(box(0.012, 0.034, d), wall, [s * (w / 2 - 0.006), h + 0.014, 0])
    }
    S.fine(prismShape(0.016, 0.03, w * 0.4), trim, [0, h + 0.035, d / 2 - 0.008])
    S.fine(box(w - 0.02, 0.004, d - 0.02), 'castleStoneLight', [0, h + 0.002, 0])
    S.fine(box(0.03, 0.03, 0.03), 'castleStone', [w * 0.2, h + 0.018, -d * 0.2])
  }
}
// 木構小鎮房屋（正面朝 +z）：石砌底層、露明木架的白牆、陡峭石板瓦與煙囪
function timberHouse(L, [x, z], w, d, h, roofH, face, seed = 0) {
  const S = placed(L, [x, 0, z], face)
  S.fine(box(w, h * 0.42, d), 'castleStone', [0, h * 0.21, 0])
  S.fine(box(w + 0.016, h * 0.58, d + 0.016), 'templeWall', [0, h * 0.71, 0])
  const frame = (F, span, gable) => {
    for (const y of [0.43, 0.7, 0.98]) F.fine(box(span + 0.02, 0.01, 0.008), 'cedarDeep', [0, h * y, 0.009])
    const n = Math.max(2, Math.round(span / 0.055))
    for (let i = 0; i <= n; i += 1) F.fine(box(0.008, h * 0.56, 0.008), 'cedarDeep', [-span / 2 + (span * i) / n, h * 0.71, 0.009])
    for (let i = 0; i < n; i += 1) {
      const wx = -span / 2 + (span * (i + 0.5)) / n
      if ((i + seed) % 2) F.fine(box(0.03, h * 0.22, 0.01), 'suiteLit', [wx, h * 0.84, 0.009])
      else F.fine(box(0.006, h * 0.3, 0.006), 'cedar', [wx, h * 0.84, 0.009], [0, 0, i % 4 ? 0.7 : -0.7])
      F.fine(box(0.03, h * 0.22, 0.008), (i + seed) % 3 ? 'suiteLit' : 'cedarDeep', [wx, h * 0.2, 0.002])
    }
    if (gable) for (const s of [-1, 1]) F.fine(box(Math.hypot(d / 2, roofH) + 0.02, 0.012, 0.01), 'cedarDeep', [(s * d) / 4, h + roofH / 2, 0.02], [0, 0, -s * Math.atan2(roofH, d / 2)])
  }
  frame(placed(S, [0, 0, d / 2]), w, false)
  frame(placed(S, [0, 0, -d / 2], Math.PI), w, false)
  for (const e of [-1, 1]) frame(placed(S, [(e * w) / 2, 0, 0], (e * Math.PI) / 2), d, true)
  S.fine(prismShape(d + 0.01, roofH, w + 0.01), 'templeWall', [0, h, 0])
  const len = Math.hypot(d / 2, roofH) + 0.03
  for (const s of [-1, 1]) {
    const R = placed(S, [0, h + roofH / 2 - 0.004, (s * d) / 4 + s * 0.006])
    const tilt = s * Math.atan2(roofH, d / 2)
    R.fine(box(w + 0.05, 0.012, len), 'slateRoof', [0, 0.006, 0], [tilt, 0, 0])
    for (let k = 0; k < 6; k += 1) {
      const t = -len / 2 + (len / 6) * (k + 0.5)
      R.fine(box(w + 0.052, 0.004, 0.006), 'slateRoofDeep', [0, 0.013 * Math.cos(tilt) + 0.006 - t * Math.sin(tilt), t * Math.cos(tilt) + 0.013 * Math.sin(tilt)], [tilt, 0, 0])
    }
  }
  S.fine(box(w + 0.05, 0.01, 0.014), 'slateRoofDeep', [0, h + roofH + 0.008, 0])
  S.fine(box(0.03, 0.11, 0.03), 'brick', [w * 0.28, h + roofH * 0.8, -d * 0.16])
  S.fine(box(0.038, 0.01, 0.038), 'castleStoneLight', [w * 0.28, h + roofH * 0.8 + 0.058, -d * 0.16])
  // 正面突出的小山牆
  const g = placed(S, [-w * 0.2, h * 0.98, d / 2 - 0.02])
  g.fine(box(0.07, 0.05, 0.05), 'templeWall', [0, 0.025, 0])
  g.fine(box(0.036, 0.034, 0.054), 'suiteLit', [0, 0.026, 0])
  g.fine(prismShape(0.07, 0.05, 0.05).rotateY(Math.PI / 2), 'templeWall', [0, 0.05, 0])
  for (const s of [-1, 1]) g.fine(box(0.07, 0.008, 0.062), 'slateRoof', [s * 0.021, 0.076, 0.002], [0, 0, -s * 0.96])
}
// 園區路燈：黑色燈柱、橫臂與兩顆圓燈
const parkLamp = tagged('prop', function parkLamp(L, [x, z], h = 0.15) {
  L.fine(cyl(0.007, 0.01, 0.016, 8), 'parkIron', [x, 0.008, z])
  L.fine(cyl(0.003, 0.0045, h, 6), 'parkIron', [x, h / 2, z])
  L.fine(box(0.034, 0.003, 0.003), 'parkIron', [x, h - 0.008, z])
  for (const dx of [-0.016, 0.016]) L.fine(ball(0.008, 8, 6), 'lamp', [x + dx, h + 0.002, z])
  L.fine(cone(0.004, 0.014, 6), 'parkIron', [x, h + 0.006, z])
})
// 園區長椅：木椅面與鑄鐵腳（椅背在 −z 側）
const parkBench = tagged('prop', function parkBench(L, [x, z], angle = 0) {
  const B = placed(L, [x, 0, z], angle)
  B.fine(box(0.07, 0.004, 0.02), 'teak', [0, 0.017, 0])
  B.fine(box(0.07, 0.014, 0.004), 'teak', [0, 0.029, -0.011])
  for (const s of [-1, 1]) B.fine(box(0.004, 0.017, 0.02), 'parkIron', [s * 0.028, 0.0085, 0])
})
// 園區圓樹：短樹幹與三團蓬鬆樹冠
const parkTree = tagged('prop', function parkTree(L, [x, z], size = 1) {
  const s = size
  L.fine(cyl(0.006 * s, 0.011 * s, 0.12 * s, 6), 'bark', [x, 0.06 * s, z])
  for (const [dx, y, dz, r] of [[0, 0.16, 0, 0.062], [0.026, 0.13, 0.02, 0.046], [-0.026, 0.135, -0.016, 0.046]]) foliage(L, [x + dx * s, y * s, z + dz * s], [r * s, 0.036 * s, r * s], 15, 0.022 * s, ['parkLeaf', 'moss', 'parkLeafDeep'], x * 5 + z * 3 + y * 9)
})
// 雲杉：層層下垂的深綠針葉
const spruce = tagged('prop', function spruce(L, [x, z], size = 1) {
  const s = size
  L.fine(cyl(0.007 * s, 0.01 * s, 0.05 * s, 6), 'bark', [x, 0.025 * s, z])
  for (let i = 0; i < 6; i += 1) L.fine(cone((0.066 - i * 0.0095) * s, 0.07 * s, 9), i % 2 ? 'spruce' : 'parkLeafDeep', [x, (0.065 + i * 0.034) * s, z], [0, i * 0.5, 0])
})
// 灰岩堆：以中心為準、由大到小堆疊的岩塊
function rockery(L, [x, z], [rx, rz], height, count, seed = 1) {
  for (let i = 0; i < count; i += 1) {
    const a = i * 2.39996 + seed
    const t = Math.sqrt((i + 0.3) / count)
    const r = 0.052 - t * 0.014 + ((i * 7) % 4) * 0.005
    L.fine(ball(r, 6, 4), i % 3 ? 'parkRock' : 'parkRockLight', [x + Math.cos(a) * rx * t, height * (1 - t * t) + r * 0.3, z + Math.sin(a) * rz * t], [i * 0.9, a, i * 0.4], [1.15, 1, 1])
  }
}
// 花床：低矮的綠葉與一排排小花（橢圓）
function flowerBed(L, [x, z], [rx, rz], colors, turn = 0) {
  const F = placed(L, [x, 0, z], turn)
  F.fine(cyl(1, 1, 0.014, 24), 'castleStoneLight', [0, 0.007, 0], [0, 0, 0], [rx + 0.01, 1, rz + 0.01])
  F.fine(cyl(1, 1, 0.02, 24), 'moss', [0, 0.01, 0], [0, 0, 0], [rx, 1, rz])
  const count = Math.round(rx * rz * 5200)
  for (let i = 0; i < count; i += 1) {
    const t = Math.sqrt((i + 0.5) / count) * 0.93
    F.fine(ball(0.0085, 5, 4), colors[Math.floor(t * colors.length * 1.5) % colors.length], [Math.cos(i * 2.39996) * rx * t, 0.024, Math.sin(i * 2.39996) * rz * t])
  }
}
// 旋轉木馬的馬（頭朝 +x）
function carouselHorse(L, [x, y, z], angle, token) {
  const H = placed(L, [x, y, z], angle)
  H.fine(ball(0.013, 8, 6), token, [0, 0, 0], [0, 0, 0], [1.6, 0.9, 0.75])
  H.fine(capsule(0.006, 0.016), token, [0.02, 0.014, 0], [0, 0, -0.6])
  H.fine(capsule(0.0048, 0.01), token, [0.03, 0.022, 0], [0, 0, -1.9])
  H.fine(box(0.01, 0.016, 0.004), 'gilt', [0.013, 0.019, 0], [0, 0, -0.6])
  H.fine(box(0.014, 0.004, 0.02), 'rose', [0, 0.012, 0])
  for (const [lx, tilt] of [[0.013, 0.7], [0.01, -0.3], [-0.012, 0.3], [-0.015, -0.7]]) H.fine(cyl(0.0028, 0.002, 0.024, 5), token, [lx, -0.016, (lx > 0 ? 1 : -1) * 0.004], [0, 0, tilt])
  H.fine(capsule(0.003, 0.012), 'gilt', [-0.024, 0, 0], [0, 0, 0.7])
}
function parkCarousel(L, [x, z], R = 0.24) {
  const P = placed(L, [x, 0, z])
  P.fine(cyl(R + 0.03, R + 0.035, 0.012, 36), 'castleStoneLight', [0, 0.006, 0])
  P.fine(cyl(R, R + 0.005, 0.03, 36), 'cinnabar', [0, 0.015, 0])
  P.fine(cyl(R + 0.003, R + 0.003, 0.006, 36), 'gilt', [0, 0.029, 0])
  const S = P.rig([0, 0, 0], { type: 'spin', axis: 'y', turns: 1, dir: -1, ms: 14000 })
  S.fine(cyl(R - 0.008, R - 0.008, 0.006, 36), 'teak', [0, 0.032, 0])
  S.fine(cyl(0.05, 0.055, 0.17, 16), 'champagne', [0, 0.12, 0])
  for (let i = 0; i < 8; i += 1) S.fine(box(0.03, 0.09, 0.004), i % 2 ? 'suiteLit' : 'rose', [Math.sin(i * 0.785) * 0.052, 0.12, Math.cos(i * 0.785) * 0.052], [0, i * 0.785, 0])
  const TOP = 0.2
  for (let i = 0; i < 14; i += 1) {
    const a = (i / 14) * Math.PI * 2
    const r = i % 2 ? R * 0.78 : R * 0.5
    S.fine(cyl(0.0028, 0.0028, TOP - 0.035, 6), 'gilt', [Math.cos(a) * r, (TOP + 0.035) / 2, Math.sin(a) * r])
    carouselHorse(S, [Math.cos(a) * r, 0.082 + (i % 3) * 0.012, Math.sin(a) * r], Math.PI / 2 - a, ['pearl', 'petal', 'champagne', 'linen'][i % 4])
  }
  // 頂篷：粉、奶油、淡藍、鵝黃相間的條紋，邊緣一圈扇貝與燈泡
  const SLICES = 24
  const profile = [[R + 0.035, 0], [R * 0.72, 0.045], [R * 0.36, 0.1], [0.022, 0.16]].map(([r, y]) => new Vector2(r, y))
  const tints = ['petal', 'linen', 'parkSky', 'linen', 'rosePale', 'linen', 'parkButter', 'linen']
  for (let i = 0; i < SLICES; i += 1) {
    const a = (i / SLICES) * Math.PI * 2
    S.fine(new LatheGeometry(profile, 2, a, (Math.PI * 2) / SLICES), tints[i % 8], [0, TOP + 0.028, 0])
    const m = a + Math.PI / SLICES
    S.fine(box((R + 0.034) * 0.262, 0.03, 0.006), i % 2 ? 'linen' : 'rosePale', [Math.sin(m) * (R + 0.032), TOP + 0.014, Math.cos(m) * (R + 0.032)], [0, m, 0])
    S.fine(ball(0.013, 8, 5), 'gilt', [Math.sin(m) * (R + 0.032), TOP - 0.001, Math.cos(m) * (R + 0.032)], [0, m, 0], [1.4, 0.8, 0.5])
    S.fine(ball(0.005, 6, 4), 'lamp', [Math.sin(a) * (R + 0.036), TOP + 0.028, Math.cos(a) * (R + 0.036)])
  }
  S.fine(cyl(R + 0.03, R + 0.03, 0.006, 36), 'champagne', [0, TOP + 0.02, 0])
  S.fine(cyl(0.028, 0.03, 0.03, 12), 'rosePale', [0, TOP + 0.2, 0])
  spireRoof(S, [0, TOP + 0.215, 0], 0.03, 0.05, { token: 'gilt', tip: 0.03, flag: 'rose' })
}
// 摩天輪（輪面朝 ±z）：雙輪圈、輻條、16 個保持直立的座艙與兩組斜撐
function parkWheel(L, [x, z], R, cy, lift) {
  const [half, legs] = [0.036, 0.1]
  for (const s of [-1, 1]) {
    for (const e of [-1, 1]) {
      L.strut([x + e * 0.24, 0.02, z + s * (legs + 0.03)], [x, cy, z + s * (half + 0.02)], 0.011, 'rosePale', false, 8)
      L.fine(box(0.05, 0.02, 0.05), 'castleStoneLight', [x + e * 0.24, 0.01, z + s * (legs + 0.03)])
    }
    L.strut([x - 0.13, cy * 0.46, z + s * 0.086], [x + 0.13, cy * 0.46, z + s * 0.086], 0.006, 'rosePale', false, 6)
  }
  L.fine(cyl(0.018, 0.018, 0.14, 12).rotateX(Math.PI / 2), 'champagne', [x, cy, z])
  const W = L.rig([x, cy, z], { type: 'spin', axis: 'z', turns: 1, ms: 30000 })
  const N = 16
  for (const s of [-1, 1]) {
    for (const [r, t] of [[R, 0.007], [R * 0.9, 0.0045], [R * 0.3, 0.004]]) W.fine(new TorusGeometry(r, t, 6, 64), 'rosePale', [0, 0, s * half])
    W.fine(cyl(0.045, 0.045, 0.008, 20).rotateX(Math.PI / 2), 'champagne', [0, 0, s * half])
    for (let i = 0; i < N; i += 1) {
      const a = (i / N) * Math.PI * 2
      const b = a + Math.PI / N
      W.strut([Math.cos(a) * 0.04, Math.sin(a) * 0.04, s * half], [Math.cos(a) * R, Math.sin(a) * R, s * half], 0.0032, 'rosePale', false, 5)
      W.strut([Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9, s * half], [Math.cos(b) * R, Math.sin(b) * R, s * half], 0.0025, 'rosePale', false, 4)
      W.strut([Math.cos(b) * R, Math.sin(b) * R, s * half], [Math.cos(a + (Math.PI * 2) / N) * R * 0.9, Math.sin(a + (Math.PI * 2) / N) * R * 0.9, s * half], 0.0025, 'rosePale', false, 4)
      W.fine(ball(0.006, 6, 4), 'lamp', [Math.cos(b) * R, Math.sin(b) * R, s * (half + 0.007)])
    }
  }
  for (let i = 0; i < N; i += 1) {
    const a = (i / N) * Math.PI * 2
    W.strut([Math.cos(a) * R, Math.sin(a) * R, -half], [Math.cos(a) * R, Math.sin(a) * R, half], 0.004, 'champagne', false, 6)
    const C = L.rig([x + Math.cos(a) * R, cy + Math.sin(a) * R, z], { type: 'orbit', center: [x, cy + lift], radius: R, angle: a, turns: 1, ms: 30000 })
    const color = ['petal', 'parkSky', 'parkButter', 'rosePale'][i % 4]
    C.fine(rbox(0.052, 0.022, 0.05, 0.007), color, [0, -0.052, 0])
    C.fine(box(0.044, 0.024, 0.042), 'suiteLit', [0, -0.032, 0])
    C.fine(rbox(0.056, 0.01, 0.054, 0.004), color, [0, -0.016, 0])
  }
  // 登乘平台與售票亭
  L.fine(rbox(0.3, 0.02, 0.14, 0.006), 'castleStoneLight', [x, 0.01, z])
  L.fine(box(0.07, 0.06, 0.05), 'petal', [x + 0.1, 0.05, z + 0.04])
  L.fine(box(0.05, 0.03, 0.054), 'suiteLit', [x + 0.1, 0.055, z + 0.04])
  L.fine(frustum(0.09, 0.07, 0.03, 0.3), 'castleBlue', [x + 0.1, 0.095, z + 0.04])
}
// 咖啡杯：轉盤上五個粉彩茶杯
function teaCups(L, [x, z], R = 0.16) {
  L.fine(cyl(R + 0.02, R + 0.025, 0.014, 32), 'castleStoneLight', [x, 0.007, z])
  for (let i = 0; i < 20; i += 1) if (i < 13 || i > 16) L.fine(cyl(0.002, 0.002, 0.032, 4), 'white', [x + Math.cos(i * 0.314) * (R + 0.014), 0.03, z + Math.sin(i * 0.314) * (R + 0.014)])
  const S = L.rig([x, 0, z], { type: 'spin', axis: 'y', turns: 1, ms: 10000 })
  S.fine(cyl(R, R, 0.01, 32), 'linen', [0, 0.019, 0])
  S.fine(new TorusGeometry(R * 0.7, 0.003, 5, 36).rotateX(Math.PI / 2), 'petal', [0, 0.024, 0])
  const cup = new LatheGeometry([[0.001, 0], [0.018, 0], [0.034, 0.018], [0.038, 0.042], [0.035, 0.042], [0.03, 0.02], [0.001, 0.014]].map(([r, y]) => new Vector2(r, y)), 18)
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * Math.PI * 2
    const [cx, cz] = [Math.cos(a) * R * 0.66, Math.sin(a) * R * 0.66]
    const token = ['parkAqua', 'parkButter', 'petal', 'parkAqua', 'rose'][i]
    S.fine(cyl(0.044, 0.032, 0.006, 18), 'white', [cx, 0.027, cz])
    S.fine(cup.clone(), token, [cx, 0.03, cz])
    S.fine(new TorusGeometry(0.012, 0.003, 6, 14), token, [cx + Math.cos(a) * 0.042, 0.054, cz + Math.sin(a) * 0.042], [0, -a, 0])
    S.fine(new TorusGeometry(0.0365, 0.002, 5, 20).rotateX(Math.PI / 2), 'gilt', [cx, 0.072, cz])
  }
  S.fine(new LatheGeometry([[0.001, 0], [0.018, 0], [0.026, 0.02], [0.018, 0.04], [0.006, 0.046], [0.001, 0.056]].map(([r, y]) => new Vector2(r, y)), 14), 'rosePale', [0, 0.024, 0])
}
// 沿曲線左右各偏移 half 的一對軌道與枕木；visible(point) 為假的地方不畫
function railPair(L, curve, { half, radius, tie, tieEvery, tokens: [rail, sleeper], drop = 0, visible = () => true, closed = true }) {
  const steps = Math.round(curve.getLength() / 0.03)
  const frames = Array.from({ length: steps + 1 }, (_, i) => {
    const p = curve.getPointAt(Math.min(i / steps, 1))
    const d = curve.getTangentAt(Math.min(i / steps, 1))
    const n = new Vector3(-d.z, 0, d.x).normalize()
    return { p, d, n }
  })
  const runs = []
  let run = []
  for (const frame of frames) {
    if (visible(frame.p)) run.push(frame)
    else if (run.length) (runs.push(run), (run = []))
  }
  if (run.length) runs.push(run)
  if (closed && runs.length > 1 && visible(frames[0].p) && visible(frames[steps].p)) runs[0] = [...runs.pop().slice(0, -1), ...runs[0]] // 起點在畫得到的一段中間：頭尾接起來
  for (const list of runs) for (const s of [-1, 1]) L.fine(taperTube(list.map(({ p, n }) => p.clone().addScaledVector(n, s * half)), () => radius, { sides: 5 }), rail)
  const count = Math.round(curve.getLength() / tieEvery)
  for (let i = 0; i < count; i += 1) {
    const u = i / count
    const p = curve.getPointAt(u)
    if (!visible(p)) continue
    const d = curve.getTangentAt(u)
    L.fine(box(tie[0], tie[1], tie[2]), sleeper, [p.x, p.y - drop, p.z], [0, -Math.atan2(d.z, d.x), 0])
  }
  return runs
}

function disneyland(b) {
  const ground = plinth(b, '迪士尼樂園', 3.0, 1.5, { ornate: 0 })
  // 晚上在城堡兩側與後方的天空放煙火（fireworks.js；座標相對底座頂面，radius 為綻放半徑）
  b.fireworks = {
    key: 'disneyland',
    lift: PLINTH_TOP / 1.5,
    launch: [-0.8, 0.3, -1.2],
    loop: 14,
    shells: [
      { at: 0, center: [-1.22, 1.02, -1.05], radius: 0.34, colors: ['#FF5C93', '#FFA3C0'] },
      { at: 0.9, center: [-0.2, 1.08, -1.1], radius: 0.36, kind: 'double', colors: ['#FFB13D', '#FF5C8D'] },
      { at: 2.3, center: [-1.14, 1.16, -1.2], radius: 0.32, kind: 'double', colors: ['#4DA8FF', '#E8F4FF'] },
      { at: 3.2, center: [-0.24, 0.98, -1.15], radius: 0.32, colors: ['#B27CFF', '#FF9BDC'] },
      { at: 4.5, center: [-1.2, 1.12, -1.1], radius: 0.38, kind: 'willow', colors: ['#FFC25C', '#FFE0A0'] },
      { at: 5.6, center: [-0.18, 1.1, -1.0], radius: 0.3, kind: 'heart', colors: ['#FF4D86', '#FF86AC'] },
      { at: 7.4, center: [-1.26, 0.98, -1.1], radius: 0.32, colors: ['#3FD6C0', '#B8FFF0'] },
      { at: 8.4, center: [-0.72, 1.24, -1.35], radius: 0.42, kind: 'willow', colors: ['#FFC25C', '#FFE0A0'] },
      { at: 9.2, center: [-0.16, 1.04, -1.1], radius: 0.36, colors: ['#FF5C93', '#FFC25C', '#4DA8FF'] },
      { at: 9.6, center: [-1.24, 1.1, -1.15], radius: 0.34, kind: 'double', colors: ['#FF5C93', '#FFD27A'] },
      { at: 11.2, center: [-0.3, 1.14, -1.2], radius: 0.36, kind: 'willow', colors: ['#FFC25C', '#FFB3C9'] },
    ],
  }
  b.outline = 'soft'
  const L = { ...ground, add: ground.fine, strut: (from, to, radius, token, _outline, segments) => ground.strut(from, to, radius, token, false, segments) }
  const G = PARK_Y
  const T = placed(L, [0, G, 0])
  // ---- 地面：挖出護城河的園區鋪面，上面鋪草地 ----
  const [kx, kz] = [-0.8, -0.8]
  const world = ([x, z]) => [kx + (x + z) * Math.SQRT1_2, kz + (z - x) * Math.SQRT1_2] // 城堡座標（正門朝 +x+z）→ 場景座標
  const MOAT = [[-0.7, 0.0], [-0.56, 0.06], [-0.52, 0.26], [-0.28, 0.5], [0, 0.52], [0.28, 0.5], [0.52, 0.26], [0.56, 0.04], [0.68, 0.0], [0.72, 0.16], [0.66, 0.42], [0.42, 0.68], [0, 0.78], [-0.42, 0.8], [-0.78, 0.6], [-0.86, 0.24]].map(world)
  const land = roundedShape(2.92, 0.16)
  land.holes.push(new Path().setFromPoints(blobShape([0, 0], MOAT).getPoints().reverse()))
  L.fine(slabOf(land, G), 'promenade')
  L.fine(gardenSlab(MOAT.map(([x, z]) => [x + (x - kx - 0.28) * 0.01, z + (z - kz - 0.28) * 0.01]), 0.012), 'jadePond')
  const moss = (points, y = 0.005) => T.fine(gardenSlab(points, y), 'parkLawn')
  T.fine(flatSlab([[-1.38, -1.45], [-0.12, -1.45], [-0.12, -1.34], [-0.36, -1.32], [-0.41, -1.18], [-0.4, -1.04], [-0.8, -0.72], [-1.04, -0.4], [-1.18, -0.41], [-1.32, -0.36], [-1.36, -0.12], [-1.45, -0.12], [-1.45, -1.38]], 0.005), 'parkLawn')
  T.fine(flatSlab([[-0.12, -1.45], [1.38, -1.45], [1.45, -1.38], [1.45, 0.85], [1.24, 0.85], [1.12, 0.5], [1.1, 0.1], [0.62, -0.06], [0.6, -0.32], [0.66, -0.56], [0.62, -0.72], [0.62, -1.0], [-0.06, -1.05], [-0.12, -1.2]], 0.005), 'parkLawn')
  T.fine(flatSlab([[-1.45, 0.06], [-1.24, 0.06], [-1.24, 0.95], [-1.0, 1.08], [-0.6, 1.08], [0.6, 1.06], [0.82, 1.18], [0.92, 1.45], [-1.38, 1.45], [-1.45, 1.38]], 0.005), 'parkLawn')
  // 大街路面與石板接縫、廣場同心圓鋪石
  T.fine(flatSlab([[-0.95, 0.74], [0.42, 0.74], [0.52, 0.8], [0.52, 1.0], [0.42, 1.05], [-0.95, 1.05], [-1.0, 1.0], [-1.0, 0.79]], 0.006), 'parkStreet')
  for (const [r, cx, cz] of [[0.2, 0.1, 0.12], [0.26, 0.1, 0.12], [0.33, 0.3, -0.52], [0.24, 0.82, -0.76], [0.14, 1.19, 1.19], [0.22, 1.19, 1.19]]) T.fine(new TorusGeometry(r, 0.0035, 4, 48).rotateX(HALF), 'joint', [cx, 0.001, cz])

  // ---- 城堡、護城河、石橋與瀑布 ----
  const K = placed(L, [kx, G, kz], Math.PI / 4)
  fairyCastle(K)
  const BR = retoken(placed(L, [kx, 0, kz], Math.PI / 4), { stone: 'castleStone', white: 'castleStoneLight', creamDeep: 'castleStoneDeep' })
  archBridge(BR, [0, 0.665], 0.37, 0.13, HALF, G - 0.012, 0.045, 0.13, 6)
  // 護城河兩端：石橋底下的瀑布
  for (const [x, z, turn, w] of [[-0.8, 0.1, 0.25, 0.26], [0.65, 0.05, -0.12, 0.2]]) {
    const C = placed(K, [x, -G, z], turn)
    C.fine(box(w * 0.6, 0.085, 0.02), 'castleStoneDeep', [0, 0.045, -0.02])
    C.fine(halfDisc(w * 0.36, 0.008), 'parkIron', [0, G - 0.012, 0.004], [0, 0, 0], [1, 0.8, 1]) // 橋洞
    for (let i = 0; i < 11; i += 1) {
      const t = -1 + (2 * (i + 0.5)) / 11
      C.fine(rbox(w * 0.066, 0.07, 0.014, 0.004), i % 4 === 1 ? 'white' : 'parkFoam', [t * w * 0.3, 0.036, 0.022 + (i % 3) * 0.0015], [0.2, 0, 0])
    }
    const foam = C.rig([0, 0.016, 0.03], { type: 'bob', times: 6, height: 0.007 })
    for (let i = 0; i < 9; i += 1) foam.fine(ball(0.012, 7, 5), 'white', [(i - 4) * w * 0.066, (i % 2) * 0.004, (i % 3) * 0.008], [0, 0, 0], [1.3, 0.6, 1])
    archBridge(retoken(C, { stone: 'castleStone', white: 'castleStoneLight', creamDeep: 'castleStoneDeep' }), [0, -0.05], w + 0.16, 0.11, 0, G - 0.012, 0.055, w * 0.34, 5)
  }
  // 遊湖船：繞著左側湖面慢慢轉圈
  const boat = withTag({ kind: 'vehicle' }, () => L.rig([-0.86, 0.02, 0.0], { type: 'swim', cx: -0.86, cz: 0.0, rx: 0.13, rz: 0.03, phase: 0, dir: 1, laps: 1, ms: 26000 }))
  boat.fine(rbox(0.1, 0.014, 0.036, 0.006), 'white', [0, 0.004, 0])
  boat.fine(box(0.08, 0.004, 0.04), 'rose', [0, 0.012, 0])
  boat.fine(box(0.06, 0.018, 0.026), 'linen', [-0.004, 0.023, 0])
  boat.fine(box(0.05, 0.01, 0.028), 'suiteLit', [-0.004, 0.024, 0])
  boat.fine(box(0.074, 0.004, 0.036), 'white', [-0.004, 0.034, 0])
  boat.fine(cyl(0.004, 0.004, 0.022, 8), 'cinnabar', [0.012, 0.047, 0])
  for (const [x, z, a] of [[-0.28, -0.62, 0.6], [-0.34, -0.34, 2.2], [-0.27, -0.9, 1.4]]) swan(L, [x, 0.014, z], a)
  // 湖邊欄杆：細鐵柱與扶手
  const shore = [[-0.44, 0.83], [-0.12, 0.82], [0.12, 0.82], [0.43, 0.73]].map(world)
  const fenceLine = (points, y = 0) => {
    for (let i = 1; i < points.length; i += 1) {
      const [[x1, z1], [x2, z2]] = [points[i - 1], points[i]]
      const w = Math.hypot(x2 - x1, z2 - z1)
      const F = placed(T, [(x1 + x2) / 2, y, (z1 + z2) / 2], -Math.atan2(z2 - z1, x2 - x1))
      for (const h of [0.02, 0.036]) F.fine(box(w, 0.0025, 0.003), 'parkIron', [0, h, 0])
      const count = Math.max(1, Math.round(w / 0.03))
      for (let k = 0; k <= count; k += 1) F.fine(box(0.0025, 0.038, 0.0025), 'parkIron', [-w / 2 + (w / count) * k, 0.019, 0])
    }
  }
  fenceLine([[-1.0, 0.24], [-0.8, 0.2], shore[0], shore[1]])
  fenceLine([shore[2], shore[3], [-0.02, -0.84]])

  // ---- 中央噴水池 ----
  const [fx, fz] = [0.1, 0.12]
  T.fine(cyl(0.125, 0.13, 0.024, 8), 'castleStoneLight', [fx, 0.012, fz])
  T.fine(cyl(0.108, 0.108, 0.027, 32), 'lagoon', [fx, 0.0135, fz])
  T.fine(new TorusGeometry(0.112, 0.006, 6, 32).rotateX(HALF), 'castleTrim', [fx, 0.028, fz])
  for (const [r, y] of [[0.05, 0.055], [0.028, 0.09]]) {
    T.fine(new LatheGeometry([[0.001, 0], [r * 0.4, 0.002], [r, 0.014], [r * 0.95, 0.017], [0.001, 0.01]].map(([a, c]) => new Vector2(a, c)), 20), 'castleTrim', [fx, y, fz])
    T.fine(cyl(r * 0.9, r * 0.9, 0.002, 20), 'lagoon', [fx, y + 0.014, fz])
  }
  T.fine(cyl(0.008, 0.014, 0.1, 10), 'castleTrim', [fx, 0.06, fz])
  const jets = [6, 8].map((times) => T.rig([fx, 0, fz], { type: 'bob', times, height: 0.014 })) // 水花上下跳動
  for (let i = 0; i < 9; i += 1) {
    const a = i * 0.785
    const [x, z, h] = i === 8 ? [0, 0, 0.05] : [Math.cos(a) * 0.075, Math.sin(a) * 0.075, 0.04]
    const y = i === 8 ? 0.105 : 0.026
    T.fine(cyl(0.002, 0.005, h, 6), 'steam', [fx + x, y + h / 2, fz + z])
    jets[i % 2].fine(ball(i === 8 ? 0.01 : 0.0055, 7, 5), 'white', [x, y + h, z])
  }

  // ---- 旋轉木馬、摩天輪、咖啡杯 ----
  parkCarousel(T, [0.3, -0.52])
  parkWheel(T, [0.42, -1.2], 0.42, 0.53, G)
  teaCups(T, [0.82, -0.76])

  // ---- 雲霄飛車與岩山 ----
  const coaster = new CatmullRomCurve3(
    [[1.1, 0.68, -1.32], [1.34, 0.5, -1.2], [1.38, 0.24, -0.86], [1.27, 0.13, -0.5], [1.02, 0.11, -0.28], [0.75, 0.15, -0.34], [0.72, 0.19, -0.5], [0.95, 0.24, -0.55], [1.14, 0.27, -0.78], [1.02, 0.24, -1.0], [0.72, 0.21, -1.0], [0.4, 0.22, -0.98], [0.06, 0.25, -1.0], [-0.06, 0.27, -1.18], [0.06, 0.29, -1.38], [0.42, 0.3, -1.41], [0.78, 0.42, -1.4]].map(([x, y, z]) => v3(x, y, z)),
    true, 'centripetal',
  )
  railPair(T, coaster, { half: 0.019, radius: 0.0055, tie: [0.007, 0.005, 0.044], tieEvery: 0.032, tokens: ['rosePale', 'linen'], drop: 0.006 })
  T.fine(taperTube(coaster.getSpacedPoints(180).map((p) => p.clone().setY(p.y - 0.018)), () => 0.006, { sides: 5 }), 'rosePale')
  const wet = blobShape([0, 0], MOAT).getPoints()
  const overWater = ({ x, z }) => wet.reduce((inside, p, i) => {
    const q = wet[(i + wet.length - 1) % wet.length]
    return -p.y > z !== -q.y > z && x < ((q.x - p.x) * (z + p.y)) / (-q.y + p.y) + p.x ? !inside : inside
  }, false)
  const posts = 34
  for (let i = 0; i < posts; i += 1) {
    const u = i / posts
    const p = coaster.getPointAt(u)
    const d = coaster.getTangentAt(u)
    const top = p.y - 0.02
    const foot = overWater(p) ? -G + 0.01 : 0
    if (top > 0.34) for (const s of [-1, 1]) T.strut([p.x - d.z * s * 0.05, foot, p.z + d.x * s * 0.05], [p.x, top, p.z], 0.0055, 'rosePale', false, 6)
    else T.strut([p.x, foot, p.z], [p.x, top, p.z], 0.0055, 'rosePale', false, 6)
  }
  const COASTER = coaster.getLength()
  for (let i = 0; i < 5; i += 1) {
    const at = 0.985 - (i * 0.066) / COASTER
    const p = coaster.getPointAt(at)
    const C = T.rig([p.x, p.y + 0.006, p.z], { type: 'track', curve: coaster, at, laps: 1, tilt: true, ms: 13000 })
    C.fine(rbox(0.056, 0.02, 0.038, 0.007), i % 2 ? 'cinnabar' : 'rose', [0, 0.013, 0])
    C.fine(box(0.05, 0.004, 0.04), 'gilt', [0, 0.014, 0])
    if (!i) C.fine(ball(0.016, 8, 6), 'gilt', [0.026, 0.014, 0], [0, 0, 0], [0.8, 0.6, 1])
    for (const s of [-1, 1]) {
      C.fine(capsule(0.0055, 0.008), ['castleBlue', 'parkButter', 'parkAqua'][(i + (s > 0 ? 1 : 0)) % 3], [0, 0.03, s * 0.009])
      C.fine(ball(0.0065, 7, 5), 'cream', [0, 0.044, s * 0.009])
    }
  }
  T.fine(gardenSlab([[1.0, -0.42], [1.12, -0.44], [1.2, -0.62], [1.27, -0.78], [1.2, -0.9], [1.08, -0.68], [0.96, -0.5]], 0.009), 'jadePond')
  rockery(T, [1.3, -0.66], [0.1, 0.14], 0.045, 20, 2)
  rockery(T, [1.2, -1.02], [0.1, 0.08], 0.06, 18, 4)
  rockery(T, [1.02, -0.4], [0.14, 0.04], 0.012, 12, 1)
  rockery(T, [1.0, -1.18], [0.09, 0.07], 0.05, 14, 5)
  rockery(T, [0.78, -1.26], [0.07, 0.05], 0.03, 10, 7)

  // ---- 環園小火車：高架線經過車站與大門，兩端各鑽進一座岩石山洞，在地底接成一圈 ----
  const DECK = 0.115
  const line = new CatmullRomCurve3(
    [[-0.5, DECK, 1.16], [0.1, DECK, 1.16], [0.6, DECK, 1.13], [0.93, DECK, 0.99], [1.14, DECK, 0.76], [1.27, 0.09, 0.48], [1.31, 0.02, 0.24], [1.3, -0.12, -0.01], [1.0, -0.14, -0.1], [-1.05, -0.14, -0.1], [-1.31, -0.12, -0.03], [-1.33, 0.02, 0.24], [-1.33, 0.035, 0.55], [-1.29, 0.07, 0.86], [-1.12, 0.1, 1.08], [-0.86, DECK, 1.16]].map(([x, y, z]) => v3(x, y, z)),
    true, 'centripetal',
  )
  const above = (p) => p.y > -0.03
  railPair(T, line, { half: 0.016, radius: 0.0028, tie: [0.008, 0.004, 0.05], tieEvery: 0.026, tokens: ['parkIron', 'cedarDeep'], drop: 0.004, visible: above })
  const inGate = (x, z) => Math.abs((x - 1) * Math.SQRT1_2 - (z - 1) * Math.SQRT1_2) < 0.2 && x > 0.75 && z > 0.72
  const beds = Math.round(line.getLength() / 0.045)
  for (let i = 0; i < beds; i += 1) {
    const u = i / beds
    const p = line.getPointAt(u)
    if (!above(p) || p.y < 0.004) continue
    const d = line.getTangentAt(u)
    const angle = -Math.atan2(d.z, d.x)
    const raised = p.y > 0.05
    T.fine(box(0.05, raised ? 0.02 : p.y - 0.004, 0.066), raised ? 'castleTrim' : 'castleStone', [p.x, raised ? p.y - 0.016 : (p.y - 0.004) / 2, p.z], [0, angle, 0])
    if (!raised) continue
    const side = [-d.z, d.x]
    for (const s of [-1, 1]) {
      const [x, z] = [p.x + side[0] * s * 0.037, p.z + side[1] * s * 0.037]
      T.fine(box(0.052, 0.003, 0.004), 'parkIron', [x, p.y + 0.016, z], [0, angle, 0])
      T.fine(box(0.003, 0.02, 0.003), 'parkIron', [x, p.y + 0.006, z])
      if (i % 2 === 0 && !inGate(p.x, p.z)) T.fine(box(0.012, p.y - 0.02, 0.012), 'castleTrim', [p.x + side[0] * s * 0.026, (p.y - 0.02) / 2, p.z + side[1] * s * 0.026], [0, angle, 0])
    }
  }
  for (const [x, z, s] of [[1.31, 0.18, 1], [-1.33, 0.18, -1]]) {
    // 山洞口：石拱、門洞與後方岩山
    T.fine(box(0.12, 0.1, 0.03), 'castleStoneLight', [x, 0.05, z])
    T.fine(halfDisc(0.06, 0.03), 'castleStoneLight', [x, 0.1, z - 0.015])
    T.fine(box(0.076, 0.075, 0.034), 'shrine', [x, 0.0375, z])
    T.fine(halfDisc(0.038, 0.034), 'shrine', [x, 0.075, z - 0.017])
    rockery(T, [x + s * 0.0, z - 0.1], [0.075, 0.065], 0.075, 18, 3 + s)
  }
  // 火車：蒸汽車頭、煤水車與兩節客車
  const LINE = line.getLength()
  const carAt = (offset, draw) => {
    const at = (((0.03 - offset / LINE) % 1) + 1) % 1
    const p = line.getPointAt(at)
    draw(T.rig([p.x, p.y + 0.003, p.z], { type: 'track', curve: line, at, laps: 1, tilt: true, ms: 24000 }))
  }
  const wheels = (C, xs, r = 0.007) => {
    for (const x of xs) for (const s of [-1, 1]) C.fine(cyl(r, r, 0.004, 12).rotateX(HALF), 'cinnabar', [x, r, s * 0.016])
  }
  carAt(0, (C) => {
    wheels(C, [-0.026, -0.008], 0.0095)
    wheels(C, [0.014, 0.028], 0.006)
    C.fine(box(0.09, 0.006, 0.026), 'cinnabar', [0, 0.014, 0])
    C.fine(cyl(0.0125, 0.0125, 0.056, 14).rotateZ(HALF), 'parkIron', [0.012, 0.029, 0])
    for (const x of [-0.006, 0.014, 0.034]) C.fine(cyl(0.013, 0.013, 0.003, 14).rotateZ(HALF), 'gilt', [x, 0.029, 0])
    C.fine(cyl(0.007, 0.004, 0.024, 10), 'parkIron', [0.03, 0.051, 0])
    C.fine(ball(0.006, 8, 6), 'gilt', [0.01, 0.042, 0])
    C.fine(box(0.028, 0.032, 0.03), 'cinnabar', [-0.03, 0.032, 0])
    C.fine(box(0.016, 0.014, 0.032), 'suiteLit', [-0.03, 0.038, 0])
    C.fine(rbox(0.036, 0.005, 0.036, 0.002), 'parkIron', [-0.03, 0.05, 0])
    C.fine(ball(0.004, 6, 5), 'lamp', [0.042, 0.036, 0])
    C.fine(cone(0.014, 0.018, 4), 'cinnabar', [0.047, 0.012, 0], [0, 0, -HALF])
  })
  carAt(0.078, (C) => {
    wheels(C, [-0.014, 0.014])
    C.fine(rbox(0.05, 0.022, 0.03, 0.003), 'parkIron', [0, 0.022, 0])
    C.fine(box(0.052, 0.003, 0.031), 'gilt', [0, 0.028, 0])
    C.fine(ball(0.013, 7, 5), 'bronzeDeep', [0, 0.031, 0], [0, 0, 0], [1.4, 0.5, 0.9])
  })
  for (const k of [0, 1]) carAt(0.158 + k * 0.118, (C) => {
    wheels(C, [-0.036, -0.022, 0.022, 0.036])
    C.fine(rbox(0.106, 0.034, 0.034, 0.003), 'shrine', [0, 0.031, 0])
    C.fine(box(0.107, 0.003, 0.035), 'gilt', [0, 0.022, 0])
    for (let i = 0; i < 7; i += 1) C.fine(box(0.009, 0.014, 0.036), 'suiteLit', [-0.042 + i * 0.014, 0.036, 0])
    C.fine(rbox(0.112, 0.008, 0.038, 0.003), 'cedarDeep', [0, 0.051, 0])
    C.fine(rbox(0.09, 0.007, 0.018, 0.002), 'cedarDeep', [0, 0.057, 0])
  })

  // ---- 高架車站（正面朝名牌）：磚砌台基、孟莎屋頂、藍色雨棚與鐘樓 ----
  const S = placed(T, [-0.14, 0, 1.315])
  S.fine(box(0.74, DECK - 0.006, 0.17), 'stationBrick', [0, (DECK - 0.006) / 2, 0])
  S.fine(box(0.76, 0.01, 0.19), 'castleTrim', [0, DECK - 0.006, 0])
  for (let i = 0; i < 9; i += 1) {
    const x = -0.33 + i * 0.0825
    if (i === 4) continue
    S.fine(box(0.05, 0.06, 0.006), 'castleTrim', [x, 0.045, 0.086])
    S.fine(box(0.036, 0.05, 0.01), i % 3 ? 'suiteLit' : 'suiteDim', [x, 0.045, 0.086])
  }
  for (let i = 0; i < 6; i += 1) S.fine(box(0.09, 0.0185 * (6 - i), 0.013), 'castleStoneLight', [0, 0.00925 * (6 - i), 0.092 + i * 0.0085])
  const Q = placed(S, [0, DECK, 0])
  marketShop(Q, [0, -0.005], 0.4, 0.12, 0.115, { wall: 'stationBrick', slate: 'slateRoof', awn: 'castleBlue', roof: 'mansard', ends: [] })
  Q.fine(box(0.13, 0.024, 0.008), 'castleBlueDeep', [0, 0.108, 0.085])
  Q.fine(box(0.1, 0.006, 0.011), 'gilt', [0, 0.108, 0.085])
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i += 1) Q.fine(cyl(0.003, 0.003, 0.09, 6), 'castleTrim', [s * (0.24 + i * 0.05), 0.045, 0.055])
    if (s < 0) for (let i = 0; i < 3; i += 1) Q.fine(cyl(0.003, 0.003, 0.09, 6), 'castleTrim', [-(0.24 + i * 0.05), 0.045, -0.055])
    if (s < 0) Q.fine(frustum(0.16, 0.15, 0.024, 0.6), 'slateRoof', [-0.285, 0.1, 0])
  }
  // 鐘樓
  const B = placed(Q, [0.275, 0, 0])
  B.fine(box(0.115, 0.25, 0.115), 'stationBrick', [0, 0.125, 0])
  for (const y of [0.1, 0.17, 0.25]) B.fine(box(0.126, 0.009, 0.126), 'castleTrim', [0, y, 0])
  for (let k = 0; k < 4; k += 1) {
    const F = placed(B, [Math.sin(k * HALF) * 0.0575, 0, Math.cos(k * HALF) * 0.0575], k * HALF)
    for (const s of [-1, 1]) {
      F.fine(box(0.012, 0.25, 0.006), 'castleTrim', [s * 0.052, 0.125, 0.001])
      F.fine(box(0.024, 0.05, 0.006), 'castleTrim', [s * 0.022, 0.05, 0.001])
      F.fine(box(0.015, 0.04, 0.01), 'suiteLit', [s * 0.022, 0.05, 0.001])
    }
    F.fine(box(0.04, 0.044, 0.006), 'castleTrim', [0, 0.135, 0.001])
    F.fine(box(0.028, 0.034, 0.01), 'suiteLit', [0, 0.135, 0.001])
    F.fine(cyl(0.028, 0.028, 0.008, 18).rotateX(HALF), 'gilt', [0, 0.21, 0.002])
    F.fine(cyl(0.023, 0.023, 0.012, 18).rotateX(HALF), 'white', [0, 0.21, 0.002])
    F.fine(box(0.003, 0.018, 0.016), 'parkIron', [0, 0.217, 0.001])
    F.fine(box(0.012, 0.003, 0.016), 'parkIron', [0.005, 0.21, 0.001])
  }
  B.fine(frustum(0.124, 0.124, 0.07, 0.55), 'slateRoof', [0, 0.29, 0])
  B.fine(box(0.074, 0.012, 0.074), 'castleTrim', [0, 0.33, 0])
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.fine(box(0.008, 0.034, 0.008), 'castleTrim', [sx * 0.024, 0.35, sz * 0.024])
  B.fine(ball(0.012, 8, 6), 'gilt', [0, 0.35, 0])
  B.fine(frustum(0.07, 0.07, 0.03, 0.2), 'slateRoof', [0, 0.38, 0])
  B.fine(cyl(0.002, 0.003, 0.09, 5), 'gilt', [0, 0.435, 0])
  B.fine(box(0.05, 0.03, 0.002), 'rose', [0.027, 0.46, 0])

  // ---- 入口大門：兩座磚塔、三道拱門，火車從門樓上方通過 ----
  const D = placed(T, [1.02, 0, 1.02], Math.PI / 4)
  for (const s of [-1, 1]) {
    D.fine(box(0.1, 0.2, 0.1), 'stationBrick', [s * 0.14, 0.1, 0.07])
    for (const y of [0.008, 0.11, 0.2]) D.fine(box(0.11, 0.01, 0.11), 'castleTrim', [s * 0.14, y, 0.07])
    for (const dz of [-1, 1]) {
      D.fine(box(0.05, 0.07, 0.006), 'castleTrim', [s * 0.14, 0.05, 0.07 + dz * 0.051])
      D.fine(box(0.036, 0.06, 0.01), 'suiteLit', [s * 0.14, 0.05, 0.07 + dz * 0.051])
      D.fine(cyl(0.019, 0.019, 0.01, 16).rotateX(HALF), 'gilt', [s * 0.14, 0.157, 0.07 + dz * 0.05])
      D.fine(cyl(0.015, 0.015, 0.014, 16).rotateX(HALF), 'white', [s * 0.14, 0.157, 0.07 + dz * 0.05])
    }
    D.fine(frustum(0.108, 0.108, 0.07, 0.5), 'slateRoof', [s * 0.14, 0.24, 0.07])
    D.fine(box(0.058, 0.01, 0.058), 'castleTrim', [s * 0.14, 0.279, 0.07])
    D.fine(cone(0.006, 0.05, 6), 'gilt', [s * 0.14, 0.305, 0.07])
    D.fine(box(0.03, 0.09, 0.05), 'stationBrick', [s * 0.26, 0.045, 0.06])
    D.fine(box(0.1, 0.012, 0.05), 'castleTrim', [s * 0.225, 0.095, 0.06])
  }
  const arch = new Shape().moveTo(-0.095, 0).lineTo(-0.095, 0.15).quadraticCurveTo(0, 0.2, 0.095, 0.15).lineTo(0.095, 0).lineTo(0.065, 0)
  arch.lineTo(0.065, 0.06).absarc(0, 0.06, 0.065, 0, Math.PI, false).lineTo(-0.065, 0).lineTo(-0.095, 0)
  D.fine(new ExtrudeGeometry(arch, { depth: 0.03, bevelEnabled: false, curveSegments: 14 }), 'castleTrim', [0, 0, 0.055])
  D.fine(box(0.11, 0.018, 0.036), 'castleBlueDeep', [0, 0.148, 0.07])
  D.fine(box(0.08, 0.005, 0.04), 'gilt', [0, 0.148, 0.07])

  // ---- 美國小鎮大街：一整排店屋，右端轉角為藍瓦大樓；右側另一棟糖果色店屋 ----
  const ROW = [[0.18, 0.17, 'castlePink', 'rose', 'parapet'], [0.17, 0.2, 'stationBrick', 'castleBlue', 'parapet'], [0.19, 0.18, 'rosePale', 'parkAqua', 'parapet'], [0.17, 0.21, 'castleTrim', 'castleBlue', 'mansard']]
  let rx = -0.78
  ROW.forEach(([w, h, wall, awn, roof], i) => {
    marketShop(T, [rx + w / 2, 0.545], w, 0.25, h, { wall, awn, roof, trim: wall === 'castleTrim' ? 'white' : 'castleTrim', ends: i ? [] : [-1] })
    rx += w + 0.002
  })
  marketShop(T, [rx + 0.13, 0.545], 0.26, 0.27, 0.2, { wall: 'castleTrim', trim: 'white', awn: 'blossom', roof: 'mansard', ends: [1] })
  const corner = placed(T, [rx + 0.255, 0, 0.675])
  corner.fine(cyl(0.034, 0.034, 0.23, 12), 'castleTrim', [0, 0.115, 0])
  for (let i = 0; i < 5; i += 1) corner.fine(box(0.02, 0.05, 0.006), 'suiteLit', [Math.sin(i * 0.6 - 0.4) * 0.034, 0.15, Math.cos(i * 0.6 - 0.4) * 0.034], [0, i * 0.6 - 0.4, 0])
  spireRoof(corner, [0, 0.23, 0], 0.036, 0.09)
  marketShop(T, [0.82, 0.26], 0.22, 0.24, 0.18, { wall: 'rosePale', awn: 'rose', roof: 'parapet', ends: [1], face: -HALF })
  marketShop(T, [0.82, 0.5], 0.24, 0.26, 0.17, { wall: 'castleTrim', trim: 'white', awn: 'castleBlue', roof: 'mansard', ends: [1], face: -HALF })

  // ---- 木構小鎮 ----
  timberHouse(T, [-1.1, 0.72], 0.24, 0.2, 0.14, 0.13, HALF, 0)
  timberHouse(T, [-1.12, 0.44], 0.22, 0.18, 0.12, 0.12, HALF, 1)
  const turretAt = placed(T, [-1.0, 0, 0.585])
  turretAt.fine(cyl(0.036, 0.038, 0.25, 12), 'castlePink', [0, 0.125, 0])
  for (const a of [0.3, 1.5, 2.7]) for (const y of [0.09, 0.19]) turretAt.fine(box(0.016, 0.03, 0.006), 'suiteLit', [Math.sin(a) * 0.037, y, Math.cos(a) * 0.037], [0, a, 0])
  spireRoof(turretAt, [0, 0.25, 0], 0.038, 0.13)

  // ---- 大街上空的串燈 ----
  for (const x of [-0.8, -0.45, -0.1, 0.25]) {
    const from = [x, 0.2, 0.72]
    const to = [x + 0.12, 0.2, 1.08]
    for (const [px, , pz] of [from, to]) tagged('prop', () => T.fine(cyl(0.003, 0.004, 0.2, 6), 'parkIron', [px, 0.1, pz]))()
    stringLights(T, from, to, 8, 0.035)
  }

  // ---- 花床、樹木、路燈與長椅 ----
  flowerBed(T, [0.52, 0.74], [0.08, 0.05], ['blossom', 'white', 'ginkgo', 'rose'], 0.6)
  flowerBed(T, [0.5, 0.36], [0.055, 0.09], ['ginkgo', 'blossom', 'white'])
  flowerBed(T, [0.6, -0.12], [0.075, 0.045], ['rose', 'ginkgo', 'white'], 0.5)
  flowerBed(T, [-0.98, 0.95], [0.07, 0.04], ['white', 'blossom', 'rose'])
  flowerBed(T, [0.78, 1.33], [0.09, 0.05], ['blossom', 'ginkgo', 'white', 'rose'], 0.5)
  flowerBed(T, [1.33, 0.78], [0.05, 0.09], ['blossom', 'ginkgo', 'white', 'rose'], 0.5)
  for (const [x, z, s] of [[-1.41, -1.2, 0.72], [-1.2, -1.41, 0.72], [-0.58, -1.41, 0.7], [-1.41, -0.6, 0.7], [-0.24, -1.38, 1], [1.18, -1.12, 0.8], [-1.4, 1.02, 1], [-1.25, 1.3, 1.1], [-0.98, 1.34, 0.9], [-0.72, 1.36, 0.85], [0.42, 1.33, 1], [0.6, 1.26, 0.8], [1.18, 0.36, 0.85], [1.06, 0.12, 1], [1.4, -0.24, 1], [0.64, -0.3, 0.9], [0.36, 0.92, 0.75], [-0.62, 0.8, 0.6], [-0.22, 0.8, 0.6], [0.44, 0.1, 0.8], [1.18, -0.14, 0.9], [-0.9, 0.32, 0.7]]) parkTree(T, [x, z], s)
  for (const [x, z, s] of [[-1.37, -0.42, 1], [-0.44, -1.4, 1.05], [1.4, -1.4, 0.9], [-0.05, -1.44, 0.7], [1.41, 0.62, 0.9], [-1.41, 1.24, 0.9], [1.4, -0.44, 0.8]]) spruce(T, [x, z], s)
  for (const [x, z, s] of [[-1.13, 0.2, 0.62], [-1.42, 0.5, 0.0], [0.92, -0.08, 0.7], [1.0, 1.0, 0]]) if (s) weepingWillow(T, [x, z], s)
  for (const [x, z, s, flower] of [[-1.25, -1.25, 0.7, null], [-0.86, -1.4, 0.7, 'ginkgo'], [-1.4, -0.9, 0.7, 'ginkgo'], [-1.4, -0.56, 0.6, 'blossom'], [-0.5, -1.28, 0.55, null], [-1.27, -0.5, 0.55, null], [0.15, -1.3, 0.5, null], [-1.4, 0.78, 0.5, 'blossom'], [0.3, 1.4, 0.6, 'blossom'], [0.5, 1.4, 0.55, null], [1.42, 0.5, 0.45, 'ginkgo'], [1.4, -0.08, 0.6, 'blossom'], [0.86, -0.22, 0.5, null], [-1.12, 1.42, 0.5, 'blossom']]) azalea(T, [x, z], s, flower)
  for (const at of [[-0.12, -0.14], [-0.3, 0.3], [-0.62, 0.3], [0.33, 0.24], [0.3, -0.12], [-0.02, -0.46], [0.62, -0.5], [0.34, 0.72], [0.62, 0.92], [0.64, 0.12], [-0.9, 0.82], [1.3, 1.02], [1.02, 1.3], [0.12, -0.82], [-0.08, 0.36]]) parkLamp(T, at)
  for (const [x, z, a] of [[-0.42, 0.28, Math.PI], [-0.18, 0.27, Math.PI], [0.36, 0.02, -HALF], [0.02, -0.7, HALF]]) parkBench(T, [x, z], a)
  hedgeRow(T, [-1.0, 1.4], [-0.62, 1.4], 0, 0.02, 0.03, 'blossom')
  // 氣球攤：一大把彩色氣球
  const balloons = tagged('prop', (x, z) => {
    T.fine(rbox(0.03, 0.022, 0.02, 0.003), 'rose', [x, 0.014, z])
    ;['rose', 'parkButter', 'parkAqua', 'castleBlue', 'blossom', 'lanternRed', 'ginkgo'].forEach((token, i) => {
      const a = i * 2.4
      const [dx, dz] = [Math.cos(a) * 0.02, Math.sin(a) * 0.02]
      const y = 0.12 + (i % 3) * 0.02
      T.strut([x, 0.024, z], [x + dx, y, z + dz], 0.0008, 'white', false, 3)
      T.fine(ball(0.012, 9, 7), token, [x + dx, y + 0.012, z + dz], [0, 0, 0], [1, 1.2, 1])
    })
  })
  balloons(0.44, 0.56)
  balloons(1.24, 1.32)

  // ---- 遊客 ----
  people(L, [
    [1.12, 1.24, G], [1.3, 1.2, G, 'rose'], [1.2, 1.36, G, 'castleBlue'], [0.9, 0.86, G], [0.7, 0.78, G, 'parkAqua'], [0.62, 0.62, G],
    [0.34, 0.42, G, 'rose'], [0.2, 0.34, G], [-0.06, 0.0, G], [-0.14, 0.2, G, 'castleBlue'], [0.3, -0.2, G], [0.12, -0.18, G, 'parkAqua'],
    [-0.45, 0.2, G], [0.62, -0.62, G, 'rose'], [0.1, -0.9, G], [-0.3, 0.92, G], [-0.62, 0.95, G, 'castleBlue'], [0.05, 0.88, G, 'rose'],
    [-0.88, 0.7, G], [-0.9, 0.42, G, 'parkAqua'], [0.52, 0.2, G], [0.46, -0.82, G], [0.22, 0.98, G],
  ])
  // 站著看風景、聊天的遊客（不走動，和場景一起合併，不增加繪製次數）
  const CROWD = [
    [1.08, 1.12], [1.1, 1.09], [1.36, 1.3], [1.33, 1.34], [0.98, 1.26], [0.8, 0.92], [0.83, 0.94], [0.56, 0.5], [0.6, 0.48], [0.36, 0.56], [0.42, 0.46],
    [-0.08, 0.1], [-0.06, 0.13], [0.24, 0.28], [0.0, -0.3], [0.03, -0.28], [0.58, -0.22], [0.0, -0.62], [0.6, -0.72], [0.2, -0.86], [0.23, -0.87],
    [-0.52, 0.24], [-0.7, 0.3], [-0.67, 0.31], [-0.5, 0.96], [-0.47, 0.94], [-0.16, 0.98], [0.12, 0.82], [0.15, 0.84], [-0.76, 0.9], [-0.74, 0.88], [0.46, 0.92], [0.48, 0.95],
  ]
  CROWD.forEach(([x, z], i) => tagged('person', () => {
    const child = i % 5 === 3 ? 0.75 : 1
    T.fine(capsule(0.0095 * child, 0.022 * child), ['castleBlue', 'rose', 'parkButter', 'parkAqua', 'cinnabar', 'white', 'blossom'][(i * 3) % 7], [x, 0.036 * child, z])
    for (const s of [-1, 1]) T.fine(cyl(0.0035, 0.0035, 0.022, 5), 'castleBlueDeep', [x + s * 0.0045, 0.011, z])
    T.fine(ball(0.0095 * child, 8, 6), 'cream', [x, 0.066 * child, z])
    T.fine(ball(0.0098 * child, 8, 5), ['bark', 'cedarDeep', 'parkIron'][i % 3], [x, 0.069 * child, z], [0, 0, 0], [1, 0.75, 1])
  })())
}

// 自帶底座的微縮場景（placeholders.js 的 PLACEHOLDERS 會合併這份清單）
// ── 日式旅館（和風溫泉旅館）：造型參考使用者提供的前、後兩張等角插畫 ──────────────
const insideOf = (points) => (x, z) =>
  points.reduce((hit, [x1, z1], i) => {
    const [x2, z2] = points[(i + 1) % points.length]
    return z1 > z !== z2 > z && x < ((x2 - x1) * (z - z1)) / (z2 - z1) + x1 ? !hit : hit
  }, false)
// 平滑閉合曲線的取樣點（用來判斷某個位置在不在水面、砂地裡）
const smoothLoop = (points) => new CatmullRomCurve3(points.map(([x, z]) => v3(x, 0, z)), true, 'centripetal').getPoints(72).map((p) => [p.x, p.z])

// 一面木構牆：以 F 的 z = 0 為外側牆面、y = 0 為牆腳，由左到右依 panels 分格，每格之間一根柱子
// plaster 聚樂土牆、shoji 障子、lattice 透光的木格窗、board 直條木板、open 敞開（看得見房間裡面）
function ryokanWall(F, w, h, panels) {
  const pw = w / panels.length
  const top = h * 0.8 // 鴨居（門窗上緣）
  panels.forEach((kind, i) => {
    const x = -w / 2 + pw * (i + 0.5)
    const inner = pw - 0.012
    F.fine(box(inner, h - top, 0.012), 'juraku', [x, (h + top) / 2, -0.008])
    F.fine(box(inner, 0.009, 0.018), 'ryokanWood', [x, top, -0.004])
    if (kind === 'open') return
    if (kind === 'plaster') {
      F.fine(box(inner, top, 0.012), 'juraku', [x, top / 2, -0.008])
      F.fine(box(inner, h * 0.2, 0.014), 'ryokanWood', [x, h * 0.1, -0.006])
      return
    }
    if (kind === 'board') {
      F.fine(box(inner, top, 0.012), 'ryokanWood', [x, top / 2, -0.008])
      const count = Math.round(inner / 0.016)
      for (let k = 0; k <= count; k += 1) F.fine(box(0.004, top, 0.006), 'ryokanDark', [x - inner / 2 + (inner / count) * k, top / 2, 0])
      return
    }
    const low = kind === 'shoji' ? h * 0.13 : h * 0.3
    F.fine(box(inner, low, 0.012), kind === 'shoji' ? 'ryokanWood' : 'juraku', [x, low / 2, -0.008])
    F.fine(box(inner, top - low, 0.01), kind === 'shoji' ? 'shoji' : 'suiteLit', [x, (top + low) / 2, -0.009])
    F.fine(box(inner, 0.008, 0.016), 'ryokanWood', [x, low, -0.005])
    if (kind === 'shoji') {
      const half = inner / 2
      for (const s of [-1, 1]) {
        for (const t of [0.04, 0.35, 0.66, 0.97]) F.fine(box(t === 0.35 || t === 0.66 ? 0.0022 : 0.005, top - low, 0.006), 'ryokanWood', [x + s * half * t, (top + low) / 2, -0.002])
      }
      for (const t of [0.2, 0.4, 0.6, 0.8]) F.fine(box(inner, 0.0022, 0.005), 'ryokanWood', [x, low + (top - low) * t, -0.002])
    } else {
      const count = Math.round(inner / 0.014)
      for (let k = 1; k < count; k += 1) F.fine(box(0.0036, top - low, 0.006), 'ryokanWood', [x - inner / 2 + (inner / count) * k, (top + low) / 2, 0])
      F.fine(box(inner, 0.0036, 0.006), 'ryokanWood', [x, (top + low) / 2, 0.001])
    }
  })
  for (let i = 0; i <= panels.length; i += 1) F.fine(box(0.015, h, 0.02), 'ryokanDark', [-w / 2 + pw * i, h / 2, -0.004])
  for (const y of [0.006, h - 0.007]) F.fine(box(w + 0.012, 0.014, 0.022), 'ryokanDark', [0, y, -0.004])
}

// 一層樓：四面牆（front +z、back −z、right +x、left −x）；room 為正面敞開房間的深度，可看見榻榻米與家具
function ryokanStorey(L, [x, y, z], [w, d, h], { front, back, left, right, room = 0, beds = false }) {
  const T = placed(L, [x, y, z])
  const solid = d - room - 0.03
  T.add(box(w - 0.03, h, solid), room ? 'juraku' : 'suiteLit', [0, h / 2, -d / 2 + 0.015 + solid / 2])
  ryokanWall(placed(T, [0, 0, d / 2]), w, h, front)
  ryokanWall(placed(T, [0, 0, -d / 2], Math.PI), w, h, back)
  ryokanWall(placed(T, [w / 2, 0, 0], HALF), d, h, right)
  ryokanWall(placed(T, [-w / 2, 0, 0], -HALF), d, h, left)
  if (!room) return
  const [zc, zb] = [d / 2 - room / 2 - 0.008, d / 2 - room - 0.012]
  T.fine(box(w - 0.02, 0.012, room), 'tatami', [0, 0.006, zc])
  const mats = Math.round(w / 0.13)
  for (let i = 1; i < mats; i += 1) T.fine(box(0.004, 0.002, room - 0.02), 'moss', [-w / 2 + (w / mats) * i, 0.013, zc])
  T.fine(box(w - 0.02, 0.008, room), 'ryokanWood', [0, h - 0.012, zc])
  T.fine(box(w - 0.05, h * 0.66, 0.006), 'suiteLit', [0, h * 0.4, zb + 0.004]) // 房間裡透出來的燈光
  for (let i = 0; i <= mats; i += 1) T.fine(box(0.006, h * 0.72, 0.008), 'ryokanWood', [-w / 2 + 0.02 + ((w - 0.04) / mats) * i, h * 0.4, zb + 0.008])
  T.fine(box(w - 0.04, 0.007, 0.009), 'ryokanWood', [0, h * 0.74, zb + 0.008])
  const lamp = (lx, lz) => {
    T.fine(cyl(0.012, 0.012, 0.04, 8), 'lamp', [lx, 0.034, lz])
    for (const ly of [0.014, 0.055]) T.fine(cyl(0.0135, 0.0135, 0.003, 8), 'ryokanDark', [lx, ly, lz])
  }
  if (beds) {
    // 兩床鋪好的被褥、枕頭與床頭行燈
    for (const s of [-1, 1]) {
      T.fine(rbox(0.1, 0.018, room * 0.82, 0.006), 'linen', [s * 0.065 + 0.03, 0.022, zc + 0.006])
      T.fine(rbox(0.104, 0.014, room * 0.5, 0.006), s > 0 ? 'petal' : 'dusty', [s * 0.065 + 0.03, 0.032, zc + room * 0.15])
      T.fine(rbox(0.05, 0.014, 0.024, 0.006), 'white', [s * 0.065 + 0.03, 0.038, zc - room * 0.28])
    }
    lamp(-w * 0.32, zc)
    return
  }
  // 矮桌、茶具、坐墊與行燈（兩張）
  for (const [s, k] of [[-0.24, 1], [0.24, 0.9]]) {
    const tx = s * w
    T.fine(rbox(0.1 * k, 0.007, 0.06, 0.003), 'cedarDeep', [tx, 0.04, zc])
    for (const a of [-1, 1]) for (const c of [-1, 1]) T.fine(box(0.006, 0.026, 0.006), 'cedarDeep', [tx + a * 0.04 * k, 0.026, zc + c * 0.022])
    for (const a of [-1, 1]) T.fine(rbox(0.04, 0.01, 0.04, 0.005), a > 0 ? 'rose' : 'indigo', [tx + a * 0.082, 0.018, zc])
    T.fine(ball(0.008, 7, 5), 'white', [tx, 0.05, zc])
    T.fine(cyl(0.004, 0.003, 0.006, 6), 'linen', [tx + 0.022, 0.047, zc + 0.01])
  }
  lamp(0, zb + 0.035)
}

// 外圍的木板緣側：底下短柱與橫樑，板縫沿長邊；[x0, x1, z0, z1]，頂面高度 y
function engawa(L, [x0, x1, z0, z1], y) {
  const [w, d] = [x1 - x0, z1 - z0]
  L.fine(box(w, 0.012, d), 'teak', [(x0 + x1) / 2, y - 0.006, (z0 + z1) / 2])
  const long = w > d
  const lines = Math.round((long ? d : w) / 0.026)
  for (let i = 1; i < lines; i += 1) L.fine(long ? box(w, 0.0014, 0.0025) : box(0.0025, 0.0014, d), 'ryokanWood', long ? [(x0 + x1) / 2, y + 0.0004, z0 + (d / lines) * i] : [x0 + (w / lines) * i, y + 0.0004, (z0 + z1) / 2])
  const posts = Math.max(1, Math.round((long ? w : d) / 0.14))
  for (let i = 0; i <= posts; i += 1) for (const e of [0.012, 0.988]) {
    const t = 0.012 + (i / posts) * 0.976
    L.fine(box(0.014, y - 0.01, 0.014), 'ryokanDark', long ? [x0 + w * t, (y - 0.01) / 2, z0 + d * e] : [x0 + w * e, (y - 0.01) / 2, z0 + d * t])
  }
}

// 二樓環繞的陽台：地板、出挑的橫木與欄杆
function balconyRing(L, [x, y, z], w, d, out = 0.066) {
  const [W, D] = [w + out * 2, d + out * 2]
  L.add(box(W, 0.012, D), 'teak', [x, y, z])
  L.fine(box(W + 0.008, 0.018, D + 0.008), 'ryokanDark', [x, y - 0.012, z])
  for (const [rot, len, off] of [[0, W, D / 2], [Math.PI, W, D / 2], [HALF, D, W / 2], [-HALF, D, W / 2]]) {
    const F = placed(L, [x + Math.sin(rot) * (off - 0.006), y + 0.006, z + Math.cos(rot) * (off - 0.006)], rot)
    for (const dy of [0.03, 0.058]) F.fine(box(len + (dy > 0.05 ? 0.024 : 0), 0.007, 0.008), 'ryokanWood', [0, dy, 0])
    const count = Math.round(len / 0.075)
    for (let i = 0; i <= count; i += 1) F.fine(box(0.007, 0.064, 0.007), 'ryokanWood', [-len / 2 + (len / count) * i, 0.032, 0])
    for (let i = 0; i < count * 2; i += 1) F.fine(box(0.0032, 0.03, 0.0032), 'ryokanWood', [-len / 2 + (len / (count * 2)) * (i + 0.5), 0.015, 0])
  }
}

// 入母屋頂：xieshanRoof 換成灰瓦、平緩的簷角與木格山花
function irimoya(L, at, w, d, h, options = {}) {
  const R = retoken(L, { gold: 'ryokanWood', templeWall: 'juraku' })
  xieshanRoof(R, at, w, d, h, { lift: 0.018, out: 0.01, ornament: 0.8, skirt: 0.42, curve: 0.22, oni: true, ...options })
  // 山花的木格（狐格子）與破風板
  const S = d / 2
  const sg = S * (options.skirt ?? 0.42)
  const base = h * (0.78 * (sg / S) + 0.22 * (sg / S) ** 2)
  for (const s of [-1, 1]) {
    const G = placed(L, [at[0] + s * (w / 2 - sg - 0.012), at[1], at[2]], s * HALF)
    const half = S - sg
    const count = Math.max(3, Math.round(half / 0.022))
    for (let i = -count + 1; i < count; i += 1) {
      const t = 1 - Math.abs(i) / count
      G.fine(box(0.005, (h - base) * t * 0.8, 0.008), 'ryokanWood', [(half / count) * i, base + ((h - base) * t * 0.8) / 2, 0])
    }
    for (const t of [0.12, 0.36, 0.6]) G.fine(box(half * 2 * (0.88 - t), 0.005, 0.01), 'ryokanDark', [0, base + (h - base) * t, 0])
  }
}

// 切妻屋頂的底面：左右兩片木板貼在瓦面下方（從下面、側面看不會透空）
function soffit(L, [x, y, z], w, d, h) {
  const slope = Math.atan2(h, d / 2)
  for (const s of [-1, 1]) L.fine(box(w, 0.006, Math.hypot(h, d / 2) - 0.012), 'ryokanWood', [x, y + h / 2 - 0.011, z + (s * d) / 4], [s * slope, 0, 0])
}

// 日式燈籠：白色直筒，上下黑框
function chochin(L, [x, y, z], size = 1) {
  const s = size
  L.fine(cyl(0.0016, 0.0016, 0.02 * s, 4), 'ryokanDark', [x, y - 0.01 * s, z])
  L.fine(ball(0.019 * s, 10, 8), 'lamp', [x, y - 0.045 * s, z], [0, 0, 0], [0.92, 1.35, 0.92])
  for (const dy of [-0.022, -0.068]) L.fine(cyl(0.0105 * s, 0.0105 * s, 0.006 * s, 9), 'ryokanDark', [x, y + dy * s, z])
}

// 藍染暖簾：分成幾片、下緣微微錯開，中間白色圓紋
function noren(F, [x, y, z], w, h, parts = 4) {
  const pw = w / parts
  F.fine(cyl(0.004, 0.004, w + 0.03, 6).rotateZ(HALF), 'ryokanDark', [x, y, z])
  for (let i = 0; i < parts; i += 1) F.fine(box(pw - 0.004, h, 0.005), 'indigo', [x - w / 2 + pw * (i + 0.5), y - h / 2, z + (i % 2) * 0.003], [0.05 * (i % 2 ? 1 : -1), 0, 0])
  const r = Math.min(h, w) * 0.24
  for (const s of [1, -1]) {
    F.fine(ring(r, r * 0.13), 'linen', [x, y - h * 0.5, z + s * 0.005])
    for (let i = 0; i < 3; i += 1) F.fine(ball(r * 0.27, 7, 5), 'linen', [x + Math.sin(i * 2.094) * r * 0.42, y - h * 0.5 + Math.cos(i * 2.094) * r * 0.42, z + s * 0.005], [0, 0, 0], [1, 1, 0.3])
  }
}

// 行燈：方形木框立燈，坡頂小屋簷
const andon = tagged('prop', function andon(L, [x, z], size = 1) {
  const s = size
  L.fine(box(0.062 * s, 0.012 * s, 0.062 * s), 'ryokanDark', [x, 0.02 + 0.006 * s, z])
  for (const a of [-1, 1]) for (const c of [-1, 1]) L.fine(box(0.006 * s, 0.13 * s, 0.006 * s), 'ryokanWood', [x + a * 0.024 * s, 0.02 + 0.07 * s, z + c * 0.024 * s])
  L.fine(box(0.044 * s, 0.03 * s, 0.044 * s), 'ryokanWood', [x, 0.02 + 0.03 * s, z])
  L.fine(box(0.042 * s, 0.07 * s, 0.042 * s), 'lamp', [x, 0.02 + 0.085 * s, z])
  for (const dy of [0.07, 0.1]) L.fine(box(0.05 * s, 0.004 * s, 0.05 * s), 'ryokanWood', [x, 0.02 + dy * s, z])
  L.fine(polyPrism(4, 0.042 * s, 0.026 * s, 0.01 * s), 'ryokanDark', [x, 0.02 + 0.14 * s, z])
})

// 竹籬：一段段直立竹片、上下橫竹與綁繩的木柱
const bambooFence = tagged('prop', function bambooFence(L, points, h = 0.15) {
  for (let i = 1; i < points.length; i += 1) {
    const [[x1, z1], [x2, z2]] = [points[i - 1], points[i]]
    const w = Math.hypot(x2 - x1, z2 - z1)
    const F = placed(L, [(x1 + x2) / 2, 0.012, (z1 + z2) / 2], -Math.atan2(z2 - z1, x2 - x1))
    F.fine(box(w, h - 0.02, 0.006), 'bambooDeep', [0, h / 2, 0])
    const count = Math.round(w / 0.017)
    for (let k = 0; k < count; k += 1) F.fine(cyl(0.0062, 0.0062, h - 0.012, 5), 'bamboo', [-w / 2 + (w / count) * (k + 0.5), h / 2, 0])
    for (const y of [0.03, h * 0.52, h - 0.018]) for (const s of [-1, 1]) F.fine(cyl(0.0048, 0.0048, w, 5).rotateZ(HALF), 'bamboo', [0, y, s * 0.009])
    F.fine(cyl(0.0085, 0.0085, w, 6).rotateZ(HALF), 'bamboo', [0, h, 0])
    const posts = Math.max(1, Math.round(w / 0.24))
    for (let k = i > 1 ? 1 : 0; k <= posts; k += 1) {
      F.fine(cyl(0.011, 0.012, h + 0.024, 7), 'bambooDeep', [-w / 2 + (w / posts) * k, (h + 0.024) / 2, 0])
      for (const y of [0.03, h * 0.52, h - 0.018]) F.fine(box(0.026, 0.005, 0.028), 'cedarDeep', [-w / 2 + (w / posts) * k, y, 0])
    }
  }
})

// 紅葉楓樹：分枝樹幹與一層層往外鋪開的紅葉
const mapleTree = tagged('prop', function mapleTree(L, [x, z], size = 1, rotY = 0) {
  const T = placed(L, [x, 0, z], rotY)
  const at = (...p) => p.map((v) => v * size)
  T.fine(taperTube(smoothLine([at(0, 0, 0), at(0.014, 0.06, 0.006), at(0, 0.13, 0)], 8), (t) => (0.018 - 0.006 * t) * size, { sides: 7 }), 'bark')
  const pads = [[-0.11, 0.21, 0.03, 0.08], [0.11, 0.22, 0.02, 0.08], [0.01, 0.22, -0.11, 0.075], [0.02, 0.2, 0.11, 0.075], [-0.06, 0.28, -0.03, 0.08], [0.06, 0.29, 0.03, 0.08], [0, 0.33, 0, 0.06]]
  pads.forEach(([px, py, pz, r], i) => {
    if (i < 6) T.fine(taperTube(smoothLine([at(0, 0.1, 0), at(px * 0.5, 0.16, pz * 0.5), at(px, py, pz)], 6), (t) => (0.0095 - 0.006 * t) * size, { sides: 5 }), 'bark')
    foliage(T, at(px, py, pz), at(r, 0.034, r), 24, 0.0165 * size, ['maple', 'mapleLight', 'maple', 'mapleDeep'], i + 1)
  })
})

// 太鼓橋：木板橋面微微拱起，兩側欄杆與橋墩；沿 x 跨過水面，兩端落在岸上（span 為全長）
function taikoBridge(L, [x, z], span, width, base, rise) {
  const B = placed(L, [x, 0, z])
  const height = (t) => base + rise * 4 * t * (1 - t)
  const line = (off, dz) => Array.from({ length: 13 }, (_, i) => v3(-span / 2 + (span * i) / 12, height(i / 12) + off, dz))
  for (const s of [-1, 1]) {
    B.fine(taperTube(line(-0.012, s * (width / 2 - 0.012)), () => 0.0095, { tall: 1.5 }), 'ryokanDark')
    for (const off of [0.036, 0.066]) B.fine(taperTube(line(off, s * (width / 2 - 0.004)), () => (off > 0.05 ? 0.0062 : 0.0045)), 'bridgeWood')
    for (let i = 0; i <= 6; i += 1) {
      const t = i / 6
      const end = i === 0 || i === 6
      const h = end ? 0.092 : 0.066
      B.fine(cyl(end ? 0.0085 : 0.0055, end ? 0.0085 : 0.0055, h, 7), 'bridgeWood', [-span / 2 + span * t, height(t) + h / 2 - 0.004, s * (width / 2 - 0.004)])
      if (end) B.fine(ball(0.0095, 7, 5), 'bronze', [-span / 2 + span * t, height(t) + h, s * (width / 2 - 0.004)], [0, 0, 0], [1, 1.2, 1])
    }
    for (const t of [0.34, 0.66]) B.fine(cyl(0.008, 0.009, height(t), 7), 'ryokanDark', [-span / 2 + span * t, height(t) / 2, s * (width / 2 - 0.02)])
  }
  const planks = Math.round(span / 0.021)
  for (let i = 0; i < planks; i += 1) {
    const t = (i + 0.5) / planks
    B.fine(box(span / planks - 0.0025, 0.009, width), i % 3 ? 'bridgeWood' : 'teak', [-span / 2 + span * t, height(t), 0], [0, 0, Math.atan2(height(t + 0.01) - height(t - 0.01), span * 0.02)])
  }
}

// 不規則石板路：在 inside 範圍內鋪滿大小不一的石板
function flagstones(L, inside, [x0, x1, z0, z1], y, step = 0.062) {
  let k = 0
  for (let r = 0, z = z0; z <= z1; r += 1, z += step * 0.88) for (let x = x0 + (r % 2 ? step / 2 : 0); x <= x1; x += step) {
    k += 1
    const [px, pz] = [x + Math.sin(k * 12.9) * 0.007, z + Math.cos(k * 7.3) * 0.007]
    if (![[0, 0], [0.026, 0], [-0.026, 0], [0, 0.026], [0, -0.026]].every(([dx, dz]) => inside(px + dx, pz + dz))) continue
    L.fine(polyPrism(5 + (k % 2), 0.0262 + (k % 3) * 0.0016, 0.006), ['flagstone', 'taihu', 'rockLight'][(k * 5) % 3], [px, y, pz], [0, k * 1.7, 0])
  }
}

// 枯山水：繞著每塊石頭的同心圓耙紋，離哪塊石頭近就畫哪一組，只畫在砂地範圍內
function rakedSand(L, centers, inside, y, gap = 0.034, reach = 0.62) {
  centers.forEach(([cx, cz, r0], n) => {
    for (let r = r0; r < reach; r += gap) {
      const steps = Math.max(20, Math.round(r * 90))
      let run = []
      const flush = () => {
        if (run.length > 3) L.fine(taperTube(run, () => 0.0042, { sides: 4, tall: 0.7 }), 'sandLine')
        run = []
      }
      for (let i = 0; i <= steps; i += 1) {
        const a = (i / steps) * Math.PI * 2
        const [x, z] = [cx + Math.cos(a) * r, cz + Math.sin(a) * r]
        const mine = centers.every(([ox, oz, or], m) => m === n || Math.hypot(x - ox, z - oz) - or > r - r0 - 0.001)
        if (mine && inside(x, z)) run.push(v3(x, y, z))
        else flush()
      }
      flush()
    }
  })
}

// 造景石：一大兩小，稜角分明
const gardenRocks = tagged('prop', function gardenRocks(L, [x, z], size = 1, seed = 0) {
  const s = size
  for (const [dx, dz, r, tall] of [[0, 0, 0.048, 1.25], [0.056, 0.022, 0.032, 0.9], [-0.044, 0.034, 0.026, 0.8]]) {
    const [c, d] = [Math.cos(seed), Math.sin(seed)]
    L.fine(ball(r * s, 6, 4), seed % 2 < 1 ? 'taihu' : 'parkRock', [x + (dx * c + dz * d) * s, r * s * 0.6, z + (dz * c - dx * d) * s], [0.4 + seed, seed * 2 + dx * 30, 0.2], [1.15, tall, 0.95])
  }
})

// 鹿威し：竹筒引水，前方竹筒一上一下敲在石頭上
const shishiOdoshi = tagged('prop', function shishiOdoshi(L, [x, z]) {
  L.fine(cyl(0.007, 0.007, 0.13, 6), 'bamboo', [x - 0.05, 0.065, z])
  L.fine(cyl(0.006, 0.006, 0.07, 6), 'bamboo', [x - 0.025, 0.122, z], [0, 0, HALF - 0.25])
  L.fine(cyl(0.0022, 0.0022, 0.05, 5), 'pool', [x + 0.008, 0.09, z])
  L.fine(cyl(0.0085, 0.0085, 0.1, 7), 'bamboo', [x + 0.026, 0.056, z], [0, 0, HALF + 0.35])
  for (const s of [-1, 1]) L.fine(cyl(0.004, 0.004, 0.06, 5), 'bambooDeep', [x + 0.03, 0.03, z + s * 0.014])
})

// 湯桶：木片箍成的圓桶與提把
const yuoke = tagged('prop', function yuoke(L, [x, z], size = 1) {
  const s = size
  L.fine(cyl(0.036 * s, 0.031 * s, 0.036 * s, 14), 'teak', [x, 0.018 + 0.018 * s, z])
  L.fine(cyl(0.031 * s, 0.031 * s, 0.002, 14), 'pool', [x, 0.018 + 0.0365 * s, z])
  for (const dy of [0.009, 0.028]) L.fine(ring(0.035 * s, 0.0025 * s), 'bronze', [x, 0.018 + dy * s, z], [HALF, 0, 0])
})

// 鞠躬迎賓的接待員（面朝自己的 +z）
const okami = tagged('person', function okami(L, [x, z], y, rotY, robe) {
  const P = placed(L, [x, y, z], rotY)
  P.fine(cyl(0.01, 0.014, 0.042, 10), robe, [0, 0.021, 0])
  P.fine(capsule(0.0125, 0.018), robe, [0, 0.05, 0.008], [0.75, 0, 0])
  P.fine(cyl(0.0132, 0.0132, 0.008, 10), 'linen', [0, 0.043, 0.002], [0.4, 0, 0])
  P.fine(ball(0.0115, 8, 6), 'cream', [0, 0.066, 0.028])
  P.fine(ball(0.0118, 8, 6), 'bark', [0, 0.07, 0.024], [0, 0, 0], [1, 0.8, 1])
})

// 日本國旗：插在砂地上的旗桿、帶著波紋的白旗與正中央的紅日（旗面 3:2，紅日直徑為旗高的 3/5），前後都看得到
const hinomaru = tagged('prop', function hinomaru(L, [x, z], y, size = 1) {
  const s = size
  const [W, H] = [0.24 * s, 0.16 * s]
  const top = 0.44 * s
  const wave = (u) => Math.sin(u * Math.PI * 2.2) * 0.013 * s * Math.min(1, u * 2.5)
  const drape = (geometry) => {
    const p = geometry.attributes.position
    for (let i = 0; i < p.count; i += 1) p.setZ(i, p.getZ(i) + wave((p.getX(i) + W / 2) / W))
    geometry.computeVertexNormals()
    return geometry
  }
  L.fine(ball(0.05 * s, 16, 8), 'whiteSand', [x, y, z], [0, 0, 0], [1.2, 0.42, 1.1]) // 旗桿底下堆起的小砂丘
  L.fine(cyl(0.0055 * s, 0.007 * s, top + 0.02 * s, 8), 'ryokanWood', [x, y + top / 2, z])
  L.fine(ball(0.012 * s, 10, 8), 'gold', [x, y + top + 0.016 * s, z])
  const at = [x + W / 2 + 0.005 * s, y + top - H / 2 - 0.006 * s, z]
  L.fine(drape(new BoxGeometry(W, H, 0.004 * s, 24, 1, 1)), 'flagWhite', at)
  // 紅日：同心圓細分後貼著旗面起伏，前後各一片
  for (const side of [0, 1]) L.fine(drape(new RingGeometry(0, H * 0.3, 40, 10).translate(0, 0, 0.0036 * s).rotateY(side * Math.PI)), 'hinomaru', at)
})

function japaneseHotel(b) {
  // 正面（+z，名牌面）看出去：左後方兩層樓閣 A、右後方較高的兩層樓閣 B、右側玄關平房 C 連成 L 形，
  // 前方是庭園：錦鯉池與太鼓橋、枯山水、右前方暖簾門樓；左後角是露天溫泉
  b.outline = 'soft'
  const L = plinth(b, '日式旅館', 3.0, 1.5, { ornate: 0 })
  withTiles('kawara', 'kawaraDeep', () => ryokanScene(L))
}

function ryokanScene(L) {
  const [GROUND, SAND, PAVE, WATER] = [0.014, 0.019, 0.02, 0.026]
  L.add(roundedSlab(2.9, 0.12, GROUND), 'mossGround')
  // 苔地：深淺不一的低矮苔丘
  for (const [x, z, r, t] of [[-0.62, 1.3, 0.2, 0], [0.12, 1.3, 0.17, 1], [-1.12, 1.24, 0.16, 1], [1.24, 1.28, 0.17, 0], [0.38, -0.2, 0.15, 0], [0.16, -0.3, 0.12, 1], [-0.86, 0.9, 0.17, 0], [-0.34, 1.0, 0.11, 1], [0.36, 0.78, 0.09, 0], [1.1, 0.92, 0.15, 1], [-1.34, -1.3, 0.1, 0], [0.17, -1.38, 0.1, 1], [-0.5, -1.4, 0.09, 0], [1.4, -0.7, 0.07, 1], [1.36, -1.36, 0.1, 0]]) L.fine(ball(r, 26, 8), t ? 'moss' : 'mossDeep', [x, GROUND - 0.004, z], [0, x * 9, 0], [1.15, 0.11, 0.85])

  // ── 地面：枯山水、石板路、水池 ──
  const sandLine = [[-1.4, -0.36], [-1.12, -0.44], [-0.78, -0.42], [-0.5, -0.24], [-0.42, 0.06], [-0.5, 0.32], [-0.62, 0.6], [-0.86, 0.72], [-1.12, 0.66], [-1.36, 0.42], [-1.41, 0.0]]
  L.fine(gardenSlab(sandLine, SAND), 'whiteSand')
  const pond = [[-0.3, -0.2], [-0.12, -0.27], [0.08, -0.2], [0.12, -0.02], [0.07, 0.14], [0.1, 0.3], [0.25, 0.46], [0.27, 0.74], [0.08, 0.92], [-0.24, 0.92], [-0.46, 0.74], [-0.44, 0.46], [-0.27, 0.28], [-0.26, 0.06]]
  const [inSand, inPond] = [insideOf(smoothLoop(sandLine)), insideOf(smoothLoop(pond))]
  const terrace = [[-0.98, -0.62], [0.2, -0.62], [0.2, -0.42], [0.1, -0.33], [-0.35, -0.33], [-0.98, -0.42]]
  const approach = [[0.42, 1.47], [0.86, 1.47], [0.86, 0.98], [0.84, 0.74], [0.94, 0.66], [0.94, -0.14], [0.66, -0.16], [0.62, 0.08], [0.32, 0.12], [0.26, 0.3], [0.42, 0.42], [0.46, 0.7], [0.42, 0.98]]
  const backDoor = [[1.24, -0.52], [1.44, -0.52], [1.44, -0.16], [1.24, -0.16]] // 平房後門的小石板路
  for (const area of [terrace, approach, backDoor]) {
    L.fine(flatSlab(area, PAVE), 'stone')
    const xs = area.map(([x]) => x)
    const zs = area.map(([, z]) => z)
    flagstones(L, insideOf(area), [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)], PAVE + 0.001)
  }
  const isles = [[-0.78, 0.02, 0.15], [-1.12, 0.42, 0.075], [-1.16, -0.1, 0.075], [-0.74, 0.46, 0.07]]
  rakedSand(L, isles, inSand, SAND + 0.001)
  L.fine(cyl(0.125, 0.13, 0.014, 26), 'moss', [-0.78, SAND + 0.004, 0.02])
  for (const [x, z, s] of [[-1.12, 0.42, 1.1], [-1.16, -0.1, 1], [-0.74, 0.46, 0.9]]) tagged('prop', () => L.fine(ball(0.056 * s, 9, 6), 'parkRock', [x, SAND + 0.016 * s, z], [0, x * 9, 0], [1.2, 0.62, 0.95]))()

  // ── 樓閣 A（左後）：一樓外圍緣側與敞開的榻榻米大廳，二樓環繞陽台 ──
  const A = [-0.37, -1.0]
  const deck = 0.05
  L.fine(box(0.98, 0.022, 0.66), 'stone', [A[0], 0.011, A[1] - 0.0])
  engawa(L, [-0.93, 0.07, -1.0, -0.66], deck)
  engawa(L, [-0.93, -0.8, -1.25, -1.0], deck)
  L.add(box(0.86, deck, 0.5), 'ryokanDark', [A[0], deck / 2, A[1]])
  ryokanStorey(L, [A[0], deck, A[1]], [0.86, 0.5, 0.27], { front: ['shoji', 'open', 'open', 'open', 'open', 'shoji'], back: ['lattice', 'plaster', 'shoji', 'lattice', 'plaster', 'lattice'], left: ['board', 'plaster', 'open'], right: ['plaster', 'board', 'plaster'], room: 0.19 })
  // 緣側的簷柱與橫樑
  for (const x of [-0.915, -0.67, -0.42, -0.17, 0.055]) L.fine(box(0.014, 0.262, 0.014), 'ryokanDark', [x, deck + 0.131, -0.675])
  for (const z of [-1.2, -0.95]) L.fine(box(0.014, 0.262, 0.014), 'ryokanDark', [-0.915, deck + 0.131, z])
  L.fine(box(0.99, 0.014, 0.014), 'ryokanDark', [-0.43, deck + 0.262, -0.675])
  skirtRoof(L, [A[0] - 0.03, 0.31, A[1] + 0.03], 1.14, 0.76, 0.17, 0.07, { lift: 0.012, out: 0.006, tipUp: 0.25 })
  const A2 = 0.385
  balconyRing(L, [A[0] - 0.03, A2 - 0.006, A[1] + 0.03], 0.76, 0.4)
  ryokanStorey(L, [A[0] - 0.03, A2, A[1] + 0.03], [0.76, 0.4, 0.25], { front: ['shoji', 'open', 'open', 'open', 'shoji'], back: ['shoji', 'lattice', 'plaster', 'lattice', 'shoji'], left: ['shoji', 'open'], right: ['plaster', 'shoji'], room: 0.18 })
  irimoya(L, [A[0] - 0.03, A2 + 0.245, A[1] + 0.03], 1.04, 0.68, 0.27)
  for (const [x, z] of [[-0.83, -0.745], [0.0, -0.745]]) chochin(L, [x, A2 + 0.235, z], 0.95)

  // ── 樓閣 B（右後，最高）：二樓敞開的臥房鋪好被褥，山花朝正面 ──
  const B = [0.7, -0.84]
  L.fine(box(0.9, 0.03, 0.84), 'stone', [B[0], 0.015, B[1]])
  L.add(box(0.8, 0.05, 0.74), 'ryokanDark', [B[0], 0.025, B[1]])
  ryokanStorey(L, [B[0], 0.05, B[1]], [0.8, 0.74, 0.3], { front: ['lattice', 'plaster', 'shoji', 'shoji', 'plaster', 'lattice'], back: ['lattice', 'board', 'lattice', 'plaster', 'lattice'], left: ['plaster', 'lattice', 'board', 'plaster'], right: ['lattice', 'plaster', 'lattice', 'board', 'lattice'] })
  skirtRoof(L, [B[0], 0.335, B[1]], 1.04, 0.98, 0.17, 0.08, { lift: 0.012, out: 0.006, tipUp: 0.25 })
  const B2 = 0.425
  balconyRing(L, [B[0], B2 - 0.006, B[1]], 0.7, 0.64)
  ryokanStorey(L, [B[0], B2, B[1]], [0.7, 0.64, 0.29], { front: ['shoji', 'open', 'open', 'open', 'shoji'], back: ['shoji', 'lattice', 'plaster', 'lattice', 'shoji'], left: ['shoji', 'plaster', 'shoji'], right: ['shoji', 'lattice', 'shoji'], room: 0.2, beds: true })
  irimoya(placed(L, [B[0], B2 + 0.285, B[1]], HALF), [0, 0, 0], 0.98, 1.0, 0.34, { ornament: 0.95 })
  for (const s of [-1, 1]) {
    chochin(L, [B[0] + s * 0.36, B2 + 0.27, B[1] + 0.385], 1)
    chochin(L, [B[0] + s * 0.2, 0.33, B[1] + 0.415], 0.9)
  }

  // ── A 與 B 之間的兩層連廊 ──
  L.add(box(0.26, 0.05, 0.3), 'ryokanDark', [0.18, 0.025, -1.0])
  ryokanStorey(L, [0.18, 0.05, -1.0], [0.24, 0.3, 0.27], { front: ['lattice', 'lattice'], back: ['lattice', 'plaster'], left: ['plaster'], right: ['plaster'] })
  ryokanStorey(L, [0.18, 0.36, -1.0], [0.24, 0.26, 0.2], { front: ['lattice', 'lattice'], back: ['lattice', 'lattice'], left: ['plaster'], right: ['plaster'] })
  pentRoof(L, [0.18, 0.3, -0.87], 0.2, 0.12, 0.05)
  pentRoof(placed(L, [0.18, 0.3, -1.13], Math.PI), [0, 0, 0], 0.2, 0.12, 0.05)
  tiledGable(L, [0.18, 0.555, -1.0], 0.3, 0.42, 0.1)

  // ── 玄關平房 C（右側）：屋脊上的煙出し小閣、朝庭園突出的玄關屋簷與暖簾 ──
  const C = [1.16, 0.2]
  L.fine(box(0.5, 0.024, 0.94), 'stone', [C[0], 0.012, C[1]])
  L.add(box(0.42, 0.04, 0.86), 'ryokanDark', [C[0], 0.02, C[1]])
  ryokanStorey(L, [C[0], 0.04, C[1]], [0.42, 0.86, 0.26], { front: ['lattice', 'board', 'board'], back: ['plaster', 'lattice', 'plaster'], left: ['plaster', 'shoji', 'shoji', 'plaster', 'lattice', 'lattice'], right: ['lattice', 'plaster', 'board', 'lattice', 'plaster', 'lattice'] })
  const CR = placed(L, [C[0], 0.29, C[1]], HALF)
  tiledGable(CR, [0, 0, 0], 0.98, 0.58, 0.2, 0.04, false)
  soffit(CR, [0, 0, 0], 0.965, 0.58, 0.2)
  for (const s of [-1, 1]) {
    // 山牆：土牆、樑柱與破風板
    const E = placed(L, [C[0], 0.29, C[1] + s * 0.43], s > 0 ? 0 : Math.PI)
    E.fine(prismShape(0.42, 0.146, 0.012).rotateY(HALF), 'juraku', [0, 0.006, 0.0])
    E.fine(box(0.012, 0.13, 0.016), 'ryokanDark', [0, 0.065, 0.004])
    E.fine(box(0.3, 0.012, 0.016), 'ryokanDark', [0, 0.05, 0.004])
    for (const e of [-1, 1]) E.strut([e * 0.29, 0.0, 0.055], [0, 0.198, 0.055], 0.0075, 'ryokanWood', false)
  }
  // 正面木格外的木板小披簷
  const itabisashi = placed(L, [C[0] - 0.08, 0.235, C[1] + 0.43])
  for (let i = 0; i < 9; i += 1) itabisashi.fine(box(0.032, 0.006, 0.12), i % 2 ? 'teak' : 'ryokanWood', [-0.128 + i * 0.033, 0.0, 0.058], [0.42, 0, 0])
  for (const e of [-1, 1]) itabisashi.strut([e * 0.13, -0.075, 0.004], [e * 0.13, -0.022, 0.1], 0.005, 'ryokanDark', false)
  // 煙出し小閣
  const K = placed(L, [C[0], 0.46, C[1] + 0.12], HALF)
  K.fine(box(0.2, 0.085, 0.13), 'ryokanWood', [0, 0.035, 0])
  for (const s of [-1, 1]) for (let i = 0; i < 4; i += 1) K.fine(box(0.18, 0.005, 0.01), 'ryokanDark', [0, 0.03 + i * 0.013, s * 0.067], [s * 0.5, 0, 0])
  for (const s of [-1, 1]) for (let i = 0; i < 9; i += 1) K.fine(box(0.028, 0.007, 0.125), i % 2 ? 'teak' : 'ryokanWood', [-0.116 + i * 0.029, 0.098, s * 0.052], [s * 0.42, 0, 0])
  K.fine(box(0.27, 0.01, 0.018), 'ryokanDark', [0, 0.126, 0])
  // 玄關：四根柱子撐起的入母小屋頂，面朝庭園（−x）
  const P = placed(L, [0.82, 0, 0.14], -HALF)
  P.fine(box(0.4, 0.03, 0.24), 'flagstone', [0, 0.015, 0])
  for (const s of [-1, 1]) {
    P.fine(box(0.02, 0.24, 0.02), 'ryokanDark', [s * 0.17, 0.145, 0.1])
    P.fine(box(0.012, 0.012, 0.22), 'ryokanDark', [s * 0.17, 0.255, 0])
    chochin(P, [s * 0.128, 0.246, 0.112], 1.15)
  }
  P.fine(box(0.4, 0.018, 0.022), 'ryokanDark', [0, 0.262, 0.1])
  noren(P, [0, 0.246, 0.102], 0.19, 0.085, 4)
  irimoya(placed(P, [0, 0.268, 0.03], HALF), [0, 0, 0], 0.42, 0.52, 0.15, { ornament: 0.6, lift: 0.02 })
  // B 與 C 之間的矮廊
  L.add(box(0.26, 0.27, 0.32), 'juraku', [1.1, 0.135, -0.33])
  ryokanWall(placed(L, [0.965, 0.03, -0.33], -HALF), 0.3, 0.24, ['lattice', 'lattice'])
  ryokanWall(placed(L, [1.235, 0.03, -0.33], HALF), 0.3, 0.24, ['lattice', 'board'])
  tiledGable(placed(L, [1.1, 0.268, -0.32], HALF), [0, 0, 0], 0.32, 0.42, 0.1)

  // ── 暖簾門樓（右前）：瓦頂、兩側小翼牆與行燈 ──
  const GZ = 1.12
  const N = placed(L, [0.64, PAVE, GZ])
  for (const s of [-1, 1]) {
    for (const z of [-0.07, 0.07]) N.fine(box(0.022, 0.29, 0.022), 'ryokanDark', [s * 0.165, 0.145, z])
    N.add(box(0.04, 0.27, 0.12), 'juraku', [s * 0.19, 0.135, 0])
    N.fine(box(0.046, 0.05, 0.126), 'ryokanWood', [s * 0.19, 0.025, 0])
    // 翼牆與小瓦頂
    N.add(box(0.13, 0.19, 0.045), 'juraku', [s * 0.27, 0.095, 0])
    N.fine(box(0.132, 0.035, 0.052), 'taihu', [s * 0.27, 0.0175, 0])
    tiledGable(N, [s * 0.285, 0.19, 0], 0.13, 0.13, 0.045, 0.03)
    chochin(N, [s * 0.13, 0.262, 0.092], 1)
  }
  for (const z of [-0.07, 0.07]) N.fine(box(0.42, 0.02, 0.02), 'ryokanDark', [0, 0.272, z])
  noren(N, [0, 0.262, 0.074], 0.2, 0.085, 4)
  tiledGable(N, [0, 0.285, 0], 0.54, 0.34, 0.12, 0.04, false)
  soffit(N, [0, 0.285, 0], 0.525, 0.34, 0.12)
  for (const s of [-1, 1]) N.fine(prismShape(0.24, 0.085, 0.012), 'juraku', [s * 0.22, 0.285, 0])
  andon(L, [0.47, 1.36], 1.05)

  // ── 錦鯉池：岩岸、荷葉、錦鯉與太鼓橋；北邊小池有鹿威し ──
  L.fine(gardenSlab(pond, WATER), 'jadePond')
  rockEdge(L, pond, 0.062, 0.032, (x, z) => z > 0.09 && z < 0.33)
  taikoBridge(L, [-0.09, 0.21], 0.58, 0.15, 0.03, 0.085)
  lotusPads(L, WATER, [[0.12, 0.5], [0.17, 0.56, 0.022], [0.08, 0.44, 0.02], [-0.36, 0.72], [-0.3, 0.79, 0.022], [0.12, 0.8, 0.024], [-0.2, -0.14, 0.022], [0.03, -0.08, 0.02]], [[0.13, 0.515, 1.2], [-0.34, 0.735, 1.3]])
  for (const [cx, cz, rx, rz, phase, dir, t, size] of [[-0.12, 0.62, 0.15, 0.1, 0.2, 1, 'white', 1], [-0.12, 0.62, 0.15, 0.1, 1.7, 1, 'maple', 1.1], [-0.12, 0.62, 0.15, 0.1, 3.3, 1, 'gold', 0.9], [-0.12, 0.62, 0.15, 0.1, 4.8, 1, 'maple', 1], [-0.1, 0.64, 0.07, 0.04, 0.9, -1, 'white', 1.1]]) {
    const motion = { type: 'swim', cx, cz, rx, rz, phase, dir, laps: 1, ms: 20000 }
    const { x, z } = swimPose(motion, 0)
    const K2 = L.rig([x, WATER + 0.001, z], motion)
    K2.fine(ball(0.015 * size, 8, 6), t, [0, 0, 0], [0, 0, 0], [2, 0.42, 0.8])
    K2.fine(cone(0.011 * size, 0.02, 4).rotateZ(HALF), t, [-0.034 * size, 0, 0], [0, 0, 0], [1, 0.4, 1])
    if (t === 'white') for (const dx of [-0.01, 0.014]) K2.fine(ball(0.008 * size, 6, 5), 'maple', [dx, 0.003, 0], [0, 0, 0], [1, 0.5, 0.9])
  }
  shishiOdoshi(L, [-0.13, -0.16])

  // ── 露天溫泉（左後角）：岩石池、竹筒引水、小瀑布、湯桶與蒸氣 ──
  const onsen = [[-1.36, -1.0], [-1.22, -1.12], [-1.05, -1.06], [-1.0, -0.86], [-1.05, -0.66], [-1.2, -0.58], [-1.36, -0.66], [-1.4, -0.82]]
  L.fine(gardenSlab(offsetPolygon(onsen, 0.03), 0.02), 'stone')
  L.fine(gardenSlab(onsen, WATER), 'pool')
  rockEdge(L, onsen, 0.066, 0.036)
  tagged('prop', () => {
    for (const [x, z, r, t] of [[-1.24, -1.2, 0.085, 1.5], [-1.12, -1.2, 0.07, 1.3], [-1.35, -1.13, 0.06, 1.2], [-1.18, -1.28, 0.065, 1.7]]) L.fine(ball(r, 7, 5), x > -1.2 ? 'parkRock' : 'taihu', [x, r * 0.75, z], [0.2, x * 7, 0.1], [1, t, 0.9])
    for (const x of [-1.2, -1.165]) L.fine(box(0.024, 0.11, 0.006), 'pool', [x, 0.07, -1.115], [-0.16, 0, 0])
    L.fine(cyl(0.0085, 0.0085, 0.2, 6), 'bamboo', [-1.42, 0.1, -0.92])
    L.fine(cyl(0.0085, 0.0085, 0.12, 6), 'bamboo', [-1.37, 0.18, -0.92], [0, 0, HALF - 0.2])
    L.fine(cyl(0.0035, 0.0045, 0.13, 6), 'pool', [-1.312, 0.1, -0.92])
  })()
  for (const [x, z, laps] of [[-1.24, -0.86, 2], [-1.13, -0.76, 3], [-1.27, -0.72, 2], [-1.14, -0.98, 3]]) {
    const S = L.rig([x, WATER + 0.03, z], { type: 'drift', height: 0.22, laps, grow: 0.8 })
    S.fine(ball(0.034, 10, 8), 'steam', [0, 0, 0], [0, 0, 0], [1, 0.8, 1])
    S.fine(ball(0.026, 10, 8), 'steam', [0.024, 0.045, 0.01])
    S.fine(ball(0.02, 10, 8), 'steam', [-0.016, 0.085, -0.008])
  }
  yuoke(L, [-1.02, -0.52], 1)
  yuoke(L, [-1.14, -0.46], 0.9)
  bambooFence(L, [[-1.42, -0.46], [-1.44, -0.62]].map(([, z]) => [-1.44, z]).concat([[-1.44, -1.36], [-1.36, -1.44], [-0.98, -1.44]]), 0.2)

  // ── 竹籬：從左側繞到門樓，右側接玄關平房 ──
  bambooFence(L, [[-1.36, 0.72], [-1.3, 0.98], [-1.08, 1.12], [0.3, 1.12]])
  bambooFence(L, [[0.99, 1.12], [1.28, 1.12], [1.36, 1.02], [1.36, 0.78]])

  // ── 花木：黑松、紅楓、修剪灌木、造景石與石燈籠 ──
  const pineTokens = ['pineNeedle', 'moss', 'pineNeedle']
  for (const [x, z, s, r] of [[-1.32, -1.31, 0.42, 0.4], [-0.62, 1.29, 0.66, 0.8], [1.3, 1.29, 0.72, 2.2], [0.44, -0.14, 0.62, 1], [1.36, -1.37, 0.62, 1.6]]) ancientPine(L, [x, z], s, r, pineTokens)
  for (const [x, z, s, r] of [[-0.88, 0.92, 0.95, 0.2], [0.2, -0.32, 0.72, 1.1], [1.1, 0.92, 0.85, 2], [0.19, -1.36, 0.55, 0.6]]) mapleTree(L, [x, z], s, r)
  for (const [x, z, s, f] of [[-0.52, 0.42, 0.75], [0.34, 0.52, 0.8, 'blossom'], [0.32, 0.78, 0.7], [-0.6, 0.84, 0.8], [-0.44, 0.98, 0.7], [0.18, 1.02, 0.7], [0.36, 0.98, 0.65, 'petal'], [0.26, 0.02, 0.7, 'blossom'], [0.62, -0.26, 0.6], [-0.4, -0.18, 0.7], [-0.02, 1.26, 0.7], [0.18, 1.32, 0.75, 'blossom'], [-1.12, 1.28, 0.75], [1.04, 1.28, 0.7], [1.27, 0.86, 0.6], [1.0, 0.76, 0.6], [-0.6, -1.42, 0.55], [0.44, -1.4, 0.6], [0.86, -1.41, 0.6, 'petal'], [1.4, -0.78, 0.55], [-1.38, 0.62, 0.55]]) azalea(L, [x, z], s, f)
  for (const [x, z, s, seed] of [[-0.32, 1.3, 1.15, 0.4], [-0.86, 1.32, 0.9, 1.5], [1.14, 1.36, 0.8, 2.2], [-1.3, 1.2, 0.8, 3.1], [-0.5, 0.2, 0.6, 0.8], [1.38, -0.9, 0.9, 2.7], [1.06, -1.4, 0.85, 0.2], [-0.2, -1.42, 0.6, 1.1], [0.36, 1.32, 0.7, 2]]) gardenRocks(L, [x, z], s, seed)
  for (const [x, z, s] of [[-0.78, 0.02, 0.85], [-0.36, 0.0, 0.75], [1.4, -0.62, 0.7], [0.62, -1.4, 0.65], [-0.8, -1.42, 0.65]]) hexLantern(L, [x, z], s)
  hinomaru(L, [-1.24, 0.16], SAND, 1) // 使用者指定：日本國旗插在枯山水的白砂裡
  // 通往溫泉的踏石
  for (const [x, z, r] of [[-0.96, -0.34, 0.036], [-0.9, -0.22, 0.034], [-0.98, -0.12, 0.034], [-0.94, 0.16, 0.034], [-0.86, 0.26, 0.036], [-0.62, 0.22, 0.036], [-0.53, 0.14, 0.03]]) L.fine(cyl(r, r * 1.06, 0.01, 11), 'taihu', [x, SAND + 0.005, z], [0, x * 5, 0], [1.15, 1, 0.9])

  // ── 人：穿和服的客人與門口鞠躬的接待員 ──
  people(L, [[-0.66, -0.5, PAVE, 'kawaraDeep'], [-0.42, -0.5, PAVE, 'juraku'], [-0.18, -0.48, PAVE, 'indigo'], [0.5, 0.2, PAVE, 'pinkDeep'], [0.58, 0.56, PAVE, 'indigo'], [0.64, 0.82, PAVE, 'rose']])
  okami(L, [0.56, 1.32], PAVE, 0.7, 'indigo')
  okami(L, [0.76, 1.32], PAVE, -0.7, 'kawaraDeep')
}

// ── 美式都市酒店（hotelStyles.js 的 americanCity，美洲各國的都市飯店）：造型參考使用者提供的前、後兩張等角插畫 ──
// 玻璃帷幕牆：深色樓板線、一格格透光或反射天空的玻璃、細直的鋁窗框；F 的 z = 0 為牆面，lit 為亮燈的比例
function curtainWall(F, w, floors, h, seed = 1, { lit = 0.66, dark = 0 } = {}) {
  const bays = Math.max(1, Math.round(w / 0.046))
  const bay = w / bays
  for (let f = 0; f < floors; f += 1) for (let i = 0; i < bays; i += 1) {
    const noise = Math.abs(Math.sin((i >> 1) * 12.9898 + f * 78.233 + seed * 37.719) * 43758.5453) % 1
    const on = f < floors - dark && noise < lit
    F.fine(box(bay - 0.004, h * 0.7, 0.008), on ? 'suiteLit' : noise > 0.86 ? 'curtainSky' : 'curtain', [-w / 2 + bay * (i + 0.5), h * (f + 0.6), 0.001])
    if (on && noise < 0.3) F.fine(box(bay - 0.006, h * 0.16, 0.009), 'linen', [-w / 2 + bay * (i + 0.5), h * (f + 0.33), 0.0015])
  }
  for (let f = 0; f <= floors; f += 1) F.fine(box(w, h * 0.2, 0.009), 'curtainDeep', [0, Math.min(Math.max(h * (f + 0.1), h * 0.1), floors * h - h * 0.1), 0.002])
  for (let i = 0; i <= bays; i += 1) F.fine(box(i % 2 ? 0.003 : 0.0045, floors * h, 0.014), 'mullion', [-w / 2 + bay * i, (floors * h) / 2, 0.003])
}

// 商場裙樓的牆面：石柱、二樓大窗、一樓亮燈的櫥窗與斜斜的玻璃雨遮、柱上壁燈
function mallWall(F, w, h, { bays = Math.max(1, Math.round(w / 0.2)), awning = true, seed = 0 } = {}) {
  const bay = w / bays
  const mid = h * 0.47
  for (let i = 0; i < bays; i += 1) {
    const x = -w / 2 + bay * (i + 0.5)
    const gw = bay - 0.046
    F.fine(box(gw, h - 0.04, 0.01), 'curtainDeep', [x, (h - 0.04) / 2, 0.001])
    F.fine(box(gw - 0.01, mid - 0.03, 0.013), 'suiteLit', [x, mid / 2 - 0.006, 0.002])
    for (const t of [-0.26, 0.26]) F.fine(box(0.004, mid - 0.02, 0.017), 'bronzeDeep', [x + gw * t, mid / 2 - 0.004, 0.002])
    // 櫥窗裡的陳列
    for (const t of [-0.36, 0, 0.36]) F.fine(box(gw * 0.1, mid * (0.24 + ((i + seed + Math.round(t * 5)) % 3) * 0.08), 0.004), ['dusty', 'linen', 'slate'][(i + seed + Math.round(t * 3) + 3) % 3], [x + gw * t, mid * 0.2, 0.01])
    const up = h - mid - 0.062
    F.fine(box(gw - 0.01, up * 0.62, 0.013), (i + seed) % 5 === 3 ? 'curtain' : 'suiteLit', [x, mid + 0.018 + up * 0.31, 0.002])
    F.fine(box(gw - 0.01, up * 0.34, 0.013), 'curtain', [x, mid + 0.022 + up * 0.8, 0.002])
    for (const t of [-0.25, 0, 0.25]) F.fine(box(0.004, up, 0.018), 'bronzeDeep', [x + gw * t, mid + 0.018 + up / 2, 0.002])
    F.fine(box(gw + 0.004, 0.026, 0.024), 'limestone', [x, mid + 0.001, 0.004])
    if (awning) {
      F.fine(box(gw + 0.01, 0.004, 0.084), 'railGlass', [x, mid - 0.022, 0.05], [0.3, 0, 0])
      for (const t of [-0.5, 0, 0.5]) F.fine(box(0.004, 0.006, 0.086), 'steel', [x + (gw + 0.006) * t, mid - 0.021, 0.05], [0.3, 0, 0])
      F.fine(box(gw + 0.014, 0.006, 0.006), 'steel', [x, mid - 0.034, 0.09])
    }
  }
  for (let i = 0; i <= bays; i += 1) {
    const x = Math.min(w / 2 - 0.014, Math.max(-w / 2 + 0.014, -w / 2 + bay * i))
    F.fine(box(0.05, h, 0.034), 'limestone', [x, h / 2, 0.004])
    F.fine(box(0.056, 0.02, 0.04), 'limestoneDeep', [x, 0.01, 0.004])
    F.fine(box(0.009, 0.024, 0.01), 'lamp', [x, mid * 0.72, 0.026])
  }
  F.fine(box(w, 0.034, 0.04), 'limestone', [0, h - 0.017, 0.004])
}

// 弧形玻璃雨棚：放射狀鋼肋、弧形外緣與底面嵌燈；w 為寬、d 為中央出挑深度
function fanCanopy(F, y, w, d) {
  const steps = 28
  const rim = Array.from({ length: steps + 1 }, (_, i) => {
    const t = (i / steps) * 2 - 1
    return [t * (w / 2), d * (0.24 + 0.76 * Math.sqrt(Math.max(0, 1 - t * t * 0.96)))]
  })
  F.fine(flatSlab([[-w / 2, 0], ...rim, [w / 2, 0]].reverse(), 0.005), 'canopyGlass', [0, y, 0])
  F.fine(taperTube(rim.map(([x, z]) => v3(x, y + 0.004, z)), () => 0.0085, { sides: 8, tall: 1.4 }), 'steel')
  F.fine(taperTube(rim.map(([x, z]) => v3(x * 0.72, y + 0.006, z * 0.62)), () => 0.004), 'steel')
  for (const k of [0.32, 0.86]) F.fine(taperTube(rim.map(([x, z]) => v3(x * (0.42 + k * 0.58), y + 0.018 - k * 0.013, z * k)), () => 0.0028), 'steel')
  for (let i = 0; i <= steps; i += 2) {
    const [x, z] = rim[i]
    F.strut([x * 0.42, y + 0.02, 0], [x, y + 0.005, z], 0.0036, 'steel', false, 5)
    if (i % 4 === 2) F.fine(cyl(0.008, 0.008, 0.004, 8), 'lamp', [x * 0.78, y - 0.002, z * 0.68])
  }
  for (const s of [-1, 1]) F.fine(cyl(0.0065, 0.0075, y, 10), 'steel', [s * w * 0.36, y / 2, d * 0.72])
}

// 屋頂酒吧：落地玻璃小屋與挑出的綠化屋頂
function roofPavilion(L, [x, y, z], w, d, h = 0.085) {
  const P = placed(L, [x, y, z])
  P.fine(box(w, h, d), 'curtainDeep', [0, h / 2, 0])
  for (const [rot, len, off] of [[0, w, d / 2], [Math.PI, w, d / 2], [HALF, d, w / 2], [-HALF, d, w / 2]]) {
    const F = placed(P, [Math.sin(rot) * off, 0, Math.cos(rot) * off], rot)
    F.fine(box(len - 0.01, h - 0.02, 0.006), 'suiteLit', [0, h / 2, 0.001])
    const count = Math.max(2, Math.round(len / 0.05))
    for (let i = 0; i <= count; i += 1) F.fine(box(0.004, h, 0.01), 'bronzeDeep', [-len / 2 + (len / count) * i, h / 2, 0.002])
  }
  P.fine(box(w + 0.07, 0.014, d + 0.07), 'limestone', [0, h + 0.006, 0])
  P.fine(rbox(w + 0.04, 0.012, d + 0.04, 0.004), 'moss', [0, h + 0.016, 0])
  const [nx, nz] = [Math.round(w / 0.035), Math.round(d / 0.035)]
  for (let i = 0; i <= nx; i += 1) for (let k = 0; k <= nz; k += 1) P.fine(ball(0.011, 5, 4), (i + k) % 3 ? 'sage' : 'moss', [-w / 2 + (w / nx) * i, h + 0.021, -d / 2 + (d / nz) * k], [0, i + k, 0], [1.2, 0.6, 1.2])
}

// 接駁巴士：圓角車身、整排車窗
const shuttle = tagged('vehicle', function shuttle(L, [x, z], angle, y, w = 0.27) {
  const V = placed(L, [x, y, z], angle)
  V.fine(rbox(w, 0.078, 0.092, 0.014), 'pearl', [0, 0.056, 0])
  V.fine(rbox(w - 0.02, 0.034, 0.0945, 0.006), 'autoGlass', [-0.002, 0.069, 0])
  V.fine(box(0.004, 0.044, 0.078), 'autoGlass', [w / 2, 0.064, 0])
  V.fine(box(w * 0.5, 0.008, 0.05), 'rockLight', [-0.01, 0.098, 0])
  for (const s of [-1, 1]) {
    for (let i = 1; i < 5; i += 1) V.fine(box(0.004, 0.034, 0.002), 'pearl', [-w / 2 + (w / 5) * i, 0.069, s * 0.0475])
    V.fine(box(w - 0.04, 0.005, 0.002), 'dusty', [0, 0.037, s * 0.0465])
    for (const k of [-0.32, 0.32]) {
      V.fine(cyl(0.0185, 0.0185, 0.012, 14).rotateX(HALF), 'bronzeDeep', [w * k, 0.0185, s * 0.043])
      V.fine(cyl(0.01, 0.01, 0.014, 10).rotateX(HALF), 'rockLight', [w * k, 0.0185, s * 0.0435])
    }
    V.fine(box(0.005, 0.009, 0.016), 'lamp', [w / 2, 0.034, s * 0.03])
    V.fine(box(0.005, 0.009, 0.014), 'lanternRed', [-w / 2, 0.034, s * 0.032])
  }
})

// 街角花圃：石砌圍邊、灌木與花叢，中間一棵行道樹
const plazaBed = tagged('prop', function plazaBed(L, [x, z], angle, w, d, tree = 0.9) {
  const B = placed(L, [x, 0, z], angle)
  B.fine(rbox(w, 0.026, d, 0.01), 'limestone', [0, 0.013, 0])
  B.fine(rbox(w - 0.024, 0.026, d - 0.024, 0.01), 'moss', [0, 0.02, 0])
  const [nx, nz] = [Math.round(w / 0.036), Math.max(1, Math.round(d / 0.036))]
  for (let i = 0; i < nx; i += 1) for (let k = 0; k < nz; k += 1) {
    const [px, pz] = [-w / 2 + (w / nx) * (i + 0.5), -d / 2 + (d / nz) * (k + 0.5)]
    const n = (i * 7 + k * 5) % 9
    B.fine(ball(0.013 + (n % 3) * 0.003, 6, 4), ['moss', 'blossom', 'sage', 'moss', 'petal', 'sage', 'moss', 'ginkgo', 'sage'][n], [px * 0.9, 0.036, pz * 0.86], [0, n, 0], [1.1, 0.85, 1.1])
  }
  if (tree) drawCityTree(placed(B, [0, 0.022, 0]), tree)
})
// 花圃裡的樹（不另外標記，算花圃的一部分）
function drawCityTree(T, s) {
  T.fine(taperTube(smoothLine([[0, 0, 0], [0.006 * s, 0.08 * s, 0], [0, 0.17 * s, 0]], 5), (t) => (0.011 - 0.004 * t) * s, { sides: 6 }), 'bark')
  for (const [dx, dy, dz, r, count] of [[0.035, 0.18, 0.02, 0.055, 13], [-0.035, 0.19, 0.022, 0.052, 13], [0, 0.185, -0.04, 0.052, 13], [0, 0.25, 0, 0.05, 15]]) foliage(T, [dx * s, dy * s, dz * s], [r * s, 0.034 * s, r * s], count, 0.022 * s, ['moss', 'sage', 'willowLeaf', 'moss'], count + dx * 40)
}

// 廣場雕塑：兩道交纏的銀色圓環
const plazaSculpture = tagged('prop', function plazaSculpture(L, [x, z]) {
  L.fine(cyl(0.05, 0.056, 0.024, 20), 'limestone', [x, 0.012, z])
  const knot = Array.from({ length: 61 }, (_, i) => {
    const t = (i / 60) * Math.PI * 2
    return v3(Math.sin(t) * 0.028 + Math.sin(2 * t) * 0.02, 0.1 + Math.cos(t) * 0.055 - Math.cos(2 * t) * 0.02, Math.sin(3 * t) * 0.018)
  })
  L.fine(taperTube(knot, () => 0.0105, { sides: 8 }), 'steel', [x, 0, z], [0, 0.7, 0])
})

// 航空警示燈
const beacon = (L, [x, y, z], r = 0.007) => {
  L.fine(cyl(0.002, 0.002, 0.016, 5), 'steel', [x, y + 0.008, z])
  L.fine(ball(r, 8, 6), 'lanternRed', [x, y + 0.02, z])
}

function americanCityHotel(b) {
  const ground = plinth(b, '美式都市酒店', 3.6, 1.25, { ornate: 0 })
  b.outline = 'soft'
  const L = { ...ground, add: ground.fine, strut: (from, to, radius, token, _outline, segments) => ground.strut(from, to, radius, token, false, segments) }
  // 四邊都是馬路，中間一整塊街區；街角廣場在右前方（+x+z），大門斜向面對廣場，主樓的另一個內角朝左後方（−x−z）
  const [E, C, S] = [1.755, 1.37, 0.034] // 路面外緣、路緣、人行道高度
  const ROAD = (E + C) / 2
  const arc = (cx, cz, r, from, to, n = 8) => Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n
    return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]
  })
  L.fine(roundedSlab(E * 2, 0.3, 0.012), 'asphalt')
  // 落客車道：從馬路彎進街區再彎回馬路（半個超橢圓），中間留一塊綠島；along 沿路緣、deep 往街區裡
  const bend = (half, deep, n = 20) => Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI
    return [-half * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.62, deep * Math.sin(a) ** 0.62]
  })
  // 車道口與綠島尖角修圓：out 為 1 往外張開（街區），為 -1 往內收（綠島）
  const soften = (points, out) => {
    const end = points[points.length - 1][0]
    return [[-end - out * 0.05, 0], [-end - out * 0.018, 0.008], ...points.slice(1, -1).map(([a, d]) => [a, Math.max(d, 0.03)]), [end + out * 0.018, 0.008], [end + out * 0.05, 0]]
  }
  const [EAST, NORTH] = [{ at: -0.46, half: 0.58, deep: 0.5 }, { at: -0.2, half: 0.54, deep: 0.38 }]
  const LANE = 0.185
  const R0 = 0.24
  const block = [
    ...arc(-C + R0, -C + R0, R0, Math.PI, Math.PI * 1.5),
    ...soften(bend(NORTH.half, NORTH.deep), 1).map(([a, d]) => [NORTH.at + a, -C + d]),
    ...arc(C - R0, -C + R0, R0, -HALF, 0),
    ...soften(bend(EAST.half, EAST.deep), 1).map(([a, d]) => [C - d, EAST.at + a]),
    ...arc(C - R0, C - R0, R0, 0, HALF),
    ...arc(-C + R0, C - R0, R0, HALF, Math.PI),
  ]
  const isles = [
    soften(bend(EAST.half - LANE - 0.02, EAST.deep - LANE), -1).map(([a, d]) => [C - d, EAST.at + a]),
    soften(bend(NORTH.half - LANE - 0.02, NORTH.deep - LANE), -1).map(([a, d]) => [NORTH.at + a, -C + d]),
  ]
  for (const shape of [block, ...isles]) L.fine(flatSlab(shape, S - 0.003), 'rockLight')
  L.fine(flatSlab(offsetPolygon(block, -0.012), S), 'pavement')
  // 人行道方格石縫（建築底下與落客車道不畫）
  const inBlock = insideOf(offsetPolygon(block, -0.014))
  const GRID = 0.12
  for (const swap of [false, true]) for (let t = -1.32; t < C; t += GRID) {
    let from = null
    for (let u = -C; u <= C + 0.001; u += 0.02) {
      const [x, z] = swap ? [t, u] : [u, t]
      const on = inBlock(x, z) && !(x > -0.96 && x < 0.58 && z > -0.78 && z < 0.58 && x + z < 0.46)
      if (on && from === null) from = u
      if (from !== null && (!on || u + 0.02 > C + 0.001)) {
        const len = u - 0.02 - from
        if (len > 0.03) L.fine(box(swap ? 0.0025 : len, 0.0016, swap ? len : 0.0025), 'joint', swap ? [t, S, from + len / 2] : [from + len / 2, S, t])
        from = null
      }
    }
  }
  // 車道線與街角八道斑馬線
  for (const alongX of [true, false]) for (const side of [-1, 1]) {
    dashes(L, side * ROAD, -0.8, 0.8, alongX)
    for (const t of [-1.03, 1.03]) zebra(L, alongX ? [t, side * ROAD] : [side * ROAD, t], alongX, E - C, 0.13)
  }

  // ---- 裙樓：兩層商場，右前方斜切成大門廳 ----
  const T = placed(L, [0, S, 0])
  const PH = 0.3
  const [X0, X1, Z0, Z1, K] = [-0.98, 0.6, -0.8, 0.6, -0.12]
  const PODIUM = [[X0, Z0], [X1, Z0], [X1, K], [K, Z1], [X0, Z1]]
  T.fine(flatSlab(PODIUM, PH), 'limestoneDeep')
  const wall = (i) => wallOf(T, PODIUM, i)
  {
    // 後側（−z）：兩段商場夾著玻璃大廳與後門雨棚
    const [F, w] = wall(0)
    const LW = 0.56
    const side = (w - LW) / 2
    const mid = -0.08 // 後門廳中心（這面牆的座標 x 與場景相反）
    const [left, right] = [w / 2 + mid - LW / 2, w / 2 - mid - LW / 2]
    mallWall(placed(F, [-w / 2 + left / 2, 0, 0]), left, PH, { seed: 1 })
    mallWall(placed(F, [w / 2 - right / 2, 0, 0]), right, PH, { seed: 2 })
    glassLobby(placed(F, [mid, 0, 0]), LW, PH)
    if (side > 0) fanCanopy(placed(F, [mid, 0, 0]), 0.155, 0.5, 0.15)
  }
  mallWall(...((v) => [v[0], v[1], PH, { seed: 3 }])(wall(1)))
  const [D, dw] = wall(2) // 大門面：+z 朝街角廣場
  glassLobby(D, dw, PH + 0.02)
  mallWall(...((v) => [v[0], v[1], PH, { seed: 5 }])(wall(3)))
  mallWall(...((v) => [v[0], v[1], PH, { seed: 7 }])(wall(4)))
  T.fine(flatSlab(offsetPolygon(PODIUM, 0.026), 0.016), 'limestone', [0, PH - 0.004, 0])
  T.fine(flatSlab(offsetPolygon(PODIUM, 0.008), 0.006), 'pavement', [0, PH + 0.01, 0])
  const P = PH + 0.016 // 裙樓屋頂地面
  // 大門廳上方的弧形白色挑簷，與下方的弧形玻璃雨棚
  const crown = Array.from({ length: 25 }, (_, i) => {
    const t = (i / 24) * 2 - 1
    return [t * dw * 0.5, 0.1 * Math.sqrt(Math.max(0, 1 - t * t))]
  })
  D.fine(flatSlab([[-dw / 2, -0.16], ...crown, [dw / 2, -0.16]].reverse(), 0.03), 'limestone', [0, PH + 0.012, 0])
  D.fine(flatSlab([[-dw * 0.47, -0.14], ...crown.map(([x, z]) => [x * 0.94, z * 0.86]), [dw * 0.47, -0.14]].reverse(), 0.012), 'limestoneDeep', [0, PH + 0.036, 0])
  fanCanopy(D, 0.185, 0.86, 0.26)
  // 旋轉門（慢慢轉動）與兩側門扇
  D.fine(cyl(0.062, 0.062, 0.012, 24), 'steel', [0, 0.13, 0.03])
  for (const a of [-1.15, -0.75, 0.75, 1.15]) D.fine(box(0.028, 0.124, 0.005), 'bronzeDeep', [Math.sin(a) * 0.06, 0.063, 0.03 + Math.cos(a) * 0.06], [0, a, 0])
  const door = D.rig([0, 0.063, 0.03], { type: 'spin', axis: 'y', turns: 1 })
  for (let i = 0; i < 3; i += 1) door.fine(box(0.106, 0.118, 0.004), 'suiteLit', [0, 0, 0], [0, (i * Math.PI) / 3, 0])
  for (const x of [-0.22, 0.22]) pottedPlant(D, [x, 0.06], 1.3, null, 'bronzeDeep')

  // ---- 主樓：兩座側樓（左前、右後）夾著中間最高的主塔 ----
  const FH = 0.06
  const tower = ([x0, x1, z0, z1], y, floors, seed, faces, options) => {
    const h = floors * FH
    const [cx, cz, w, d] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0]
    T.fine(box(w, h, d), 'curtainDeep', [cx, y + h / 2, cz])
    for (const face of faces) {
      const [rot, len, px, pz] = { front: [0, w, cx, z1], back: [Math.PI, w, cx, z0], right: [HALF, d, x1, cz], left: [-HALF, d, x0, cz] }[face]
      curtainWall(placed(T, [px, y, pz], rot), len, floors, FH, seed + rot * 3, options)
    }
    for (const [px, pz] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) T.fine(box(0.014, h, 0.014), 'steel', [px, y + h / 2, pz])
    T.fine(box(w + 0.022, 0.014, d + 0.022), 'steel', [cx, y + h + 0.005, cz])
    T.fine(box(w - 0.004, 0.006, d - 0.004), 'pavement', [cx, y + h + 0.012, cz])
    return y + h + 0.015
  }
  const ALL = ['front', 'back', 'right', 'left']
  const [W1, W2, M] = [[-0.76, -0.27, -0.16, 0.36], [-0.05, 0.4, -0.6, -0.14], [-0.5, 0.17, -0.42, 0.18]]
  const Y1 = tower(W1, P, 13, 3, ALL)
  const Y2 = tower(W2, P, 11, 11, ALL)
  const Y3 = tower(M, P, 17, 19, ALL, { dark: 2, lit: 0.62 })
  // 主塔轉角的弧形光帶：從大門廳往上，到頂端彎向後側
  const [mx, mz] = [M[1] + 0.012, M[3] + 0.01]
  const top = Y3 - 0.1
  const strip = [[mx, P + 0.05, mz], [mx, P + 0.3, mz], [mx, top - 0.17, mz], ...Array.from({ length: 9 }, (_, i) => {
    const a = ((i + 1) / 10) * HALF
    return [mx, top - 0.17 + Math.sin(a) * 0.17, mz - (1 - Math.cos(a)) * 0.2]
  }), [mx, top, mz - 0.24], [mx, top + 0.004, M[2] + 0.02]].map((p) => v3(...p))
  T.fine(taperTube(strip, () => 0.0105, { sides: 6 }), 'steel')
  T.fine(taperTube(strip.map((p) => p.clone().add(v3(0.007, 0, 0.005))), () => 0.0075, { sides: 6 }), 'lamp')
  // 光帶兩側的整片玻璃轉角
  T.fine(box(0.012, Y3 - P - 0.02, 0.03), 'curtainSky', [M[1] + 0.004, (Y3 + P) / 2, M[3] - 0.014])
  T.fine(box(0.03, Y3 - P - 0.02, 0.012), 'curtainSky', [M[1] - 0.014, (Y3 + P) / 2, M[3] + 0.004])

  // ---- 側樓屋頂露台：玻璃欄杆、屋頂酒吧、沙發與盆樹 ----
  const rail = ([x0, x1, z0, z1], y, points) => glassRail(T, points.map(([a, c]) => [a ? x1 : x0, c ? z1 : z0]), y, 0.04)
  rail(W1, Y1, [[0, 0], [0, 1], [1, 1], [1, 0.9]])
  rail(W2, Y2, [[0, 0], [1, 0], [1, 1], [0.9, 1]])
  roofPavilion(T, [-0.61, Y1, -0.02], 0.13, 0.2)
  roofPavilion(T, [0.27, Y2, -0.35], 0.13, 0.22)
  for (const [x, z, a] of [[-0.67, 0.23, 0], [-0.53, 0.26, 0], [-0.39, 0.25, Math.PI]]) loungeSet(T, [x, z], a, Y1)
  for (const [x, z, s] of [[-0.715, 0.315, 0.55], [-0.315, 0.315, 0.48], [-0.72, -0.125, 0.42]]) cityTree(T, [x, z], s, Y1, true)
  hedgeRow(T, [-0.63, 0.328], [-0.4, 0.328], Y1, 0.02, 0.026)
  for (const [x, z, a] of [[0.07, -0.51, 0], [0.23, -0.535, 0], [0.26, -0.18, 0]]) loungeSet(T, [x, z], a, Y2)
  for (const [x, z, s] of [[0.355, -0.555, 0.55], [0.36, -0.185, 0.45], [-0.01, -0.56, 0.42]]) cityTree(T, [x, z], s, Y2, true)

  // ---- 主塔屋頂：機房、空調、女兒牆、尖塔與航空警示燈 ----
  const [cx, cz] = [(M[0] + M[1]) / 2, (M[2] + M[3]) / 2]
  for (const [x, z, w, d] of [[cx, M[2] + 0.006, 0.67, 0.012], [cx, M[3] - 0.006, 0.67, 0.012], [M[0] + 0.006, cz, 0.012, 0.6], [M[1] - 0.006, cz, 0.012, 0.6]]) T.fine(box(w, 0.034, d), 'steel', [x, Y3 + 0.015, z])
  T.fine(box(0.4, 0.09, 0.3), 'mech', [cx + 0.03, Y3 + 0.045, cz])
  for (const s of [-1, 1]) for (let i = 0; i < 6; i += 1) T.fine(box(0.39, 0.005, 0.006), 'steel', [cx + 0.03, Y3 + 0.018 + i * 0.012, cz + s * 0.151])
  T.fine(box(0.42, 0.008, 0.32), 'steel', [cx + 0.03, Y3 + 0.092, cz])
  for (const [dx, dz] of [[-0.1, -0.08], [0.02, -0.08], [0.14, -0.08]]) {
    T.fine(box(0.09, 0.024, 0.09), 'steel', [cx + 0.03 + dx, Y3 + 0.106, cz + dz])
    T.fine(cyl(0.034, 0.034, 0.004, 16), 'bronzeDeep', [cx + 0.03 + dx, Y3 + 0.12, cz + dz])
    for (const a of [0, 1.05, 2.1]) T.fine(box(0.06, 0.003, 0.007), 'steel', [cx + 0.03 + dx, Y3 + 0.123, cz + dz], [0, a, 0])
  }
  T.fine(box(0.14, 0.018, 0.08), 'steel', [cx + 0.09, Y3 + 0.104, cz + 0.09])
  for (const [x, z, h] of [[cx + 0.2, cz + 0.12, 0.09], [cx + 0.16, cz + 0.13, 0.065]]) T.fine(cyl(0.0016, 0.0024, h, 5), 'steel', [x, Y3 + 0.096 + h / 2, z])
  for (let i = 0; i < 4; i += 1) T.fine(box(0.05, 0.026, 0.034), 'mech', [M[1] - 0.045, Y3 + 0.013, M[2] + 0.12 + i * 0.05])
  // 尖塔：玻璃塔座、桁架桅杆與兩道光帶
  const spire = placed(T, [M[0] + 0.06, Y3, M[2] + 0.17])
  spire.fine(box(0.085, 0.15, 0.13), 'curtainDeep', [0, 0.075, 0])
  for (const [rot, len, off] of [[0, 0.085, 0.065], [Math.PI, 0.085, 0.065], [HALF, 0.13, 0.0425], [-HALF, 0.13, 0.0425]]) curtainWall(placed(spire, [Math.sin(rot) * off, 0, Math.cos(rot) * off], rot), len, 2, 0.075, 40, { lit: 0 })
  spire.fine(box(0.095, 0.008, 0.14), 'steel', [0, 0.153, 0])
  for (const s of [-1, 1]) spire.fine(box(0.006, 0.13, 0.006), 'lamp', [0.049, 0.075, s * 0.03])
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) spire.strut([sx * 0.015, 0.155, sz * 0.015], [sx * 0.007, 0.25, sz * 0.007], 0.0026, 'steel', false, 5)
  for (let i = 0; i < 4; i += 1) for (const s of [-1, 1]) {
    const [y, r] = [0.16 + i * 0.022, 0.014 - i * 0.0018]
    spire.strut([-r, y, s * r], [r, y + 0.022, s * r], 0.0016, 'steel', false, 4)
    spire.strut([s * r, y, -r], [s * r, y + 0.022, r], 0.0016, 'steel', false, 4)
  }
  spire.fine(cyl(0.0014, 0.0052, 0.12, 7), 'steel', [0, 0.31, 0])
  spire.fine(ball(0.0075, 8, 6), 'lanternRed', [0, 0.373, 0])
  for (const [x, z] of [[M[1] - 0.01, M[3] - 0.01], [M[1] - 0.01, M[2] + 0.01], [M[0] + 0.01, M[3] - 0.01]]) beacon(T, [x, Y3 + 0.03, z])
  beacon(spire, [0.036, 0.155, 0.058], 0.006)

  // ---- 裙樓屋頂花園：綠籬圍邊、櫻花、圓形噴水池（左後角）與散步的人 ----
  const edge = 0.045
  for (const [a, c, f] of [[[X0 + edge, Z0 + 0.1], [X0 + edge, -0.3], 'blossom'], [[X0 + edge, -0.24], [X0 + edge, 0.5]], [[X0 + 0.1, Z0 + edge], [-0.36, Z0 + edge]], [[0.12, Z0 + edge], [0.36, Z0 + edge], 'blossom'], [[X1 - edge, -0.4], [X1 - edge, -0.18]], [[X0 + 0.1, Z1 - edge], [-0.22, Z1 - edge], 'blossom']]) hedgeRow(T, a, c, P, 0.032, 0.046, f)
  for (const [x, z, s] of [[-0.88, -0.71, 0.5], [-0.44, -0.72, 0.42], [-0.9, 0.52, 0.45]]) blossomTree(T, [x, z], s, undefined, P)
  for (const [x, z, s] of [[-0.62, -0.68, 0.6], [-0.89, -0.32, 0.55]]) cityTree(T, [x, z], s, P, true)
  {
    const F = placed(T, [-0.7, P, -0.44])
    F.fine(cyl(0.088, 0.094, 0.024, 28), 'limestone', [0, 0.012, 0])
    F.fine(cyl(0.076, 0.076, 0.004, 28), 'lagoon', [0, 0.0245, 0])
    for (const [x, z, h] of [[0, 0, 0.07], ...arc(0, 0, 0.04, 0, Math.PI * 2 * (5 / 6), 5).map((p) => [...p, 0.036])]) {
      F.fine(cyl(0.002, 0.0045, h, 6), 'steam', [x, 0.025 + h / 2, z])
      F.rig([x, 0.025 + h, z], { type: 'bob', times: x || z ? 9 : 7, height: h * 0.25 }).fine(ball(x || z ? 0.005 : 0.009, 7, 5), 'white', [0, 0, 0], [0, 0, 0], [1, 1.3, 1])
    }
  }

  // ---- 街角廣場：噴水池、花圃、長椅與雕塑，都對著大門中線 ----
  const plaza = placed(T, [0.78, 0, 0.78], Math.PI / 4)
  plaza.fine(rbox(0.42, 0.03, 0.26, 0.012), 'limestone', [0, 0.013, 0])
  plaza.fine(rbox(0.385, 0.006, 0.225, 0.003), 'lagoon', [0, 0.0275, 0])
  for (const [x, z, h] of [[0, 0, 0.15], [0.05, 0, 0.1], [-0.05, 0, 0.1], [0.11, 0.05, 0.055], [-0.11, 0.05, 0.055], [0.11, -0.05, 0.055], [-0.11, -0.05, 0.055], [0, 0.06, 0.055], [0, -0.06, 0.055]]) {
    plaza.fine(cyl(0.0025, 0.0062, h, 7), 'steam', [x, 0.03 + h / 2, z])
    plaza.rig([x, 0.03 + h, z], { type: 'bob', times: h > 0.06 ? 7 : 9, height: h * 0.25 }).fine(ball(h > 0.12 ? 0.012 : 0.007, 8, 6), 'white', [0, 0, 0], [0, 0, 0], [1, 1.3, 1])
  }
  for (const s of [-1, 1]) {
    parkBench(plaza, [s * 0.28, -0.03], -s * HALF)
    parkBench(plaza, [s * 0.1, -0.185], Math.PI)
  }
  plazaBed(T, [0.48, 1.12], 0.2, 0.34, 0.17)
  plazaBed(T, [1.12, 0.48], HALF - 0.2, 0.34, 0.17)
  plazaSculpture(T, [1.05, 1.05])

  // ---- 左前方（+z）人行道：行道樹、花圃與商場前的陽傘座 ----
  for (const x of [-1.05, -0.8, -0.55, -0.3]) cityTree(T, [x, 1.2], 0.92)
  hedgeRow(T, [-0.1, 1.2], [0.14, 1.2], 0, 0.032, 0.06, 'blossom')
  for (const x of [-0.82, -0.6, -0.38]) parasolTable(L, [x, 0.84], x * 3, S)
  // 右側（+x）落客綠島、後側（−z）綠島
  for (const z of [-0.72, -0.48, -0.24]) cityTree(T, [1.24, z], 0.85)
  hedgeRow(T, [1.13, -0.66], [1.13, -0.3], 0, 0.03, 0.05, 'blossom')
  plazaBed(T, [-0.2, -1.27], 0, 0.42, 0.09, 0)
  cityTree(T, [1.1, 0.28], 0.85)
  cityTree(T, [1.18, -1.18], 0.95)
  // 左側（−x）與後側的行道樹、陽傘座
  for (const z of [-1.0, -0.7, -0.4, 0.2, 0.5, 0.8]) cityTree(T, [-1.24, z], 0.92)
  hedgeRow(T, [-1.24, -0.24], [-1.24, 0.04], 0, 0.032, 0.06, 'blossom')
  for (const z of [-0.12, 0.12]) parasolTable(L, [-1.12, z], z * 5, S)
  plazaBed(T, [-1.0, -1.1], 0.6, 0.26, 0.13, 0.8)
  plazaBed(T, [0.7, -1.12], 0, 0.3, 0.15, 0.85)
  for (const [x, z, a] of [[-1.2, 1.31, -HALF], [-0.42, 1.31, -HALF], [0.3, 1.31, -HALF], [1.31, 0.72, 0], [1.31, 0.2, 0], [1.31, -1.1, 0], [-1.31, 0.35, Math.PI], [-1.31, -0.55, Math.PI], [0.45, -1.31, HALF], [-0.82, -1.31, HALF]]) streetLight(T, [x, z], a)

  // ---- 車：環繞街區的車流（靠右行駛）、落客車道上的計程車與接駁巴士 ----
  const ring = (offset) => {
    const [e, r] = [ROAD + offset, 0.3 + offset]
    const points = []
    for (const [sx, sz, from] of [[1, 1, HALF], [1, -1, 0], [-1, -1, -HALF], [-1, 1, -Math.PI]]) points.push(...arc(sx * (e - r), sz * (e - r), r, from, from - HALF, 8))
    // 直線段補上中間點，讓曲線貼著車道中線
    const dense = points.flatMap((p, i) => {
      const q = points[(i + 1) % points.length]
      return i % 9 === 8 ? [p, ...Array.from({ length: 9 }, (_, k) => [p[0] + ((q[0] - p[0]) * (k + 1)) / 10, p[1] + ((q[1] - p[1]) * (k + 1)) / 10])] : [p]
    })
    return new CatmullRomCurve3((offset > 0 ? dense : dense.reverse()).map(([x, z]) => v3(x, 0, z)), true, 'centripetal')
  }
  const lane = (E - C) / 4
  for (const [offset, fleet] of [[lane, [[1, -0.7, 'taxi'], [1, 0.05, 'graphite'], [1, 0.72, 'pearl'], [-1, 0.45, 'taxi'], [-1, -0.35, 'slate']]], [-lane, [[1, -0.35, 'pearl'], [1, 0.45, 'carRed'], [-1, -0.7, 'taxi'], [-1, 0.1, 'graphite']]]]) {
    const curve = ring(offset)
    const table = curve.getSpacedPoints(400)
    for (const [side, x, token] of fleet) {
      // 起點放在前後兩條馬路上（車身沿 x），之後沿著整圈車道一直開
      const target = v3(x, 0, side * (ROAD + offset))
      const at = table.reduce((best, p, i) => (p.distanceTo(target) < table[best].distanceTo(target) ? i : best), 0) / 400
      const p = curve.getPointAt(at)
      sedan(L, [p.x, p.z], 0, token, { type: 'track', curve, at, laps: 1, ms: 36000 }, 0.012)
    }
  }
  shuttle(L, [0.965, -0.5], HALF, 0.012)
  sedan(L, [0.985, -0.18], HALF * 0.86, 'taxi', null, 0.012)
  sedan(L, [1.04, -0.84], HALF * 1.32, 'graphite', null, 0.012)
  shuttle(L, [-0.27, -1.085], Math.PI, 0.012)
  sedan(L, [0.05, -1.1], Math.PI * 1.04, 'taxi', null, 0.012)

  // ---- 人：廣場、大門、人行道與屋頂花園 ----
  people(L, [
    [0.36, 0.52, S, 'slate'], [0.56, 0.4, S], [0.44, 0.76, S, 'dusty'], [0.76, 0.46, S, 'graphite'], [0.2, 0.88, S], [0.3, 0.7, S, 'champagne'], [0.8, 1.14, S], [1.16, 0.84, S, 'slate'], [0.9, 0.26, S], [0.7, 0.06, S, 'graphite'],
    [-0.14, 0.86, S, 'jade'], [-0.04, 1.02, S], [-0.98, 1.04, S, 'slate'], [-0.66, 1.03, S], [-1.12, 0.62, S, 'graphite'], [-1.1, 0.36, S],
    [-1.08, -0.5, S, 'slate'], [-1.1, -0.8, S], [-0.72, -0.98, S, 'dusty'], [0.44, -0.96, S], [0.74, -0.9, S, 'graphite'], [0.72, -0.62, S], [1.06, -1.0, S, 'slate'], [-0.52, -0.92, S],
    [-0.68, -0.29, S + P, 'graphite'], [-0.86, -0.58, S + P], [0.1, -0.68, S + P, 'dusty'], [-0.84, 0.2, S + P], [0.49, -0.52, S + P, 'slate'],
  ])
  suitcase(T, [0.73, -0.36], 'dusty', 0)
  suitcase(T, [0.73, -0.28], 'cinnabar', 0)
}

// 玻璃門廳：兩層樓高的落地玻璃、細鋼柱與門扇
function glassLobby(F, w, h) {
  F.fine(box(w, h - 0.02, 0.01), 'bronzeDeep', [0, (h - 0.02) / 2, 0.001])
  const count = Math.max(4, Math.round(w / 0.085))
  const bay = w / count
  for (let i = 0; i < count; i += 1) {
    const x = -w / 2 + bay * (i + 0.5)
    for (const [y, tall] of [[0.008, h * 0.42], [h * 0.47, h * 0.24], [h * 0.73, h * 0.18]]) F.fine(box(bay - 0.009, tall, 0.014), 'suiteLit', [x, y + tall / 2, 0.001])
  }
  for (let i = 0; i <= count; i += 2) F.fine(box(0.012, h, 0.024), 'steel', [Math.min(w / 2 - 0.006, -w / 2 + bay * i), h / 2, 0.004])
}
// ── 美式特色住宿：山林木屋旅館（hotelStyles.js 的 lodge，美洲各國可選）：造型參考使用者提供的前、後兩張等角插畫 ──
// 一面木瓦斜坡：從屋脊（y、z = 0）往 side 方向下降；ridge、eave 為屋脊與屋簷兩端的 x（轉角處一長一短就成了斜脊與天溝）
function shakeSlope(L, y, side, run, drop, ridge, eave, seed = 0) {
  const length = Math.hypot(run, drop)
  const tilt = Math.atan2(drop, run) * side
  const R = { fine: (geometry, token, d, x, lift, extra = 0) => L.fine(geometry, token, [x, y - (d * drop) / length + (lift * run) / length, side * ((d * run) / length + (lift * drop) / length)], [tilt - side * extra, 0, 0]) }
  R.fine(flatSlab([[ridge[0], 0], [ridge[1], 0], [eave[1], side * length], [eave[0], side * length]], 0.012), 'logDeep', 0, 0, -0.012)
  const rows = Math.round(length / 0.036)
  const step = length / rows
  for (let r = 0; r < rows; r += 1) {
    const d = step * (r + 0.5)
    const t = d / length
    const [from, to] = [ridge[0] + (eave[0] - ridge[0]) * t, ridge[1] + (eave[1] - ridge[1]) * t]
    const count = Math.max(1, Math.round((to - from) / 0.044))
    const w = (to - from) / count
    for (let i = 0; i < count + (r % 2); i += 1) {
      // 錯縫：雙數排從半片開始
      const left = Math.max(from, from + w * (i - (r % 2) / 2))
      const right = Math.min(to, from + w * (i + 1 - (r % 2) / 2))
      if (right - left < 0.006) continue
      const n = Math.abs(Math.sin(i * 12.9 + r * 78.2 + seed * 5.3) * 43758.5) % 1
      R.fine(box(right - left - 0.0025, 0.006, step * 1.12), n < 0.45 ? 'shake' : n < 0.78 ? 'shakeLight' : 'shakeDeep', d, (left + right) / 2, 0.005 + n * 0.0015, 0.07)
    }
  }
}
// 兩坡木瓦屋頂：屋脊沿 x；ends 可分別指定正面（+z）與背面坡的屋簷兩端
function shakeGable(L, [x0, x1], y, half, rise, { over = 0.035, eave = 0.045, front = null, back = null, seed = 0 } = {}) {
  const run = half + eave
  const drop = (rise * run) / half
  const ends = [x0 - over, x1 + over]
  shakeSlope(L, y + rise, 1, run, drop, front?.ridge ?? ends, front?.eave ?? ends, seed)
  shakeSlope(L, y + rise, -1, run, drop, back?.ridge ?? ends, back?.eave ?? ends, seed + 3)
  const [r0, r1] = front?.ridge ?? ends
  L.fine(box(r1 - r0, 0.01, 0.026), 'shakeDeep', [(r0 + r1) / 2, y + rise + 0.008, 0])
}
// 圓木牆：一根根橫放的原木，轉角露出木頭斷面；F 的 z = 0 為外側牆面
function logWall(F, w, h, { ends = true } = {}) {
  const rows = Math.max(1, Math.round(h / 0.026))
  const step = h / rows
  F.fine(box(w, h, 0.012), 'logDeep', [0, h / 2, -0.012])
  for (let i = 0; i < rows; i += 1) {
    const y = step * (i + 0.5)
    F.fine(cyl(step * 0.52, step * 0.52, w + (ends && i % 2 ? 0.036 : 0.004), 7).rotateZ(HALF), i % 3 === 1 ? 'logLight' : 'logWood', [0, y, -0.004])
  }
}
// 卵石牆：大小不一的圓石排滿牆面
function cobbleWall(F, w, h, seed = 0) {
  F.fine(box(w, h, 0.014), 'castleStoneDeep', [0, h / 2, -0.008])
  const rows = Math.max(1, Math.round(h / 0.034))
  const step = h / rows
  for (let r = 0; r < rows; r += 1) {
    const count = Math.max(1, Math.round(w / 0.046))
    for (let i = 0; i < count; i += 1) {
      const n = Math.abs(Math.sin(i * 17.3 + r * 41.7 + seed * 9.1) * 9973.7) % 1
      const x = -w / 2 + (w / count) * (i + 0.5 + (r % 2 ? 0.22 : -0.22) * (i > 0 && i < count - 1 ? 1 : 0))
      F.fine(ball(0.02, 6, 4), ['castleStone', 'castleStoneLight', 'castleStoneDeep', 'castleStone'][Math.floor(n * 4)], [x, step * (r + 0.5), 0], [n, n * 3, n * 2], [1.2 + n * 0.2, 0.92, 0.5])
    }
  }
}
// 透光的格窗，兩側可加綠色百葉窗扇
function lodgeWindow(F, x, y, w, h, shutters = true) {
  F.fine(box(w + 0.014, h + 0.014, 0.012), 'logDeep', [x, y, 0.008])
  F.fine(box(w, h, 0.014), 'suiteLit', [x, y, 0.009])
  F.fine(box(0.004, h, 0.018), 'logDeep', [x, y, 0.009])
  for (const t of h > 0.09 ? [-0.17, 0.17] : [0]) F.fine(box(w, 0.0035, 0.018), 'logDeep', [x, y + h * t, 0.009])
  if (shutters) for (const s of [-1, 1]) F.fine(box(0.018, h + 0.006, 0.01), 'spruce', [x + s * (w / 2 + 0.018), y, 0.011])
}
function lodgeDoor(F, x, h = 0.13, token = 'cedarDeep') {
  F.fine(box(0.07, h + 0.008, 0.012), 'logDeep', [x, h / 2, 0.008])
  F.fine(box(0.056, h, 0.015), token, [x, h / 2, 0.009])
  F.fine(box(0.034, h * 0.34, 0.017), 'suiteLit', [x, h * 0.7, 0.009])
}
// 山牆：直條木板，前緣露出木桁架
function boardGable(F, half, rise, { truss = true, depth = 0.012 } = {}) {
  const shape = new Shape([new Vector2(-half, 0), new Vector2(half, 0), new Vector2(0, rise)])
  F.fine(new ExtrudeGeometry(shape, { depth, bevelEnabled: false }), 'logWood', [0, 0, -depth])
  const count = Math.floor(half / 0.022)
  for (let i = -count; i <= count; i += 1) {
    const x = i * 0.022
    const h = rise * (1 - Math.abs(x) / half)
    if (h > 0.02) F.fine(box(0.004, h, 0.006), 'logDeep', [x, h / 2, 0.001])
  }
  if (!truss) return
  const z = 0.032
  for (const s of [-1, 1]) {
    F.strut([s * (half + 0.03), -(rise * 0.03) / half - 0.008, z], [0, rise - 0.008, z], 0.0095, 'logLight', false, 7)
    F.strut([0, rise * 0.34, z], [s * half * 0.36, rise * 0.6, z], 0.006, 'logLight', false, 6)
  }
  F.strut([-half * 0.72, rise * 0.24, z], [half * 0.72, rise * 0.24, z], 0.0085, 'logLight', false, 7)
  F.strut([0, rise * 0.2, z], [0, rise - 0.01, z], 0.008, 'logLight', false, 7)
}
// 木欄杆：上下扶手與直條，從 a 到 b
function logRail(L, [x1, z1], [x2, z2], y, h = 0.052) {
  const len = Math.hypot(x2 - x1, z2 - z1)
  for (const t of [0.16, 1]) L.strut([x1, y + h * t, z1], [x2, y + h * t, z2], 0.0048, 'logLight', false, 6)
  const count = Math.max(2, Math.round(len / 0.022))
  for (let i = 0; i <= count; i += 1) L.fine(box(0.0045, h, 0.0045), 'logWood', [x1 + ((x2 - x1) * i) / count, y + h / 2, z1 + ((z2 - z1) * i) / count])
}
// 老虎窗：小山牆與木瓦小屋頂，立在斜坡上（front 為窗面的 z，y 為窗腳高度）
function lodgeDormer(L, x, y, front, depth, side = 1) {
  const D = placed(L, [x, y, front], side > 0 ? 0 : Math.PI)
  D.fine(box(0.11, 0.09, depth), 'logWood', [0, 0.045, -depth / 2])
  lodgeWindow(placed(D, [0, 0, 0]), 0, 0.045, 0.05, 0.056, false)
  boardGable(placed(D, [0, 0.09, 0]), 0.055, 0.05, { truss: false })
  shakeGable(placed(D, [0, 0.09, -depth / 2], -HALF), [-depth / 2, depth / 2], 0, 0.055, 0.05, { over: 0.014, eave: 0.022, seed: x * 9 })
}
// 卵石煙囪：往上略收，頂上石板蓋
function cobbleChimney(L, [x, y, z], w, d, h, top = 0.8) {
  const C = placed(L, [x, y, z])
  C.fine(polyPrism(4, w * 0.47, h, w * 0.47 * top), 'castleStoneDeep', [0, h / 2, 0], [0, 0, 0], [1, 1, d / w])
  const rows = Math.round(h / 0.034)
  for (let r = 0; r < rows; r += 1) {
    const k = 1 - (1 - top) * (r / rows)
    for (const [rot, len, off] of [[0, w, d], [Math.PI, w, d], [HALF, d, w], [-HALF, d, w]]) {
      const F = placed(C, [Math.sin(rot) * (off / 2 - 0.008) * k, 0, Math.cos(rot) * (off / 2 - 0.008) * k], rot)
      const count = Math.max(2, Math.round(len / 0.042))
      for (let i = 0; i < count; i += 1) {
        const n = Math.abs(Math.sin(i * 13.7 + r * 31.1 + rot * 7) * 7919.3) % 1
        F.fine(ball(0.019, 6, 4), ['castleStone', 'castleStoneLight', 'castleStoneDeep', 'castleStoneLight'][Math.floor(n * 4)], [((i + 0.5) / count - 0.5) * len * k * 0.94, (h / rows) * (r + 0.5), 0], [n, n * 3, n], [1.18, 0.95, 0.6])
      }
    }
  }
  C.fine(box(w * top + 0.03, 0.018, d * top + 0.03), 'castleStoneLight', [0, h + 0.006, 0])
  C.fine(box(w * top - 0.012, 0.016, d * top - 0.012), 'graphite', [0, h + 0.012, 0])
}
// 美國國旗：微微起伏的旗面、紅白條紋與藍底星點，兩面都看得到
const usFlag = tagged('prop', function usFlag(L, [x, y, z], h = 0.26, angle = 0) {
  const P = placed(L, [x, y, z], angle)
  const [W, H] = [0.13, 0.078]
  const wave = (px) => Math.sin((px / W) * Math.PI * 2.1) * 0.008 * Math.min(1, (px / W) * 2.4)
  const drape = (geometry, ox) => {
    const p = geometry.attributes.position
    for (let i = 0; i < p.count; i += 1) p.setZ(i, p.getZ(i) + wave(p.getX(i) + ox))
    geometry.computeVertexNormals()
    return geometry
  }
  P.fine(cyl(0.003, 0.0045, h, 7), 'steel', [0, h / 2, 0])
  P.fine(ball(0.007, 8, 6), 'gold', [0, h + 0.004, 0])
  const top = h - 0.006
  for (let i = 0; i < 13; i += 1) P.fine(drape(new BoxGeometry(W, H / 13, 0.003, 16, 1, 1), W / 2), i % 2 ? 'flagWhite' : 'flagRed', [W / 2 + 0.003, top - (H / 13) * (i + 0.5), 0])
  const [cw, ch] = [W * 0.42, (H / 13) * 7]
  P.fine(drape(new BoxGeometry(cw, ch, 0.0046, 8, 1, 1), cw / 2), 'flagBlue', [cw / 2 + 0.003, top - ch / 2, 0])
  for (let r = 0; r < 4; r += 1) for (let i = 0; i < 5; i += 1) {
    const px = ((i + 0.5 + (r % 2 ? 0.2 : -0.2)) / 5) * cw
    P.fine(ball(0.0024, 5, 4), 'flagWhite', [px + 0.003, top - (ch / 4) * (r + 0.5), wave(px)], [0, 0, 0], [1, 1, 1.4])
  }
})
// 霓虹燈字：以燈管筆畫排出英文字
const NEON = {
  L: [[[0, 1], [0, 0], [1, 0]]],
  O: [[[0.2, 0], [0, 0.2], [0, 0.8], [0.2, 1], [0.8, 1], [1, 0.8], [1, 0.2], [0.8, 0], [0.2, 0]]],
  D: [[[0, 0], [0, 1], [0.65, 1], [1, 0.7], [1, 0.3], [0.65, 0], [0, 0]]],
  G: [[[1, 0.8], [0.8, 1], [0.2, 1], [0, 0.8], [0, 0.2], [0.2, 0], [0.8, 0], [1, 0.2], [1, 0.45], [0.55, 0.45]]],
  E: [[[1, 1], [0, 1], [0, 0], [1, 0]], [[0, 0.52], [0.8, 0.52]]],
  I: [[[0.5, 0], [0.5, 1]]],
  N: [[[0, 0], [0, 1], [1, 0], [1, 1]]],
  R: [[[0, 0], [0, 1], [0.75, 1], [1, 0.82], [1, 0.66], [0.75, 0.5], [0, 0.5]], [[0.5, 0.5], [1, 0]]],
}
function neonText(F, text, [cx, cy, z], h, r = h * 0.085, token = 'lamp') {
  const w = h * 0.62
  const gap = h * 0.32
  const total = text.length * w + (text.length - 1) * gap
  ;[...text].forEach((letter, i) => {
    const x0 = cx - total / 2 + i * (w + gap)
    for (const line of NEON[letter]) for (let k = 1; k < line.length; k += 1) {
      const [a, b] = [line[k - 1], line[k]]
      F.strut([x0 + a[0] * w, cy + (a[1] - 0.5) * h, z], [x0 + b[0] * w, cy + (b[1] - 0.5) * h, z], r, token, false, 5)
    }
  })
}

// 山林針葉樹：一層層下垂的枝葉，越往上越小
const firTree = tagged('prop', function firTree(L, [x, z], size = 1) {
  const s = size
  const T = placed(L, [x, 0, z], x * 7 + z * 3)
  T.fine(cyl(0.008 * s, 0.02 * s, 0.3 * s, 7), 'bark', [0, 0.15 * s, 0])
  const tiers = 9
  for (let i = 0; i < tiers; i += 1) {
    const t = i / (tiers - 1)
    const r = (0.14 - 0.118 * t) * s
    const y = (0.12 + 0.47 * t) * s
    T.fine(cone(r * 0.78, 0.1 * s * (1 - t * 0.35), 9), 'firDeep', [0, y + 0.03 * s, 0], [0, i * 0.7, 0])
    const arms = Math.round(11 - t * 5)
    for (let k = 0; k < arms; k += 1) {
      const a = (k / arms) * Math.PI * 2 + i * 0.63
      const len = r * (0.85 + ((k * 5 + i * 3) % 4) * 0.08)
      // 枝條：扁扁的針葉尖錐，由樹幹往外微微下垂
      T.fine(cone(0.022 * s * (1.1 - t * 0.5), len, 4).translate(0, len / 2, 0).rotateZ(-HALF - 0.32), (k + i) % 3 ? 'fir' : 'firLight', [0, y + 0.018 * s, 0], [0, a, 0], [1, 0.62, 1])
    }
  }
  T.fine(cone(0.014 * s, 0.075 * s, 6), 'firLight', [0, 0.655 * s, 0])
})
// 高大的黃松：露出樹幹，樹冠分成幾團
const ponderosa = tagged('prop', function ponderosa(L, [x, z], size = 1) {
  const s = size
  const T = placed(L, [x, 0, z])
  T.fine(taperTube(smoothLine([[0, 0, 0], [0.012 * s, 0.25 * s, 0], [0, 0.6 * s, 0.006 * s]], 8), (t) => (0.022 - 0.014 * t) * s, { sides: 7 }), 'bark')
  for (const [a, y, r, out] of [[0.3, 0.3, 0.07, 0.085], [2.4, 0.36, 0.075, 0.08], [4.3, 0.4, 0.07, 0.08], [1.3, 0.47, 0.065, 0.06], [3.4, 0.51, 0.062, 0.05], [0, 0.6, 0.07, 0]]) {
    const [px, pz] = [Math.cos(a) * out * s, Math.sin(a) * out * s]
    T.strut([0, (y - 0.05) * s, 0], [px, y * s, pz], 0.005 * s, 'bark', false, 5)
    foliage(T, [px, y * s, pz], [r * s, 0.028 * s, r * s], 15, 0.024 * s, ['fir', 'firLight', 'moss', 'fir'], a + 1)
  }
})
// 劈木圍欄：木柱與兩根橫木
const splitRail = tagged('prop', function splitRail(L, points) {
  points.forEach(([x, z], i) => {
    L.fine(cyl(0.0095, 0.011, 0.12, 6), 'logDeep', [x, 0.06, z])
    if (!i) return
    const [px, pz] = points[i - 1]
    for (const y of [0.045, 0.088]) L.strut([px, y + 0.004, pz], [x, y - 0.004, z], 0.0062, 'logLight', false, 5)
  })
})
// 木雕熊：坐著的棕熊
const carvedBear = tagged('prop', function carvedBear(L, [x, z], angle = 0) {
  const B = placed(L, [x, 0, z], angle)
  B.fine(cyl(0.034, 0.038, 0.02, 10), 'castleStone', [0, 0.01, 0])
  B.fine(ball(0.03, 12, 9), 'cedarDeep', [0, 0.05, 0], [0, 0, 0], [1, 1.2, 0.95])
  B.fine(ball(0.021, 12, 9), 'cedarDeep', [0, 0.097, 0.004])
  B.fine(ball(0.01, 8, 6), 'logLight', [0, 0.092, 0.022], [0, 0, 0], [1, 0.8, 1])
  B.fine(ball(0.0035, 6, 4), 'graphite', [0, 0.095, 0.031])
  for (const s of [-1, 1]) {
    B.fine(ball(0.0075, 7, 5), 'cedarDeep', [s * 0.015, 0.115, 0])
    B.fine(ball(0.0026, 5, 4), 'graphite', [s * 0.008, 0.102, 0.023])
    B.fine(ball(0.012, 8, 6), 'cedarDeep', [s * 0.02, 0.028, 0.024], [0, 0, 0], [0.9, 0.8, 1.5])
    B.fine(capsule(0.008, 0.026), 'cedarDeep', [s * 0.027, 0.058, 0.014], [0.6, 0, s * 0.25])
  }
})
// 柴堆
const woodPile = tagged('prop', function woodPile(L, [x, z], angle = 0, y = 0) {
  const W = placed(L, [x, y, z], angle)
  for (let r = 0; r < 3; r += 1) for (let i = 0; i < 5 - r; i += 1) {
    const at = [(i - (4 - r) / 2) * 0.023, 0.0115 + r * 0.0195, 0]
    W.fine(cyl(0.0112, 0.0112, 0.07, 8).rotateX(HALF), (i + r) % 2 ? 'logWood' : 'cedar', at)
    W.fine(cyl(0.0085, 0.0085, 0.072, 8).rotateX(HALF), 'straw', at)
  }
})
const logBench = tagged('prop', function logBench(L, [x, z], angle = 0, w = 0.11) {
  const B = placed(L, [x, 0, z], angle)
  B.fine(cyl(0.015, 0.015, w, 9).rotateZ(HALF), 'logLight', [0, 0.027, 0], [0, 0, 0], [1, 0.8, 1])
  for (const s of [-1, 1]) B.fine(cyl(0.012, 0.012, 0.018, 7), 'logDeep', [s * w * 0.34, 0.009, 0])
})
// 復古加油機：圓形燈罩、油錶與油槍
const retroPump = tagged('prop', function retroPump(L, [x, z], token, angle = 0) {
  const P = placed(L, [x, 0.012, z], angle)
  P.fine(rbox(0.044, 0.1, 0.034, 0.008), token, [0, 0.05, 0])
  P.fine(box(0.03, 0.026, 0.037), 'pearl', [0, 0.078, 0])
  P.fine(box(0.046, 0.006, 0.036), 'steel', [0, 0.054, 0])
  P.fine(ball(0.017, 12, 9), 'lamp', [0, 0.117, 0], [0, 0, 0], [1, 1, 0.55])
  P.strut([0.024, 0.07, 0], [0.032, 0.024, 0.006], 0.0024, 'graphite', false, 5)
})
// 1950 年代的車：body 依 kind 分為轎車 sedan、皮卡 pickup、木紋旅行車 woody、敞篷車 convertible、露營小巴 van；車頭朝 +x
const fifties = tagged('vehicle', function fifties(L, [x, z], angle, kind, token, y = 0, drive = null) {
  const base = drive ? L.rig([x, y, z], driving(angle, drive)) : placed(L, [x, y, z])
  const V = placed(base, [0, 0, 0], angle)
  const side = (list, w) => {
    const shape = new Shape(new CatmullRomCurve3(list.map(([a, b]) => v3(a, b, 0)), true, 'centripetal').getPoints(34).map((p) => new Vector2(p.x, p.y)))
    return new ExtrudeGeometry(shape, { depth: w - 0.012, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.003, bevelSegments: 2 }).translate(0, 0, -(w - 0.012) / 2)
  }
  const wheels = (at, r = 0.02) => {
    for (const s of [-1, 1]) for (const wx of at) {
      V.fine(cyl(r, r, 0.012, 14).rotateX(HALF), 'graphite', [wx, r, s * 0.042])
      V.fine(cyl(r * 0.72, r * 0.72, 0.0135, 12).rotateX(HALF), 'pearl', [wx, r, s * 0.0425])
      V.fine(cyl(r * 0.4, r * 0.4, 0.015, 10).rotateX(HALF), 'steel', [wx, r, s * 0.0425])
    }
  }
  if (kind === 'van') {
    V.fine(rbox(0.215, 0.044, 0.092, 0.016), token, [0, 0.042, 0])
    V.fine(rbox(0.212, 0.044, 0.09, 0.016), 'pearl', [-0.001, 0.08, 0])
    V.fine(box(0.18, 0.02, 0.0925), 'autoGlass', [-0.004, 0.081, 0])
    V.fine(box(0.006, 0.022, 0.074), 'autoGlass', [0.1045, 0.082, 0])
    for (const s of [-1, 1]) for (const t of [-0.068, -0.022, 0.024, 0.066]) V.fine(box(0.005, 0.022, 0.002), 'pearl', [t, 0.081, s * 0.0468])
    V.fine(box(0.004, 0.022, 0.005), 'pearl', [0.107, 0.082, 0])
    V.fine(rbox(0.13, 0.008, 0.06, 0.003), 'linen', [-0.02, 0.107, 0])
    V.fine(cyl(0.012, 0.012, 0.004, 14).rotateZ(HALF), 'pearl', [0.108, 0.048, 0])
    wheels([-0.066, 0.066], 0.0185)
  } else {
    V.fine(side([[-0.112, 0.018], [-0.118, 0.038], [-0.108, 0.053], [-0.04, 0.055], [0.05, 0.057], [0.1, 0.051], [0.115, 0.036], [0.111, 0.018], [0, 0.014]], kind === 'pickup' ? 0.072 : 0.086), token)
    if (kind === 'pickup') {
      // 凸出的前後葉子板、圓弧車頂的駕駛艙與木板車斗
      for (const s of [-1, 1]) for (const wx of [-0.066, 0.07]) V.fine(new TorusGeometry(0.0235, 0.0075, 6, 12, Math.PI), token, [wx, 0.021, s * 0.041], [0, 0, 0], [1.15, 1, 1.5])
      V.fine(side([[-0.022, 0.05], [-0.018, 0.084], [0.004, 0.095], [0.03, 0.09], [0.046, 0.054]], 0.074), token)
      V.fine(box(0.034, 0.02, 0.0765), 'autoGlass', [0.01, 0.077, 0])
      V.fine(box(0.006, 0.022, 0.056), 'autoGlass', [0.0385, 0.074, 0], [0, 0, 0.38])
      V.fine(box(0.082, 0.006, 0.066), 'cedar', [-0.069, 0.057, 0])
      for (const s of [-1, 1]) V.fine(box(0.088, 0.022, 0.005), token, [-0.069, 0.064, s * 0.036])
      for (const dx of [-0.111, -0.026]) V.fine(box(0.004, 0.022, 0.072), token, [dx, 0.064, 0])
    } else if (kind === 'convertible') {
      V.fine(rbox(0.09, 0.012, 0.07, 0.004), 'carRed', [-0.022, 0.056, 0])
      for (const dx of [-0.006, -0.05]) V.fine(rbox(0.013, 0.02, 0.066, 0.004), 'carRed', [dx - 0.008, 0.066, 0])
      V.fine(box(0.003, 0.024, 0.072), 'railGlass', [0.03, 0.068, 0], [0, 0, 0.4])
      V.fine(rbox(0.022, 0.014, 0.076, 0.005), 'linen', [-0.08, 0.06, 0])
      for (const s of [-1, 1]) V.fine(cone(0.007, 0.03, 4).rotateZ(HALF), token, [-0.1, 0.056, s * 0.037])
    } else {
      const long = kind === 'woody'
      V.fine(side(long ? [[-0.108, 0.05], [-0.106, 0.088], [-0.04, 0.095], [0.02, 0.092], [0.046, 0.054], [-0.03, 0.05]] : [[-0.076, 0.05], [-0.056, 0.084], [-0.02, 0.09], [0.016, 0.086], [0.046, 0.054], [-0.02, 0.05]], 0.074), long ? 'straw' : token)
      V.fine(box(long ? 0.115 : 0.064, 0.018, 0.0765), 'autoGlass', [long ? -0.038 : -0.018, 0.075, 0])
      V.fine(box(0.005, 0.024, 0.06), 'autoGlass', [0.033, 0.072, 0], [0, 0, 0.55])
      V.fine(box(0.005, 0.02, 0.058), 'autoGlass', [long ? -0.109 : -0.066, 0.073, 0], [0, 0, long ? -0.05 : -0.55])
      for (const s of [-1, 1]) for (const t of long ? [-0.092, -0.056, -0.02] : [-0.018]) V.fine(box(0.005, 0.02, 0.0025), long ? 'cedar' : token, [t, 0.075, s * 0.0385])
      if (long) for (const s of [-1, 1]) {
        // 木板車側與車頂行李架
        V.fine(box(0.13, 0.022, 0.003), 'straw', [-0.04, 0.042, s * 0.0435])
        for (const t of [-0.103, -0.061, -0.019, 0.023]) V.fine(box(0.005, 0.024, 0.004), 'cedar', [t, 0.042, s * 0.0438])
        for (const dy of [0.031, 0.053]) V.fine(box(0.13, 0.004, 0.004), 'cedar', [-0.04, dy, s * 0.0438])
        V.fine(box(0.1, 0.003, 0.003), 'steel', [-0.04, 0.1, s * 0.026])
      }
    }
    wheels([-0.066, 0.07])
  }
  const front = kind === 'van' ? 0.109 : 0.113
  for (const e of [-1, 1]) V.fine(rbox(0.009, 0.01, 0.09, 0.004), 'steel', [e * (front + 0.004), 0.023, 0])
  if (kind !== 'van') V.fine(box(0.005, 0.013, 0.046), 'steel', [0.1145, 0.037, 0])
  for (const s of [-1, 1]) {
    V.fine(ball(0.0075, 8, 6), 'lamp', [front - 0.002, 0.045, s * 0.031], [0, 0, 0], [0.7, 1, 1])
    V.fine(ball(0.005, 6, 5), 'lanternRed', [-front, 0.042, s * 0.034])
  }
})

// 客房長屋（在自己的座標：長邊沿 x、中線 z = 0、庭院在 +z）：後半為客房，前半為上下兩層木外廊，一樓有粉白條紋遮陽棚
function lodgeWing(L, [x0, x1], { deck = [x0, x1], outer = [x0, x1], ends = [] } = {}) {
  const [H, back, mid, front] = [0.2, -0.19, 0.06, 0.18]
  const w = x1 - x0
  const cx = (x0 + x1) / 2
  L.fine(box(w - 0.02, H * 2, mid - back - 0.02), 'logDeep', [cx, H, (mid + back) / 2])
  // 背面：石砌牆腳、原木牆與兩排窗
  {
    const [o0, o1] = outer
    const F = placed(L, [(o0 + o1) / 2, 0, back], Math.PI)
    cobbleWall(F, o1 - o0, 0.07, o0 * 3)
    logWall(placed(F, [0, 0.07, 0]), o1 - o0, H * 2 - 0.07)
    const count = Math.round((o1 - o0) / 0.24)
    for (let i = 0; i < count; i += 1) for (const y of [0.13, 0.31]) lodgeWindow(F, ((i + 0.5) / count - 0.5) * (o1 - o0), y, 0.062, 0.075)
  }
  // 庭院面：客房門窗
  const [d0, d1] = deck
  const len = d1 - d0
  const rooms = Math.max(2, Math.round(len / 0.26))
  const bay = len / rooms
  const F = placed(L, [(d0 + d1) / 2, 0, mid])
  cobbleWall(F, len, 0.06, 5)
  logWall(placed(F, [0, 0.06, 0]), len, H * 2 - 0.06, { ends: false })
  for (let i = 0; i < rooms; i += 1) for (const y of [0.012, H + 0.012]) {
    const x = -len / 2 + bay * (i + 0.5)
    lodgeDoor(placed(F, [0, y, 0.006]), x - 0.045, 0.135, i % 2 ? 'spruce' : 'cedarDeep')
    lodgeWindow(placed(F, [0, 0, 0.006]), x + 0.048, y + 0.085, 0.056, 0.066, false)
    F.fine(ball(0.0085, 8, 6), 'lamp', [x, y + 0.13, 0.028])
  }
  // 外廊：樓板、木柱、欄杆與條紋遮陽棚
  const cz = (mid + front) / 2
  L.fine(box(len, 0.012, front - mid), 'castleStoneLight', [(d0 + d1) / 2, 0.006, cz])
  L.fine(box(len, 0.014, front - mid + 0.01), 'logWood', [(d0 + d1) / 2, H, cz])
  L.strut([d0, H * 2 - 0.004, front - 0.012], [d1, H * 2 - 0.004, front - 0.012], 0.009, 'logLight', false, 7)
  for (let i = 0; i <= rooms; i += 1) {
    const x = Math.min(d1 - 0.012, Math.max(d0 + 0.012, d0 + bay * i))
    L.fine(cyl(0.0085, 0.0095, H * 2, 7), 'logLight', [x, H, front - 0.012])
    for (const s of [-1, 1]) if ((s < 0 && i > 0) || (s > 0 && i < rooms)) L.strut([x, H * 2 - 0.05, front - 0.012], [x + s * 0.04, H * 2 - 0.008, front - 0.012], 0.005, 'logLight', false, 5)
  }
  logRail(L, [d0 + 0.012, front - 0.012], [d1 - 0.012, front - 0.012], H + 0.006)
  const stripes = Math.round(len / 0.03)
  for (let i = 0; i < stripes; i += 1) {
    const x = d0 + (len / stripes) * (i + 0.5)
    L.fine(box(len / stripes, 0.005, 0.075), i % 2 ? 'linen' : 'berrySoft', [x, H - 0.026, front + 0.028], [0.5, 0, 0])
    L.fine(box(len / stripes, 0.014, 0.004), i % 2 ? 'linen' : 'berrySoft', [x, H - 0.05, front + 0.061])
  }
  // 端牆：從外廊到背面的山牆
  for (const e of ends) {
    const G = placed(L, [e > 0 ? x1 : x0, 0, (mid + back) / 2], e * HALF)
    cobbleWall(G, mid - back, 0.07, 8)
    logWall(placed(G, [0, 0.07, 0]), mid - back, H * 2 - 0.07)
    lodgeWindow(G, 0, 0.31, 0.07, 0.075)
    lodgeWindow(G, 0, 0.13, 0.07, 0.06)
    boardGable(placed(L, [e > 0 ? x1 : x0, H * 2, 0], e * HALF), 0.19, 0.19)
  }
  return H * 2
}

function lodgeHotel(b) {
  const ground = plinth(b, '美式特色住宿', 3.0, 1.5, { ornate: 0 })
  b.outline = 'soft'
  const L = { ...ground, add: ground.fine, strut: (from, to, radius, token, _outline, segments) => ground.strut(from, to, radius, token, false, segments) }
  // 主樓在左後方（−x−z），L 形客房沿後方（−z）與右側（+x），餐車餐廳在右前方，停車場與入口在左前方（−x+z）
  L.fine(roundedSlab(2.88, 0.3, 0.014), 'parkLawn')
  const T = placed(L, [0, 0.014, 0])
  // 停車場與從左側（−x）進來的車道
  const LOT = [[-1.435, 0.42], [-1.42, 0.4], [-1.1, 0.4], [-0.98, 0.26], [-0.1, 0.26], [0.18, 0.3], [0.3, 0.42], [0.32, 0.9], [0.3, 1.2], [0.2, 1.31], [-0.34, 1.32], [-0.5, 1.2], [-0.62, 1.16], [-0.86, 1.14], [-1.0, 0.98], [-1.1, 0.82], [-1.42, 0.82], [-1.435, 0.8]]
  T.fine(flatSlab(smoothLoop(LOT), 0.006), 'asphalt')
  for (const z of [0.33, 0.55, 0.77, 0.99, 1.21]) T.fine(box(0.27, 0.002, 0.007), 'white', [0.155, 0.007, z])
  for (const x of [-0.8, -0.58, -0.36]) T.fine(box(0.007, 0.002, 0.24), 'white', [x, 0.007, 1.0])
  for (const x of [-0.94, -0.7]) T.fine(box(0.007, 0.002, 0.2), 'white', [x, 0.007, 0.37])
  // 庭院與石板步道
  const inYard = insideOf([[-0.4, -0.76], [0.76, -0.76], [0.76, 0.22], [0.36, 0.28], [0.1, 0.22], [-0.95, 0.22], [-0.98, -0.12], [-0.42, -0.16]])
  T.fine(flatSlab([[-0.4, -0.78], [0.78, -0.78], [0.78, 0.2], [0.42, 0.27], [0.1, 0.24], [-0.94, 0.24], [-0.98, 0.0], [-0.92, -0.14], [-0.4, -0.16]], 0.004), 'pavement')
  const POOL = [[-0.34, -0.02], [-0.27, -0.16], [-0.08, -0.15], [0.08, -0.12], [0.24, -0.16], [0.34, -0.03], [0.28, 0.14], [0.1, 0.17], [-0.06, 0.12], [-0.24, 0.15]]
  const pool = [0.3, -0.4]
  const water = smoothLoop(POOL.map(([x, z]) => [pool[0] + x * 1.12, pool[1] + z * 1.12]))
  const inWater = insideOf(water)
  const FIRE = [-0.3, -0.0]
  flagstones(T, (x, z) => inYard(x, z) && !inWater(x, z) && !(x < -0.42 && z < -0.14), [-0.96, 0.76, -0.75, 0.24], 0.004, 0.07)

  // ===== 主樓：石砌一樓、原木二樓，沿 x 的大屋頂與前後兩面的木桁架山牆 =====
  const M = placed(T, [-0.79, 0, -0.84])
  const [MW, MD, F1, F2, RISE] = [0.74, 0.56, 0.21, 0.42, 0.3]
  M.fine(box(MW - 0.02, F2, MD - 0.02), 'logDeep', [0, F2 / 2, 0])
  const faceOf = (rot, off, along = 0) => placed(M, [Math.sin(rot) * off + Math.cos(rot) * along, 0, Math.cos(rot) * off - Math.sin(rot) * along], rot)
  for (const [rot, w, off] of [[0, MW, MD / 2], [Math.PI, MW, MD / 2], [HALF, MD, MW / 2], [-HALF, MD, MW / 2]]) {
    const F = faceOf(rot, off)
    cobbleWall(F, w, F1, rot + 2)
    logWall(placed(F, [0, F1, 0]), w, F2 - F1)
  }
  shakeGable(M, [-MW / 2, MW / 2], F2, MD / 2, RISE, { over: 0.05, eave: 0.05, seed: 1 })
  // 左側（−x）山牆：高大的卵石煙囪與戶外壁爐
  {
    const G = faceOf(-HALF, MW / 2)
    boardGable(placed(G, [0, F2, 0]), MD / 2, RISE)
    for (const x of [-0.18, 0.2]) {
      lodgeWindow(G, x, 0.315, 0.075, 0.1)
      lodgeWindow(G, x, 0.12, 0.07, 0.085, false)
    }
    lodgeWindow(placed(G, [0, F2, 0]), -0.09, 0.07, 0.05, 0.06, false)
    cobbleChimney(G, [0.02, 0, 0.06], 0.17, 0.14, 0.86, 0.62)
    G.fine(box(0.086, 0.07, 0.05), 'graphite', [0.02, 0.05, 0.112])
    G.fine(box(0.11, 0.016, 0.03), 'castleStoneLight', [0.02, 0.092, 0.138])
    G.fine(box(0.19, 0.012, 0.09), 'castleStoneLight', [0.02, 0.006, 0.17])
    for (const [dx, h] of [[-0.018, 0.034], [0.002, 0.048], [0.02, 0.03]]) G.fine(cone(0.011, h, 6), dx ? 'monk' : 'lamp', [0.02 + dx, 0.018 + h / 2, 0.134])
    logBench(G, [0.15, 0.2], 0.9)
    logBench(G, [-0.13, 0.2], -0.9)
  }
  // 右側（+x）山牆：接客房長屋
  boardGable(placed(faceOf(HALF, MW / 2), [0, F2, 0]), MD / 2, RISE)
  // 前後兩面的凸出山牆
  for (const [rot, x, out] of [[0, 0.06, 0.12], [Math.PI, 0.1, 0.09]]) {
    const G = placed(M, [x, 0, 0], rot)
    const half = 0.2
    const z = MD / 2 + out
    G.fine(box(half * 2 - 0.02, F2, out + 0.02), 'logDeep', [0, F2 / 2, z - out / 2 - 0.01])
    for (const [r, w, px, pz] of [[0, half * 2, 0, z], [HALF, out, half, z - out / 2], [-HALF, out, -half, z - out / 2]]) {
      const F = placed(G, [px, 0, pz], r)
      cobbleWall(F, w, F1, r + 5)
      logWall(placed(F, [0, F1, 0]), w, F2 - F1, { ends: !r })
    }
    const F = placed(G, [0, 0, z])
    for (const s of [-1, 1]) lodgeWindow(F, s * 0.09, 0.32, 0.085, 0.105)
    if (rot) for (const s of [-1, 1]) lodgeWindow(F, s * 0.09, 0.12, 0.08, 0.09, false)
    boardGable(placed(F, [0, F2, 0]), half, 0.24)
    lodgeWindow(placed(F, [0, F2, 0]), 0, 0.04, 0.09, 0.04, false)
    shakeGable(placed(G, [0, 0, z / 2], -HALF), [-z / 2, z / 2], F2, half, 0.24, { over: 0.045, eave: 0.045, seed: 4 + rot })
    if (rot) lodgeWindow(placed(G, [0, 0, MD / 2]), -0.28, 0.32, 0.06, 0.09)
  }
  // 大門門廊：木台、石柱墩、原木柱、小山牆與台階（朝 +z）
  {
    const P = placed(M, [0.1, 0, MD / 2 + 0.12])
    const [w, d] = [0.44, 0.17]
    cobbleWall(placed(P, [0, 0, d]), w, 0.036, 2)
    P.fine(box(w, 0.036, d), 'castleStoneDeep', [0, 0.018, d / 2 - 0.004])
    P.fine(box(w + 0.014, 0.01, d + 0.014), 'logWood', [0, 0.04, d / 2])
    const door = placed(P, [-0.04, 0.045, 0])
    for (const s of [-1, 1]) lodgeDoor(door, s * 0.03, 0.14, 'cedar')
    lodgeWindow(P, 0.12, 0.13, 0.055, 0.08, false)
    for (const s of [-1, 1]) {
      const px = -0.04 + s * 0.11
      P.fine(polyPrism(4, 0.021, 0.07, 0.017), 'castleStone', [px, 0.08, d - 0.018])
      P.fine(cyl(0.0095, 0.011, 0.1, 7), 'logLight', [px, 0.16, d - 0.018])
      P.strut([px, 0.18, d - 0.018], [px - s * 0.045, 0.212, d - 0.018], 0.0055, 'logLight', false, 5)
      P.fine(ball(0.008, 8, 6), 'lamp', [px, 0.17, d + 0.002])
    }
    boardGable(placed(P, [-0.04, 0.215, d - 0.02]), 0.13, 0.09)
    shakeGable(placed(P, [-0.04, 0.215, d / 2 - 0.02], -HALF), [-d / 2, d / 2], 0, 0.13, 0.09, { over: 0.02, eave: 0.028, seed: 7 })
    logRail(P, [0.085, d - 0.01], [w / 2 - 0.006, d - 0.01], 0.045)
    logRail(P, [w / 2 - 0.006, 0.02], [w / 2 - 0.006, d - 0.01], 0.045)
    logRail(P, [-w / 2 + 0.006, 0.02], [-w / 2 + 0.006, d - 0.01], 0.045)
    for (let i = 0; i < 3; i += 1) P.fine(box(0.16, 0.0135 * (3 - i), 0.026), 'castleStoneLight', [-0.04, 0.0068 * (3 - i), d + 0.02 + i * 0.024])
  }

  // ===== L 形客房長屋：後方沿 x、右側沿 z，轉角的屋頂以斜脊與天溝接起來 =====
  const [CZ, CX, HALF_W, EV] = [-0.99, 0.99, 0.19, 0.045]
  const A = placed(T, [0, 0, CZ])
  const roofY = lodgeWing(A, [-0.42, CX + HALF_W], { deck: [-0.42, CX - 0.06], outer: [-0.42, CX + HALF_W] })
  shakeGable(A, [-0.44, CX], roofY, HALF_W, 0.19, {
    eave: EV, seed: 11,
    front: { ridge: [-0.46, CX], eave: [-0.46, CX - HALF_W - EV] },
    back: { ridge: [-0.46, CX], eave: [-0.46, CX + HALF_W + EV] },
  })
  const B = placed(T, [CX, 0, 0], -HALF) // x 沿場景 +z、+z 朝庭院（−x）
  const END = 0.14
  lodgeWing(B, [CZ - HALF_W, END], { deck: [CZ + 0.18, END], outer: [CZ - HALF_W, END], ends: [1] })
  shakeGable(B, [CZ, END], roofY, HALF_W, 0.19, {
    eave: EV, seed: 17,
    front: { ridge: [CZ, END + 0.04], eave: [CZ + HALF_W + EV, END + 0.04] },
    back: { ridge: [CZ, END + 0.04], eave: [CZ - HALF_W - EV, END + 0.04] },
  })
  for (const x of [-0.08, 0.34]) for (const s of [1, -1]) lodgeDormer(A, x, roofY + 0.035, s * 0.165, 0.13, s)
  for (const x of [-0.5, -0.12]) for (const s of [1, -1]) lodgeDormer(B, x, roofY + 0.035, s * 0.165, 0.13, s)
  cobbleChimney(A, [0.66, roofY + 0.1, -0.03], 0.11, 0.1, 0.17, 0.95)
  cobbleChimney(B, [0.05, roofY + 0.1, -0.03], 0.1, 0.1, 0.16, 0.95)
  // 風向雞
  for (const [x, y, z] of [[-1.02, F2 + RISE, -0.84], [0.99, roofY + 0.19, -0.7]]) {
    T.fine(cyl(0.002, 0.003, 0.1, 5), 'graphite', [x, y + 0.05, z])
    T.fine(box(0.05, 0.003, 0.003), 'graphite', [x, y + 0.07, z])
    T.fine(ball(0.009, 7, 5), 'graphite', [x, y + 0.108, z], [0, 0, 0], [1.5, 1, 0.4])
    T.fine(cone(0.008, 0.02, 4), 'graphite', [x - 0.014, y + 0.118, z], [0, 0, 0.6], [1, 1, 0.4])
  }
  usFlag(T, [-0.56, F2 + RISE - 0.01, -0.84], 0.24, 0.3)

  // ===== 餐車餐廳：圓角車廂、帶狀大窗、紅白燈帶與霓虹招牌 =====
  {
    const D = placed(T, [0.82, 0, 0.72])
    const [w, d, h] = [0.76, 0.56, 0.235]
    const pill = (dw, dd, r, depth) => {
      const [x, z] = [(w + dw) / 2, (d + dd) / 2]
      const s = new Shape().moveTo(-x + r, -z).lineTo(x - r, -z)
      s.absarc(x - r, -z + r, r, -HALF, 0, false).lineTo(x, z - r)
      s.absarc(x - r, z - r, r, 0, HALF, false).lineTo(-x + r, z)
      s.absarc(-x + r, z - r, r, HALF, Math.PI, false).lineTo(-x, -z + r)
      s.absarc(-x + r, -z + r, r, Math.PI, Math.PI * 1.5, false)
      return new ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 14 }).rotateX(-HALF)
    }
    D.fine(pill(0.05, 0.05, 0.1, 0.022), 'castleStoneLight')
    D.fine(pill(0, 0, 0.09, 0.085), 'chrome', [0, 0.02, 0])
    for (const [y, token] of [[0.036, 'berrySoft'], [0.056, 'berrySoft'], [0.092, 'steel']]) D.fine(pill(0.008, 0.008, 0.094, 0.009), token, [0, y, 0])
    D.fine(pill(-0.02, -0.02, 0.08, 0.1), 'suiteLit', [0, 0.1, 0])
    D.fine(pill(0, 0, 0.09, 0.02), 'chrome', [0, 0.192, 0])
    // 窗框直柱（四面，避開圓角）
    for (const s of [-1, 1]) {
      for (let i = 0; i <= 7; i += 1) D.fine(box(0.009, 0.1, 0.012), 'steel', [-w / 2 + 0.09 + ((w - 0.18) / 7) * i, 0.15, s * (d / 2 - 0.006)])
      for (let i = 0; i <= 5; i += 1) D.fine(box(0.012, 0.1, 0.009), 'steel', [s * (w / 2 - 0.006), 0.15, -d / 2 + 0.09 + ((d - 0.18) / 5) * i])
      D.fine(box(w - 0.18, 0.004, 0.011), 'steel', [0, 0.172, s * (d / 2 - 0.006)])
    }
    // 靠窗的紅色卡座
    for (let i = 0; i < 6; i += 1) D.fine(rbox(0.034, 0.03, 0.006, 0.002), 'carRed', [-0.23 + i * 0.092, 0.121, d / 2 - 0.0085])
    // 屋簷：兩道燈帶夾著紅色飾帶，上面退縮的圓角女兒牆
    D.fine(pill(0.1, 0.1, 0.13, 0.034), 'chrome', [0, h - 0.024, 0])
    for (const y of [h - 0.018, h + 0.002]) D.fine(pill(0.107, 0.107, 0.133, 0.006), 'neonRed', [0, y, 0])
    D.fine(pill(0.112, 0.112, 0.135, 0.004), 'lamp', [0, h - 0.007, 0])
    D.fine(pill(0, 0, 0.09, 0.055), 'chrome', [0, h + 0.008, 0])
    for (const y of [h + 0.026, h + 0.044]) D.fine(pill(0.008, 0.008, 0.094, 0.006), 'neonRed', [0, y, 0])
    D.fine(pill(-0.03, -0.03, 0.075, 0.003), 'mech', [0, h + 0.063, 0])
    const top = h + 0.066
    D.fine(rbox(0.12, 0.05, 0.1, 0.006), 'steel', [0.16, top + 0.025, -0.08])
    D.fine(cyl(0.03, 0.03, 0.004, 14), 'graphite', [0.16, top + 0.052, -0.08])
    D.fine(cyl(0.012, 0.012, 0.05, 10), 'steel', [0.29, top + 0.025, -0.16])
    usFlag(D, [-0.17, top, 0.02], 0.25, 0.2)
    // 招牌：左側（−x）LODGE、正面（+z）DINER
    for (const [rot, off, at, text] of [[0, d / 2 + 0.035, 0.08, 'DINER'], [-HALF, w / 2 + 0.035, 0, 'LODGE']]) {
      const S = placed(D, rot ? [-off, h + 0.062, at] : [at, h + 0.062, off], rot)
      S.fine(rbox(0.33, 0.092, 0.024, 0.008), 'steel', [0, 0, 0])
      S.fine(rbox(0.312, 0.076, 0.028, 0.006), 'neonRed', [0, 0, 0])
      neonText(S, text, [0, 0, 0.018], 0.046)
    }
    // 入口（朝停車場 −x）：雙開門、三階台階與扶手
    const N = placed(D, [-w / 2, 0, 0], -HALF)
    N.fine(box(0.15, 0.17, 0.014), 'steel', [0, 0.106, 0.002])
    for (const s of [-1, 1]) {
      N.fine(box(0.056, 0.13, 0.018), 'suiteLit', [s * 0.034, 0.1, 0.002])
      N.fine(box(0.004, 0.05, 0.026), 'gold', [s * 0.01, 0.095, 0.004])
      N.strut([s * 0.095, 0.075, 0.02], [s * 0.095, 0.052, 0.1], 0.003, 'steel', false, 5)
      for (const [y, z] of [[0.045, 0.025], [0.03, 0.095]]) N.fine(cyl(0.003, 0.003, 0.06, 5), 'steel', [s * 0.095, y, z])
    }
    for (let i = 0; i < 3; i += 1) N.fine(box(0.18, 0.012 * (3 - i), 0.032), 'castleStoneLight', [0, 0.006 * (3 - i), 0.026 + i * 0.03])
    // 右側（+x）的圓窗與後門
    const R = placed(D, [w / 2, 0, 0], HALF)
    R.fine(box(0.07, 0.15, 0.014), 'steel', [0.1, 0.095, 0.002])
    R.fine(cyl(0.02, 0.02, 0.02, 16).rotateX(HALF), 'suiteLit', [0.1, 0.12, 0.002])
  }

  // ===== 庭院：腰果形泳池、躺椅、陽傘與圍欄 =====
  const rim = blobShape(pool, POOL, 1.1)
  rim.holes.push(blobShape(pool, POOL))
  T.fine(slabOf(rim, 0.022), 'castleStoneLight')
  T.fine(slabOf(blobShape(pool, POOL), 0.015), 'lagoon')
  for (let i = 0; i < 3; i += 1) T.fine(slabOf(blobShape([pool[0] + 0.25, pool[1] - 0.0], [[-0.05, -0.05], [0.03, -0.06], [0.05, 0.03], [-0.04, 0.05]], 1.1 - i * 0.3), 0.0155 + i * 0.0006), 'poolStep')
  for (const s of [-1, 1]) T.fine(ring(0.017, 0.0026, Math.PI), 'steel', [pool[0] - 0.33, 0.026, pool[1] - 0.03 + s * 0.013])
  for (const x of [0.32, 0.43, 0.54]) lodgeLounger(T, [x, -0.68], -HALF)
  for (const z of [-0.36, -0.24]) lodgeLounger(T, [0.735, z], Math.PI)
  stripedParasol(T, [0.05, -0.66], 'ginkgo', 0.004)
  stripedParasol(T, [0.69, -0.12], 'parkAqua', 0.004)
  // 泳池與停車場之間的黑鐵矮欄
  ironRow(T, [[-0.06, -0.62], [-0.1, -0.4], [-0.08, -0.2], [0.04, -0.11], [0.24, -0.09], [0.42, -0.08], [0.6, -0.0]])

  // 營火圈：石砌火坑、跳動的火焰與四張原木長椅
  const F = placed(T, [FIRE[0], 0.004, FIRE[1]])
  withTag({ kind: 'prop' }, () => {
    for (let i = 0; i < 11; i += 1) {
      const a = (i / 11) * Math.PI * 2
      F.fine(rbox(0.036, 0.034, 0.026, 0.008), i % 2 ? 'castleStone' : 'castleStoneDeep', [Math.cos(a) * 0.058, 0.017, Math.sin(a) * 0.058], [0, -a + HALF, 0])
    }
    F.fine(cyl(0.048, 0.048, 0.012, 16), 'graphite', [0, 0.006, 0])
    for (const a of [0.3, 1.4, 2.5]) F.strut([Math.cos(a) * 0.036, 0.016, Math.sin(a) * 0.036], [-Math.cos(a) * 0.036, 0.034, -Math.sin(a) * 0.036], 0.0065, 'cedarDeep', false, 6)
  })
  for (const [x, z, r, h, token, times] of [[0, 0, 0.02, 0.06, 'monk', 9], [0.012, 0.01, 0.013, 0.044, 'lamp', 13], [-0.014, 0.004, 0.012, 0.038, 'ginkgo', 11]]) F.rig([x, 0.028, z], { type: 'bob', times, height: 0.012 }).fine(cone(r, h, 7), token, [0, h / 2, 0])
  for (const a of [0.2, 1.75, 3.3, 4.85]) logBench(T, [FIRE[0] + Math.cos(a) * 0.145, FIRE[1] + Math.sin(a) * 0.125], -a + HALF)

  // ===== 停車場：入口拱門、加油機、霓虹招牌與老爺車 =====
  fifties(T, [0.15, 0.44], Math.PI, 'pickup', 'truckTeal', 0.006)
  fifties(T, [0.15, 0.66], Math.PI, 'woody', 'champagne', 0.006)
  fifties(T, [0.15, 0.88], Math.PI, 'convertible', 'pearl', 0.006)
  fifties(T, [0.15, 1.1], Math.PI, 'van', 'sageCar', 0.006)
  fifties(T, [-0.69, 1.0], HALF, 'pickup', 'truckBlue', 0.006)
  fifties(T, [-0.47, 1.0], HALF, 'pickup', 'champagne', 0.006)
  fifties(T, [-0.82, 0.37], 0, 'sedan', 'silver', 0.006)
  fifties(T, [-0.9, 0.66], 0, 'sedan', 'rosePale', 0.006, [-0.4, 0.72])
  // 拱門：兩座石墩、粗木柱與微彎的橫木，吊著木牌
  withTag({ kind: 'bridge' }, () => {
    const G = placed(T, [-1.24, 0, 0.61], -HALF)
    for (const s of [-1, 1]) {
      cobbleChimney(G, [s * 0.27, 0, 0], 0.085, 0.085, 0.13, 0.88)
      G.fine(cyl(0.014, 0.017, 0.19, 8), 'logWood', [s * 0.27, 0.23, 0])
      G.strut([s * 0.265, 0.25, 0], [s * 0.18, 0.342, 0], 0.009, 'logLight', false, 6)
    }
    G.fine(taperTube(smoothLine([[-0.35, 0.305, 0], [-0.18, 0.342, 0], [0, 0.356, 0], [0.18, 0.342, 0], [0.35, 0.305, 0]], 16), () => 0.018, { sides: 9 }), 'logWood')
    for (const s of [-1, 1]) G.strut([s * 0.075, 0.34, 0], [s * 0.075, 0.305, 0], 0.002, 'graphite', false, 4)
    G.fine(rbox(0.2, 0.05, 0.014, 0.006), 'cedarDeep', [0, 0.282, 0])
    neonText(G, 'LODGE', [0, 0.282, 0.008], 0.026, 0.0024, 'straw')
    neonText(placed(G, [0, 0, 0], Math.PI), 'LODGE', [0, 0.282, 0.008], 0.026, 0.0024, 'straw')
  })
  T.fine(rbox(0.11, 0.014, 0.27, 0.005), 'castleStoneLight', [-1.0, 0.007, 0.97])
  retroPump(T, [-1.0, 0.89], 'cinnabar', -HALF)
  retroPump(T, [-1.0, 0.97], 'pearl', -HALF)
  retroPump(T, [-1.0, 1.05], 'berrySoft', -HALF)
  // 霓虹招牌：高低兩塊燈箱與箭頭
  lodgeSign(T, [-1.24, 0.1], -0.35)

  // ===== 圍欄、熊、岩石、花叢與針葉林 =====
  splitRail(T, [[-1.34, -0.3], [-1.34, -0.17], [-1.35, -0.04], [-1.35, 0.12], [-1.33, 0.26]])
  splitRail(T, [[-1.3, 0.98], [-1.24, 1.14], [-1.1, 1.26], [-0.93, 1.32], [-0.76, 1.35], [-0.58, 1.36]])
  splitRail(T, [[0.42, 1.33], [0.56, 1.34], [0.7, 1.34], [0.84, 1.33]])
  carvedBear(T, [-1.36, 0.36], -HALF)
  carvedBear(T, [-1.36, 0.9], -HALF)
  for (const [x, z, s] of [[-1.3, -1.02, 0.9], [-1.31, -0.47, 0.92], [-1.05, -1.33, 1.05], [-0.5, -1.33, 0.86], [-0.12, -1.33, 1.1], [0.66, -1.33, 1.16], [1.06, -1.35, 0.9], [1.34, -1.04, 1.1], [1.34, -0.62, 0.92], [1.35, -0.16, 1.12], [1.33, 0.22, 0.8], [1.35, 0.74, 0.62]]) firTree(T, [x, z], s)
  for (const [x, z, s] of [[0.28, -1.33, 1.1], [-0.8, -1.385, 0.72]]) ponderosa(T, [x, z], s)
  for (const [x, z, s, k] of [[-1.24, -0.16, 1.1, 0], [-1.12, -0.38, 0.8, 1], [-1.02, 1.36, 0.6, 1], [-0.44, 1.38, 0.55, 0], [1.3, 1.12, 1.1, 1], [1.16, 1.28, 0.95, 0], [0.98, 1.33, 0.7, 1], [0.32, 1.38, 0.45, 0], [1.33, -0.86, 0.6, 0], [0.5, 0.14, 0.7, 1], [-1.36, 1.1, 0.5, 0], [-1.36, -0.85, 0.6, 1]]) gardenRocks(T, [x, z], s, k + x)
  for (const [x, z, s, f] of [[-1.04, -0.3, 0.6, 'petal'], [-1.12, -0.02, 0.6, null], [-1.12, 0.26, 0.55, 'ginkgo'], [-0.35, -0.2, 0.5, 'petal'], [-1.06, 1.18, 0.55, 'blossom'], [-0.86, 1.26, 0.55, 'ginkgo'], [-0.64, 1.28, 0.5, null], [0.52, 1.24, 0.55, 'blossom'], [0.7, 1.24, 0.5, 'ginkgo'], [0.42, 1.2, 0.45, null], [1.33, 0.4, 0.55, 'petal'], [1.3, 0.94, 0.6, null], [0.26, 0.17, 0.5, 'ginkgo'], [0.66, 0.2, 0.5, 'blossom']]) azalea(T, [x, z], s, f)
  woodPile(T, [1.28, 0.56], HALF)
  woodPile(T, [-1.12, 1.1], 0.8)
  woodPile(T, [-0.96, -0.25], 0)
  // 餐廳外的高腳桌椅
  for (const x of [0.62, 0.78, 0.94]) dinerStool(T, [x, 1.13])
  for (const [x, z] of [[-1.13, -0.16], [0.37, 1.26], [0.14, 0.12], [1.24, 1.0]]) lodgeLantern(T, [x, z])
  for (let i = 0; i < 46; i += 1) {
    const a = i * 2.39996
    const r = 1.12 + ((i * 7) % 5) * 0.055
    const [x, z] = [Math.sign(Math.cos(a)) * Math.min(1.39, Math.abs(Math.cos(a)) * r * 1.35), Math.sign(Math.sin(a)) * Math.min(1.39, Math.abs(Math.sin(a)) * r * 1.35)]
    if (Math.max(Math.abs(x), Math.abs(z)) > 1.24 && Math.abs(x) + Math.abs(z) < 2.55 && !(x < 0 && z > 0.36 && z < 0.86)) tuft(T, [x, z], 0.7, i % 2 ? 'sage' : 'moss')
  }

  // ===== 人：提行李的旅客、營火旁聊天、泳池邊與戲水的人 =====
  const S = 0.018
  people(L, [
    [-0.52, 0.5, S], [-0.44, 0.46, S, 'slate'], [-0.24, 1.12, S, 'indigo'], [-0.5, 0.06, S], [-0.58, 0.16, S, 'dusty'], [0.32, 0.6, S, 'carRed'],
    [0.0, -0.74, S], [0.2, -0.72, S], [-0.22, -0.24, S, 'champagne'], [-0.18, 0.86, S], [1.06, 1.22, S, 'slate'], [-0.78, -0.02, S, 'graphite'],
  ])
  withTag({ kind: 'prop' }, () => {
    for (const [x, z] of [[0.2, -0.42], [0.42, -0.36], [0.1, -0.34]]) {
      T.fine(ball(0.011, 8, 6), 'cream', [x, 0.03, z])
      T.fine(capsule(0.009, 0.006), x > 0.3 ? 'berrySoft' : 'indigo', [x, 0.016, z])
    }
    T.fine(ring(0.02, 0.006), 'blossom', [0.42, 0.018, -0.36], [HALF, 0, 0])
  })
  suitcase(T, [-0.39, 0.47], 'cinnabar', 0.006)
  suitcase(T, [-0.72, 0.14], 'cedar', 0.008)
}

const lodgeLounger = tagged('prop', function lodgeLounger(L, [x, z], angle) {
  const B = placed(L, [x, 0.01, z], angle)
  B.fine(box(0.078, 0.005, 0.036), 'cedar', [0.012, 0.016, 0])
  B.fine(rbox(0.072, 0.008, 0.032, 0.003), 'linen', [0.012, 0.0215, 0])
  B.fine(rbox(0.044, 0.008, 0.032, 0.003), 'linen', [-0.042, 0.034, 0], [0, 0, -0.7])
  for (const dx of [-0.02, 0.042]) for (const s of [-1, 1]) B.fine(box(0.004, 0.016, 0.004), 'cedar', [dx, 0.008, s * 0.015])
})
// 條紋陽傘與圓桌
const stripedParasol = tagged('prop', function stripedParasol(L, [x, z], token, y = 0) {
  drawCafeTable(L, [x, z], 0.4, y)
  L.fine(cyl(0.003, 0.003, 0.16, 6), 'teak', [x, y + 0.08, z])
  for (let i = 0; i < 8; i += 1) L.fine(new CylinderGeometry(0.005, 0.086, 0.036, 3, 1, false, (i / 8) * Math.PI * 2, Math.PI / 4), i % 2 ? 'linen' : token, [x, y + 0.158, z])
  L.fine(ball(0.0055, 6, 4), token, [x, y + 0.18, z])
})
const ironRow = tagged('prop', function ironRow(L, points) {
  points.forEach(([x, z], i) => {
    L.fine(cyl(0.004, 0.004, 0.062, 6), 'euroIron', [x, 0.031, z])
    if (!i) return
    const [px, pz] = points[i - 1]
    for (const y of [0.012, 0.054]) L.strut([px, y, pz], [x, y, z], 0.0024, 'euroIron', false, 4)
    const count = Math.round(Math.hypot(x - px, z - pz) / 0.017)
    for (let k = 1; k < count; k += 1) L.fine(box(0.0026, 0.046, 0.0026), 'euroIron', [px + ((x - px) * k) / count, 0.033, pz + ((z - pz) * k) / count])
  })
})
const lodgeSign = tagged('prop', function lodgeSign(L, [x, z], angle) {
  const S = placed(L, [x, 0, z], angle)
  for (const s of [-1, 1]) S.fine(cyl(0.0065, 0.008, 0.36, 7), 'cedarDeep', [s * 0.055, 0.18, 0])
  S.fine(rbox(0.13, 0.05, 0.014, 0.005), 'linen', [0, 0.14, 0.004])
  for (const y of [0.15, 0.14, 0.13]) S.fine(box(0.1, 0.0035, 0.018), 'slate', [0, y, 0.004])
  S.fine(rbox(0.16, 0.036, 0.024, 0.01), 'neonRed', [0, 0.2, 0])
  neonText(S, 'DINER', [0, 0.2, 0.014], 0.019, 0.0018)
  const board = new Shape([new Vector2(-0.115, 0.005), new Vector2(0.095, -0.03), new Vector2(0.115, 0.055), new Vector2(-0.105, 0.075)])
  S.fine(new ExtrudeGeometry(board, { depth: 0.026, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.004, bevelSegments: 1 }).translate(0, 0, -0.013), 'neonRed', [0, 0.262, 0])
  for (const s of [0, Math.PI]) neonText(placed(S, [0, 0, 0], s), 'LODGE', [0, 0.288, 0.018], 0.036, 0.003)
  const arrow = smoothLine([[-0.08, 0.36, 0], [-0.02, 0.395, 0], [0.05, 0.392, 0], [0.085, 0.36, 0]], 12)
  S.fine(taperTube(arrow, () => 0.0085, { sides: 6 }), 'truckTeal')
  S.fine(cone(0.02, 0.034, 4), 'truckTeal', [0.095, 0.348, 0], [0, 0, Math.PI + 0.6])
  arrow.forEach((p, i) => i % 2 === 0 && S.fine(ball(0.0045, 6, 4), 'lamp', [p.x, p.y, 0.009]))
})
const dinerStool = tagged('prop', function dinerStool(L, [x, z]) {
  L.fine(cyl(0.024, 0.024, 0.005, 14), 'teak', [x, 0.05, z])
  L.fine(cyl(0.003, 0.012, 0.05, 6), 'steel', [x, 0.025, z])
  for (const s of [-1, 1]) {
    L.fine(cyl(0.0125, 0.0125, 0.007, 10), 'carRed', [x + s * 0.043, 0.033, z])
    L.fine(cyl(0.0024, 0.009, 0.03, 6), 'steel', [x + s * 0.043, 0.015, z])
  }
})
const lodgeLantern = tagged('prop', function lodgeLantern(L, [x, z]) {
  L.fine(cyl(0.005, 0.0075, 0.16, 7), 'cedarDeep', [x, 0.08, z])
  L.fine(cyl(0.0125, 0.009, 0.026, 6), 'lamp', [x, 0.173, z])
  L.fine(cone(0.018, 0.014, 6), 'cedarDeep', [x, 0.193, z])
})

// ── 歐式特色住宿：法式城堡飯店（hotelStyles.js 的 chateau，歐洲各國可選）：造型參考使用者提供的等角插畫 ──
const CHATEAU_Q = 0.075 // 基座高度（一樓地面）
const CHATEAU_FLOORS = [0.21, 0.165, 0.155, 0.14]
const CHATEAU_H = CHATEAU_Q + CHATEAU_FLOORS.reduce((sum, h) => sum + h, 0)
// 一面外牆：基座小窗、一樓拱窗、二～四樓落地窗與石縫；balcony 為二樓長陽台
function chateauWall(F, w, bays, { ground = true, balcony = false, seed = 0 } = {}) {
  const bay = w / bays
  for (let k = 1; k < 8; k += 1) F.fine(box(w, 0.0035, 0.003), 'lutetiaDeep', [0, CHATEAU_Q + k * 0.026, 0])
  for (let i = 0; i < bays; i += 1) {
    const x = -w / 2 + bay * (i + 0.5)
    if (ground) {
      F.fine(box(0.042, 0.026, 0.01), 'graphite', [x, 0.036, 0])
      F.fine(box(0.003, 0.026, 0.013), 'lutetiaDeep', [x, 0.036, 0])
      archWindow(F, x, 0.056, 0.145, CHATEAU_Q + 0.022)
    }
    let y = CHATEAU_Q + CHATEAU_FLOORS[0]
    CHATEAU_FLOORS.slice(1).forEach((h, f) => {
      frenchWindow(F, x, y + 0.026, 0.044, h - 0.064, { hood: f === 0 ? (i % 2 ? 'hood' : 'pediment') : f === 1 ? 'hood' : null, lit: (i * 5 + f * 3 + seed) % 7 !== 2 })
      F.fine(box(0.07, 0.007, 0.018), 'lutetiaLight', [x, y + 0.02, 0.004])
      y += h
    })
  }
  if (balcony) {
    ironBalcony(F, 0, CHATEAU_Q + CHATEAU_FLOORS[0] + 0.022, w - 0.07, 0.036)
    for (let i = 0; i <= bays; i += 1) F.fine(box(0.012, 0.026, 0.03), 'lutetiaLight', [(-0.5 + i / bays) * (w - 0.1), CHATEAU_Q + CHATEAU_FLOORS[0] + 0.004, 0.014])
  }
}
// 一樓拱廊：石拱板、廊內透光的門、上方是帶石欄杆的長露台；[x0, x1] 為拱板範圍、out 為挑出深度
function chateauArcade(F, [x0, x1], bays, out = 0.1) {
  const h = CHATEAU_FLOORS[0]
  const w = x1 - x0
  const bay = w / bays
  const front = new Shape([[x0, 0], [x1, 0], [x1, h], [x0, h]].map(([x, y]) => new Vector2(x, y)))
  const r = Math.min(0.043, bay * 0.36)
  for (let i = 0; i < bays; i += 1) {
    const x = x0 + bay * (i + 0.5)
    const hole = new Path()
    hole.moveTo(x - r, 0.012)
    hole.lineTo(x - r, h - 0.032 - r)
    hole.absarc(x, h - 0.032 - r, r, Math.PI, 0, true)
    hole.lineTo(x + r, 0.012)
    hole.closePath()
    front.holes.push(hole)
    F.fine(archPane(r * 1.5, h - 0.05, 0.008), 'suiteLit', [x, CHATEAU_Q + 0.006, 0])
    F.fine(box(0.004, h - 0.05, 0.012), 'cedarDeep', [x, CHATEAU_Q + (h - 0.04) / 2, 0.004])
    F.fine(box(r * 1.5, 0.004, 0.012), 'cedarDeep', [x, CHATEAU_Q + 0.1, 0.004])
    F.fine(box(0.014, 0.02, 0.012), 'lutetiaLight', [x, CHATEAU_Q + h - 0.027, out + 0.002])
    stoneBalusters(F, [x - r, out - 0.01], [x + r, out - 0.01], CHATEAU_Q, 0.036)
  }
  F.fine(new ExtrudeGeometry(front, { depth: 0.022, bevelEnabled: false, curveSegments: 9 }), 'lutetia', [0, CHATEAU_Q, out - 0.022])
  for (let i = 0; i <= bays; i += 1) {
    const x = Math.min(x1 - 0.011, Math.max(x0 + 0.011, x0 + bay * i))
    F.fine(box(0.02, h - 0.02, 0.012), 'lutetiaLight', [x, CHATEAU_Q + h / 2, out + 0.002])
    F.fine(box(0.028, 0.01, 0.018), 'lutetiaLight', [x, CHATEAU_Q + h - 0.062, out + 0.002])
  }
  F.fine(box(w, CHATEAU_Q, out), 'lutetiaDeep', [(x0 + x1) / 2, CHATEAU_Q / 2, out / 2])
  F.fine(box(w + 0.01, 0.014, out + 0.016), 'lutetiaLight', [(x0 + x1) / 2, CHATEAU_Q + h, out / 2 + 0.004])
  const top = CHATEAU_Q + h + 0.007
  stoneBalusters(F, [x0, out], [x1, out], top, 0.04)
  for (let i = 1; i < bays; i += 1) stoneUrn(F, [x0 + bay * i, out], top + 0.04)
}
// 陡峭的藍瓦斜頂：四面內縮、一排排石板瓦與四條鋅皮斜脊；回傳平頂高度與半寬
function chateauRoof(T, [x0, x1, z0, z1], y, h, inset) {
  const [w, d, cx, cz] = [x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2]
  T.fine(insetBlock(w, h, d, inset), 'mansard', [cx, y, cz])
  const rows = Math.round(h / 0.021)
  for (let k = 1; k < rows; k += 1) {
    const t = k / rows
    T.fine(box(w - inset * 2 * t + 0.003, 0.0024, d - inset * 2 * t + 0.003), 'mansardDeep', [cx, y + h * t, cz])
    // 石板瓦的直縫，一排一排錯開
    for (const [len, off, side] of [[w - inset * 2 * t, d / 2 - inset * t, 0], [d - inset * 2 * t, w / 2 - inset * t, 1]]) {
      const count = Math.floor(len / 0.034)
      for (let i = 0; i < count; i += 1) {
        const a = (i - (count - 1) / 2 + (k % 2 ? 0.25 : -0.25)) * 0.034
        for (const s of [-1, 1]) T.fine(box(side ? 0.0024 : 0.0016, h / rows, side ? 0.0016 : 0.0024), 'mansardDeep', side ? [cx + s * (off - 0.001), y + h * t + h / rows / 2, cz + a] : [cx + a, y + h * t + h / rows / 2, cz + s * (off - 0.001)], side ? [0, 0, s * Math.atan2(inset, h)] : [-s * Math.atan2(inset, h), 0, 0])
      }
    }
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) T.strut([cx + (sx * w) / 2, y, cz + (sz * d) / 2], [cx + sx * (w / 2 - inset), y + h, cz + sz * (d / 2 - inset)], 0.0052, 'zinc', false, 6)
  const [tw, td] = [w - inset * 2, d - inset * 2]
  T.fine(box(tw + 0.018, 0.012, td + 0.018), 'zinc', [cx, y + h + 0.003, cz])
  cresting(T, [cx - tw / 2, cx + tw / 2, cz - td / 2, cz + td / 2], y + h + 0.008)
  return [y + h + 0.01, tw, td]
}
// 屋脊的尖飾
const chateauFinial = (T, [x, y, z], h = 0.09) => {
  T.fine(cyl(0.0012, 0.0042, h, 6), 'zincDeep', [x, y + h / 2, z])
  T.fine(ball(0.0062, 8, 6), 'zinc', [x, y + h * 0.32, z])
  T.fine(ball(0.0035, 6, 5), 'gilt', [x, y + h, z])
}
// 石造老虎窗：窗框、兩側渦卷、弧形或三角山花與尖頂；F 的 z = 0 為窗面
function stoneDormer(F, x, y, w, h, { grand = false } = {}) {
  const D = placed(F, [x, y, 0])
  D.fine(box(w, h, 0.13), 'lutetia', [0, h / 2, -0.065])
  D.fine(box(w * 0.5, h * 0.7, 0.012), 'suiteLit', [0, h * 0.45, 0])
  D.fine(box(0.003, h * 0.7, 0.016), 'lutetiaLight', [0, h * 0.45, 0])
  D.fine(box(w * 0.5, 0.003, 0.016), 'lutetiaLight', [0, h * 0.58, 0])
  for (const s of [-1, 1]) {
    D.fine(box(w * 0.14, h, 0.014), 'lutetiaLight', [s * w * 0.4, h / 2, 0.001])
    D.fine(ball(w * 0.13, 8, 6), 'lutetiaLight', [s * w * 0.56, h * 0.13, -0.008], [0, 0, 0], [0.8, 1.2, 0.8])
    D.fine(cone(0.0055, grand ? 0.045 : 0.028, 5), 'lutetiaLight', [s * w * 0.46, h + (grand ? 0.034 : 0.024), -0.004])
  }
  D.fine(box(w * 1.16, 0.009, 0.026), 'lutetiaLight', [0, h + 0.003, 0])
  D.fine(pedimentPlate(w * 1.06, w * (grand ? 0.62 : 0.56), 0.12), 'lutetiaLight', [0, h + 0.007, -0.115])
  D.fine(pedimentPlate(w * 0.7, w * 0.36, 0.004), 'lutetiaDeep', [0, h + 0.012, 0.004])
  D.fine(ball(w * 0.09, 8, 6), 'gilt', [0, h + 0.012 + w * 0.13, 0.008], [0, 0, 0], [1, 1, 0.5])
  D.fine(ball(0.007, 8, 6), 'lutetiaLight', [0, h + 0.012 + w * (grand ? 0.62 : 0.56), -0.004])
}
// 圓塔：石縫、線腳、小窗與外張的尖錐屋頂
const roundTower = (L, [x, z], r, h, roof) => {
  const T = placed(L, [x, 0, z])
  T.fine(cyl(r, r * 1.02, h, 28), 'lutetia', [0, h / 2, 0])
  T.fine(cyl(r * 1.1, r * 1.12, CHATEAU_Q, 28), 'lutetiaDeep', [0, CHATEAU_Q / 2, 0])
  for (let y = CHATEAU_Q + 0.034; y < h - 0.03; y += 0.034) T.fine(cyl(r + 0.0014, r + 0.0014, 0.0032, 28), 'lutetiaDeep', [0, y, 0])
  for (const y of [CHATEAU_Q, CHATEAU_Q + 0.21, CHATEAU_Q + 0.53, h - 0.04]) T.fine(cyl(r * 1.07, r * 1.05, 0.012, 28), 'lutetiaLight', [0, y, 0])
  for (let i = 0; i < 18; i += 1) {
    const a = (i / 18) * Math.PI * 2
    T.fine(box(0.011, 0.024, 0.016), 'lutetiaLight', [Math.sin(a) * r * 1.04, h - 0.016, Math.cos(a) * r * 1.04], [0, a, 0])
  }
  T.fine(cyl(r * 1.2, r * 1.1, 0.016, 28), 'lutetiaLight', [0, h + 0.004, 0])
  for (const a of [0, 1, 2, 3, 4, 5, 6, 7]) {
    const F = placed(T, [Math.sin(a * HALF * 0.5) * r * 0.985, 0, Math.cos(a * HALF * 0.5) * r * 0.985], a * HALF * 0.5)
    const y = CHATEAU_Q + [0.05, 0.27, 0.42, 0.57][(a * 3) % 4]
    F.fine(box(0.038, 0.066, 0.012), 'lutetiaLight', [0, y + 0.028, 0])
    F.fine(box(0.024, 0.05, 0.016), 'suiteLit', [0, y + 0.028, 0])
    F.fine(box(0.0028, 0.05, 0.019), 'lutetiaLight', [0, y + 0.028, 0])
  }
  // 屋頂剖面：底部外張、往上收成尖錐
  const at = (t) => r * (1.28 * (1 - t) ** 1.12 * (1 - 0.24 * Math.sin(Math.min(1, t * 2.2) * Math.PI) * (1 - t))) + 0.002
  T.fine(new LatheGeometry(Array.from({ length: 21 }, (_, i) => new Vector2(at(i / 20), (i / 20) * roof)), 28), 'mansard', [0, h + 0.012, 0])
  for (let i = 1; i < 17; i += 1) T.fine(cyl(at(i / 17) + 0.0018, at(i / 17) + 0.0018, 0.0024, 28), 'mansardDeep', [0, h + 0.012 + (i / 17) * roof, 0])
  T.fine(cyl(r * 1.29, r * 1.29, 0.006, 28), 'zinc', [0, h + 0.012, 0])
  chateauFinial(T, [0, h + roof - 0.006, 0], 0.11)
}
// 高聳的石煙囪
function chateauChimney(T, [x, z], y, h) {
  T.fine(box(0.078, h, 0.06), 'lutetia', [x, y + h / 2, z])
  T.fine(box(0.09, 0.012, 0.072), 'lutetiaLight', [x, y + h * 0.62, z])
  T.fine(box(0.094, 0.016, 0.076), 'lutetiaLight', [x, y + h, z])
  T.fine(box(0.07, 0.018, 0.052), 'lutetia', [x, y + h + 0.014, z])
  for (const dx of [-0.02, 0.02]) T.fine(cyl(0.0085, 0.0105, 0.026, 8), 'clay', [x + dx, y + h + 0.032, z])
}
// 斜插的旗幟：kind 為 'fr'（藍白紅直條）或 'eu'（深藍底金星）
function chateauFlag(F, [x, y, z], lean, kind) {
  const tip = [x + lean * 0.055, y + 0.115, z + 0.075]
  F.strut([x, y, z], tip, 0.0024, 'gilt', false, 5)
  F.fine(ball(0.0046, 6, 5), 'gilt', tip)
  const G = placed(F, [tip[0] + lean * 0.004, tip[1] - 0.036, tip[2] - 0.004], lean * 0.5)
  if (kind === 'fr') ['euroBlue', 'flagWhite', 'flagRed'].forEach((token, i) => G.fine(box(0.0215, 0.058, 0.0028), token, [(i - 1) * 0.0212 + 0.032, -0.002 - i * 0.0035, Math.sin(i * 1.4) * 0.003], [0, Math.cos(i * 1.4) * 0.22, 0]))
  else {
    G.fine(box(0.064, 0.056, 0.0028), 'euroBlue', [0.032, -0.004, 0])
    for (let i = 0; i < 12; i += 1) for (const s of [-1, 1]) G.fine(ball(0.0021, 5, 4), 'gilt', [0.032 + Math.cos(i * 0.5236) * 0.016, -0.004 + Math.sin(i * 0.5236) * 0.016, s * 0.0016])
  }
}

function chateauHotel(b) {
  const L = plinth(b, '歐式特色住宿', 3.3, 1.4, { ornate: 0 })
  b.outline = 'soft'
  // 整體沿對角線對稱：城堡佔據左後方的 L 形，大門朝右前方（+x+z）的圓形前庭；兩座柵門開在 +z 與 +x 兩邊
  const [E, S] = [1.45, 0.014]
  const both = (draw) => [0, 1].forEach((k) => draw((x, z) => (k ? [z, x] : [x, z]), k))
  const turnOf = (cx, cz, r, from, to, n = 8) => Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n
    return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]
  })

  // ---- 地面：外圈石板人行道、草地、圓形石磚前庭與車道 ----
  L.fine(roundedSlab(3.18, 0.28, 0.01), 'flagstone')
  for (let i = 0; i < 4; i += 1) {
    const F = placed(L, [0, 0, 0], i * HALF)
    F.fine(box(2.7, 0.002, 0.003), 'joint', [0, 0.0105, 1.52])
    for (let k = 0; k <= 48; k += 1) F.fine(box(0.003, 0.002, 0.056), 'joint', [-1.32 + k * 0.055, 0.0105, k % 2 ? 1.49 : 1.548])
  }
  const [R1, R2] = [0.24, 0.5] // 一般轉角與街角（+x+z）的圓弧半徑
  const lot = [
    ...turnOf(-E + R1, -E + R1, R1, Math.PI, Math.PI * 1.5), ...turnOf(E - R1, -E + R1, R1, -HALF, 0),
    ...turnOf(E - R2, E - R2, R2, 0, HALF, 12), ...turnOf(-E + R1, E - R1, R1, HALF, Math.PI),
  ]
  L.fine(flatSlab(lot, 0.012), 'parkLawn')
  const GATE = -0.16 // 柵門中心
  const RC = 0.68 // 前庭半徑
  L.fine(cyl(RC, RC, S, 56), 'castleStoneLight', [0, S / 2, 0])
  both((m, k) => {
    L.fine(box(k ? 1.0 : 0.27, S, k ? 0.27 : 1.0), 'castleStoneLight', k ? [0.98, S / 2, GATE] : [GATE, S / 2, 0.98])
    // 拱廊與大門前的石板步道
    const path = [[-0.56, -0.98], [0.3, -0.98], [0.3, -0.6], [0.0, -0.55], [-0.3, -0.3]].map(([x, z]) => m(x, z))
    L.fine(flatSlab(k ? path.reverse() : path, S - 0.001), 'promenade')
    // 側翼前的步道連到尾端花園
    L.fine(box(...(k ? [0.12, S - 0.002, 0.62] : [0.62, S - 0.002, 0.12])), 'promenade', [m(0.62, -0.68)[0], S / 2, m(0.62, -0.68)[1]])
    L.fine(box(...(k ? [0.62, S - 0.002, 0.1] : [0.1, S - 0.002, 0.62])), 'promenade', [m(1.12, -0.98)[0], S / 2, m(1.12, -0.98)[1]])
  })
  const P = placed(L, [0, 0, 0], HALF / 2) // 對角線座標：+z 朝街角
  P.fine(box(0.17, S, 1.0), 'promenade', [0, S / 2 - 0.0005, 1.12])
  P.fine(cyl(0.17, 0.17, S, 32), 'promenade', [0, S / 2 - 0.0005, 1.4])
  P.fine(box(0.62, S, 0.5), 'castleStoneLight', [0, S / 2 - 0.0005, -0.78])
  // 同心圓石磚
  for (let r = 0.29; r < RC; r += 0.042) {
    const count = Math.round((Math.PI * 2 * r) / 0.05)
    for (let i = 0; i < count; i += 1) {
      const a = ((i + (Math.round(r / 0.042) % 2) * 0.5) / count) * Math.PI * 2
      L.fine(box(0.034, 0.003, 0.042), (i * 7 + Math.round(r * 100)) % 5 < 2 ? 'castleStone' : 'flagstone', [Math.cos(a) * r, S, Math.sin(a) * r], [0, -a, 0])
    }
  }
  both((m, k) => {
    for (let r = 0; r < 18; r += 1) for (let i = 0; i < 5; i += 1) {
      const [x, z] = m(GATE - 0.106 + i * 0.05 + (r % 2 ? 0.012 : 0), 0.71 + r * 0.043)
      L.fine(box(k ? 0.034 : 0.042, 0.003, k ? 0.042 : 0.034), (i * 3 + r) % 5 < 2 ? 'castleStone' : 'flagstone', [x, S, z])
    }
  })

  // ---- 城堡外牆：L 形主體、斜切的大門面與兩端凸出的樓閣 ----
  const [B, D, C0, V0, V1, VF] = [-1.42, -1.0, -0.56, 0.3, 0.86, -0.76] // 外緣、側翼牆面、斜切起點、樓閣起訖、樓閣正面
  const walls = [[B, B], [V1, B], [V1, VF], [V0, VF], [V0, D], [C0, D], [D, C0], [D, V0], [VF, V0], [VF, V1], [B, V1]]
  L.fine(flatSlab(walls, CHATEAU_H), 'lutetia')
  const band = (d, y, h, token = 'lutetiaLight') => L.fine(flatSlab(offsetPolygon(walls, d), h), token, [0, y, 0])
  band(0.012, 0, CHATEAU_Q - 0.006, 'lutetiaDeep')
  band(0.017, CHATEAU_Q - 0.008, 0.012)
  let level = CHATEAU_Q
  CHATEAU_FLOORS.forEach((h, f) => {
    level += h
    if (f < 3) band(f ? 0.008 : 0.014, level - 0.006, f ? 0.009 : 0.014)
  })
  band(0.02, CHATEAU_H - 0.024, 0.01)
  band(0.036, CHATEAU_H - 0.012, 0.016)
  const parapet = offsetPolygon(walls, 0.02)
  parapet.forEach((p, i) => stoneBalusters(L, p, parapet[(i + 1) % parapet.length], CHATEAU_H + 0.004, 0.036))
  for (const [x, z] of [parapet[2], parapet[3], parapet[8], parapet[9]]) {
    L.fine(cone(0.0115, 0.05, 6), 'lutetiaLight', [x, CHATEAU_H + 0.068, z])
    L.fine(box(0.024, 0.042, 0.024), 'lutetiaLight', [x, CHATEAU_H + 0.024, z])
  }
  const faces = { 0: [14, {}], 1: [4, { balcony: true, seed: 1 }], 2: [3, { balcony: true, seed: 3 }], 3: [1, { seed: 1 }], 4: [5, { ground: false, seed: 2 }], 6: [5, { ground: false, seed: 5 }], 7: [1, { seed: 4 }], 8: [3, { balcony: true, seed: 6 }], 9: [4, { balcony: true, seed: 2 }], 10: [14, { seed: 4 }] }
  walls.forEach((p, i) => {
    const [F, w] = wallOf(L, walls, i)
    if (faces[i]) chateauWall(F, w, ...faces[i])
    if (![1, 2, 8, 9].includes(i)) return
    // 樓閣轉角的隅石
    for (const s of [-1, 1]) for (let k = 0; k < 15; k += 1) {
      const q = k % 2 ? 0.024 : 0.036
      F.fine(box(q, 0.036, 0.013), 'lutetiaLight', [s * (w / 2 - q / 2 + 0.006), CHATEAU_Q + 0.026 + k * 0.0435, 0])
    }
  })
  // 側翼一樓的拱廊與長露台
  const CUT = 0.1 * Math.tan(Math.PI / 8)
  chateauArcade(wallOf(L, walls, 4)[0], [-0.43 + CUT, 0.43], 5)
  chateauArcade(wallOf(L, walls, 6)[0], [-0.43, 0.43 - CUT], 5)

  // ---- 大門：斜面中央凸出的門樓、柱廊、露台與旗幟 ----
  const [G, gw] = wallOf(L, walls, 5)
  chateauArcade(G, [-gw / 2 + CUT, -0.13], 1)
  chateauArcade(G, [0.13, gw / 2 - CUT], 1)
  chateauWall(placed(G, [-0.225, 0, 0]), 0.15, 1, { ground: false, seed: 1 })
  chateauWall(placed(G, [0.225, 0, 0]), 0.15, 1, { ground: false, seed: 5 })
  const FY = CHATEAU_Q + CHATEAU_FLOORS[0]
  const K = placed(G, [0, 0, 0.036])
  K.fine(box(0.27, CHATEAU_H, 0.05), 'lutetia', [0, CHATEAU_H / 2, -0.025])
  for (const y of [FY + CHATEAU_FLOORS[1], FY + CHATEAU_FLOORS[1] + CHATEAU_FLOORS[2]]) K.fine(box(0.284, 0.012, 0.06), 'lutetiaLight', [0, y, -0.022])
  frenchWindow(K, 0, FY + 0.026, 0.074, 0.115, { hood: 'pediment' })
  frenchWindow(K, 0, FY + CHATEAU_FLOORS[1] + 0.03, 0.06, 0.09, { hood: 'hood' })
  frenchWindow(K, 0, FY + CHATEAU_FLOORS[1] + CHATEAU_FLOORS[2] + 0.026, 0.056, 0.074)
  for (const x of [-0.115, -0.068, 0.068, 0.115]) {
    K.fine(box(0.018, 0.29, 0.014), 'lutetiaLight', [x, FY + 0.17, 0.003])
    K.fine(box(0.026, 0.012, 0.02), 'lutetiaLight', [x, FY + 0.31, 0.004])
    K.fine(box(0.018, 0.11, 0.012), 'lutetiaLight', [x, CHATEAU_H - 0.08, 0.002])
  }
  K.fine(box(0.3, 0.018, 0.074), 'lutetiaLight', [0, CHATEAU_H - 0.004, -0.018])
  // 中央石造山花大老虎窗
  stoneDormer(placed(K, [0, CHATEAU_H + 0.006, 0]), 0, 0, 0.17, 0.12, { grand: true })
  for (const s of [-1, 1]) {
    K.fine(box(0.045, 0.07, 0.05), 'lutetia', [s * 0.11, CHATEAU_H + 0.04, -0.03])
    K.fine(cone(0.012, 0.06, 6), 'lutetiaLight', [s * 0.115, CHATEAU_H + 0.105, -0.02])
  }
  // 柱廊與二樓露台
  const OUT = 0.17
  const TW = 0.272 // 大門平台的半寬：兩側弧形階梯與中央石階都從這座平台往下走
  withTag({ kind: 'steps' }, () => {
    G.fine(box(TW * 2, CHATEAU_Q - 0.006, OUT), 'lutetiaDeep', [0, (CHATEAU_Q - 0.006) / 2, OUT / 2])
    G.fine(box(TW * 2 + 0.01, 0.01, OUT + 0.006), 'lutetiaLight', [0, CHATEAU_Q - 0.004, OUT / 2])
  })
  for (const x of [-0.112, -0.07, 0.07, 0.112]) for (const z of [OUT - 0.02, 0.075]) {
    G.fine(box(0.027, 0.02, 0.027), 'lutetiaLight', [x, CHATEAU_Q + 0.01, z])
    G.fine(cyl(0.0095, 0.0115, CHATEAU_FLOORS[0] - 0.05, 12), 'lutetiaLight', [x, CHATEAU_Q + CHATEAU_FLOORS[0] / 2 - 0.004, z])
    G.fine(box(0.027, 0.012, 0.027), 'lutetiaLight', [x, FY - 0.028, z])
  }
  G.fine(box(0.27, 0.026, OUT - 0.03), 'lutetia', [0, FY - 0.011, OUT / 2 + 0.018])
  G.fine(box(0.286, 0.01, OUT - 0.01), 'lutetiaLight', [0, FY + 0.005, OUT / 2 + 0.014])
  stoneBalusters(G, [-0.136, OUT], [0.136, OUT], FY + 0.01, 0.042)
  for (const s of [-1, 1]) stoneBalusters(G, [s * 0.136, 0.105], [s * 0.136, OUT], FY + 0.01, 0.042)
  G.fine(archPane(0.098, 0.168, 0.014), 'lutetiaLight', [0, CHATEAU_Q, 0.036])
  G.fine(archPane(0.08, 0.156, 0.018), 'cedarDeep', [0, CHATEAU_Q, 0.036])
  for (const s of [-1, 1]) {
    G.fine(box(0.026, 0.096, 0.022), 'suiteLit', [s * 0.0185, CHATEAU_Q + 0.062, 0.045])
    G.fine(ball(0.0034, 6, 4), 'gilt', [s * 0.004, CHATEAU_Q + 0.055, 0.058])
    wallLamp(placed(G, [0, 0, 0.034]), s * 0.066, CHATEAU_Q + 0.12)
  }
  // 四面旗子都從旗桿往右展開，彼此留空隙，旗桿不會橫過隔壁的旗面
  for (const [x, lean, kind] of [[-0.132, -0.5, 'fr'], [-0.072, -0.15, 'fr'], [0.018, 0, 'fr'], [0.092, 0.05, 'eu']]) chateauFlag(G, [x, FY + 0.045, OUT], lean, kind)
  G.fine(archPane(0.06, 0.03, 0.022), 'suiteLit', [0, CHATEAU_Q + 0.118, 0.036])
  G.strut([0, FY - 0.024, 0.11], [0, FY - 0.045, 0.11], 0.0015, 'gilt', false, 4)
  G.fine(cyl(0.013, 0.009, 0.026, 6), 'lamp', [0, FY - 0.058, 0.11])
  // 中央的扇形石階與紅毯
  withTag({ kind: 'steps' }, () => {
    for (let k = 0; k < 6; k += 1) G.fine(new CylinderGeometry(0.235 - k * 0.021, 0.235 - k * 0.021, (CHATEAU_Q / 6) * (k + 1), 28, 1, false, -HALF, Math.PI), 'lutetiaLight', [0, (CHATEAU_Q / 12) * (k + 1), OUT - 0.006], [0, 0, 0], [0.68, 1, 1])
  })
  G.fine(box(0.074, 0.004, OUT - 0.05), 'cinnabar', [0, CHATEAU_Q + 0.002, OUT / 2 + 0.02])
  for (let k = 0; k < 6; k += 1) G.fine(box(0.074, 0.004, 0.024), 'cinnabar', [0, (CHATEAU_Q / 6) * (k + 1) + 0.0015, OUT + 0.217 - k * 0.021])
  // 兩側的弧形階梯：從平台前緣直直走下來，再往外彎到前庭
  const [SX, SW] = [0.224, 0.076] // 階梯中線的起點與寬度
  for (const s of [-1, 1]) {
    const at = (t) => [s * (SX + 0.13 * (1 - Math.cos(t * HALF * 0.75))), OUT + 0.21 * Math.sin(t * HALF * 0.75) / Math.sin(HALF * 0.75)]
    const turn = (t) => {
      const [[x, z], [x2, z2]] = [at(t - 0.01), at(t + 0.01)]
      return Math.atan2(x2 - x, z2 - z)
    }
    const steps = 8
    const rails = [[], []]
    withTag({ kind: 'steps' }, () => {
      for (let i = 0; i < steps; i += 1) {
        const [x, z] = at((i + 0.5) / steps)
        const h = CHATEAU_Q * (1 - (i + 1) / (steps + 1))
        G.fine(box(SW, h, 0.042), 'lutetiaLight', [x, h / 2, z], [0, turn((i + 0.5) / steps), 0])
      }
      for (let i = 0; i <= steps; i += 1) {
        const [x, z] = at(i / steps)
        const a = turn(i / steps)
        const h = CHATEAU_Q * (1 - i / (steps + 1))
        for (const [j, e] of [[0, -1], [1, 1]]) {
          const [px, pz] = [x + Math.cos(a) * e * SW * 0.5, z - Math.sin(a) * e * SW * 0.5]
          G.fine(cyl(0.0038, 0.0054, h + 0.04, 6), 'lutetiaLight', [px, (h + 0.04) / 2, pz])
          rails[j].push([px, h + 0.043, pz])
        }
      }
      for (const line of rails) {
        G.fine(taperTube(smoothLine(line, 14), () => 0.0068, { sides: 6 }), 'lutetiaLight')
        for (const [x, y, z] of [line[0], line[line.length - 1]]) {
          G.fine(box(0.019, y + 0.006, 0.019), 'lutetiaLight', [x, (y + 0.006) / 2, z])
          G.fine(ball(0.0105, 8, 6), 'lutetiaLight', [x, y + 0.015, z])
        }
      }
    })
    // 平台邊緣的石欄杆：中央石階與側梯之間、以及平台兩端
    stoneBalusters(G, [s * 0.15, OUT - 0.006], [s * (SX - SW / 2), OUT - 0.006], CHATEAU_Q, 0.043)
    stoneBalusters(G, [s * (TW - 0.008), 0.108], [s * (TW - 0.008), OUT - 0.004], CHATEAU_Q, 0.043)
  }

  // ---- 屋頂：側翼長屋頂、兩端高聳的樓閣、中央最高的方尖頂 ----
  const RY = CHATEAU_H + 0.004
  both((m, k) => {
    const rect = (x0, x1, z0, z1) => (k ? [z0, z1, x0, x1] : [x0, x1, z0, z1])
    const [wy] = chateauRoof(L, rect(-1.41, 0.42, B + 0.012, D - 0.012), RY, 0.25, 0.15)
    const [vy, vw, vd] = chateauRoof(L, rect(V0 + 0.012, V1 - 0.012, B + 0.012, VF - 0.012), RY, 0.37, 0.19)
    const [vx, vz] = m((V0 + V1) / 2, (B + VF) / 2)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) chateauFinial(L, [vx + (sx * vw) / 2, vy, vz + (sz * vd) / 2], 0.085)
    // 老虎窗：側翼四扇、樓閣每面一扇；上方圓形小天窗
    const front = placed(L, [m(-0.13, D)[0], CHATEAU_H + 0.006, m(-0.13, D)[1]], k ? HALF : 0)
    const rear = placed(L, [m(-0.28, B)[0], CHATEAU_H + 0.006, m(-0.28, B)[1]], k ? -HALF : Math.PI)
    for (let i = 0; i < 4; i += 1) {
      stoneDormer(front, (i - 1.5) * 0.2, 0, 0.074, 0.074)
      if (i < 3) {
        front.fine(cyl(0.017, 0.017, 0.05, 14), 'zinc', [(i - 1) * 0.2, 0.165, -0.105], [HALF, 0, 0])
        front.fine(cyl(0.011, 0.011, 0.054, 12), 'suiteLit', [(i - 1) * 0.2, 0.165, -0.105], [HALF, 0, 0])
      }
    }
    for (let i = 0; i < 5; i += 1) stoneDormer(rear, (i - 2) * 0.22, 0, 0.074, 0.074)
    for (const [x, z, rot] of [[(V0 + V1) / 2, VF, 0], [V1, (B + VF) / 2, HALF], [(V0 + V1) / 2, B, Math.PI]]) {
      const [px, pz] = m(x, z)
      stoneDormer(placed(L, [px, CHATEAU_H + 0.006, pz], k ? HALF - rot : rot), 0, 0, 0.11, 0.105)
    }
    // 圓塔與煙囪
    roundTower(L, m(V1 + 0.01, B + 0.01), 0.1, CHATEAU_H + 0.05, 0.36)
    const [hx, hz] = m(V0 - 0.02, -1.16)
    chateauChimney(k ? placed(L, [hx, 0, hz], HALF) : placed(L, [hx, 0, hz]), [0, 0], RY + 0.08, 0.31)
    const [ex, ez] = m(-0.68, -1.23)
    chateauChimney(k ? placed(L, [ex, 0, ez], HALF) : placed(L, [ex, 0, ez]), [0, 0], wy - 0.05, 0.2)
  })
  const [cy, cw, cd] = chateauRoof(placed(G, [0, 0, -0.27]), [-0.25, 0.25, -0.25, 0.25], RY, 0.46, 0.17)
  const top = placed(G, [0, 0, -0.27])
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) chateauFinial(top, [(sx * cw) / 2, cy, (sz * cd) / 2], 0.1)

  // ---- 前庭：三層噴水池與繞行的古董車 ----
  grandFountain(L, [0, 0], 0.2)
  const loop = new CatmullRomCurve3(Array.from({ length: 24 }, (_, i) => v3(Math.cos((i / 24) * Math.PI * 2) * 0.375, 0, -Math.sin((i / 24) * Math.PI * 2) * 0.375)), true, 'centripetal')
  circlingCar(L, loop, 0.9, S + 0.002, 'champagne', true)
  antiqueCar(L, [-0.44, 0.38], -HALF * 0.55, 'graphite', S + 0.002)
  antiqueCar(L, [0.4, -0.42], HALF * 1.55, 'bronze', S + 0.002)
  antiqueCar(L, [0.41, 0.41], HALF / 2, 'graphite', S + 0.002)
  antiqueCar(L, [GATE + 0.05, 0.98], HALF, 'castleBlueDeep', S + 0.002)

  // ---- 街角花園：兩座刺繡花壇、步道盡頭的小噴水池、花床與圓錐樹 ----
  for (const s of [-1, 1]) {
    broderie(placed(P, [0, 0.01, 0]), [s * 0.29, 0.9], 0.36, 0.34)
    hedgeRow(P, [s * 0.2, 1.17], [s * 0.46, 1.17], 0.01, 0.034, 0.045)
    hedgeRow(P, [s * 0.25, 1.27], [s * 0.36, 1.27], 0.01, 0.026, 0.06, 'blossom')
    coneTree(P, [s * 0.135, 1.23], 1.6, 0.01)
    coneTree(P, [s * 0.53, 0.94], 1.9, 0.01)
    coneTree(P, [s * 0.51, 0.75], 1.3, 0.01)
    azalea(P, [s * 0.5, 1.11], 0.5, 'petal')
    azalea(P, [s * 0.22, 1.47], 0.5, 'blossom')
    azalea(P, [s * 0.32, 1.4], 0.45, 'petal')
    parkBench(placed(P, [0, S, 0]), [s * 0.135, 1.33], s * -HALF)
  }
  grandFountain(P, [0, 1.42], 0.075, false)

  // ---- 兩側花園：柵門旁的花壇、尾端的小噴水池與大樹 ----
  both((m, k) => {
    const at = placed(L, [0, 0.01, 0])
    broderie(at, m(-0.56, 1.14), k ? 0.34 : 0.4, k ? 0.4 : 0.34)
    hedgeRow(L, m(-0.8, 1.38), m(-0.36, 1.38), 0.01, 0.034, 0.045, 'blossom')
    grandFountain(L, m(-1.12, 1.2), 0.085)
    broadTree(placed(L, [0, 0.01, 0]), m(-1.29, 1.3), 0.62)
    coneTree(L, m(-0.9, 1.0), 1.5, 0.01)
    coneTree(L, m(-0.88, 1.3), 1.7, 0.01)
    coneTree(L, m(-0.34, 0.88), 1.4, 0.01)
    coneTree(L, m(-1.32, 1.06), 1.2, 0.01)
    for (const [x, z, c] of [[-1.05, 1.38, 'blossom'], [-0.98, 1.3, 'petal'], [-1.36, 1.18, 'petal'], [0.08, 1.36, 'blossom'], [0.1, 0.8, 'petal']]) azalea(L, m(x, z), 0.48, c)
    // 樓閣牆腳的灌木
    for (const z of [0.38, 0.5, 0.66, 0.78]) azalea(L, m(VF + 0.05, z), 0.38, z > 0.6 ? 'blossom' : null)
    for (const x of [-0.17, -0.02, 0.13]) coneTree(L, m(-1.0 + 0.145, x), 0.85, S, true)
  })
  // 左側露天咖啡座（樓閣與拱廊前）
  for (const [x, z, a] of [[-0.56, 0.68, 0.3], [-0.6, 0.47, -0.4], [-0.62, 0.84, 1]]) parasolTable(L, [x, z], a, S - 0.002)
  cafeTable(L, [-0.45, 0.8], 0.5, 0.012)
  cafeTable(L, [-0.68, 0.3], 0.9, S)
  for (const [x, z, c] of [[0.48, -0.6, 'blossom'], [0.62, -0.58, 'petal'], [0.76, -0.6, 'blossom']]) azalea(L, [x, z], 0.55, c)
  hedgeRow(L, [0.46, -0.5], [0.84, -0.5], 0.01, 0.034, 0.045)

  // ---- 石欄杆圍牆、兩座打開的柵門 ----
  const wallLine = (points) => points.forEach((p, i) => {
    if (!i) return
    const q = points[i - 1]
    const w = Math.hypot(p[0] - q[0], p[1] - q[1])
    placed(L, [(p[0] + q[0]) / 2, 0, (p[1] + q[1]) / 2], -Math.atan2(p[1] - q[1], p[0] - q[0])).fine(box(w + 0.012, 0.034, 0.034), 'lutetia', [0, 0.017, 0])
    stoneBalusters(L, q, p, 0.034, 0.058)
  })
  both((m, k) => {
    wallLine([...turnOf(-E + R1, E - R1, R1, Math.PI, HALF, 5), [GATE - 0.2, E]].map(([x, z]) => m(x, z)))
    wallLine([[GATE + 0.2, E], [0.5, E], [E - R2, E]].map(([x, z]) => m(x, z)))
    wallLine([[-E, 1.0], [-E, E - R1]].map(([x, z]) => m(x, z)))
    for (const s of [-1, 1]) {
      const [x, z] = m(GATE + s * 0.17, E)
      gatePier(L, [x, z], true, 0.19)
      const [gx, gz] = m(GATE + s * 0.135, E - 0.02)
      gateLeaf(L, [gx, gz], k ? Math.PI - s * 0.16 : HALF + s * 0.16, 0.11)
      wallLamp(placed(L, [x + (k ? 0.028 : 0), 0, z + (k ? 0 : 0.028)], k ? HALF : 0), 0, 0.12)
    }
    for (const [x, z] of [[-0.74, E], [0.5, E], [E - R2, E], [-E, 1.0]]) gatePier(L, m(x, z), false, 0.12)
  })
  wallLine(turnOf(E - R2, E - R2, R2, 0, HALF, 9))
  gatePier(L, [E - R2 + Math.cos(HALF / 2) * R2, E - R2 + Math.sin(HALF / 2) * R2], false, 0.12)

  // ---- 人行道：街燈、行道樹與後側的樹籬 ----
  both((m) => {
    for (const [x, z] of [[-0.62, 1.525], [0.16, 1.525], [0.78, 1.525], [-1.2, 1.525]]) parisLamp(L, m(x, z))
    for (const x of [-1.2, -0.7, -0.2, 0.3, 1.1]) cityTree(L, m(x, -1.53), 0.72)
    hedgeRow(L, m(0.98, -1.38), m(1.08, -1.38), 0.01, 0.036, 0.045, 'blossom')
  })

  // ---- 旅客、門房與行李 ----
  luggageCart(L, [-0.05, -0.62], 0.4, S)
  suitcase(L, [-0.62, -0.02], 'bronze', S)
  const door = (x, z) => [-0.78 + (x + z) * Math.SQRT1_2, -0.78 + (z - x) * Math.SQRT1_2]
  withTag({ kind: 'prop' }, () => {
    // 門口的兩位門房（站在柱廊平台上）
    for (const s of [-1, 1]) {
      const [x, z] = door(s * 0.052, OUT - 0.03)
      L.fine(capsule(0.011, 0.028), 'cinnabar', [x, CHATEAU_Q + 0.027, z])
      L.fine(ball(0.011, 8, 6), 'cream', [x, CHATEAU_Q + 0.062, z])
      L.fine(cyl(0.0095, 0.0095, 0.009, 8), 'graphite', [x, CHATEAU_Q + 0.074, z])
    }
  })
  people(L, [
    [-0.28, -0.52, S, 'dusty'], [-0.52, -0.2, S, 'slate'], [0.56, 0.1, S, 'graphite'], [0.06, 0.58, S], [-0.6, 0.1, S, 'cinnabar'], [0.16, -0.6, S, 'slate'],
    [0.77, 0.77, S, 'bronze'], [0.86, 0.8, S], [0.98, -0.15, S, 'dusty'], [0.6, 1.57, 0.01, 'slate'], [-0.34, 1.57, 0.01, 'graphite'], [1.57, 0.4, 0.01, 'cinnabar'], [1.57, -0.7, 0.01, 'slate'], [1.09, -0.86, S, 'dusty'], [-0.7, 0.91, S],
  ])
}

// ── 東南亞式特色住宿：泰式木樓、多重屋頂尖塔大廳與峇里島庭園（hotelStyles.js 的 tropical，東南亞各國可選）：造型參考使用者提供的前、後兩張等角插畫 ──
// 葉片：沿中線彎垂的薄片（雙面，不用貼圖）；feather 為 true 時畫成一對對小葉（棕櫚）
function leafBlade(length, width, { droop = 0.5, rise = 0.5, feather = false, segments = 7 } = {}) {
  const position = []
  const normal = []
  const mid = (t) => v3(length * t * (1 - droop * 0.28 * t), length * (rise * t - droop * t * t), 0)
  const tri = (a, b, c) => {
    const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize()
    if (n.y < 0) [b, c, n.x, n.y, n.z] = [c, b, -n.x, -n.y, -n.z]
    for (const p of [a, b, c]) (position.push(p.x, p.y, p.z), normal.push(n.x, n.y, n.z))
    for (const p of [a, c, b]) (position.push(p.x, p.y - 0.0006, p.z), normal.push(n.x, n.y, n.z)) // 背面沿用正面法線，葉背不會全黑
  }
  if (feather) {
    const count = 11
    for (let i = 0; i < count; i += 1) {
      const t = 0.12 + (i / count) * 0.88
      const w = width * Math.sin(Math.min(1, t * 1.15 + 0.18) * Math.PI * 0.86)
      const [a, b] = [mid(t - 0.04), mid(Math.min(1, t + 0.05))]
      const far = mid(Math.min(1.08, t + 0.15))
      for (const s of [-1, 1]) tri(a, b, v3(far.x, far.y - w * 0.42, s * w))
    }
    for (let i = 0; i < 6; i += 1) for (const s of [-1, 1]) {
      const [a, b] = [mid(i / 6), mid((i + 1) / 6)]
      tri(a, b, v3(b.x, b.y - 0.0012, s * 0.0034))
    }
  } else {
    const at = (t) => width * 0.5 * Math.sin(Math.min(1, t * 0.94 + 0.06) * Math.PI) ** 0.7
    for (let i = 0; i < segments; i += 1) {
      const [t, u] = [i / segments, (i + 1) / segments]
      const [a, b] = [mid(t), mid(u)]
      for (const s of [-1, 1]) {
        const [c, d] = [v3(a.x, a.y + at(t) * 0.35, s * at(t)), v3(b.x, b.y + at(u) * 0.35, s * at(u))]
        tri(a, b, d)
        if (i) tri(a, d, c)
      }
    }
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(position, 3)).setAttribute('normal', new Float32BufferAttribute(normal, 3))
}
const LEAVES = ['palmLeaf', 'palmLight', 'palmLeaf', 'palmDeep']
const palmTree = tagged('prop', function palmTree(L, [x, z], h = 0.5, y = 0, lean = 0.05, turn = 0) {
  const P = placed(L, [x, y, z], turn)
  const line = smoothLine([[0, 0, 0], [lean * 0.25, h * 0.35, 0], [lean * 0.6, h * 0.7, 0], [lean, h, 0]], 12)
  P.fine(taperTube(line, (t) => 0.0135 - 0.0055 * t, { sides: 7 }), 'palmTrunk')
  for (let i = 1; i < 12; i += 1) P.fine(cyl(0.0142 - 0.0052 * (i / 12), 0.0128 - 0.0052 * (i / 12), 0.004, 7), 'logDeep', [line[i].x, line[i].y, 0])
  for (let i = 0; i < 13; i += 1) {
    const top = i > 8
    P.fine(leafBlade(0.17 + (i % 3) * 0.014, 0.05, { feather: true, rise: top ? 1.05 : 0.5, droop: top ? 0.95 : 0.98 }), LEAVES[i % 4], [lean, h, 0], [0, i * 2.4 + turn, 0])
  }
  for (let i = 0; i < 4; i += 1) P.fine(ball(0.0105, 7, 5), i % 2 ? 'parkLeafDeep' : 'logLight', [lean + Math.cos(i * 1.6) * 0.014, h - 0.012, Math.sin(i * 1.6) * 0.014])
})
const bananaPlant = tagged('prop', function bananaPlant(L, [x, z], size = 1, y = 0, turn = 0) {
  const P = placed(L, [x, y, z], turn)
  for (const [dx, dz, h, n] of [[0, 0, 0.2, 7], [0.035, 0.022, 0.12, 5]]) {
    P.fine(cyl(0.0085 * size, 0.013 * size, h * size, 7), 'palmLight', [dx, (h * size) / 2, dz])
    for (let i = 0; i < n; i += 1) P.fine(leafBlade((0.15 + (i % 3) * 0.02) * size * (h > 0.15 ? 1 : 0.8), 0.052 * size, { rise: 1.35 - (i % 3) * 0.3, droop: 1.15 }), ['palmLight', 'bananaLeaf', 'palmLeaf'][i % 3], [dx, h * size * 0.96, dz], [0, i * 2.4, 0])
  }
})
// 旅人蕉：葉柄排成一把扇子
const fanPalm = tagged('prop', function fanPalm(L, [x, z], size = 1, y = 0, turn = 0) {
  const P = placed(L, [x, y, z], turn)
  P.fine(cyl(0.012 * size, 0.016 * size, 0.09 * size, 8), 'palmTrunk', [0, 0.045 * size, 0])
  for (let i = 0; i < 13; i += 1) {
    const a = -1.3 + (i / 12) * 2.6
    const [s, c] = [Math.sin(a), Math.cos(a)]
    const r = 0.1 * size
    P.strut([0, 0.085 * size, 0], [s * r, 0.085 * size + c * r, 0], 0.0028 * size, 'palmLight', false, 5)
    P.fine(leafBlade(0.15 * size, 0.044 * size, { rise: 0, droop: 0.06 }), i % 2 ? 'palmLeaf' : 'bananaLeaf', [s * r, 0.085 * size + c * r, 0], [HALF * 0.86, 0, HALF - a])
  }
})
const fernBush = tagged('prop', function fernBush(L, [x, z], size = 1, y = 0) {
  for (let i = 0; i < 11; i += 1) L.fine(leafBlade((0.062 + (i % 3) * 0.012) * size, 0.021 * size, { rise: 0.9 + (i % 3) * 0.45, droop: 0.95, segments: 4 }), LEAVES[(i + 1) % 4], [x, y + 0.004, z], [0, i * 2.4 + x * 5, 0])
})
// 雞蛋花樹：分岔的粗枝、深綠葉與白花黃心
const frangipani = tagged('prop', function frangipani(L, [x, z], size = 1, y = 0) {
  L.fine(cyl(0.009 * size, 0.013 * size, 0.07 * size, 7), 'palmTrunk', [x, y + 0.035 * size, z])
  for (let i = 0; i < 5; i += 1) {
    const a = i * 1.257 + x * 3
    const tip = [x + Math.cos(a) * 0.052 * size, y + (0.12 + (i % 2) * 0.02) * size, z + Math.sin(a) * 0.052 * size]
    L.strut([x, y + 0.064 * size, z], tip, 0.0056 * size, 'palmTrunk', false, 6)
  }
  foliage(L, [x, y + 0.135 * size, z], [0.082 * size, 0.045 * size, 0.082 * size], 26, 0.027 * size, ['palmDeep', 'palmLeaf', 'parkLeafDeep'], x * 5 + z)
  for (let i = 0; i < 22; i += 1) {
    const a = i * 2.4
    const t = Math.sqrt((i + 0.5) / 22)
    const at = [x + Math.cos(a) * 0.09 * size * t, y + (0.206 - 0.052 * t * t) * size, z + Math.sin(a) * 0.09 * size * t]
    L.fine(ball(0.0082 * size, 6, 4), 'linen', at, [0, 0, 0], [1.2, 0.6, 1.2])
    L.fine(ball(0.0036 * size, 5, 4), 'parkButter', [at[0], at[1] + 0.0045 * size, at[2]])
  }
})

// 泰式高腳屋頂：凹曲陡坡的雙坡瓦頂、灰泥收邊、木雕封簷板（下端翹起）與屋脊兩端的飛簷尖飾；屋脊沿 T 的 x，y 為簷口高度
function lannaRoof(L, [x, y, z], w, d, h, { rot = 0, pitch = 0.032, horn = 1, panel = true, light = false } = {}) {
  const T = placed(L, [x, y, z], rot)
  const S = d / 2
  const height = (s) => h * (0.5 * (s / S) + 0.5 * (s / S) ** 2)
  const slopes = [0, Math.PI].map((angle) => ({ angle, dist: S, a: w / 2, k: 0, sg: 0, smax: S }))
  const roof = roofGeometry({ slopes, height, lift: 0, out: 0, depth: 1, pitch, overhang: 0.05, thickness: 0.012, rafters: false })
  T.fine(roof.tiles, 'terra')
  T.fine(roof.eaves, 'ryokanDark')
  // 零星顏色較淺與較深的瓦片
  const spots = Math.round((w * S) / 0.0034)
  for (let i = 0; i < spots; i += 1) {
    const s = S * (0.08 + 0.84 * ((i * 0.618) % 1))
    const u = (((i * 0.7549) % 1) - 0.5) * (w - 0.07)
    const side = i % 2 ? 1 : -1
    T.fine(box(pitch * 0.5, 0.004, 0.017), i % 3 ? 'terraLight' : 'terraDeep', [Math.round(u / pitch) * pitch, height(s) + 0.0075, side * (S - s)], [side * Math.atan2(height(s + 0.004) - height(s - 0.004), 0.008), 0, 0])
  }
  T.fine(rbox(w + 0.004, 0.018, 0.02, 0.007), 'terraRidge', [0, h + 0.005, 0])
  const run = Array.from({ length: 9 }, (_, i) => (S * i) / 8)
  for (const e of [-1, 1]) {
    for (const s of [-1, 1]) {
      const line = run.map((r) => v3(e * (w / 2 - 0.008), height(r) + 0.007, s * (S - r)))
      T.fine(taperTube(line, () => 0.0085, { sides: 6 }), 'terraRidge')
      const board = [
        v3(e * (w / 2 + 0.004), 0.022 * horn, s * (S + 0.026 * horn)), v3(e * (w / 2 + 0.004), 0.004, s * (S + 0.016 * horn)),
        ...run.map((r) => v3(e * (w / 2 + 0.004), height(r) - 0.002, s * (S - r))),
      ]
      T.fine(taperTube(board, (t) => 0.0062 * Math.min(1, 0.35 + t * 5), { sides: 6, tall: 1.9 }), light ? 'cedar' : 'ryokanDark')
    }
    const tip = [[0, h, 0], [0.004, h + 0.026, 0], [0.013, h + 0.048, 0], [0.015, h + 0.07, 0], [0.006, h + 0.096, 0]].map(([a, b]) => [e * (w / 2 + 0.002 + a * horn), h + (b - h) * horn, 0])
    T.fine(taperTube(smoothLine(tip, 10), (t) => (0.0088 - 0.0074 * t) * horn, { sides: 6 }), 'ryokanDark')
    if (!panel) continue
    const face = new Shape([...run.map((r) => new Vector2(S - r - 0.004, Math.max(0, height(r) - 0.008))), ...run.slice(0, -1).reverse().map((r) => new Vector2(r - S + 0.004, Math.max(0, height(r) - 0.008)))])
    T.fine(new ExtrudeGeometry(face, { depth: 0.008, bevelEnabled: false }).translate(0, 0, -0.004).rotateY(HALF), 'cedar', [e * (w / 2 - 0.028), 0, 0])
    const slats = Math.max(4, Math.round(d / 0.036))
    for (let i = 1; i < slats; i += 1) {
      const lz = -S + (d / slats) * i
      const top = height(S - Math.abs(lz)) - 0.016
      if (top > 0.012) T.fine(box(0.004, top, 0.0045), 'cedarDeep', [e * (w / 2 - 0.022), top / 2, lz])
    }
    T.fine(box(0.006, 0.009, d * 0.8), 'cedarDeep', [e * (w / 2 - 0.021), 0.008, 0])
    T.fine(ball(0.011 * Math.max(0.7, horn), 8, 6), 'gilt', [e * (w / 2 - 0.02), h * 0.36, 0], [0, 0, 0], [0.5, 1.3, 1])
  }
}
const brassLantern = (F, [x, y, z], size = 1) => {
  F.fine(cyl(0.0012, 0.0012, 0.02, 4), 'ryokanDark', [x, y - 0.01, z])
  F.fine(ball(0.0125 * size, 9, 7), 'lamp', [x, y - 0.03, z], [0, 0, 0], [1, 1.25, 1])
  for (const dy of [-0.016, -0.044]) F.fine(cyl(0.0075 * size, 0.0075 * size, 0.004, 8), 'gilt', [x, y + dy, z])
}
// 一層木樓：透光的木格牆、四周外廊柱子、雕花雀替與木欄杆；open 為正面（+z）留出入口的寬度
function lannaStorey(T, y, w, d, h, { out = 0.075, open = 0, lanterns = true, glow = true } = {}) {
  T.add(box(w, h, d), 'cedar', [0, y + h / 2, 0])
  T.fine(box(w + out * 2 + 0.016, 0.014, d + out * 2 + 0.016), 'teak', [0, y + 0.002, 0])
  for (const [rot, span, depth] of [[0, w, d], [HALF, d, w], [Math.PI, w, d], [-HALF, d, w]]) {
    const F = placed(T, [0, y, 0], rot)
    const front = !rot && open
    const bays = Math.max(2, Math.round(span / 0.085))
    const bw = span / bays
    for (let i = 0; i < bays; i += 1) {
      const lx = -span / 2 + bw * (i + 0.5)
      const lit = glow && (i * 3 + Math.round(rot * 2)) % 5 !== 3
      F.fine(box(bw - 0.018, h * 0.62, 0.008), lit ? 'suiteLit' : 'cedarDeep', [lx, 0.014 + h * 0.36, depth / 2 + 0.002])
      for (const t of [-0.25, 0, 0.25]) F.fine(box(0.003, h * 0.62, 0.007), 'ryokanDark', [lx + t * bw, 0.014 + h * 0.36, depth / 2 + 0.005])
      F.fine(box(bw - 0.014, 0.004, 0.009), 'ryokanDark', [lx, 0.014 + h * 0.3, depth / 2 + 0.005])
    }
    F.fine(box(span + 0.01, 0.012, 0.014), 'ryokanDark', [0, h * 0.78, depth / 2 + 0.002])
    const [run, z] = [span + out * 2, depth / 2 + out]
    const posts = Math.max(2, Math.round(run / 0.13))
    for (let i = 0; i < posts + 1; i += 1) {
      const lx = -run / 2 + (run / posts) * i
      if (front && Math.abs(lx) < open / 2 - 0.004) continue
      F.fine(box(0.0135, h, 0.0135), 'cedarDeep', [lx, h / 2, z])
      F.fine(box(0.019, 0.01, 0.019), 'ryokanDark', [lx, 0.012, z])
      for (const s of [-1, 1]) if (Math.abs(lx + s * 0.02) < run / 2) F.strut([lx, h - 0.034, z], [lx + s * 0.022, h - 0.008, z], 0.0034, 'cedarDeep', false, 5)
      if (lanterns && i < posts && i % 2 === 0) brassLantern(F, [lx + run / posts / 2, h - 0.004, z - 0.02], 0.85)
    }
    F.fine(box(run + 0.016, 0.014, 0.016), 'cedarDeep', [0, h - 0.005, z])
    if (front) for (const s of [-1, 1]) cedarRail(F, [s * (run / 4 + open / 4), 0.01, z], run / 2 - open / 2, 0.05)
    else cedarRail(F, [0, 0.01, z], run, 0.05)
  }
}
// 面朝 +z 的石階：由 h 往下走到地面，兩側石墩
const villaSteps = (F, [x, z], w, h, y = 0, count = 4, run = 0.028) => withTag({ kind: 'steps' }, () => {
  for (let i = 0; i < count; i += 1) {
    const top = (h * (count - i)) / (count + 1)
    F.fine(box(w, top, run), i % 2 ? 'rockLight' : 'flagstone', [x, y + top / 2, z + run * (i + 0.5)])
  }
  for (const s of [-1, 1]) {
    F.fine(box(0.022, h * 0.62, run * count), 'parkRockLight', [x + s * (w / 2 + 0.011), y + h * 0.31, z + (run * count) / 2])
    F.fine(box(0.03, h * 0.62 + 0.022, 0.03), 'parkRock', [x + s * (w / 2 + 0.011), y + (h * 0.62 + 0.022) / 2, z + run * count])
    F.fine(cone(0.013, 0.02, 4), 'parkRock', [x + s * (w / 2 + 0.011), y + h * 0.62 + 0.032, z + run * count], [0, HALF / 2, 0])
  }
})

// 兩層主樓：粉牆底層與中央門廊、二樓環繞外廊、披簷加三段高低錯落的泰式屋頂；正面朝 +z、屋脊沿 x
function lannaHall(T, w = 1.08, d = 0.4) {
  const [H1, H2, base] = [0.19, 0.175, 0.03]
  T.add(box(w + 0.05, base, d + 0.05), 'parkRockLight', [0, base / 2, 0])
  T.add(box(w - 0.02, H1, d - 0.02), 'juraku', [0, base + H1 / 2, 0])
  for (const [rot, span, depth] of [[0, w, d], [HALF, d, w], [Math.PI, w, d], [-HALF, d, w]]) {
    const F = placed(T, [0, base, 0], rot)
    const bays = Math.round(span / 0.13)
    for (let i = 0; i < bays; i += 1) {
      const lx = -span / 2 + (span / bays) * (i + 0.5)
      if (rot % Math.PI === 0 && Math.abs(lx) < 0.21) continue
      F.fine(box(0.062, 0.088, 0.008), 'ryokanDark', [lx, 0.096, depth / 2 - 0.008])
      F.fine(box(0.03, 0.074, 0.009), 'suiteLit', [lx, 0.096, depth / 2 - 0.005])
      F.fine(box(0.003, 0.074, 0.011), 'ryokanDark', [lx, 0.096, depth / 2 - 0.005])
      for (const s of [-1, 1]) {
        F.fine(box(0.026, 0.086, 0.007), 'cedar', [lx + s * 0.034, 0.096, depth / 2 - 0.003], [0, s * 0.35, 0])
        for (let k = 0; k < 6; k += 1) F.fine(box(0.02, 0.0024, 0.009), 'cedarDeep', [lx + s * 0.034, 0.066 + k * 0.012, depth / 2 - 0.002], [0, s * 0.35, 0])
      }
      F.fine(box(0.082, 0.008, 0.018), 'lutetiaLight', [lx, 0.047, depth / 2 - 0.004])
    }
    F.fine(box(span + 0.004, 0.03, 0.01), 'parkRock', [0, 0.015, depth / 2 - 0.008])
    F.fine(box(span + 0.17, 0.02, 0.02), 'lutetiaLight', [0, H1 - 0.004, depth / 2 + 0.076])
    F.fine(box(span + 0.02, 0.014, 0.016), 'lutetiaLight', [0, H1 - 0.03, depth / 2 - 0.006])
  }
  // 前後兩面中央的門廊：雕花柱、敞開的木門與三盞吊燈
  for (const rot of [0, Math.PI]) {
    const F = placed(T, [0, base, 0], rot)
    F.add(box(0.44, 0.012, 0.09), 'teak', [0, -0.002, d / 2 + 0.045])
    F.fine(box(0.44, base - 0.006, 0.086), 'parkRockLight', [0, -base / 2 - 0.002, d / 2 + 0.044])
    F.fine(box(0.36, H1 * 0.76, 0.01), 'ryokanDark', [0, H1 * 0.4, d / 2 - 0.008])
    for (const lx of [-0.12, 0, 0.12]) {
      F.fine(box(0.096, H1 * 0.7, 0.012), 'suiteLit', [lx, H1 * 0.38, d / 2 - 0.007])
      for (const t of [-0.024, 0, 0.024]) F.fine(box(0.0028, H1 * 0.7, 0.015), 'cedarDeep', [lx + t, H1 * 0.38, d / 2 - 0.006])
      brassLantern(F, [lx, H1 - 0.014, d / 2 + 0.045])
    }
    for (const lx of [-0.21, -0.07, 0.07, 0.21]) {
      F.fine(cyl(0.0088, 0.0088, H1 - 0.02, 10), 'cedar', [lx, H1 / 2 - 0.006, d / 2 + 0.076])
      for (const ly of [0.014, 0.05, H1 - 0.04]) F.fine(cyl(0.013, 0.013, 0.01, 10), ly > 0.1 ? 'gilt' : 'cedarDeep', [lx, ly, d / 2 + 0.076])
      F.fine(box(0.05, 0.016, 0.012), 'cedarDeep', [lx, H1 - 0.022, d / 2 + 0.076])
    }
    for (const s of [-1, 1]) cedarRail(F, [s * 0.14, 0.004, d / 2 + 0.076], 0.14, 0.046)
  }
  const y2 = base + H1
  T.add(box(w + 0.15, 0.018, d + 0.15), 'lutetiaLight', [0, y2 + 0.002, 0])
  lannaStorey(T, y2 + 0.012, w, d, H2, { out: 0.066 })
  const y3 = y2 + H2 + 0.012
  withTiles('terra', 'terraRidge', () => skirtRoof(T, [0, y3 - 0.012, 0], w + 0.27, d + 0.27, 0.165, 0.085, { lift: 0.03, out: 0.015, pitch: 0.032 }))
  lannaRoof(T, [0, y3 + 0.048, 0], w - 0.02, d - 0.03, 0.27, { horn: 0.95 })
  lannaRoof(T, [0, y3 + 0.066, 0], w * 0.76, d + 0.016, 0.325, { horn: 1.05, panel: false })
  lannaRoof(T, [0, y3 + 0.09, 0], w * 0.48, d + 0.054, 0.375, { horn: 1.2 })
}

// 尖塔大廳：石台基、環廊、十字交叉的雙層泰式屋頂、三重方形塔簷與金色尖頂；大門朝 +z
function spireHall(T, base = 0.05) {
  const [w, h] = [0.44, 0.175]
  T.add(rbox(w + 0.25, base, w + 0.25, 0.008), 'parkRockLight', [0, base / 2, 0])
  for (const s of [-1, 1]) for (const [sw, sd, sx, sz] of [[w + 0.256, 0.006, 0, s * (w / 2 + 0.126)], [0.006, w + 0.256, s * (w / 2 + 0.126), 0]]) T.fine(box(sw, 0.01, sd), 'parkRock', [sx, base * 0.5, sz])
  lannaStorey(T, base, w, w, h, { out: 0.095, open: 0.2 })
  const y = base + h
  withTiles('terra', 'terraRidge', () => skirtRoof(T, [0, y - 0.012, 0], w + 0.31, w + 0.31, 0.17, 0.08, { lift: 0.035, out: 0.018, pitch: 0.032 }))
  for (const rot of [0, HALF]) {
    lannaRoof(T, [0, y + 0.03, 0], w + 0.2, 0.31, 0.2, { rot, horn: 0.9 })
    lannaRoof(T, [0, y + 0.066, 0], w + 0.02, 0.35, 0.245, { rot, horn: 1.05 })
  }
  // 塔身：三重瓦簷，越往上越小
  let ty = y + 0.25
  for (const [r, hh, neck] of [[0.155, 0.062, 0.09], [0.118, 0.052, 0.07], [0.084, 0.088, 0.05]]) {
    T.fine(box(r * 1.12, neck + 0.05, r * 1.12), 'cedar', [0, ty + neck / 2 - 0.02, 0])
    for (let k = 0; k < 4; k += 1) {
      const F = placed(T, [0, ty, 0], k * HALF)
      F.fine(box(r * 0.72, neck * 0.5, 0.006), 'suiteLit', [0, neck * 0.52, r * 0.56])
      for (const t of [-1.5, -0.5, 0.5, 1.5]) F.fine(box(0.0034, neck * 0.5, 0.009), 'ryokanDark', [t * r * 0.2, neck * 0.52, r * 0.56])
      F.fine(box(0.01, neck, 0.01), 'cedarDeep', [r * 0.55, neck / 2, r * 0.55])
    }
    ty += neck
    withTiles('terra', 'terraRidge', () => polyRoof(T, [0, ty, 0], 4, r, hh, { inner: r > 0.09 ? r * 0.5 : 0, lift: 0.024, out: 0.014, pitch: 0.026 }))
    ty += r > 0.09 ? hh - 0.008 : hh
  }
  for (const [r0, r1, hh] of [[0.014, 0.019, 0.02], [0.008, 0.013, 0.022]]) {
    T.fine(cyl(r0, r1, hh, 10), 'bronze', [0, ty + hh / 2 - 0.004, 0])
    ty += hh
  }
  T.fine(ball(0.0125, 10, 8), 'gilt', [0, ty, 0])
  T.fine(cone(0.0075, 0.12, 8), 'gilt', [0, ty + 0.062, 0])
  for (const k of [0.026, 0.044, 0.06]) T.fine(cyl(0.0085 - k * 0.05, 0.0085 - k * 0.05, 0.004, 8), 'bronze', [0, ty + k, 0])
  // 大門門廊：前伸的小屋頂、白色垂簾與吊燈
  const z = w / 2 + 0.115
  for (const s of [-1, 1]) {
    T.fine(cyl(0.0105, 0.0115, h + 0.02, 10), 'cedar', [s * 0.118, base + h / 2, z + 0.052])
    for (const ly of [0.012, h - 0.02]) T.fine(cyl(0.0155, 0.0155, 0.012, 10), ly > 0.1 ? 'gilt' : 'cedarDeep', [s * 0.118, base + ly, z + 0.052])
    T.fine(taperTube(smoothLine([[s * 0.1, base + h, z + 0.05], [s * 0.088, base + h * 0.66, z + 0.05], [s * 0.106, base + h * 0.42, z + 0.05], [s * 0.1, base + 0.012, z + 0.05]], 10), (t) => 0.008 + 0.011 * Math.abs(t - 0.6), { sides: 7 }), 'linen')
    brassLantern(T, [s * 0.05, base + h - 0.006, z + 0.02], 1.05)
  }
  T.add(box(0.3, base, 0.09), 'parkRockLight', [0, base / 2, z + 0.034])
  T.fine(box(0.27, 0.016, 0.018), 'cedarDeep', [0, base + h + 0.008, z + 0.052])
  brassLantern(T, [0, base + h - 0.002, z + 0.05], 1.25)
  lannaRoof(T, [0, y + 0.012, z - 0.01], 0.2, 0.34, 0.2, { rot: HALF, horn: 0.9 })
}

// 小別墅：臥房與面朝 +z 的前廊、日床、雙層屋頂（屋脊沿 z）
function gardenVilla(T) {
  const [w, d, h, base] = [0.32, 0.27, 0.15, 0.04]
  T.add(box(w + 0.08, base, d + 0.25), 'parkRockLight', [0, base / 2, 0.075])
  T.fine(box(w + 0.07, 0.01, d + 0.24), 'teak', [0, base + 0.002, 0.075])
  T.add(box(w, h, d), 'juraku', [0, base + h / 2, 0])
  for (const [rot, span, depth] of [[HALF, d, w], [Math.PI, w, d], [-HALF, d, w]]) {
    const F = placed(T, [0, base, 0], rot)
    for (const s of [-1, 1]) {
      const lx = s * span * 0.24
      F.fine(box(0.07, 0.08, 0.01), 'ryokanDark', [lx, 0.084, depth / 2])
      F.fine(box(0.058, 0.068, 0.013), 'suiteLit', [lx, 0.084, depth / 2])
      for (const t of [-0.015, 0, 0.015]) F.fine(box(0.0028, 0.068, 0.016), 'cedarDeep', [lx + t, 0.084, depth / 2])
    }
    for (const s of [-1, 1]) F.fine(box(0.014, h, 0.014), 'cedarDeep', [(s * span) / 2, h / 2, depth / 2])
    F.fine(box(span, 0.024, 0.008), 'cedarDeep', [0, 0.016, depth / 2])
  }
  const F = placed(T, [0, base, d / 2])
  F.fine(box(0.24, h * 0.78, 0.01), 'ryokanDark', [0, h * 0.42, 0])
  for (const s of [-1, 1]) F.fine(box(0.1, h * 0.7, 0.013), 'suiteLit', [s * 0.056, h * 0.42, 0])
  for (const t of [-0.085, -0.03, 0.03, 0.085]) F.fine(box(0.003, h * 0.7, 0.016), 'cedarDeep', [t, h * 0.42, 0])
  for (const s of [-1, 1]) {
    F.fine(box(0.014, h, 0.014), 'cedarDeep', [s * 0.178, h / 2, 0.18])
    cedarRail(placed(F, [s * 0.178, 0.006, 0.092], HALF), [0, 0, 0], 0.17, 0.045)
    cedarRail(F, [s * 0.125, 0.006, 0.18], 0.1, 0.045)
    brassLantern(F, [s * 0.1, h - 0.004, 0.13], 0.9)
  }
  F.fine(box(0.38, 0.013, 0.015), 'cedarDeep', [0, h - 0.004, 0.18])
  F.fine(rbox(0.11, 0.02, 0.06, 0.005), 'cedar', [-0.1, 0.018, 0.075])
  F.fine(rbox(0.104, 0.014, 0.054, 0.005), 'linen', [-0.1, 0.034, 0.075])
  for (const t of [-0.032, 0.005]) F.fine(rbox(0.026, 0.02, 0.012, 0.005), t < 0 ? 'rose' : 'dusty', [-0.1 + t, 0.05, 0.054], [-0.3, 0, 0])
  const y = base + h
  withTiles('terra', 'terraRidge', () => skirtRoof(T, [0, y - 0.012, 0.055], w + 0.17, d + 0.32, 0.12, 0.05, { lift: 0.025, out: 0.012, pitch: 0.032 }))
  lannaRoof(T, [0, y + 0.024, 0.055], d + 0.16, w - 0.02, 0.2, { rot: HALF, horn: 0.85 })
  lannaRoof(T, [0, y + 0.044, 0], d - 0.06, w + 0.022, 0.235, { rot: HALF, horn: 0.95 })
}

// 峇里島涼亭：石台基、四根雕花柱、日床、垂簾與四坡瓦頂；size 為半寬
function baleGazebo(T, r = 0.2) {
  T.add(rbox(r * 2.05, 0.044, r * 2.05, 0.006), 'parkRock', [0, 0.022, 0])
  T.fine(rbox(r * 1.86, 0.018, r * 1.86, 0.005), 'flagstone', [0, 0.05, 0])
  const [p, h, y] = [r * 0.76, 0.2, 0.058]
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    T.fine(box(0.026, 0.026, 0.026), 'parkRockLight', [sx * p, y + 0.012, sz * p])
    T.fine(cyl(0.0082, 0.0095, h, 9), 'cedar', [sx * p, y + h / 2, sz * p])
    T.fine(cyl(0.0125, 0.0125, 0.01, 9), 'gilt', [sx * p, y + h * 0.72, sz * p])
    T.fine(taperTube(smoothLine([[sx * (p - 0.014), y + h, sz * (p - 0.014)], [sx * (p - 0.022), y + h * 0.6, sz * (p - 0.022)], [sx * (p - 0.012), y + h * 0.42, sz * (p - 0.012)], [sx * (p - 0.016), y + 0.02, sz * (p - 0.016)]], 8), (t) => 0.0062 + 0.008 * Math.abs(t - 0.58), { sides: 6 }), 'linen')
  }
  for (const k of [0, 1, 2, 3]) placed(T, [0, 0, 0], k * HALF).fine(box(p * 2 + 0.03, 0.014, 0.013), 'cedarDeep', [0, y + h, p])
  T.fine(rbox(p * 1.55, 0.034, p * 1.35, 0.005), 'cedar', [0, y + 0.026, 0])
  T.fine(rbox(p * 1.5, 0.018, p * 1.3, 0.007), 'linen', [0, y + 0.05, 0])
  for (const [t, token] of [[-0.5, 'rose'], [-0.17, 'indigo'], [0.17, 'parkButter'], [0.5, 'dusty']]) T.fine(rbox(0.036, 0.03, 0.016, 0.007), token, [t * p * 1.4, y + 0.072, -p * 0.5], [-0.3, 0, 0])
  withTiles('terra', 'terraRidge', () => polyRoof(T, [0, y + h - 0.006, 0], 4, r * 1.24, 0.165, { lift: 0.028, out: 0.015, pitch: 0.03 }))
  const top = y + h + 0.152
  T.fine(cyl(0.013, 0.018, 0.02, 8), 'terraRidge', [0, top + 0.004, 0])
  T.fine(ball(0.014, 9, 7), 'bronze', [0, top + 0.024, 0])
  T.fine(cone(0.0075, 0.045, 7), 'bronze', [0, top + 0.054, 0])
}

// 茅草涼亭：一束束垂下的茅草頂與坐墊
function thatchHut(T, r = 0.19) {
  T.add(rbox(r * 2.02, 0.06, r * 2.02, 0.008), 'parkRock', [0, 0.03, 0])
  T.fine(rbox(r * 1.86, 0.01, r * 1.86, 0.004), 'teak', [0, 0.062, 0])
  const [p, y, h] = [r * 0.72, 0.066, 0.165]
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    T.fine(cyl(0.0088, 0.0105, h, 8), 'logWood', [sx * p, y + h / 2, sz * p])
    T.strut([sx * p, y + h * 0.7, sz * p], [sx * p * 0.62, y + h, sz * p], 0.004, 'logWood', false, 5)
  }
  T.fine(rbox(p * 1.6, 0.022, p * 1.4, 0.005), 'cedar', [0, y + 0.012, 0])
  T.fine(rbox(p * 1.5, 0.014, p * 1.3, 0.005), 'linen', [0, y + 0.028, 0])
  for (const [dx, dz, token] of [[-0.07, -0.05, 'rose'], [-0.025, -0.055, 'parkButter'], [0.025, -0.055, 'dusty'], [0.07, -0.05, 'truckTeal']]) T.fine(rbox(0.036, 0.03, 0.016, 0.007), token, [dx, y + 0.048, dz], [-0.3, 0, 0])
  // 茅草：四坡圓角的底，再蓋上三圈一束束的草
  const [ry, rh, R] = [y + h - 0.02, 0.2, r * 1.42]
  const roof = (t) => R * (1 - t) ** 0.92 + 0.012
  T.fine(new LatheGeometry(Array.from({ length: 12 }, (_, i) => new Vector2(roof(i / 11), (i / 11) * rh)), 20), 'straw', [0, ry, 0])
  T.fine(cyl(R * 0.98, R * 0.9, 0.012, 20), 'bambooDeep', [0, ry - 0.002, 0])
  for (const [t0, t1, n] of [[-0.1, 0.24, 92], [0.1, 0.44, 80], [0.3, 0.64, 64], [0.5, 0.97, 44]]) for (let i = 0; i < n; i += 1) {
    const a = ((i + ((i * 7) % 5) * 0.12) / n) * Math.PI * 2
    const [r0, r1] = [roof(Math.max(0, t0)) + (t0 < 0 ? 0.01 : 0.008), roof(t1) + 0.004]
    const low = ry + (t0 - ((i * 3) % 4) * 0.012) * rh
    T.strut([Math.cos(a) * r0, low, Math.sin(a) * r0], [Math.cos(a) * r1, ry + t1 * rh, Math.sin(a) * r1], 0.0056, i % 4 ? 'straw' : i % 8 ? 'thatchGold' : 'bamboo', false, 4)
  }
  T.fine(cyl(0.016, 0.026, 0.028, 9), 'bambooDeep', [0, ry + rh + 0.004, 0])
  T.fine(ball(0.013, 8, 6), 'logDeep', [0, ry + rh + 0.026, 0])
  T.fine(cone(0.006, 0.03, 6), 'logDeep', [0, ry + rh + 0.046, 0])
}

// 峇里島分離門（candi bentar）：左右兩半鏡射，內側平直、外側一階階往外降；F 的 x 為門的左右，gap 為中間的通道
function splitGate(F, gap = 0.15, h = 0.36) {
  for (const s of [-1, 1]) {
    const levels = 8
    let y = 0
    for (let i = 0; i < levels; i += 1) {
      const t = i / levels
      const [w, d, hh] = [0.185 * (1 - t * 0.8), 0.13 * (1 - t * 0.62), (h / levels) * (1.22 - t * 0.44)]
      const x = s * (gap / 2 + w / 2)
      F.add(box(w, hh, d), i === 1 || i === 2 || i === 4 ? 'parkRock' : 'balineseStone', [x, y + hh / 2, 0])
      F.fine(box(w + 0.012, 0.0095, d + 0.014), 'parkRockLight', [x + s * 0.006, y + hh - 0.004, 0])
      if (i === 1 || i === 2 || i === 4) for (const f of [-1, 1]) {
        F.fine(box(w * 0.62, hh * 0.64, 0.006), 'terraDeep', [x, y + hh * 0.46, f * (d / 2)])
        F.fine(box(w * 0.2, hh * 0.36, 0.01), 'parkRockLight', [x, y + hh * 0.46, f * (d / 2)])
      }
      // 每一階外側的火焰形翹角
      const ex = s * (gap / 2 + w - 0.004)
      for (const f of [-1, 1]) F.fine(cone(0.0095 * (1 - t * 0.4), 0.034 * (1 - t * 0.4), 4), 'balineseStone', [ex, y + hh + 0.013, f * (d / 2 - 0.008)], [0, HALF / 2, -s * 0.25])
      y += hh
    }
    F.fine(cone(0.014, 0.05, 4), 'balineseStone', [s * (gap / 2 + 0.015), y + 0.022, 0], [0, HALF / 2, 0])
    F.fine(ball(0.0065, 6, 5), 'parkRockLight', [s * (gap / 2 + 0.015), y + 0.05, 0])
  }
}
// 泰式長尾船：細長木船身、高翹船頭綁彩帶、條紋遮篷與船尾引擎；有 drive 時沿 x 開過海面
const longtail = tagged('vehicle', function longtail(L, [x, y, z], angle, drive = null, ms = 30000) {
  const B = drive ? L.rig([x, y, z], { type: 'drive', dir: [Math.cos(angle), -Math.sin(angle)], min: drive[0], max: drive[1], ms }) : placed(L, [x, y, z])
  const V = placed(B, [0, 0, 0], angle)
  const side = new Shape().moveTo(-0.17, 0.034)
  side.quadraticCurveTo(-0.13, 0.002, -0.03, 0).lineTo(0.06, 0.002)
  side.quadraticCurveTo(0.16, 0.012, 0.215, 0.098).lineTo(0.205, 0.1)
  side.quadraticCurveTo(0.14, 0.04, 0.05, 0.03).lineTo(-0.05, 0.028)
  side.quadraticCurveTo(-0.12, 0.028, -0.17, 0.034)
  V.fine(new ExtrudeGeometry(side, { depth: 0.046, bevelEnabled: true, bevelThickness: 0.009, bevelSize: 0.004, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, -0.023), 'cedar')
  V.fine(box(0.19, 0.004, 0.044), 'straw', [-0.02, 0.033, 0])
  for (const s of [-1, 1]) V.fine(box(0.2, 0.008, 0.006), 'cedarDeep', [-0.02, 0.037, s * 0.028])
  for (const lx of [-0.09, -0.02, 0.05]) for (const s of [-1, 1]) V.fine(cyl(0.0024, 0.0024, 0.056, 5), 'teak', [lx, 0.062, s * 0.025])
  for (let i = 0; i < 6; i += 1) V.fine(box(0.0275, 0.005, 0.066), i % 2 ? 'linen' : 'rose', [-0.0885 + i * 0.0275, 0.092, 0])
  // 船頭三色彩帶與花圈
  ;['carRed', 'parkButter', 'truckTeal'].forEach((token, i) => {
    V.fine(cyl(0.0085, 0.0085, 0.006, 8), token, [0.186 + i * 0.0045, 0.068 + i * 0.0075, 0], [0, 0, -0.55], [1, 1, 1.7])
    V.fine(taperTube([v3(0.188, 0.07, 0.012), v3(0.186 - i * 0.004, 0.05, 0.017), v3(0.184 - i * 0.007, 0.032 - i * 0.004, 0.015)], () => 0.0022, { sides: 4 }), token)
  })
  V.fine(rbox(0.022, 0.018, 0.018, 0.004), 'slate', [-0.15, 0.05, 0])
  V.strut([-0.15, 0.048, 0], [-0.235, 0.008, 0], 0.0026, 'slate', false, 5)
})
// 沙灘上的茅草傘
const thatchParasol = tagged('prop', function thatchParasol(L, [x, z], y) {
  L.fine(cyl(0.0042, 0.005, 0.13, 7), 'palmTrunk', [x, y + 0.065, z])
  L.fine(cone(0.074, 0.046, 14), 'straw', [x, y + 0.143, z])
  for (let i = 0; i < 26; i += 1) {
    const a = (i / 26) * Math.PI * 2
    L.strut([x + Math.cos(a) * 0.08, y + 0.112 - (i % 3) * 0.003, z + Math.sin(a) * 0.08], [x + Math.cos(a) * 0.006, y + 0.17, z + Math.sin(a) * 0.006], 0.004, i % 3 ? 'straw' : 'thatchGold', false, 4)
  }
  L.fine(ball(0.008, 7, 5), 'bambooDeep', [x, y + 0.171, z])
})

function tropicalHotel(b) {
  const L = plinth(b, '東南亞式特色住宿', 3.6, 1.4, { ornate: 0 })
  b.outline = 'soft'
  const [G, T, S, O] = [0.012, 0.1, 0.018, 0.028] // 草地、石板露台、沙灘與海面的高度
  const [E, R] = [1.35, 0.3] // 圍牆位置與轉角半徑
  const arc = (cx, cz, r, from, to, n = 6) => Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n
    return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]
  })
  const G2 = -0.06 // +x 邊石門的中心

  // ---- 地面：圍牆外的草坪、園內石板路、抬高的露台 ----
  L.fine(roundedSlab(3.48, 0.28, G), 'lawn')
  const terrace = [[-1.24, -1.24], [0.76, -1.24], [0.76, -0.3], [0.66, -0.17], [0.66, 0.42], [0.55, 0.42], [0.55, 0.25], [-0.33, 0.25], [-0.33, 0.5], [-0.56, 0.5], [-0.56, 1.2], [-1.24, 1.2]]
  L.add(flatSlab(terrace, T), 'flagstone')
  const rimLine = offsetPolygon(terrace, 0.004)
  L.fine(flatSlab(rimLine, T - 0.024), 'parkRock')
  // 泳池與蓮花池
  const [PX, PZ, PW, PD] = [0.11, 0.05, 0.82, 0.4] // 泳池中心與長寬：三邊是露台，朝海的一邊（+z）為溢流邊，和蓮花池完全分開
  const inPool = (x, z, extra = 0) => Math.abs(x - PX) < PW / 2 + extra && Math.abs(z - PZ) < PD / 2 + extra
  const HUT = [[0.82, -0.34], [1.04, -0.29], [1.22, -0.42], [1.25, -0.8], [1.23, -1.1], [1.08, -1.24], [0.88, -1.22], [0.81, -0.95], [0.79, -0.62]]
  const BACK = [[-0.5, -1.18], [-0.16, -1.2], [-0.12, -0.98], [-0.15, -0.72], [-0.32, -0.66], [-0.5, -0.72], [-0.54, -0.96]]
  const [inHut, inBack, inTerrace] = [smoothLoop(HUT), smoothLoop(BACK), terrace].map(insideOf)
  const W = 0.02 // 蓮花池水面
  L.fine(gardenSlab(HUT, 0.004), 'parkRock', [0, G - 0.002, 0])
  L.fine(gardenSlab(HUT, 0.005), 'jadePond', [0, W - 0.005, 0])
  L.fine(gardenSlab(BACK, 0.006), 'jadePond', [0, T - 0.001, 0])
  rockEdge(placed(L, [0, G - 0.004, 0]), HUT, 0.055, 0.022, (x, z) => inTerrace(x, z) || Math.hypot(x - 1.02, z + 0.84) < 0.2)
  rockEdge(placed(L, [0, T - 0.006, 0]), BACK, 0.055, 0.02, (x, z) => Math.abs(z + 0.93) < 0.1)
  // 園內石板路：大門通往露台石階
  const paths = [[0.78, 1.7, G2 - 0.12, G2 + 0.12]]
  for (const [x0, x1, z0, z1] of paths) L.fine(box(x1 - x0, 0.004, z1 - z0), 'joint', [(x0 + x1) / 2, G + 0.001, (z0 + z1) / 2])
  for (const [x0, x1, z0, z1] of paths) flagstones(L, (x, z) => x > x0 && x < x1 && z > z0 && z < z1, [x0, x1, z0, z1], G + 0.003)
  // 露台鋪面：避開房子、水池
  const blocks = [[-1.09, -0.7, -0.85, 0.21], [0.02, 0.66, -1.14, -0.5], [-1.08, -0.68, 0.72, 1.04]]
  const open = (x, z) => inTerrace(x, z) && !inPool(x, z, 0.035) && !inBack(x, z) && !blocks.some(([x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1)
  flagstones(L, open, [-1.2, 0.76, -1.2, 1.2], T + 0.001)

  // ---- 沙灘與大海：海岸線彎成一個小海灣，由淺到深三層海水，岸邊一道白浪 ----
  const M = 1.74
  const shore = smoothLine([[-M, 0, 1.38], [-1.3, 0, 1.36], [-0.9, 0, 1.32], [-0.62, 0, 1.16], [-0.35, 0, 0.92], [0, 0, 0.8], [0.4, 0, 0.8], [0.7, 0, 0.95], [1, 0, 1.12], [1.35, 0, 1.17], [M, 0, 1.12]], 60).map(({ x, z }) => [x, z])
  const front = [...arc(M - 0.28, M - 0.28, 0.28, 0, HALF), ...arc(-M + 0.28, M - 0.28, 0.28, HALF, Math.PI)]
  const seaFrom = (dz, wave = 0) => [...shore.map(([x, z]) => [x, Math.min(z + dz + Math.sin(x * 9 + dz * 20) * wave, M - 0.3)]), ...front]
  // 每一層往外多 1／1000，底座邊緣的側面才不會重疊閃爍
  const layer = (points, k) => points.map(([x, z]) => [x * (1 + k * 0.0008), z * (1 + k * 0.0008)])
  L.fine(flatSlab(layer([[-M, 1.22], [-1.2, 1.2], [-0.6, 0.28], [0.64, 0.2], [0.78, 0.44], [1.2, 0.86], [M, 0.98], ...front], 1), S), 'beachSand')
  L.fine(flatSlab(layer(seaFrom(-0.05, 0.008), 2), S + 0.002), 'wetSand')
  L.fine(flatSlab(layer(seaFrom(0, 0.006), 3), S + 0.004), 'parkFoam')
  L.fine(flatSlab(layer(seaFrom(0.022, 0.009), 4), S + 0.006), 'seaShallow')
  L.fine(flatSlab(layer(seaFrom(0.15, 0.02), 5), S + 0.008), 'seaMid')
  L.fine(flatSlab(layer(seaFrom(0.33, 0.03), 6), O), 'seaDeep')
  // 幾道往岸邊推的細浪
  for (const [dz, y, from, to] of [[0.09, S + 0.0065, 6, 24], [0.085, S + 0.0065, 30, 52], [0.22, S + 0.0085, 14, 32], [0.24, S + 0.0085, 38, 55]]) L.fine(taperTube(shore.slice(from, to).map(([x, z]) => v3(x, y, z + dz + Math.sin(x * 11) * 0.008)), (t) => 0.0006 + 0.0034 * Math.sin(t * Math.PI), { sides: 5 }), 'parkFoam')

  // ---- 無邊際泳池：三邊石砌池邊、看得見池底方格的水面，朝海的一邊讓水滿出來、沿池壁流進下方的集水槽 ----
  const P = placed(L, [PX, 0, PZ])
  const [hx, hz] = [PW / 2, PD / 2]
  P.add(box(PW + 0.02, T + 0.011, PD + 0.01), 'poolStep', [0, (T + 0.011) / 2, 0.005])
  P.fine(box(PW, T + 0.0135, PD), 'poolTile', [0, (T + 0.0135) / 2, 0])
  P.fine(box(PW - 0.018, T + 0.015, PD + 0.007), 'resortPool', [0, (T + 0.015) / 2, 0.0125])
  for (const s of [-1, 1]) for (let i = 0; i < 6; i += 1) P.fine(box(0.04, 0.014, PD / 6 - 0.003), i % 2 ? 'poolCoping' : 'limestone', [s * (hx + 0.02), T + 0.007, -hz + (PD / 6) * (i + 0.5)])
  for (let i = 0; i < 13; i += 1) P.fine(box((PW + 0.08) / 13 - 0.003, 0.014, 0.04), i % 2 ? 'poolCoping' : 'limestone', [-hx - 0.04 + ((PW + 0.08) / 13) * (i + 0.5), T + 0.007, -hz - 0.02])
  // 溢流邊：貼著池壁落下的水簾與集水槽
  for (let i = 0; i < 74; i += 1) {
    const x = -hx + 0.014 + ((PW - 0.028) / 73) * i
    const out = 0.004 + ((i * 7) % 5) * 0.0011
    P.fine(taperTube([v3(x, T + 0.0135, hz + 0.012), v3(x, T, hz + 0.018 + out), v3(x, 0.034, hz + 0.02 + out)], () => 0.0036, { sides: 4 }), i % 3 ? 'poolStep' : 'parkFoam')
    if (i % 3 === 0) P.fine(ball(0.0075 + (i % 4) * 0.0012, 6, 4), 'parkFoam', [x, 0.035, hz + 0.034], [0, 0, 0], [1.3, 0.55, 1])
  }
  P.fine(box(PW + 0.05, 0.034, 0.062), 'seaShallow', [0, 0.017, hz + 0.03])
  P.fine(box(PW + 0.07, 0.042, 0.016), 'limestone', [0, 0.021, hz + 0.066])
  for (const s of [-1, 1]) P.fine(box(0.018, 0.042, 0.07), 'limestone', [s * (hx + 0.028), 0.021, hz + 0.038])
  // 右端一階階走進水裡的階梯，越靠近池邊越淺，旁邊有扶手
  ;['poolShallow', 'poolMid', 'poolStep'].forEach((token, k) => P.fine(box(0.042, 0.001, PD - 0.17), token, [hx - 0.118 + k * 0.045, T + 0.0155 + k * 0.0003, -0.04]))
  P.fine(taperTube(smoothLine([[hx + 0.03, T + 0.01, -0.04], [hx + 0.03, T + 0.062, -0.04], [hx + 0.01, T + 0.07, -0.04], [hx - 0.1, T + 0.044, -0.04], [hx - 0.11, T + 0.012, -0.04]], 18), () => 0.0036, { sides: 7 }), 'steel')
  // 後側池邊的下水扶梯：兩支彎管與兩階踏板
  for (const s of [-1, 1]) P.fine(taperTube(smoothLine([[-0.2 + s * 0.026, T + 0.01, -hz - 0.03], [-0.2 + s * 0.026, T + 0.058, -hz - 0.026], [-0.2 + s * 0.026, T + 0.066, -hz], [-0.2 + s * 0.026, T + 0.05, -hz + 0.022], [-0.2 + s * 0.026, T + 0.012, -hz + 0.024]], 18), () => 0.0036, { sides: 7 }), 'steel')
  for (const h of [0.02, 0.036]) P.fine(box(0.052, 0.004, 0.012), 'steel', [-0.2, T + h, -hz + 0.024])
  // 泳池裡與海裡戲水的人、漂著的泳圈
  for (const [x, y, z, token] of [[0.0, T + 0.015, 0.1, 'rose'], [0.2, T + 0.015, 0.0, 'indigo'], [0.16, S + 0.007, 0.97, 'berrySoft'], [0.36, S + 0.007, 1.0, 'monk']]) {
    L.fine(ball(0.0125, 9, 7), 'cream', [x, y + 0.021, z])
    L.fine(ball(0.0128, 9, 7), 'cedarDeep', [x, y + 0.025, z - 0.002])
    L.fine(ball(0.017, 9, 6), token, [x, y + 0.003, z], [0, 0, 0], [1.1, 0.7, 0.8])
    L.fine(new TorusGeometry(0.031, 0.0014, 4, 22).rotateX(HALF), 'parkFoam', [x, y + 0.001, z])
  }
  L.fine(new TorusGeometry(0.026, 0.0095, 8, 20).rotateX(HALF), 'rose', [-0.16, T + 0.02, -0.02])
  for (let k = 0; k < 6; k += 1) L.fine(ball(0.0068, 6, 5), 'linen', [-0.16 + Math.cos(k * 1.047) * 0.026, T + 0.0252, -0.02 + Math.sin(k * 1.047) * 0.026], [0, 0, 0], [1, 0.8, 1])
  // 蓮花池：右後角的茅草亭四周與主樓迴廊底下
  lotusPads(L, W, [[0.88, -0.44, 0.026], [0.95, -0.38, 0.021], [1.05, -0.4, 0.028], [1.14, -0.46, 0.022], [0.86, -0.56, 0.022], [1.12, -0.56, 0.02], [1.02, -0.5, 0.02]], [[0.93, -0.46, 1], [1.09, -0.43, 1.1]])
  lotusPads(L, T + 0.005, [[-0.42, -0.76, 0.022], [-0.24, -0.76, 0.024], [-0.4, -1.12, 0.022], [-0.24, -1.1, 0.02]], [[-0.3, -0.74, 0.9]])
  for (const [cx, cz, rx, rz, y, list] of [[1.02, -0.45, 0.11, 0.05, W, [[0, 1], [0.5, 1]]], [-0.33, -0.79, 0.12, 0.05, T + 0.005, [[0.2, 1], [0.7, -1]]]]) list.forEach(([phase, dir], i) => {
    const K = L.rig([cx, y + 0.003, cz], { type: 'swim', cx, cz, rx, rz, phase, dir })
    K.fine(ball(0.0085, 7, 5), i ? 'monk' : 'linen', [0, 0, 0], [0, 0, 0], [0.75, 0.42, 2])
    K.fine(ball(0.004, 5, 4), 'monk', [0, 0.0024, 0.006], [0, 0, 0], [1, 0.5, 1.4])
    K.fine(cone(0.006, 0.014, 4), i ? 'monk' : 'linen', [0, 0, -0.021], [HALF, 0, 0], [1, 1, 0.35])
  })

  // ---- 建築 ----
  lannaHall(placed(L, [-0.89, T, -0.32], HALF))
  spireHall(placed(L, [0.34, T, -0.82]))
  gardenVilla(placed(L, [-0.96, T, 0.88], HALF))
  baleGazebo(placed(L, [0.99, G, 0.72]), 0.18)
  thatchHut(placed(L, [1.02, G, -0.84]))
  villaSteps(placed(L, [-0.89, T, -0.32], HALF), [0, 0.29], 0.2, 0.03, 0, 2, 0.024)
  villaSteps(placed(L, [-0.89, T, -0.32], -HALF), [0, 0.29], 0.2, 0.03, 0, 2, 0.024)
  villaSteps(placed(L, [0.34, T, -0.82]), [0, 0.415], 0.2, 0.05, 0, 3, 0.026)
  villaSteps(placed(L, [-0.96, T, 0.88], HALF), [0, 0.336], 0.13, 0.04, 0, 2, 0.026)
  villaSteps(placed(L, [-0.445, S, 0.5]), [0, 0], 0.15, T - S, 0, 4, 0.03)
  villaSteps(placed(L, [0.66, G, G2], HALF), [0, 0], 0.19, T - G, 0, 4, 0.03)
  // 主樓到尖塔大廳的跨水迴廊、主樓到小別墅的短廊
  const gallery = (F, w, d, h) => {
    F.add(box(w, 0.012, d), 'teak', [0, 0.03, 0])
    const posts = Math.round(w / 0.13)
    for (let i = 0; i <= posts; i += 1) for (const s of [-1, 1]) F.fine(box(0.012, h, 0.012), 'cedarDeep', [-w / 2 + 0.008 + ((w - 0.016) / posts) * i, h / 2, s * (d / 2 - 0.006)])
    for (const s of [-1, 1]) {
      cedarRail(F, [0, 0.036, s * (d / 2 - 0.006)], w - 0.02, 0.042)
      F.fine(box(w, 0.012, 0.014), 'cedarDeep', [0, h, s * (d / 2 - 0.006)])
    }
    for (let i = 0; i < posts; i += 1) brassLantern(F, [-w / 2 + (w / posts) * (i + 0.5), h, 0], 0.85)
    lannaRoof(F, [0, h - 0.004, 0], w + 0.05, d + 0.1, 0.085, { horn: 0.5 })
  }
  gallery(placed(L, [-0.335, T, -0.93]), 0.58, 0.13, 0.16)
  gallery(placed(L, [-0.98, T, 0.46], HALF), 0.3, 0.13, 0.13)

  // ---- 木棧碼頭：從沙灘伸進海裡，盡頭是一座平台 ----
  const [JX, J0, J1, JY] = [-0.445, 0.9, 1.6, 0.062]
  withTag({ kind: 'steps' }, () => {
    L.fine(box(0.13, 0.036, 0.034), 'cedar', [JX, S + 0.012, J0 - 0.017])
    for (let i = 0; i < 28; i += 1) L.fine(box(0.13, 0.009, 0.0225), i % 3 ? 'bridgeWood' : 'teak', [JX, JY, J0 + 0.0125 + i * 0.025])
    for (let i = 0; i < 9; i += 1) L.fine(box(0.34, 0.0092, 0.0225), i % 3 ? 'bridgeWood' : 'teak', [JX, JY + 0.0005, J1 - 0.2 + 0.0125 + i * 0.025])
    for (const s of [-1, 1]) L.fine(box(0.01, 0.012, J1 - J0), 'cedarDeep', [JX + s * 0.05, JY - 0.009, (J0 + J1) / 2])
    for (let i = 0; i < 5; i += 1) for (const s of [-1, 1]) {
      const z = J0 + 0.02 + i * 0.12
      L.fine(cyl(0.0068, 0.0075, 0.1, 7), 'cedarDeep', [JX + s * 0.068, 0.056, z])
      if (i) L.fine(taperTube(smoothLine([[JX + s * 0.068, 0.098, z - 0.12], [JX + s * 0.068, 0.086, z - 0.06], [JX + s * 0.068, 0.098, z]], 6), () => 0.0018, { sides: 4 }), 'linen')
    }
    for (const sx of [-1, 1]) for (const z of [J1 - 0.18, J1 + 0.01]) {
      L.fine(cyl(0.0068, 0.0075, 0.14, 7), 'cedarDeep', [JX + sx * 0.165, 0.076, z])
      L.fine(ball(0.0105, 8, 6), 'lamp', [JX + sx * 0.165, 0.154, z])
    }
  })
  sunbed(L, [JX - 0.09, 1.5], HALF, JY + 0.005)
  longtail(L, [JX + 0.24, S + 0.004, 1.3], HALF)
  longtail(L, [0.7, O - 0.004, 1.52], 0, [-0.62, 0.62])
  // ---- 沙灘：躺椅與茅草傘、衝浪板、沙堡、沙灘球、貝殼與火把 ----
  for (const x of [-0.05, 0.06, 0.32, 0.43]) sunbed(L, [x, 0.55], HALF, S)
  for (const x of [0.005, 0.375]) thatchParasol(L, [x, 0.52], S)
  ;[['berrySoft', 0.7], ['truckTeal', 0.745], ['parkButter', 0.79]].forEach(([token, x], i) => withTag({ kind: 'prop' }, () => {
    L.fine(ball(0.02, 10, 10), token, [x, S + 0.062, 0.92 - i * 0.012], [-0.12, 0, 0.04 * (i - 1)], [0.85, 3.4, 0.24])
    L.fine(box(0.003, 0.1, 0.0105), 'linen', [x, S + 0.062, 0.92 - i * 0.012], [-0.12, 0, 0.04 * (i - 1)])
  }))
  withTag({ kind: 'prop' }, () => {
    const [cx, cz] = [0.2, 0.7]
    L.fine(cyl(0.034, 0.042, 0.016, 12), 'wetSand', [cx, S + 0.008, cz])
    for (let i = 0; i < 4; i += 1) {
      const [x, z] = [cx + Math.cos(i * HALF + 0.78) * 0.026, cz + Math.sin(i * HALF + 0.78) * 0.026]
      L.fine(cyl(0.008, 0.0095, 0.03, 8), 'beachSand', [x, S + 0.027, z])
      L.fine(cone(0.0098, 0.014, 8), 'wetSand', [x, S + 0.049, z])
    }
    L.fine(cyl(0.011, 0.014, 0.044, 9), 'beachSand', [cx, S + 0.034, cz])
    L.fine(cone(0.013, 0.018, 9), 'wetSand', [cx, S + 0.065, cz])
    L.fine(box(0.012, 0.007, 0.0014), 'carRed', [cx + 0.006, S + 0.084, cz])
    L.fine(cyl(0.0008, 0.0008, 0.02, 4), 'teak', [cx, S + 0.08, cz])
    for (let k = 0; k < 6; k += 1) L.fine(new SphereGeometry(0.0155, 5, 10, (k / 6) * Math.PI * 2, Math.PI / 3), ['linen', 'berrySoft', 'linen', 'parkButter', 'linen', 'truckTeal'][k], [-0.16, S + 0.0155, 0.66], [0.5, 0, 0.4])
  })
  for (const [x, z, k] of [[0.52, 0.76, 0], [-0.24, 0.78, 1], [0.1, 0.76, 2], [0.62, 0.7, 1], [-1.0, 1.28, 0], [1.3, 1.08, 2]]) {
    if (k) L.fine(ball(0.008, 7, 5), k > 1 ? 'blossom' : 'linen', [x, S + 0.003, z], [0, x * 7, 0], [1.2, 0.6, 1])
    else for (let i = 0; i < 5; i += 1) L.fine(cone(0.0048, 0.018, 4), 'monk', [x + Math.cos(i * 1.257) * 0.008, S + 0.003, z + Math.sin(i * 1.257) * 0.008], [HALF, 0, -i * 1.257 - HALF], [1, 1, 0.5])
  }
  for (const [x, z] of [[-0.26, 0.55], [0.6, 0.52], [-0.33, 0.78]]) withTag({ kind: 'prop' }, () => {
    L.fine(cyl(0.0032, 0.0042, 0.11, 6), 'bamboo', [x, S + 0.055, z])
    L.fine(cyl(0.0095, 0.0055, 0.018, 8), 'bambooDeep', [x, S + 0.114, z])
    L.fine(ball(0.0085, 7, 6), 'lamp', [x, S + 0.128, z], [0, 0, 0], [0.8, 1.5, 0.8])
  })
  // 海灣兩端的礁石與浪花
  withTag({ kind: 'prop' }, () => {
    for (const [x, z, k] of [[1.42, 1.3, 0.05], [1.5, 1.24, 0.036], [1.36, 1.36, 0.028], [-1.5, 1.5, 0.046], [-1.42, 1.55, 0.032], [-1.57, 1.44, 0.03], [1.05, 1.24, 0.028]]) {
      L.fine(cyl(k * 1.75, k * 1.75, 0.003, 14), 'parkFoam', [x, O + 0.0005, z])
      L.fine(ball(k, 8, 6), k > 0.034 ? 'taihu' : 'balineseStone', [x, O + k * 0.45, z], [0.4, x * 9, 0.2], [1.2, 1, 1])
    }
  })

  // ---- 圍牆與分離門 ----
  const wall = (points) => points.forEach((p, i) => {
    if (!i) return
    const q = points[i - 1]
    const w = Math.hypot(p[0] - q[0], p[1] - q[1])
    const F = placed(L, [(p[0] + q[0]) / 2, G, (p[1] + q[1]) / 2], -Math.atan2(p[1] - q[1], p[0] - q[0]))
    F.add(box(w + 0.01, 0.1, 0.036), 'parkRock', [0, 0.05, 0])
    F.fine(box(w + 0.016, 0.012, 0.052), 'parkRockLight', [0, 0.104, 0])
    F.fine(box(w + 0.012, 0.018, 0.044), 'balineseStone', [0, 0.009, 0])
    const count = Math.max(1, Math.round(w / 0.07))
    for (let k = 0; k < count; k += 1) for (const s of [-1, 1]) F.fine(box((w / count) * 0.7, 0.022, 0.003), k % 2 ? 'balineseStone' : 'parkRockLight', [-w / 2 + (w / count) * (k + 0.5), k % 2 ? 0.044 : 0.068, s * 0.0185])
  })
  const pier = ([x, z]) => {
    L.add(box(0.062, 0.14, 0.062), 'balineseStone', [x, G + 0.07, z])
    for (const [w, y] of [[0.076, 0.012], [0.078, 0.112], [0.062, 0.146]]) L.fine(box(w, 0.014, w), 'parkRockLight', [x, G + y, z])
    L.fine(cone(0.026, 0.034, 4), 'balineseStone', [x, G + 0.168, z], [0, HALF / 2, 0])
  }
  const gateHalf = 0.265
  wall([[-E, 1.08], ...arc(-E + R, -E + R, R, Math.PI, Math.PI * 1.5), ...arc(E - R, -E + R, R, -HALF, 0), [E, G2 - gateHalf]])
  wall([[E, G2 + gateHalf], [E, 0.86]])
  for (const p of [[-E, 1.08], [-E, 0.6], [-E, 0.12], [-E, -0.45], [-E, -E + R], [-E + R, -E], [-0.35, -E], [0.35, -E], [E - R, -E], [E, -E + R], [E, -0.68], [E, 0.5], [E, 0.86]]) pier(p)
  splitGate(placed(L, [E, G, G2], HALF), 0.16)
  for (const s of [-1, 1]) guardLion(placed(L, [0, G, 0]), [E + 0.13, G2 + s * 0.185], HALF)

  // ---- 池畔：躺椅、陽傘、陶甕與石燈 ----
  for (const [x, z, a] of [[-0.42, 0.2, 0.25], [-0.44, 0.12, 0.25], [0.0, -0.3, HALF], [-0.09, -0.3, HALF], [-0.4, -0.12, 0.6]]) sunbed(L, [x, z], a, T)
  for (const [x, z] of [[-0.45, 0.3], [-0.045, -0.24], [-0.43, -0.22]]) withTag({ kind: 'prop' }, () => {
    L.fine(cyl(0.003, 0.003, 0.14, 6), 'teak', [x, T + 0.07, z])
    L.fine(cyl(0.016, 0.019, 0.008, 10), 'parkRockLight', [x, T + 0.006, z])
    L.fine(new CylinderGeometry(0.004, 0.08, 0.034, 10), 'linen', [x, T + 0.146, z])
    L.fine(ball(0.005, 6, 4), 'cedarDeep', [x, T + 0.166, z])
  })
  const urn = tagged('prop', ([x, z], y = T) => {
    L.fine(new LatheGeometry([[0.001, 0], [0.012, 0], [0.024, 0.02], [0.022, 0.036], [0.013, 0.044], [0.017, 0.05], [0.001, 0.05]].map(([r, h]) => new Vector2(r, h)), 12), 'clay', [x, y, z])
    foliage(L, [x, y + 0.058, z], [0.015, 0.012, 0.015], 8, 0.009, ['berrySoft', 'palmLeaf', 'blossom'], x * 7 + z)
  })
  for (const p of [[-0.565, -0.16], [-0.565, -0.48], [0.73, -0.24], [0.61, 0.38], [-0.375, 0.43]]) urn(p)
  const stoneLantern = tagged('prop', ([x, z], y = G) => {
    L.fine(box(0.034, 0.012, 0.034), 'parkRockLight', [x, y + 0.006, z])
    L.fine(box(0.018, 0.04, 0.018), 'balineseStone', [x, y + 0.03, z])
    L.fine(box(0.026, 0.024, 0.026), 'lamp', [x, y + 0.062, z])
    L.fine(cone(0.03, 0.022, 4), 'balineseStone', [x, y + 0.085, z], [0, HALF / 2, 0])
  })
  for (const p of [[1.16, 0.12], [1.12, -0.24], [0.8, 0.12]]) stoneLantern(p)
  stoneLantern([-0.02, -0.4], T)
  stoneLantern([0.7, -0.4], T)

  // 尖塔大廳門口左右的方形水池
  for (const s of [-1, 1]) withTag({ kind: 'prop' }, () => {
    const [x, z] = [0.34 + s * 0.235, -0.415]
    L.fine(rbox(0.13, 0.03, 0.075, 0.005), 'parkRock', [x, T + 0.015, z])
    L.fine(rbox(0.142, 0.008, 0.087, 0.003), 'parkRockLight', [x, T + 0.03, z])
    L.fine(box(0.108, 0.004, 0.053), 'jadePond', [x, T + 0.0335, z])
    L.fine(cyl(0.007, 0.011, 0.03, 8), 'parkRockLight', [x, T + 0.045, z])
    L.fine(cyl(0.02, 0.008, 0.009, 12), 'parkRockLight', [x, T + 0.062, z])
    L.fine(ball(0.009, 7, 5), 'parkFoam', [x, T + 0.069, z])
  })

  // ---- 熱帶植物 ----
  for (const [x, z, h, y, lean, turn] of [
    [-1.29, 0.48, 0.62, G, 0.03, 0.4], [-1.28, -0.98, 0.72, G, 0.02, 2.2], [-0.62, -1.27, 0.7, G, 0.02, 1], [-0.33, -1.5, 0.56, G, 0.03, 4.2], [0.86, -1.3, 0.6, G, 0.02, 3],
    [1.4, -1.4, 0.66, G, 0.03, 5.4], [-0.56, -0.56, 0.3, T, 0.015, 0.8], [-0.66, 0.6, 0.27, T, 0.015, 2], [1.54, -0.62, 0.42, G, 0.02, 1.4],
    [-1.5, 1.16, 0.5, G, 0.1, -HALF], [-1.3, 1.27, 0.36, S, 0.08, -1.1], [0.72, 0.56, 0.44, S, 0.05, -0.6], [1.5, 0.96, 0.56, S, 0.12, -1.2], [1.36, 1.05, 0.36, S, 0.09, -2], [1.55, 0.36, 0.5, G, 0.03, 2],
  ]) palmTree(L, [x, z], h, y, lean, turn)
  for (const [x, z, s, y, turn] of [[-1.55, 0.1, 1, G, 2], [0.06, -1.52, 1, G, 1], [1.27, -0.58, 0.8, G, 3], [-1.55, -1.2, 1, G, 5]]) bananaPlant(L, [x, z], s, y, turn)
  fanPalm(L, [1.55, -1.04], 1.15, G, HALF * 0.8)
  fanPalm(L, [-1.55, -0.55], 0.95, G, HALF)
  for (const [x, z, s] of [[1.18, 0.34, 1.1], [-1.55, 0.7, 0.95]]) frangipani(L, [x, z], s, G)
  // 牆外一圈的蕨類與花叢
  const ring = []
  for (let t = -1.42; t <= 1; t += 0.125) ring.push([1.54, t], [-1.54, t], [t, -1.5])
  for (let t = 1.08; t <= 1.45; t += 0.125) ring.push([t, -1.5])
  const busy = [[1.54, 0.62, 0.12], [-0.33, -1.5, 0.07], [1.4, -1.4, 0.09], [1.54, -0.62, 0.08], [1.55, 0.36, 0.08], [1.5, 0.96, 0.08], [-1.5, 1.16, 0.1], [-1.55, 0.1, 0.09], [0.06, -1.52, 0.09], [-1.55, -1.2, 0.09], [-1.55, -0.55, 0.1], [-1.55, 0.7, 0.1], [1.55, -1.04, 0.1], [1.54, G2, 0.29]]
  const FLOWERS = ['berrySoft', 'snow', 'parkButter', 'blossom', 'carRed']
  ring.forEach(([x, z], i) => {
    if (busy.some(([a, c, r]) => Math.hypot(a - x, c - z) < r)) return
    const at = placed(L, [0, G - 0.002, 0])
    if (i % 3 === 0) fernBush(L, [x, z], 1.25, G)
    else azalea(at, [x, z], 0.62 + (i % 4) * 0.05, FLOWERS[(i * 2) % 5])
  })
  const garden = placed(L, [0, G - 0.002, 0])
  const deck = placed(L, [0, T, 0])
  for (const [x, z, c] of [[1.2, 0.2, 'berrySoft'], [0.98, 0.42, 'snow'], [0.98, 0.18, 'blossom'], [0.76, 0.24, 'berrySoft'], [0.8, 0.36, 'parkButter'], [1.24, -0.26, 'blossom'], [1.24, 0.62, 'berrySoft'], [1.24, 0.78, 'snow'], [-1.29, 0.88, 'berrySoft'], [-1.29, 0.72, 'snow'], [-1.29, 0.28, 'blossom']]) azalea(garden, [x, z], 0.6, c)
  for (const [x, z, s] of [[0.88, 0.28, 1], [1.24, 0.48, 1], [0.93, -0.24, 0.8], [1.08, 0.24, 0.9], [-1.29, 0.02, 0.9], [-1.29, -0.3, 0.9]]) fernBush(L, [x, z], s, G)
  for (const [x, z, c] of [[-0.57, 0.02, 'blossom'], [-0.57, 0.12, 'snow'], [-0.57, 0.22, 'berrySoft'], [-0.57, -0.66, 'snow'], [0.72, -0.6, 'blossom'], [-0.6, 0.72, 'berrySoft'], [-0.76, 0.46, 'snow'], [-0.6, 1.02, 'snow']]) azalea(deck, [x, z], 0.5, c)
  for (const [x, z, s] of [[-0.52, 0.33, 0.9], [-0.62, 0.42, 1], [-0.08, -0.62, 1], [-0.07, -0.72, 0.9], [-0.62, 1.14, 1], [-0.84, 0.5, 1], [0.72, -0.5, 0.8]]) fernBush(L, [x, z], s, T)

  // 屋後與牆邊的花台：蕨類與花叢交錯
  for (const [x, z, k] of [[-1.17, -0.75, 0], [-1.17, -0.6, 1], [-1.17, -0.02, 2], [-1.17, 0.14, 0], [-1.16, 0.3, 1], [-1.15, 0.58, 2], [-1.02, 1.17, 1], [-0.84, 1.17, 0], [-1.17, 0.72, 0], [-0.8, -1.17, 1], [-0.98, -1.14, 2], [-1.12, -1.08, 0], [-0.06, -1.15, 2], [-0.06, -0.5, 1]]) {
    if (k) azalea(deck, [x, z], 0.52, FLOWERS[k + (z > 0 ? 2 : 0)])
    else fernBush(L, [x, z], 1.1, T)
  }
  // 九重葛：圍牆邊一大叢桃紅
  for (const [x, z] of [[1.54, 0.62]]) withTag({ kind: 'prop' }, () => {
    foliage(L, [x, G + 0.05, z], [0.075, 0.05, 0.045], 24, 0.024, ['berrySoft', 'palmLeaf', 'berrySoft', 'blossom'], x * 3 + z)
  })

  people(L, [
    [-0.24, -0.27, T, 'linen'], [0.36, -0.27, T], [-0.42, -0.38, T, 'rose'], [1.02, -0.08, G, 'berrySoft'], [1.12, -0.04, G, 'linen'],
    [-0.5, -0.32, T, 'cinnabar'], [-0.2, 0.7, S, 'dusty'], [0.52, 0.66, S], [-0.39, 1.5, JY + 0.005], [0.98, 1.0, S, 'rose'],
  ])
}

// 整個場景都不描邊：把 add 也當成 fine（描邊在夜間會像一圈白光）
const unlined = (L) => ({ ...L, add: L.fine })

// ---- 韓式特色住宿（韓屋） ----
// 韓屋歇山（팔작）屋頂：一片片疊起的筒瓦、層層疊高且兩端翹起的正脊、磚砌山花與白灰泥瓦當；屋脊沿 x
function hanokRoof(L, [x, y, z], w, d, h, { skirt = 0.44, lift = 0.075, out = 0.035, pitch = 0.044, curve = 0.34, size = 1, ends = [-1, 1], courses = 0.052, cut = Infinity } = {}) {
  const S = d / 2
  const sg = S * skirt
  const height = (s) => h * ((1 - curve) * (s / S) + curve * (s / S) ** 2)
  const front = [0, Math.PI].map((angle) => ({ angle, dist: S, a: w / 2, k: 1, sg, smax: S }))
  const sides = [HALF, -HALF].map((angle) => ({ angle, dist: w / 2, a: S, k: 1, sg, smax: sg + 0.012 }))
  const roof = roofGeometry({ slopes: [...front, ...sides], height, lift, out, depth: sg, pitch, overhang: 0.13, courses })
  const R = placed(L, [x, y, z])
  // cut：接進另一段屋頂的那一端，只留 x 小於 cut 的坡面，才不會從對面冒出來
  const keep = (geometry) => {
    if (cut === Infinity) return geometry
    const [p, n] = [geometry.attributes.position.array, geometry.attributes.normal.array]
    const [pos, nor] = [[], []]
    for (let i = 0; i < p.length; i += 9) if (Math.max(p[i], p[i + 3], p[i + 6]) < cut) for (let k = 0; k < 9; k += 1) {
      pos.push(p[i + k])
      nor.push(n[i + k])
    }
    return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pos, 3)).setAttribute('normal', new Float32BufferAttribute(nor, 3))
  }
  R.fine(keep(roof.tiles), 'hanokTile')
  R.fine(keep(roof.eaves), 'hanokDark')
  const gx = w / 2 - sg
  // 屋脊：下寬上窄疊三層，末端往上翹並以圓瓦當收尾
  const stack = (line, r, tip = 0) => {
    const path = line.map((p, i) => p.clone().add(v3(0, tip * Math.max(0, 1 - i / 2.2) ** 2, 0)))
    R.fine(taperTube(path.map((p) => p.clone().add(v3(0, r * 0.4, 0))), () => r * 1.25, { sides: 6, tall: 0.75 }), 'hanokRidge')
    R.fine(taperTube(path.map((p) => p.clone().add(v3(0, r * 1.5, 0))), () => r * 1.02, { sides: 6, tall: 0.7 }), 'hanokTile')
    R.fine(taperTube(path.map((p) => p.clone().add(v3(0, r * 2.4, 0))), () => r * 0.72, { sides: 7, tall: 0.8 }), 'hanokRidge')
    R.fine(ball(r * 0.95, 8, 6), 'castleTrim', path[0].clone().add(v3(0, r * 1.1, 0)).toArray(), [0, 0, 0], [0.9, 1, 0.9])
  }
  for (const side of ends) {
    // 山花：磚砌三角牆、米白邊條與木博風板
    const face = (inset) => {
      const run = Array.from({ length: 7 }, (_, i) => sg + inset + ((S - sg - inset) * i) / 6)
      const shape = new Shape()
      run.forEach((s, i) => (i ? shape.lineTo(S - s, height(s) - 0.004 - inset * 0.4) : shape.moveTo(S - s, height(sg) - 0.004)))
      for (const s of [...run].reverse().slice(1)) shape.lineTo(s - S, height(s) - 0.004 - inset * 0.4)
      shape.lineTo(-(S - run[0]), height(sg) - 0.004)
      shape.closePath()
      return (depth) => new ExtrudeGeometry(shape, { depth, bevelEnabled: false }).rotateY(HALF).translate(side > 0 ? 0 : -depth, 0, 0)
    }
    R.fine(face(0)(0.008), 'hanokWood', [side * (gx - 0.05 * size), 0, 0])
    R.fine(face(0.03 * size)(0.012), 'castleTrim', [side * (gx - 0.05 * size), 0, 0])
    R.fine(face(0.048 * size)(0.0145), 'hanokBrick', [side * (gx - 0.05 * size), 0, 0])
    const base = height(sg) + 0.012
    const half = S - sg
    for (let k = 0; k < 9; k += 1) {
      const t = k / 9
      const wide = (half * (1 - t) ** 1.25 - 0.06 * size) * 2
      if (wide > 0.03) R.fine(box(0.0012, 0.0026, wide), 'castleTrim', [side * (gx - 0.05 * size + 0.0148), base + (h - base) * t, 0])
    }
  }
  for (const slope of front) for (const u of [-1, 1]) {
    if (!ends.includes(slope.angle ? -u : u)) continue
    stack(roof.edge(slope, u, 0, sg, 7), 0.0105 * size, 0.02 * size)
    stack(roof.edge(slope, u, sg - 0.02 * size, S, 7), 0.0115 * size, 0.012 * size)
  }
  const ridge = Array.from({ length: 13 }, (_, i) => {
    const t = i / 6 - 1
    return v3(t * (gx + 0.03 * size), h + 0.006 + 0.034 * size * Math.abs(t) ** 4, 0)
  })
  stack(ridge, 0.016 * size)
  R.fine(ball(0.015 * size, 8, 6), 'castleTrim', ridge.at(-1).clone().add(v3(0, 0.016 * size, 0)).toArray(), [0, 0, 0], [0.9, 1, 0.9])
  return { height }
}

// 韓屋的一面牆（F 的原點在牆腳中央、朝 +z）：木柱與樑枋框住白灰泥牆、細格韓紙門窗、灰磚花牆；panels 為 [種類, 寬度比例]
function hanokWall(F, w, h, panels) {
  const total = panels.reduce((sum, [, share]) => sum + share, 0)
  const top = h * 0.78
  let left = -w / 2
  const posts = [left]
  for (const [kind, share] of panels) {
    const pw = (w * share) / total
    const [x, inner] = [left + pw / 2, pw - 0.014]
    left += pw
    posts.push(left)
    F.fine(box(inner, h, 0.012), 'hanokPlaster', [x, h / 2, -0.008])
    F.fine(box(inner, 0.013, 0.018), 'hanokWood', [x, top, -0.003])
    if (kind === 'plaster') F.fine(box(inner, 0.013, 0.016), 'hanokWood', [x, h * 0.36, -0.003])
    if (kind === 'brick') {
      F.fine(box(inner, h * 0.44, 0.014), 'castleTrim', [x, h * 0.22, -0.005])
      F.fine(box(inner, 0.013, 0.018), 'hanokWood', [x, h * 0.46, -0.003])
      const rows = Math.round((h * 0.42) / 0.017)
      const cols = Math.max(2, Math.round(inner / 0.036))
      for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols + (r % 2); c += 1) {
        const bw = inner / cols
        const cx = -inner / 2 + bw * (c + (r % 2 ? 0 : 0.5))
        const cut = r % 2 && (c === 0 || c === cols) ? 0.5 : 1
        F.fine(box(bw * cut - 0.004, 0.0125, 0.004), r % 3 === 1 ? 'hanokBrick' : 'grayBrick', [x + cx + (cut < 1 ? (c ? -bw / 4 : bw / 4) : 0), 0.013 + r * ((h * 0.42) / rows), 0.003])
      }
    }
    if (kind === 'door' || kind === 'window') {
      const low = kind === 'door' ? 0.012 : h * 0.3
      if (kind === 'window') F.fine(box(inner, 0.013, 0.02), 'hanokWood', [x, low, -0.002])
      const leaves = Math.max(1, Math.round(inner / 0.085))
      const lw = inner / leaves
      for (let i = 0; i < leaves; i += 1) {
        const cx = x - inner / 2 + lw * (i + 0.5)
        const skirt = kind === 'door' ? low + (top - low) * 0.26 : low
        F.fine(box(lw - 0.004, top - low, 0.01), 'hanokDark', [cx, (top + low) / 2, -0.001])
        F.fine(box(lw - 0.02, top - skirt - 0.02, 0.012), 'suiteLit', [cx, (top + skirt) / 2, 0])
        if (kind === 'door') F.fine(box(lw - 0.02, skirt - low - 0.012, 0.014), 'hanokWood', [cx, (skirt + low) / 2, 0])
        // 띠살：直櫺密排，上中下三段橫櫺
        const bars = Math.max(3, Math.round((lw - 0.02) / 0.0125))
        for (let k = 1; k < bars; k += 1) F.fine(box(0.0024, top - skirt - 0.02, 0.0145), 'hanokWood', [cx - (lw - 0.02) / 2 + ((lw - 0.02) / bars) * k, (top + skirt) / 2, 0])
        for (const t of [0.08, 0.15, 0.44, 0.5, 0.56, 0.86, 0.93]) F.fine(box(lw - 0.02, 0.0024, 0.0148), 'hanokWood', [cx, skirt + 0.01 + (top - skirt - 0.02) * t, 0])
        if (kind === 'door') F.fine(ball(0.0042, 6, 5), 'bronzeDeep', [cx + (i % 2 ? -1 : 1) * (lw / 2 - 0.012), (top + low) / 2, 0.009])
      }
    }
  }
  for (const x of posts) F.fine(box(0.022, h, 0.026), 'hanokWood', [x, h / 2, -0.001])
  for (const [y, t] of [[0.009, 0.018], [h - 0.011, 0.022]]) F.fine(box(w + 0.02, t, 0.028), 'hanokWood', [0, y, -0.001])
}

// 石塊鋪面：把矩形範圍切成一塊塊帶縫的石板（交錯排列）
function stonePaving(L, [x0, x1, z0, z1], y, step = 0.12, tokens = ['flagstone', 'taihu', 'rockLight']) {
  const rows = Math.max(1, Math.round((z1 - z0) / (step * 0.72)))
  const rd = (z1 - z0) / rows
  const cols = Math.max(1, Math.round((x1 - x0) / step))
  const cw = (x1 - x0) / cols
  for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols + (r % 2); c += 1) {
    const [a, b] = [Math.max(x0, x0 + cw * (c - (r % 2) / 2)), Math.min(x1, x0 + cw * (c + 1 - (r % 2) / 2))]
    L.fine(box(b - a - 0.004, 0.006, rd - 0.004), tokens[(r * 5 + c * 7) % tokens.length], [(a + b) / 2, y, z0 + rd * (r + 0.5)])
  }
}

// 圓石院牆：上下磚條夾著一顆顆鑲在灰泥裡的圓石，頂上蓋瓦；由 a 到 b
function fieldstoneWall(L, [x1, z1], [x2, z2], h = 0.25) {
  const length = Math.hypot(x2 - x1, z2 - z1)
  const W = placed(L, [(x1 + x2) / 2, 0, (z1 + z2) / 2], -Math.atan2(z2 - z1, x2 - x1))
  const T = 0.07
  W.add(box(length, h, T), 'wallMortar', [0, h / 2, 0])
  const [low, high] = [0.034, h - 0.056]
  const brick = (y, i) => {
    const count = Math.round(length / 0.05)
    const bw = length / count
    for (let k = 0; k < count; k += 1) W.fine(box(bw - 0.004, 0.0145, T + 0.01), (k + i) % 4 ? 'hanokBrick' : 'stationBrick', [-length / 2 + bw * (k + 0.5) * 1, y, 0])
  }
  ;[0.009, 0.026, h - 0.045, h - 0.028, h - 0.011].forEach(brick)
  const rows = 3
  const rh = (high - low) / rows
  for (const s of [-1, 1]) for (let r = 0; r < rows; r += 1) {
    const count = Math.max(1, Math.round((length - 0.09) / 0.058))
    for (let i = 0; i < count; i += 1) {
      const x = -(length - 0.09) / 2 + ((length - 0.09) / count) * (i + 0.5 + (r % 2 ? 0.24 : -0.24))
      const k = (i * 7 + r * 3 + (s > 0 ? 2 : 0)) % 5
      W.fine(ball(rh * 0.52, 7, 5), ['wallStone', 'wallStoneLight', 'taihu', 'wallStone', 'gravelDeep'][k], [x, low + rh * (r + 0.5), s * (T / 2 - 0.003)], [0, 0, k * 0.2 - 0.4], [1.08 + k * 0.05, 0.86 + (k % 3) * 0.05, 0.42])
    }
  }
  // 牆端的磚砌轉角
  for (const s of [-1, 1]) for (let r = 0; r < 7; r += 1) W.fine(box(r % 2 ? 0.052 : 0.034, 0.018, T + 0.012), r % 3 ? 'hanokBrick' : 'stationBrick', [s * (length / 2 - (r % 2 ? 0.026 : 0.017)), 0.044 + r * 0.0215, 0])
  withTiles('hanokTile', 'hanokRidge', () => tiledGable(W, [0, h + 0.004, 0], length + 0.03, 0.17, 0.05, 0.042))
  const caps = Math.round(length / 0.084)
  for (const s of [-1, 1]) for (let i = 0; i < caps; i += 1) W.fine(cyl(0.0085, 0.0085, 0.006, 8).rotateX(HALF), 'castleTrim', [-length / 2 + (length / caps) * (i + 0.5), h + 0.004, s * 0.084])
}

// 醬缸：圓鼓的陶甕、口沿與帶提鈕的蓋子
const onggiJar = tagged('prop', function onggiJar(L, [x, z], size = 1, token = 'onggi', y = 0) {
  const s = size
  const body = [[0.001, 0], [0.034, 0], [0.052, 0.03], [0.06, 0.062], [0.054, 0.094], [0.04, 0.112], [0.043, 0.118], [0.001, 0.118]]
  L.fine(new LatheGeometry(smoothLine(body.map(([r, h]) => [r * s, h * s, 0]), 22).map((p) => new Vector2(Math.max(p.x, 0.0005), p.y)), 18), token, [x, y, z])
  L.fine(new LatheGeometry([[0.001, 0.142], [0.012, 0.142], [0.014, 0.134], [0.044, 0.126], [0.049, 0.118], [0.001, 0.116]].map(([r, h]) => new Vector2(r * s, h * s)).reverse(), 18), token === 'onggi' ? 'onggiLight' : 'onggi', [x, y, z])
  for (const h of [0.078, 0.084]) L.fine(new TorusGeometry((h > 0.08 ? 0.0585 : 0.0595) * s, 0.0016 * s, 5, 20).rotateX(HALF), 'bronzeDeep', [x, y + h * s, z])
})

// 方形石燈籠（석등）：八角座、石柱、開窗燈室、翹角石頂與寶珠
const seokdeung = tagged('prop', function seokdeung(L, [x, z], size = 1, y = 0) {
  const T = placed(L, [x, y, z])
  const s = size
  T.fine(polyPrism(8, 0.052 * s, 0.018 * s), 'taihu', [0, 0.009 * s, 0])
  T.fine(polyPrism(8, 0.038 * s, 0.018 * s, 0.03 * s), 'rockLight', [0, 0.027 * s, 0])
  T.fine(polyPrism(8, 0.017 * s, 0.07 * s, 0.015 * s), 'rockLight', [0, 0.07 * s, 0])
  T.fine(polyPrism(8, 0.024 * s, 0.018 * s, 0.042 * s), 'taihu', [0, 0.112 * s, 0])
  T.fine(box(0.044 * s, 0.044 * s, 0.044 * s), 'lamp', [0, 0.143 * s, 0])
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) T.fine(box(0.014 * s, 0.046 * s, 0.014 * s), 'rockLight', [a * 0.021 * s, 0.143 * s, b * 0.021 * s])
  T.fine(box(0.056 * s, 0.008 * s, 0.056 * s), 'rockLight', [0, 0.124 * s, 0])
  T.fine(polyPrism(4, 0.058 * s, 0.012 * s, 0.054 * s), 'taihu', [0, 0.172 * s, 0])
  T.fine(polyPrism(4, 0.05 * s, 0.03 * s, 0.014 * s), 'taihu', [0, 0.192 * s, 0])
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) T.fine(ball(0.009 * s, 6, 5), 'taihu', [a * 0.054 * s, 0.182 * s, b * 0.054 * s])
  T.fine(ball(0.014 * s, 8, 6), 'rockLight', [0, 0.217 * s, 0], [0, 0, 0], [1, 1.25, 1])
})

// 庭院的盆景松：S 形彎曲的粗幹、往外伸的枝條，一層層細密扁平的雲片
const cloudPine = tagged('prop', function cloudPine(L, [x, z], size = 1, rotY = 0) {
  const T = placed(L, [x, 0, z], rotY)
  const at = (...p) => p.map((v) => v * size)
  T.fine(taperTube(smoothLine([at(0, 0, 0), at(0.045, 0.07, 0.01), at(0.02, 0.15, 0), at(-0.045, 0.22, -0.01), at(-0.02, 0.31, 0), at(0.02, 0.38, 0)], 16), (t) => (0.032 - 0.021 * t) * size, { sides: 8 }), 'bark')
  for (let i = 0; i < 5; i += 1) {
    const a = i * 1.257 + 0.4
    T.fine(taperTube(smoothLine([at(0, 0.035, 0), at(Math.cos(a) * 0.035, 0.014, Math.sin(a) * 0.035), at(Math.cos(a) * 0.07, 0, Math.sin(a) * 0.07)], 4), (t) => (0.015 - 0.011 * t) * size, { sides: 5 }), 'bark')
  }
  const pads = [
    [-0.19, 0.265, 0.03, 0.085, 0.2], [0.16, 0.225, 0.05, 0.08, 0.13], [0.03, 0.25, -0.17, 0.08, 0.19], [-0.04, 0.24, 0.17, 0.08, 0.2],
    [0.16, 0.33, -0.05, 0.08, 0.27], [-0.13, 0.345, -0.09, 0.075, 0.28], [0.06, 0.335, 0.12, 0.075, 0.28], [0.02, 0.41, 0, 0.1, 0.36],
  ]
  pads.forEach(([px, py, pz, r, from], i) => {
    if (i < 7) T.fine(taperTube(smoothLine([at(from < 0.25 ? -0.02 : -0.03, from, 0), at(px * 0.55, (from + py) / 2 - 0.012, pz * 0.55), at(px, py - 0.004, pz)], 7), (t) => (0.0125 - 0.008 * t) * size, { sides: 5 }), 'bark')
    for (let k = 0; k < 46; k += 1) {
      const [a, t] = [k * 2.39996 + i, Math.sqrt((k + 0.5) / 46)]
      const s = (0.0165 + ((k * 7) % 5) * 0.0014) * size
      T.fine(ball(s, 6, 4), ['pineNeedle', 'mossDeep', 'pineNeedle', 'parkLeafDeep', 'moss'][(k * 3 + i) % 5], at(px + Math.cos(a) * r * 1.15 * t, py + 0.034 * (1 - t * t) + ((k % 3) - 1) * 0.004, pz + Math.sin(a) * r * t), [k, a, 0], [1.15, 0.72, 1.15])
    }
  })
})

// 梅花樹：細瘦分岔的枝條，沿枝綴滿小花
const plumTree = tagged('prop', function plumTree(L, [x, z], size = 1, y = 0) {
  const T = placed(L, [x, y, z])
  const s = size
  const branch = (from, dir, length, r, depth, seed) => {
    const end = from.clone().addScaledVector(dir, length)
    const bend = from.clone().lerp(end, 0.5).add(v3(Math.sin(seed * 5) * length * 0.1, 0, Math.cos(seed * 3) * length * 0.1))
    const line = smoothLine([from, bend, end], 5)
    T.fine(taperTube(line, (t) => r * (1 - 0.45 * t), { sides: 5 }), 'bark')
    if (depth < 2) line.slice(depth ? 2 : 4).forEach((p, i) => {
      for (let k = 0; k < 3; k += 1) {
        const a = seed * 7 + i * 2.4 + k * 2.1
        T.fine(ball(0.0105 * s * (0.8 + ((i + k) % 3) * 0.2), 6, 4), ['blossom', 'petal', 'pinkSoft'][(i + k) % 3], [p.x + Math.cos(a) * 0.013 * s, p.y + ((k % 3) - 1) * 0.011 * s, p.z + Math.sin(a) * 0.013 * s])
      }
    })
    if (!depth) return
    for (let i = 0; i < 3; i += 1) {
      const a = seed * 2.1 + i * 2.2
      const next = dir.clone().multiplyScalar(0.72).add(v3(Math.cos(a) * 0.62, 0.24, Math.sin(a) * 0.62)).normalize()
      branch(line[i === 0 ? 3 : 5], next, length * (0.62 - i * 0.05), r * 0.58, depth - 1, seed + i + 1)
    }
  }
  branch(v3(0, 0, 0), v3(0.1, 1, 0.05).normalize(), 0.17 * s, 0.017 * s, 3, x + 2)
})

// 掛在柱上的方形燈籠：木框、暖光紙罩與吊繩
function hanokLantern(L, [x, y, z], size = 1) {
  const s = size
  L.fine(box(0.03 * s, 0.042 * s, 0.03 * s), 'lamp', [x, y, z])
  for (const dy of [-1, 1]) L.fine(box(0.036 * s, 0.005 * s, 0.036 * s), 'hanokDark', [x, y + dy * 0.022 * s, z])
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) L.fine(box(0.004 * s, 0.044 * s, 0.004 * s), 'hanokDark', [x + a * 0.015 * s, y, z + b * 0.015 * s])
  L.fine(cone(0.022 * s, 0.013 * s, 4).rotateY(HALF / 2), 'hanokDark', [x, y + 0.031 * s, z])
  L.fine(cyl(0.0014, 0.0014, 0.03 * s, 5), 'hanokDark', [x, y + 0.05 * s, z])
}

// 旅客：遮陽帽、背包與雙腳，手邊有行李箱
const traveler = tagged('person', function traveler(L, [x, z], y, rotY, [top, pants, pack], luggage = null) {
  const P = placed(L, [x, y, z], rotY)
  for (const s of [-1, 1]) {
    P.fine(cyl(0.0072, 0.0068, 0.05, 7), pants, [s * 0.0088, 0.029, 0])
    P.fine(rbox(0.013, 0.008, 0.022, 0.003), 'hanokDark', [s * 0.0088, 0.004, 0.003])
    P.fine(capsule(0.0055, 0.032), top, [s * 0.0215, 0.069, 0.003], [0.15, 0, s * 0.2])
    P.fine(ball(0.0052, 6, 5), 'cream', [s * 0.026, 0.049, 0.006])
  }
  P.fine(capsule(0.0155, 0.026), top, [0, 0.073, 0], [0, 0, 0], [1.05, 1, 0.8])
  P.fine(rbox(0.026, 0.034, 0.016, 0.006), pack, [0, 0.077, -0.018])
  P.fine(ball(0.0135, 10, 8), 'cream', [0, 0.111, 0.001])
  P.fine(ball(0.0142, 10, 7), 'bark', [0, 0.114, -0.003], [0, 0, 0], [1, 0.9, 1])
  P.fine(cyl(0.025, 0.026, 0.0035, 14), 'straw', [0, 0.1195, 0], [0.08, 0, 0])
  P.fine(cyl(0.0115, 0.014, 0.014, 12), 'straw', [0, 0.127, 0])
  P.fine(cyl(0.0143, 0.0145, 0.004, 12), pack, [0, 0.1225, 0])
  if (!luggage) return
  P.fine(rbox(0.032, 0.046, 0.018, 0.005), luggage, [0.043, 0.03, 0.008])
  for (const dy of [0.018, 0.042]) P.fine(box(0.033, 0.003, 0.019), 'linen', [0.043, dy, 0.008])
  P.fine(box(0.014, 0.014, 0.003), 'bronzeDeep', [0.043, 0.058, 0.008])
})

// 穿韓服散步的人：高腰蓬裙與短上衣，髮髻
const hanbokWalker = tagged('person', function hanbokWalker(L, [x, z], y, [skirt, jacket], alongX, laps = 1) {
  const P = L.rig([x, y, z], { type: 'walk', dir: alongX ? [1, 0] : [0, 1], amp: 0.05, laps, steps: 16 })
  P.fine(new LatheGeometry([[0.001, 0], [0.031, 0.001], [0.03, 0.012], [0.02, 0.045], [0.0125, 0.064], [0.001, 0.066]].map(([r, h]) => new Vector2(r, h)), 16), skirt, [0, 0, 0])
  P.fine(ball(0.0145, 8, 6), jacket, [0, 0.071, 0], [0, 0, 0], [1.1, 0.85, 0.9])
  for (const s of [-1, 1]) P.fine(capsule(0.0062, 0.02), jacket, [s * 0.015, 0.062, 0.006], [0.5, 0, s * 0.45])
  P.fine(ball(0.0125, 9, 7), 'cream', [0, 0.092, 0])
  P.fine(ball(0.0131, 9, 7), 'bark', [0, 0.095, -0.003], [0, 0, 0], [1, 0.9, 1])
  P.fine(ball(0.0062, 7, 5), 'bark', [0, 0.092, -0.0145])
})

// 有扶手的木長椅
const slatBench = tagged('prop', function slatBench(L, [x, z], rotY = 0) {
  const B = placed(L, [x, 0, z], rotY)
  for (let i = 0; i < 4; i += 1) B.fine(box(0.23, 0.007, 0.0145), 'hanokWood', [0, 0.05, -0.024 + i * 0.0175])
  for (let i = 0; i < 4; i += 1) B.fine(box(0.23, 0.0125, 0.006), 'hanokWood', [0, 0.066 + i * 0.0165, -0.034 - i * 0.0035], [-0.2, 0, 0])
  for (const s of [-1, 1]) {
    B.fine(box(0.011, 0.05, 0.011), 'hanokDark', [s * 0.106, 0.025, 0.026])
    B.fine(box(0.011, 0.128, 0.011), 'hanokDark', [s * 0.106, 0.063, -0.041], [-0.14, 0, 0])
    B.fine(box(0.011, 0.034, 0.011), 'hanokDark', [s * 0.106, 0.066, 0.026])
    B.fine(box(0.014, 0.007, 0.078), 'hanokWood', [s * 0.106, 0.086, -0.004])
  }
})

// 石井：石塊砌的圓井欄、井水、木架橫樑與吊桶
const stoneWell = tagged('prop', function stoneWell(L, [x, z], r = 0.08) {
  const W = placed(L, [x, 0, z])
  for (let row = 0; row < 3; row += 1) for (let i = 0; i < 11; i += 1) {
    const a = ((i + (row % 2) / 2) / 11) * Math.PI * 2
    W.fine(rbox(0.021, 0.026, ((r * Math.PI * 2) / 11) * 0.95, 0.005), ['taihu', 'rockLight', 'flagstone'][(i + row) % 3], [Math.cos(a) * r, 0.014 + row * 0.027, Math.sin(a) * r], [0, -a, 0])
  }
  W.fine(cyl(r - 0.008, r - 0.008, 0.05, 20), 'parkRock', [0, 0.025, 0])
  W.fine(cyl(r - 0.01, r - 0.01, 0.004, 20), 'jadePond', [0, 0.054, 0])
  W.fine(new TorusGeometry(r, 0.0115, 7, 24).rotateX(HALF), 'rockLight', [0, 0.086, 0], [0, 0, 0], [1, 0.7, 1])
  for (const s of [-1, 1]) W.fine(box(0.014, 0.19, 0.014), 'hanokWood', [0, 0.095, s * (r + 0.02)])
  W.fine(cyl(0.0085, 0.0085, r * 2 + 0.085, 8).rotateX(HALF), 'hanokWood', [0, 0.182, 0])
  W.fine(cyl(0.0125, 0.0125, 0.03, 8).rotateX(HALF), 'straw', [0, 0.182, 0])
  W.fine(cyl(0.0016, 0.0016, 0.075, 5), 'straw', [0.012, 0.143, 0])
  W.fine(cyl(0.017, 0.0135, 0.026, 10), 'cedar', [0.012, 0.097, 0])
  W.fine(new TorusGeometry(0.0155, 0.0018, 5, 14).rotateX(HALF), 'bronzeDeep', [0.012, 0.1, 0])
})

// 大門樓（平大門）：L 的 +z 為門外；四柱瓦頂、往院內打開的兩扇板門、匾額與門外石階
function hanokGate(L) {
  const F = 0.09
  L.add(box(0.46, F, 0.3), 'rockLight', [0, F / 2, 0])
  stonePaving(L, [-0.23, 0.23, -0.15, 0.15], F, 0.115)
  for (const x of [-0.18, 0.18]) for (const z of [-0.105, 0.105]) {
    L.fine(cyl(0.02, 0.025, 0.014, 10), 'taihu', [x, F + 0.007, z])
    L.fine(box(0.03, 0.36, 0.03), 'hanokWood', [x, F + 0.18, z])
  }
  for (const z of [-0.105, 0.105]) {
    L.fine(box(0.43, 0.032, 0.026), 'hanokWood', [0, F + 0.335, z])
    L.fine(box(0.35, 0.02, 0.02), 'hanokDark', [0, F + 0.29, z])
  }
  for (const s of [-1, 1]) {
    L.fine(box(0.022, 0.028, 0.24), 'hanokWood', [s * 0.18, F + 0.335, 0])
    L.fine(box(0.012, 0.29, 0.19), 'hanokPlaster', [s * 0.186, F + 0.155, 0])
    L.fine(box(0.018, 0.016, 0.2), 'hanokWood', [s * 0.186, F + 0.15, 0])
    // 打開的門扇：直板、三道橫檔與門釘、銅環
    const D = placed(L, [s * 0.155, F, -0.02], s * 0.16)
    D.fine(box(0.012, 0.262, 0.14), 'hanokWood', [0, 0.137, -0.075])
    for (let i = 1; i < 5; i += 1) D.fine(box(0.0135, 0.255, 0.0022), 'hanokDark', [0, 0.137, -0.145 + i * 0.028])
    for (const y of [0.05, 0.137, 0.224]) {
      D.fine(box(0.018, 0.014, 0.136), 'hanokDark', [0, y, -0.075])
      for (let i = 0; i < 4; i += 1) D.fine(ball(0.0042, 6, 4), 'bronze', [-s * 0.01, y, -0.13 + i * 0.036])
    }
    D.fine(new TorusGeometry(0.0095, 0.002, 5, 12).rotateY(HALF), 'bronze', [-s * 0.012, 0.17, -0.125])
    hanokLantern(L, [s * 0.135, F + 0.23, 0.128], 1)
  }
  L.fine(box(0.33, 0.018, 0.024), 'hanokDark', [0, F + 0.009, -0.005])
  L.fine(rbox(0.13, 0.046, 0.012, 0.004), 'hanokDark', [0, F + 0.322, 0.13], [0.16, 0, 0])
  L.fine(rbox(0.112, 0.03, 0.012, 0.003), 'gold', [0, F + 0.322, 0.1335], [0.16, 0, 0])
  hanokRoof(L, [0, F + 0.33, 0], 0.68, 0.48, 0.18, { size: 0.8, lift: 0.05, out: 0.025, pitch: 0.04, courses: 0.046 })
  withTag({ kind: 'steps' }, () => {
    for (let i = 0; i < 3; i += 1) L.fine(box(0.34, F * (1 - (i + 1) / 4), 0.034), i % 2 ? 'rockLight' : 'flagstone', [0, (F * (1 - (i + 1) / 4)) / 2, 0.15 + 0.034 * (i + 0.5)])
    for (const s of [-1, 1]) L.fine(prismShape(0.104, F, 0.026), 'taihu', [s * 0.184, 0, 0.202], [0, 0, 0])
    L.fine(box(0.34, 0.068, 0.05), 'flagstone', [0, 0.034, -0.175])
  })
}

// 韓式特色住宿：L 形韓屋、碎石庭院、圓石院牆與大門樓
function koreanHotel(b) {
  const L = unlined(plinth(b, '韓式特色住宿', 3.3, 1.4, { ornate: 0 }))
  b.outline = 'soft'
  const [C, P] = [0.05, 0.08] // 庭院高度、主屋石台基（離庭院）高度
  const W = 1.3 // 院牆中線

  // ---- 外圈石板步道、草地與庭院碎石 ----
  L.fine(roundedSlab(3.18, 0.3, 0.012), 'joint')
  const rim = roundedShape(3.09, 0.26)
  const around = Math.round(rim.getLength() / 0.115)
  for (let i = 0; i < around; i += 1) {
    const [p, t] = [rim.getPointAt((i + 0.5) / around), rim.getTangentAt((i + 0.5) / around)]
    L.fine(box(rim.getLength() / around - 0.005, 0.014, 0.084), ['flagstone', 'taihu', 'rockLight'][(i * 5) % 3], [p.x, 0.01, p.y], [0, -Math.atan2(t.y, t.x), 0])
  }
  L.fine(roundedSlab(3.0, 0.22, 0.02), 'lawn')
  L.fine(box(W * 2, C, W * 2), 'gravel', [0, C / 2, 0])
  const Y = placed(L, [0, C, 0])
  const H = placed(L, [0, C + P, 0])
  const [SX, SZ] = [0.3, -0.3] // 台基靠庭院的兩條邊
  const beds = [[0.12, -0.13, 0.115], [0.13, 0.36, 0.09], [-0.72, 0.74, 0.27]]
  const slabs = [
    ...[-1.02, -0.88, -0.74, -0.6, -0.46, -0.32, -0.18].flatMap((x, i) => [[x, 0.26 + (i % 2) * 0.03, 0.1], [x + 0.05, 0.36 + (i % 2) * 0.02, 0.09]]),
    ...[-0.1, 0.02, 0.14].map((z, i) => [-0.3 + (i % 2) * 0.05, z, 0.12]),
    ...[-0.1, 0.02, 0.14].map((z, i) => [-0.17 + (i % 2) * 0.04, z + 0.02, 0.1]),
    ...[0.46, 0.57, 0.68, 0.79, 0.9, 1.01, 1.12, 1.22].flatMap((z, i) => [[-0.16 + (i % 2) * 0.03, z, 0.1], [-0.04 + (i % 2) * 0.02, z + 0.03, 0.085]]),
    [0.03, 0.12, 0.09], [0.14, 0.14, 0.09],
  ]
  slabs.forEach(([x, z, w], i) => Y.fine(rbox(w, 0.012, w * 0.66, 0.005), ['flagstone', 'taihu', 'rockLight'][i % 3], [x, 0.004, z], [0, Math.sin(i * 5) * 0.1, 0]))
  for (let i = 0; i < 620; i += 1) {
    const [x, z] = [((i * 0.61803) % 1) * 1.5 - 1.22, ((i * 0.75488) % 1) * 1.52 - 0.28]
    if (x > SX - 0.02 || beds.some(([bx, bz, r]) => Math.hypot(x - bx, z - bz) < r) || slabs.some(([sx, sz, w]) => Math.abs(x - sx) < w / 2 && Math.abs(z - sz) < w * 0.35)) continue
    Y.fine(ball(0.0062 + (i % 3) * 0.0014, 5, 3), ['gravelDeep', 'rockLight', 'linen', 'gravel'][i % 4], [x, 0.001, z], [i, i, 0], [1.2, 0.6, 1])
  }

  // ---- 石台基：L 形，邊緣一塊塊條石，兩道石階 ----
  const base = [[-0.86, -1.18], [1.18, -1.18], [1.18, 1.04], [SX, 1.04], [SX, SZ], [-0.86, SZ]]
  Y.fine(flatSlab(base, P - 0.003), 'taihu')
  stonePaving(Y, [-0.86, SX, SZ - 0.22, SZ], P - 0.003, 0.13)
  stonePaving(Y, [SX, SX + 0.22, SZ - 0.22, 1.04], P - 0.003, 0.1)
  stonePaving(Y, [SX + 0.22, 1.18, 0.78, 1.04], P - 0.003, 0.13)
  for (const [[ax, az], [bx, bz]] of [[[-0.86, SZ], [SX, SZ]], [[SX, SZ], [SX, 1.04]], [[SX, 1.04], [1.18, 1.04]], [[-0.86, -1.18], [-0.86, SZ]]]) {
    const length = Math.hypot(bx - ax, bz - az)
    const E = placed(Y, [(ax + bx) / 2, 0, (az + bz) / 2], -Math.atan2(bz - az, bx - ax))
    for (let r = 0; r < 2; r += 1) {
      const count = Math.round(length / 0.13)
      for (let i = 0; i < count; i += 1) E.fine(box(length / count - 0.005, P / 2 - 0.004, 0.012), ['rockLight', 'flagstone', 'taihu'][(i + r) % 3], [-length / 2 + (length / count) * (i + 0.5), (P / 2) * (r + 0.5), 0])
    }
  }
  const stairs = (F, w) => withTag({ kind: 'steps' }, () => {
    for (let i = 0; i < 2; i += 1) F.fine(box(w, (P * (2 - i)) / 3, 0.042), i ? 'rockLight' : 'flagstone', [0, (P * (2 - i)) / 6, 0.006 + 0.042 * (i + 0.5)])
  })
  stairs(placed(Y, [-0.24, 0, SZ]), 0.28)
  stairs(placed(Y, [SX, 0, 0.1], -HALF), 0.26)

  // ---- 主屋：後方與右側兩翼，內側留出抬高的木地板外廊 ----
  const K = 0.41 // 牆高
  const M = 0.045 // 外廊地板高度
  const [X0, X1, Z0, Z1] = [-0.72, 1.06, -1.06, 0.8]
  const body = (x0, x1, z0, z1) => H.fine(box(x1 - x0 - 0.02, K - 0.01, z1 - z0 - 0.02), 'hanokPlaster', [(x0 + x1) / 2, (K - 0.01) / 2, (z0 + z1) / 2])
  body(0.64, X1, Z0, Z1)
  body(0.5, 0.66, 0.42, Z1)
  body(X0, 0.66, Z0, -0.64)
  body(X0, -0.38, -0.66, -0.5)
  hanokWall(placed(H, [0.78, 0, Z1]), 0.56, K, [['plaster', 1.15], ['plaster', 1]])
  hanokWall(placed(H, [0.5, 0, 0.61], -HALF), 0.38, K, [['door', 1], ['brick', 0.8]])
  hanokWall(placed(H, [0.57, 0, 0.42], Math.PI), 0.14, K, [['plaster', 1]])
  hanokWall(placed(H, [0.64, M, -0.11], -HALF), 1.06, K - M, [['door', 1], ['plaster', 0.55], ['door', 1.1], ['plaster', 0.5], ['door', 1]])
  hanokWall(placed(H, [0.13, M, -0.64]), 1.02, K - M, [['door', 1], ['plaster', 0.5], ['door', 1.1], ['plaster', 0.5], ['door', 1]])
  hanokWall(placed(H, [-0.38, 0, -0.57], HALF), 0.14, K, [['plaster', 1]])
  hanokWall(placed(H, [-0.55, 0, -0.5]), 0.34, K, [['window', 1.2], ['plaster', 0.6]])
  hanokWall(placed(H, [X0, 0, -0.78], -HALF), 0.56, K, [['brick', 1]])
  hanokWall(placed(H, [0.17, 0, Z0], Math.PI), 1.78, K, [['plaster', 1], ['window', 1], ['brick', 1.2], ['window', 1], ['plaster', 0.8], ['window', 1], ['brick', 1.2]])
  hanokWall(placed(H, [X1, 0, -0.13], HALF), 1.86, K, [['brick', 1.2], ['window', 1], ['plaster', 0.8], ['window', 1], ['brick', 1.2], ['window', 1], ['plaster', 0.9]])
  engawa(H, [-0.37, 0.63, -0.63, -0.485], M)
  engawa(H, [0.485, 0.63, -0.485, 0.41], M)
  // 外廊的圓礎石、方柱、樑枋與掛燈
  const columns = [[-0.38, -0.5], [-0.09, -0.5], [0.2, -0.5], [0.5, -0.5], [0.5, -0.2], [0.5, 0.11], [0.5, 0.42], [X0, -0.5], [0.5, Z1]]
  for (const [x, z] of columns) {
    H.fine(cyl(0.022, 0.028, 0.018, 10), 'rockLight', [x, 0.009, z])
    H.fine(box(0.034, K, 0.034), 'hanokWood', [x, K / 2, z])
  }
  H.fine(box(0.5 - X0, 0.034, 0.03), 'hanokWood', [(0.5 + X0) / 2, K - 0.02, -0.5])
  H.fine(box(0.03, 0.034, Z1 + 0.5), 'hanokWood', [0.5, K - 0.02, (Z1 - 0.5) / 2])
  H.fine(box(0.88, 0.014, 0.02), 'hanokDark', [0.06, K - 0.06, -0.5])
  H.fine(box(0.02, 0.014, 0.92), 'hanokDark', [0.5, K - 0.06, -0.04])
  for (const [x, z] of [[-0.38, -0.46], [0.2, -0.46], [0.46, -0.2], [0.46, 0.42]]) hanokLantern(H, [x, 0.27, z], 1.15)
  // 脫鞋石與鞋子、廊上的茶几與坐墊
  for (const [x, z, w, d] of [[0.05, -0.445, 0.15, 0.05], [0.445, -0.04, 0.05, 0.15]]) {
    H.fine(rbox(w, 0.024, d, 0.006), 'flagstone', [x, 0.012, z])
    for (const s of [-1, 1]) for (const e of [-1, 1]) H.fine(rbox(w > d ? 0.0085 : 0.02, 0.007, w > d ? 0.02 : 0.0085, 0.003), s > 0 ? 'linen' : 'pink', [x + (w > d ? s * 0.032 + e * 0.0065 : 0), 0.028, z + (w > d ? 0 : s * 0.032 + e * 0.0065)])
  }
  for (const [x, z] of [[0.56, 0.24], [0.56, 0.33]]) H.fine(rbox(0.05, 0.011, 0.05, 0.005), z > 0.3 ? 'pinkSoft' : 'sage', [x, M + 0.006, z])
  H.fine(box(0.05, 0.005, 0.036), 'hanokDark', [0.56, M + 0.024, 0.285])
  for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) H.fine(box(0.005, 0.022, 0.005), 'hanokDark', [0.56 + a * 0.02, M + 0.011, 0.285 + c * 0.013])
  H.fine(ball(0.0075, 8, 6), 'linen', [0.56, M + 0.032, 0.285])

  // ---- 屋頂：右翼貫穿前後，左翼的屋脊接到右翼屋脊，內角一道天溝 ----
  const [roofY, D, RH] = [K - 0.075, 0.84, 0.42]
  hanokRoof(placed(H, [0.78, roofY, -0.15], HALF), [0, 0, 0], 2.18, D, RH)
  const { height } = hanokRoof(placed(H, [0.05, roofY, -0.78]), [0, 0, 0], 1.83, D, RH, { ends: [-1], cut: 0.72 })
  const valley = Array.from({ length: 9 }, (_, i) => {
    const s = (i / 8) * (D / 2)
    return v3(0.36 + s, roofY + height(s) + 0.012, -0.36 - s)
  })
  H.fine(taperTube(valley, () => 0.017, { sides: 6, tall: 0.55 }), 'hanokRidge')

  // ---- 院牆、大門樓與側門 ----
  const [GZ, S0, S1] = [0.31, -0.25, 0.03]
  fieldstoneWall(L, [-W, -W], [-W, GZ - 0.236])
  fieldstoneWall(L, [-W, GZ + 0.236], [-W, W])
  fieldstoneWall(L, [-W - 0.04, W], [S0, W])
  fieldstoneWall(L, [S1, W], [W + 0.04, W])
  fieldstoneWall(L, [W, W], [W, -W])
  fieldstoneWall(L, [W + 0.04, -W], [-W - 0.04, -W])
  withTag({ kind: 'building' }, () => hanokGate(placed(L, [-W, 0, GZ], -HALF)))
  for (const x of [S0, S1]) {
    L.fine(box(0.042, 0.35, 0.05), 'hanokWood', [x, 0.175, W])
    L.fine(rbox(0.054, 0.016, 0.062, 0.004), 'hanokDark', [x, 0.354, W])
  }
  L.fine(box(S1 - S0, C + 0.012, 0.1), 'flagstone', [(S0 + S1) / 2, (C + 0.012) / 2, W])
  withTag({ kind: 'steps' }, () => L.fine(box(0.24, 0.036, 0.05), 'rockLight', [(S0 + S1) / 2, 0.018, W + 0.075]))
  for (const [x, turn] of [[S0 + 0.026, 0.25], [S1 - 0.026, -0.3]]) {
    const D2 = placed(L, [x, C + 0.012, W - 0.02], turn)
    D2.fine(box(0.012, 0.24, 0.125), 'hanokWood', [0, 0.124, -0.066])
    for (let i = 1; i < 5; i += 1) D2.fine(box(0.0135, 0.235, 0.002), 'hanokDark', [0, 0.124, -0.128 + i * 0.025])
    for (const y of [0.05, 0.2]) D2.fine(box(0.018, 0.014, 0.122), 'hanokDark', [0, y, -0.066])
  }
  // 側門外的石板小路
  flagstones(placed(L, [0, 0.02, 0]), (x, z) => x > S0 && x < S1 && z > W + 0.1 && z < 1.52, [S0, S1, W + 0.1, 1.52], 0.001, 0.058)

  // ---- 庭院：古松土堆、石燈籠花圃、石井與盆花 ----
  const mossBed = ([x, z, r], h) => {
    Y.fine(ball(r - 0.01, 20, 8), 'mossGround', [x, 0, z], [0, 0, 0], [1, h / r, 1])
    const count = Math.round((r * Math.PI * 2) / 0.046)
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2
      Y.fine(ball(0.021, 7, 5), ['taihu', 'rockLight', 'parkRock'][(i * 5) % 3], [x + Math.cos(a) * r, 0.008, z + Math.sin(a) * r], [0, i, 0], [1.05, 0.75, 1])
    }
  }
  mossBed(beds[0], 0.018)
  mossBed(beds[1], 0.02)
  mossBed(beds[2], 0.05)
  seokdeung(Y, [0.12, -0.13], 1.15, 0.012)
  for (const [x, z, s, f] of [[0.045, -0.09, 0.42, 'blossom'], [0.19, -0.18, 0.42, 'petal'], [0.06, -0.19, 0.4, null], [0.13, 0.36, 0.62, 'blossom'], [0.07, 0.41, 0.36, 'petal'], [0.185, 0.305, 0.36, null]]) azalea(placed(Y, [0, 0.008, 0]), [x, z], s, f)
  cloudPine(placed(Y, [0, 0.036, 0]), [-0.72, 0.74], 1.12, 2.2)
  for (const [x, z, s, f] of [[-0.87, 0.66, 0.5, null], [-0.58, 0.86, 0.48, 'blossom'], [-0.84, 0.88, 0.45, null]]) azalea(placed(Y, [0, 0.014, 0]), [x, z], s, f)
  stoneWell(Y, [0.17, 0.66])
  for (const [x, z, s, f] of [[0.18, 0.86, 0.55, 'blossom'], [0.25, 0.8, 0.4, null]]) azalea(Y, [x, z], s, f)
  for (const [x, z, s, f] of [[0.37, 0.72, 1.1, 'blossom'], [-0.62, -0.4, 1.05, 'petal'], [0.37, 0.3, 0.9, 'blossom']]) pottedPlant(H, [x, z], s, f, 'clay')
  // 醬缸台：左翼與右翼端牆外
  for (const [x, z, s, t] of [[-1.0, -0.86, 1.25, 'onggi'], [-1.02, -0.68, 1.15, 'onggi'], [-0.98, -0.53, 0.82, 'onggiLight'], [-1.06, -0.43, 0.7, 'onggiLight'], [-0.95, -0.42, 0.72, 'onggiLight']]) onggiJar(Y, [x, z], s, t)
  for (const [x, z, s, t] of [[0.55, 0.955, 0.82, 'onggi'], [0.655, 0.93, 0.92, 'onggi'], [0.745, 0.985, 0.74, 'onggi'], [0.83, 0.92, 1.05, 'onggi'], [0.955, 0.94, 1.15, 'onggi']]) onggiJar(H, [x, z], s, t)
  plumTree(Y, [-1.09, -1.1], 1.12)
  plumTree(Y, [1.13, 1.13], 1.05)
  hanbokWalker(Y, [-0.5, 0.12], 0.01, ['pink', 'linen'], true, 1)
  hanbokWalker(Y, [-0.36, 0.62], 0.004, ['castleBlue', 'petal'], false, 1)

  // ---- 院外：石燈籠、旅客與行李、長椅、花叢與景石 ----
  const O = placed(L, [0, 0.02, 0])
  for (const z of [-0.03, 0.65]) seokdeung(O, [-1.43, z], 1.2)
  traveler(O, [-1.42, -0.5], 0, -1.2, ['sage', 'sand', 'clay'], 'bark')
  traveler(O, [-1.41, -0.32], 0, -1.9, ['pink', 'sage', 'clay'], 'onggiLight')
  traveler(O, [-1.42, 0.94], 0, -1.1, ['sage', 'linen', 'pinkDeep'], 'clay')
  slatBench(O, [-0.55, 1.41])
  slatBench(O, [0.62, 1.41])
  for (const [x, z] of [[-0.33, 1.42], [0.14, 1.42]]) pottedPlant(O, [x, z], 1.15, 'blossom', 'clay')
  for (const [x, z, s, f] of [
    [-1.42, -0.86, 0.9, 'blossom'], [-1.42, -1.12, 0.7, null], [-1.41, 1.18, 0.9, 'blossom'], [-1.2, 1.42, 0.7, 'ginkgo'], [-0.82, 1.42, 0.85, null], [0.92, 1.42, 0.8, null], [1.2, 1.42, 0.95, 'blossom'], [0.32, 1.42, 0.5, 'petal'],
    [1.42, 1.0, 0.8, 'petal'], [1.42, 0.35, 0.9, null], [1.42, -0.3, 0.9, 'blossom'], [1.42, -0.95, 0.8, null], [0.95, -1.42, 0.9, 'blossom'], [0.2, -1.42, 0.8, null], [-0.5, -1.42, 0.9, 'petal'], [-1.1, -1.42, 0.8, null],
  ]) azalea(O, [x, z], s, f)
  for (const [x, z, r] of [[-1.0, 1.43, 0.045], [1.06, 1.43, 0.034], [1.43, 0.66, 0.04], [0.55, -1.43, 0.04], [-1.43, -0.66, 0.03]]) boulder(O, [x, z], r)
  for (let i = 0; i < 90; i += 1) {
    const side = i % 4
    const t = ((i * 0.618) % 1) * 2.7 - 1.35
    const off = 1.385 + ((i * 7) % 5) * 0.022
    const [x, z] = side < 2 ? [t, side ? off : -off] : [side === 2 ? off : -off, t]
    if ((side === 1 && x > -0.3 && x < 0.08) || (side === 3 && z > 0.08 && z < 0.54)) continue
    O.fine(i % 3 ? cone(0.0045, 0.02, 4) : ball(0.0062, 5, 4), i % 3 ? 'moss' : ['petal', 'ginkgo', 'blossom'][i % 9 / 3], [x, i % 3 ? 0.008 : 0.011, z])
  }
}

// ---- 海島水上屋 ----
// 茅草屋頂：四坡（rl 小於 w）或山牆（rl 等於 w），一束束草由簷口往上層層蓋；屋脊沿 x
function thatchRoof(T, [x, y, z], w, d, h, rl = 0, { layers = 4, gap = 0.0098, ridge = true } = {}) {
  const R = placed(T, [x, y, z])
  const at = (side, u, t, out = 0) => {
    const rise = h * t
    const flat = out * (h / Math.hypot(h, d / 2))
    if (side < 2) {
      const s = side ? -1 : 1
      return [u * (w / 2 + (rl / 2 - w / 2) * t), rise + out * 0.7, s * ((d / 2) * (1 - t) + flat)]
    }
    const s = side === 2 ? 1 : -1
    return [s * (w / 2 + (rl / 2 - w / 2) * t + flat), rise + out * 0.7, u * (d / 2) * (1 - t)]
  }
  const hipped = rl < w - 0.001
  const sides = hipped ? [0, 1, 2, 3] : [0, 1]
  const position = []
  for (const side of sides) {
    const [a, b, c, e] = [at(side, -1, 0), at(side, 1, 0), at(side, 1, 1), at(side, -1, 1)]
    position.push(...a, ...b, ...c, ...a, ...c, ...e, ...a, ...c, ...b, ...a, ...e, ...c)
  }
  const shell = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(position, 3))
  shell.computeVertexNormals()
  R.fine(shell, 'thatchGold')
  R.fine(box(w - 0.012, 0.014, d - 0.012), 'bambooDeep', [0, 0.004, 0])
  for (const side of sides) {
    const span = side < 2 ? w : d
    for (let k = 0; k < layers; k += 1) {
      const t0 = k ? k / layers - 0.04 : -0.05
      const t1 = Math.min(1, (k + 1.25) / layers)
      const narrow = side < 2 ? 1 + (rl / w - 1) * Math.max(t0, 0) : 1 - Math.max(t0, 0)
      const count = Math.max(2, Math.round((span * narrow) / gap))
      for (let i = 0; i <= count; i += 1) {
        const n = i * 5 + k * 13 + side * 4 + ((i * i) % 11)
        const u = Math.max(-1, Math.min(1, (i / count) * 2 - 1 + (((n * 3) % 7) - 3) * 0.004))
        const low = t0 - (n % 4) * 0.012
        R.strut(at(side, u, low, 0.007), at(side, u, t1, 0.0025), 0.0044 + (n % 3) * 0.0006, ['straw', 'straw', 'thatchGold', 'straw', 'thatchDeep', 'straw', 'thatchGold', 'straw', 'straw'][n % 9], false, 4)
      }
    }
  }
  // 屋脊與四道斜脊的草捲
  if (hipped) for (const a of [-1, 1]) for (const c of [-1, 1]) R.strut([a * w * 0.505, -0.006, c * d * 0.505], [a * (rl / 2), h + 0.004, 0], 0.0095, 'thatchGold', false, 6)
  if (!ridge) return
  if (rl < 0.02) {
    R.fine(cone(0.03, 0.034, 10), 'thatchGold', [0, h + 0.012, 0])
    R.fine(cyl(0.012, 0.014, 0.012, 8), 'bambooDeep', [0, h + 0.012, 0])
    R.fine(cone(0.01, 0.022, 7), 'thatchGold', [0, h + 0.028, 0])
    return
  }
  R.fine(capsule(0.016, rl).rotateZ(HALF), 'thatchGold', [0, h + 0.004, 0])
  const ties = Math.max(2, Math.round(rl / 0.05))
  for (let i = 0; i <= ties; i += 1) for (const s of [-1, 1]) R.strut([-rl / 2 + (rl / ties) * i, h + 0.02, 0], [-rl / 2 + (rl / ties) * i, h - 0.028, s * 0.036], 0.003, 'bambooDeep', false, 5)
}

// 木板牆：直條木板、上下橫樑與轉角柱；openings 為 [中心, 寬, 種類]（window 有窗台的格窗、door 落地門）
function plankWall(F, w, h, openings = []) {
  F.fine(box(w, h, 0.01), 'logWood', [0, h / 2, -0.006])
  const count = Math.round(w / 0.0185)
  for (let i = 0; i < count; i += 1) {
    const x = -w / 2 + (w / count) * (i + 0.5)
    if (openings.some(([c, ow]) => Math.abs(x - c) < ow / 2)) continue
    F.fine(box(w / count - 0.0025, h, 0.006), i % 3 ? 'hanokWood' : 'logLight', [x, h / 2, 0.001])
  }
  for (const [c, ow, kind] of openings) {
    const [low, high] = [kind === 'window' ? h * 0.36 : 0.004, h * 0.86]
    if (kind === 'window') F.fine(box(ow, low, 0.006), 'hanokWood', [c, low / 2, 0.001])
    F.fine(box(ow, h - high, 0.006), 'hanokWood', [c, (h + high) / 2, 0.001])
    F.fine(box(ow - 0.006, high - low, 0.008), kind === 'open' ? 'logDeep' : 'suiteLit', [c, (low + high) / 2, 0.001])
    for (const s of [-1, 1]) F.fine(box(0.007, high - low, 0.016), 'hanokDark', [c + s * (ow / 2 - 0.003), (low + high) / 2, 0.003])
    F.fine(box(ow + 0.006, 0.007, 0.016), 'hanokDark', [c, high, 0.003])
    if (kind === 'window') {
      F.fine(box(ow + 0.014, 0.007, 0.022), 'hanokDark', [c, low, 0.005])
      F.fine(box(0.004, high - low, 0.012), 'hanokDark', [c, (low + high) / 2, 0.003])
      F.fine(box(ow, 0.004, 0.012), 'hanokDark', [c, (low + high) / 2, 0.003])
    }
    if (kind === 'door') {
      for (const s of [-1, 1]) for (let k = 0; k < 3; k += 1) F.fine(cyl(0.0046, 0.0062, high - low - 0.008, 6), 'linen', [c + s * (ow / 2 - 0.011 - k * 0.008), (low + high) / 2, 0.0065])
      F.fine(box(0.004, high - low, 0.012), 'hanokDark', [c, (low + high) / 2, 0.002])
    }
  }
  for (const s of [-1, 1]) F.fine(box(0.013, h, 0.017), 'hanokDark', [s * w / 2, h / 2, 0])
  F.fine(box(w + 0.01, 0.011, 0.02), 'hanokDark', [0, h - 0.005, 0])
}

// 木欄杆：立柱、上下橫桿與交叉斜條，由 a 到 b
function deckRail(L, [x1, z1], [x2, z2], y, h = 0.05) {
  const w = Math.hypot(x2 - x1, z2 - z1)
  const R = placed(L, [(x1 + x2) / 2, y, (z1 + z2) / 2], -Math.atan2(z2 - z1, x2 - x1))
  R.fine(box(w, 0.0065, 0.011), 'logLight', [0, h, 0])
  R.fine(box(w, 0.004, 0.006), 'hanokWood', [0, h * 0.24, 0])
  const posts = Math.max(1, Math.round(w / 0.085))
  for (let i = 0; i <= posts; i += 1) R.fine(box(0.0085, h + 0.006, 0.0085), 'hanokDark', [-w / 2 + (w / posts) * i, h / 2, 0])
  const bars = Math.max(1, Math.round(w / 0.0165))
  for (let i = 1; i < bars; i += 1) R.fine(box(0.0036, h * 0.76, 0.0036), 'hanokWood', [-w / 2 + (w / bars) * i, h * 0.62, 0])
}

// 水上棧道：橫鋪木板、縱樑、插進海底的木樁與兩側下垂的繩欄；rails 為每側繩欄 [起點比例, 終點比例]，沒有就是 null
function boardwalk(L, [x1, z1], [x2, z2], y, { width = 0.125, rails = [[0, 1], [0, 1]], foot = 0 } = {}) {
  const length = Math.hypot(x2 - x1, z2 - z1)
  const W = placed(L, [(x1 + x2) / 2, y, (z1 + z2) / 2], -Math.atan2(z2 - z1, x2 - x1))
  const count = Math.round(length / 0.0245)
  for (let i = 0; i < count; i += 1) W.fine(box(length / count - 0.0026, 0.009, width + ((i * 7) % 3) * 0.003), ['bridgeWood', 'logLight', 'hanokWood', 'bridgeWood', 'logLight'][(i * 3) % 5], [-length / 2 + (length / count) * (i + 0.5), -0.0045, 0])
  for (const s of [-1, 1]) W.fine(box(length, 0.013, 0.011), 'hanokDark', [0, -0.015, s * (width / 2 - 0.018)])
  const posts = Math.max(1, Math.round(length / 0.15))
  rails.forEach((range, k) => {
    const s = k ? 1 : -1
    const z = s * (width / 2 + 0.002)
    for (let i = 0; i <= posts; i += 1) {
      const t = i / posts
      const px = -length / 2 + 0.008 + (length - 0.016) * t
      const railed = range && t >= range[0] - 0.01 && t <= range[1] + 0.01
      const top = railed ? 0.052 : 0.004
      W.fine(cyl(0.0062, 0.0072, top + y - foot, 7), 'hanokDark', [px, (top - y + foot) / 2, z])
      if (!railed) continue
      W.fine(cyl(0.0078, 0.0078, 0.005, 7), 'logLight', [px, top, z])
      if (i < posts && (i + 1) / posts <= range[1] + 0.01) W.fine(taperTube(smoothLine([[px, 0.044, z], [px + (length - 0.016) / posts / 2, 0.026, z], [px + (length - 0.016) / posts, 0.044, z]], 8), () => 0.0024, { sides: 5 }), 'straw')
    }
  })
}

// 彎頸木燈柱：立在棧道或屋角，掛一盞玻璃燈
const reefLamp = tagged('prop', function reefLamp(L, [x, z], y, turn = 0, h = 0.21) {
  const P = placed(L, [x, y, z], turn)
  P.fine(cyl(0.006, 0.0075, h, 7), 'hanokDark', [0, h / 2, 0])
  P.fine(taperTube(smoothLine([[0, h - 0.03, 0], [0.005, h + 0.008, 0], [0.028, h + 0.012, 0], [0.044, h - 0.004, 0]], 10), () => 0.0042, { sides: 6 }), 'hanokDark')
  P.fine(cone(0.0145, 0.012, 10), 'bronzeDeep', [0.044, h - 0.01, 0])
  P.fine(ball(0.0115, 9, 7), 'lamp', [0.044, h - 0.024, 0], [0, 0, 0], [1, 1.2, 1])
})

// 水上屋：高腳木平台、木板屋、四坡茅草頂、面海的露台與下水木梯；L 的 +z 朝海，海底為 y 0
function overwaterVilla(T, D, seed = 0) {
  const [W, Z0, Z1] = [0.4, -0.2, 0.235]
  // 平台與支柱
  const boards = Math.round((Z1 - Z0) / 0.0215)
  for (let i = 0; i < boards; i += 1) T.fine(box(W, 0.01, (Z1 - Z0) / boards - 0.002), ['bridgeWood', 'logLight', 'hanokWood'][(i * 5 + seed) % 3], [0, D - 0.005, Z0 + ((Z1 - Z0) / boards) * (i + 0.5)])
  for (const s of [-1, 1]) T.fine(box(0.012, 0.018, Z1 - Z0 + 0.008), 'hanokDark', [s * (W / 2 - 0.004), D - 0.017, (Z0 + Z1) / 2])
  for (const z of [Z0, Z1]) T.fine(box(W + 0.01, 0.018, 0.012), 'hanokDark', [0, D - 0.017, z])
  for (const px of [-0.175, 0, 0.175]) for (const pz of [Z0 + 0.03, 0.02, Z1 - 0.03]) {
    T.fine(cyl(0.0092, 0.0105, D - 0.012, 8), 'hanokDark', [px, (D - 0.012) / 2, pz])
    T.fine(cyl(0.014, 0.016, 0.01, 8), 'parkRock', [px, 0.005, pz])
  }
  for (const s of [-1, 1]) {
    T.strut([s * 0.175, 0.14, Z1 - 0.03], [s * 0.175, D - 0.03, 0.02], 0.0042, 'hanokWood', false, 5)
    T.strut([s * 0.175, 0.14, 0.02], [s * 0.175, D - 0.03, Z1 - 0.03], 0.0042, 'hanokWood', false, 5)
  }
  // 木屋
  const [w, d, h, cz] = [0.29, 0.25, 0.165, -0.055]
  const H = placed(T, [0, D, cz])
  H.fine(box(w - 0.016, h, d - 0.016), 'logDeep', [0, h / 2, 0])
  plankWall(placed(H, [0, 0, d / 2]), w, h, [[0, 0.15, 'door']])
  plankWall(placed(H, [0, 0, -d / 2], Math.PI), w, h, [[seed % 2 ? 0.05 : -0.05, 0.075, 'door']])
  for (const s of [-1, 1]) plankWall(placed(H, [s * w / 2, 0, 0], s * HALF), d, h, [[0, 0.085, 'window']])
  brassLantern(H, [0.105, h - 0.012, d / 2 + 0.03], 0.95)
  brassLantern(H, [-0.105, h - 0.012, d / 2 + 0.03], 0.95)
  thatchRoof(T, [0, D + h - 0.022, cz], 0.44, 0.4, 0.2)
  // 露台：欄杆在下水梯處留缺口、躺椅、圓桌與盆栽
  const LX = 0.125
  deckRail(T, [-W / 2 + 0.006, Z1 - 0.006], [LX - 0.036, Z1 - 0.006], D)
  deckRail(T, [LX + 0.036, Z1 - 0.006], [W / 2 - 0.006, Z1 - 0.006], D)
  for (const s of [-1, 1]) deckRail(T, [s * (W / 2 - 0.006), Z0 + 0.01], [s * (W / 2 - 0.006), Z1 - 0.006], D)
  withTag({ kind: 'steps' }, () => {
    const [top, low] = [[D - 0.004, Z1 + 0.004], [0.055, Z1 + 0.115]]
    for (const s of [-1, 1]) {
      T.strut([LX + s * 0.026, top[0], top[1]], [LX + s * 0.026, low[0], low[1]], 0.0052, 'hanokDark', false, 6)
      T.strut([LX + s * 0.026, top[0] + 0.05, top[1]], [LX + s * 0.026, low[0] + 0.09, low[1] - 0.02], 0.0034, 'logLight', false, 6)
      T.strut([LX + s * 0.026, low[0] + 0.02, low[1] - 0.02], [LX + s * 0.026, low[0] + 0.09, low[1] - 0.02], 0.0034, 'logLight', false, 6)
    }
    for (let i = 1; i < 8; i += 1) T.fine(box(0.052, 0.005, 0.015), 'bridgeWood', [LX, top[0] + ((low[0] - top[0]) * i) / 8, top[1] + ((low[1] - top[1]) * i) / 8])
  })
  sunbed(T, [-0.075, 0.152], HALF, D)
  withTag({ kind: 'prop' }, () => {
    T.fine(cyl(0.0165, 0.0165, 0.004, 12), 'logLight', [-0.028, D + 0.028, 0.15])
    T.fine(cyl(0.003, 0.0085, 0.027, 7), 'hanokDark', [-0.028, D + 0.0135, 0.15])
    T.fine(ball(0.0058, 7, 5), seed % 2 ? 'coralGold' : 'palmLight', [-0.028, D + 0.035, 0.15])
  })
  pottedPlant(placed(T, [0, D, 0]), [-0.165, 0.12], 0.6, seed % 2 ? 'berrySoft' : null, 'clay')
}

// 海島上的迎賓主屋：高腳木平台、長廊與開放餐廳、茅草大屋頂與門廊；L 的 +z 為大門（朝棧道）
function islandLodge(T, D) {
  const [W, Z0, Z1] = [1.0, -0.31, 0.33]
  const boards = Math.round((Z1 - Z0) / 0.023)
  for (let i = 0; i < boards; i += 1) T.fine(box(W, 0.01, (Z1 - Z0) / boards - 0.002), ['bridgeWood', 'logLight', 'hanokWood'][(i * 5) % 3], [0, D - 0.005, Z0 + ((Z1 - Z0) / boards) * (i + 0.5)])
  for (const s of [-1, 1]) T.fine(box(0.014, 0.022, Z1 - Z0), 'hanokDark', [s * W / 2, D - 0.018, (Z0 + Z1) / 2])
  for (const z of [Z0, Z1]) T.fine(box(W + 0.014, 0.022, 0.014), 'hanokDark', [0, D - 0.018, z])
  for (let i = 0; i < 7; i += 1) for (const z of [Z0 + 0.02, 0, Z1 - 0.02]) T.fine(cyl(0.0105, 0.012, D, 8), 'hanokDark', [-W / 2 + 0.02 + ((W - 0.04) / 6) * i, D / 2, z])
  // 主屋：左段為開放餐廳，右段為木板屋
  const h = 0.21
  const [x0, x1, z0, z1] = [-0.17, 0.42, -0.23, 0.17]
  const H = placed(T, [0, D, 0])
  H.fine(box(x1 - x0 - 0.016, h, z1 - z0 - 0.016), 'logDeep', [(x0 + x1) / 2, h / 2, (z0 + z1) / 2])
  plankWall(placed(H, [(x0 + x1) / 2, 0, z1]), x1 - x0, h, [[-0.125, 0.17, 'door'], [0.17, 0.12, 'window']])
  plankWall(placed(H, [(x0 + x1) / 2, 0, z0], Math.PI), x1 - x0, h, [[-0.16, 0.12, 'window'], [0.13, 0.12, 'window']])
  plankWall(placed(H, [x1, 0, (z0 + z1) / 2], HALF), z1 - z0, h, [[0, 0.13, 'window']])
  plankWall(placed(H, [x0, 0, (z0 + z1) / 2], -HALF), z1 - z0, h, [[0, 0.2, 'door']])
  for (const x of [-0.42, -0.3]) for (const z of [-0.22, 0.17]) {
    H.fine(cyl(0.0095, 0.0115, h, 8), 'hanokDark', [x, h / 2, z])
    H.strut([x, h * 0.72, z], [x + 0.045, h, z], 0.005, 'hanokWood', false, 5)
  }
  for (const z of [-0.22, 0.17]) H.fine(box(0.28, 0.014, 0.014), 'hanokDark', [-0.3, h, z])
  H.fine(box(0.014, 0.014, 0.4), 'hanokDark', [-0.42, h, -0.025])
  for (const [x, z] of [[-0.335, -0.13], [-0.335, 0.08]]) withTag({ kind: 'prop' }, () => {
    H.fine(cyl(0.034, 0.034, 0.006, 14), 'linen', [x, 0.044, z])
    H.fine(cyl(0.004, 0.012, 0.042, 7), 'hanokDark', [x, 0.021, z])
    H.fine(ball(0.008, 7, 5), 'berrySoft', [x, 0.054, z])
    for (let i = 0; i < 4; i += 1) {
      const [c, s] = [Math.cos(i * HALF + 0.78), Math.sin(i * HALF + 0.78)]
      H.fine(rbox(0.022, 0.006, 0.022, 0.003), 'rosePale', [x + c * 0.054, 0.026, z + s * 0.054], [0, -(i * HALF + 0.78), 0])
      H.fine(box(0.004, 0.03, 0.022), 'hanokWood', [x + c * 0.065, 0.04, z + s * 0.065], [0, -(i * HALF + 0.78), 0])
      H.fine(cyl(0.007, 0.007, 0.024, 6), 'hanokWood', [x + c * 0.054, 0.012, z + s * 0.054])
    }
  })
  brassLantern(H, [-0.335, h - 0.01, -0.025], 1.3)
  // 屋頂：四坡大屋頂、屋脊上再疊一段抬高的小屋頂、門廊的山牆屋頂
  thatchRoof(T, [0, D + h - 0.03, -0.028], 1.02, 0.58, 0.31, 0.56, { layers: 6 })
  thatchRoof(T, [0.03, D + h + 0.175, -0.028], 0.5, 0.26, 0.165, 0.4, { layers: 3 })
  const PX = 0
  const porch = placed(T, [PX, D, 0])
  for (const s of [-1, 1]) {
    porch.fine(cyl(0.0105, 0.0125, h - 0.02, 8), 'logWood', [s * 0.125, (h - 0.02) / 2, Z1 - 0.025])
    brassLantern(porch, [s * 0.09, h - 0.03, Z1 - 0.01], 1.15)
  }
  porch.fine(box(0.29, 0.015, 0.015), 'hanokDark', [0, h - 0.022, Z1 - 0.025])
  thatchRoof(placed(T, [PX, D + h - 0.022, 0.2], HALF), [0, 0, 0], 0.36, 0.36, 0.19, 0.36, { layers: 4 })
  boardGable(placed(T, [PX, D + h - 0.018, Z1 + 0.012]), 0.145, 0.15)
  // 平台欄杆、門前石階旁的盆栽
  const y = D
  deckRail(T, [-W / 2 + 0.008, Z1 - 0.008], [PX - 0.14, Z1 - 0.008], y, 0.055)
  deckRail(T, [PX + 0.14, Z1 - 0.008], [W / 2 - 0.008, Z1 - 0.008], y, 0.055)
  deckRail(T, [-W / 2 + 0.008, Z0 + 0.008], [-W / 2 + 0.008, Z1 - 0.008], y, 0.055)
  deckRail(T, [W / 2 - 0.008, Z0 + 0.008], [W / 2 - 0.008, Z1 - 0.008], y, 0.055)
  deckRail(T, [-W / 2 + 0.008, Z0 + 0.008], [W / 2 - 0.008, Z0 + 0.008], y, 0.055)
  sunbed(T, [0.27, 0.25], Math.PI, y)
  for (const [x, z, f] of [[-0.22, 0.27, 'berrySoft'], [0.46, 0.28, null]]) pottedPlant(placed(T, [0, D, 0]), [x, z], 0.8, f, 'clay')
}

// 獨木舟：兩頭尖翹的船身、座艙與槳；drive 有值時有人划著前進
const kayak = tagged('vehicle', function kayak(L, [x, y, z], angle, token, drive = null) {
  const B = drive ? L.rig([x, y, z], { type: 'drive', dir: [Math.cos(angle), -Math.sin(angle)], min: drive[0], max: drive[1], ms: 26000 }) : placed(L, [x, y, z])
  const V = placed(B, [0, 0, 0], angle)
  V.fine(ball(0.022, 16, 8), token, [0, 0.008, 0], [0, 0, 0], [5.2, 0.62, 1])
  for (const s of [-1, 1]) V.fine(cone(0.0075, 0.03, 7), token, [s * 0.108, 0.013, 0], [0, 0, -s * 1.25])
  V.fine(ball(0.0135, 12, 6), 'hanokDark', [-0.006, 0.0165, 0], [0, 0, 0], [2.1, 0.5, 0.95])
  V.fine(box(0.17, 0.0022, 0.003), 'linen', [0, 0.0215, 0])
  if (!drive) {
    V.strut([-0.07, 0.024, -0.014], [0.062, 0.024, 0.012], 0.0022, 'straw', false, 5)
    for (const [dx, dz] of [[-0.078, -0.0155], [0.07, 0.0135]]) V.fine(ball(0.009, 7, 5), 'linen', [dx, 0.024, dz], [0, 0.2, 0], [1.5, 0.3, 0.7])
    return
  }
  V.fine(capsule(0.0125, 0.02), 'kayakOrange', [-0.006, 0.042, 0])
  V.fine(ball(0.0118, 9, 7), 'cream', [-0.004, 0.071, 0])
  V.fine(cyl(0.0205, 0.0215, 0.003, 12), 'straw', [-0.004, 0.078, 0])
  V.fine(cyl(0.0095, 0.012, 0.01, 10), 'straw', [-0.004, 0.084, 0])
  V.strut([0.012, 0.064, -0.062], [0.012, 0.03, 0.062], 0.0022, 'straw', false, 5)
  V.fine(ball(0.009, 7, 5), 'linen', [0.012, 0.067, -0.07], [0.25, 0, 0], [0.4, 0.7, 1.5])
  V.fine(ball(0.009, 7, 5), 'linen', [0.012, 0.027, 0.07], [0.25, 0, 0], [0.4, 0.7, 1.5])
})

// 粉色海灘傘：扇貝邊的傘面與白色傘骨
const beachUmbrella = tagged('prop', function beachUmbrella(L, [x, z], y, size = 1, token = 'rose') {
  const U = placed(L, [x, y, z])
  U.fine(cyl(0.0036, 0.0042, 0.17 * size, 7), 'teak', [0, 0.085 * size, 0])
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2
    U.fine(new SphereGeometry(0.088 * size, 3, 6, a, Math.PI / 5, 0, 1.12), i % 2 ? 'linen' : token, [0, 0.107 * size, 0], [0, 0, 0], [1, 0.74, 1])
    U.fine(new SphereGeometry(0.086 * size, 3, 5, a, Math.PI / 5, 0, 1.12).scale(-1, 1, 1).rotateY(0), 'rosePale', [0, 0.106 * size, 0], [0, 0, 0], [-1, 0.74, 1])
  }
  U.fine(ball(0.0062, 7, 5), 'teak', [0, 0.176 * size, 0])
})

// 珊瑚叢：腦珊瑚、枝狀珊瑚、桌狀珊瑚與海葵，高度不超過水面
const coralPatch = tagged('prop', function coralPatch(L, [x, z], r, seed) {
  const COLORS = ['coralPink', 'coralTeal', 'coralPlum', 'coralGold', 'coralTeal']
  const count = Math.round(r * 62)
  for (let i = 0; i < count; i += 1) {
    const [a, t] = [i * 2.39996 + seed, Math.sqrt((i + 0.5) / count)]
    const [cx, cz] = [x + Math.cos(a) * r * t, z + Math.sin(a) * r * t]
    const token = COLORS[(i * 3 + seed) % 5]
    const kind = (i + seed) % 4
    const s = 0.8 + ((i * 7) % 5) * 0.12
    if (kind === 0) L.fine(ball(0.026 * s, 9, 6), token, [cx, 0.012, cz], [0, i, 0], [1.15, 0.8, 1])
    else if (kind === 1) for (let k = 0; k < 6; k += 1) {
      const b = k * 1.047 + i
      L.strut([cx, 0.004, cz], [cx + Math.cos(b) * 0.02 * s, 0.05 * s, cz + Math.sin(b) * 0.02 * s], 0.0042, token, false, 5)
      L.fine(ball(0.0055, 5, 4), token, [cx + Math.cos(b) * 0.02 * s, 0.052 * s, cz + Math.sin(b) * 0.02 * s])
    }
    else if (kind === 2) {
      L.fine(cyl(0.032 * s, 0.018 * s, 0.009, 9), token, [cx, 0.036 * s, cz])
      L.fine(cyl(0.007, 0.011, 0.034 * s, 6), token, [cx, 0.017 * s, cz])
    } else for (let k = 0; k < 7; k += 1) L.fine(ball(0.009 * s, 6, 4), token, [cx + Math.cos(k * 1.05) * 0.013 * (k ? 1 : 0), 0.014 + (k ? 0 : 0.008), cz + Math.sin(k * 1.05) * 0.013 * (k ? 1 : 0)])
  }
  for (let i = 0; i < 5; i += 1) L.fine(ball(0.013 + (i % 3) * 0.005, 7, 5), i % 2 ? 'taihu' : 'parkRock', [x + Math.cos(i * 1.4 + seed) * r * 1.15, 0.008, z + Math.sin(i * 1.4 + seed) * r * 1.15], [i, i * 2, 0], [1.3, 0.8, 1])
})

// 由平滑輪廓一圈圈往上收成的沙丘：profile 為 [輪廓比例, 高度]
function sandMound(loop, [cx, cz], profile) {
  const position = []
  const rings = profile.map(([k, y]) => loop.map(([x, z]) => [cx + (x - cx) * k, y, cz + (z - cz) * k]))
  for (let j = 0; j < rings.length - 1; j += 1) for (let i = 0; i < loop.length; i += 1) {
    const n = (i + 1) % loop.length
    const [a, b, c, d] = [rings[j][i], rings[j][n], rings[j + 1][n], rings[j + 1][i]]
    position.push(...a, ...c, ...b, ...a, ...d, ...c)
  }
  const top = rings.at(-1)
  const y = profile.at(-1)[1]
  for (let i = 0; i < loop.length; i += 1) position.push(cx, y, cz, ...top[(i + 1) % loop.length], ...top[i])
  const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.computeVertexNormals()
  // 輪廓繞行方向相反時翻面
  if (geometry.attributes.normal.array.at(-2) < 0) {
    const p = geometry.attributes.position.array
    for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k += 1) [p[i + 3 + k], p[i + 6 + k]] = [p[i + 6 + k], p[i + 3 + k]]
    geometry.computeVertexNormals()
  }
  return geometry
}

// 海島水上屋：清澈潟湖上的沙洲主屋、之字形棧道與六棟茅草水上屋
function overwaterHotel(b) {
  const L = unlined(plinth(b, '海島水上屋', 3.6, 1.4, { ornate: 0 }))
  b.outline = 'soft'
  const [WY, S, D] = [0.125, 0.172, 0.262] // 水面、沙洲頂面、棧道與屋子的平台高度
  const E = 3.5

  // ---- 海底、沙洲與海水 ----
  L.fine(roundedSlab(E, 0.42, 0.008), 'reefBed')
  for (const [points, y, token] of [
    [[[-0.4, 1.68], [0.2, 1.3], [0.72, 1.32], [1.05, 1.5], [1.2, 1.7], [0.4, 1.73]], 0.0025, 'reefBedDeep'],
    [[[1.3, 1.3], [1.36, 0.5], [1.5, -0.2], [1.72, -0.5], [1.73, 0.6], [1.66, 1.3]], 0.0025, 'reefBedDeep'],
    [[[-0.3, -1.0], [0.0, -1.18], [0.35, -1.5], [0.9, -1.72], [-0.3, -1.73], [-0.6, -1.5]], 0.0025, 'reefBedDeep'],
    [[[0.45, 0.3], [0.7, 0.32], [0.62, 0.52], [0.1, 0.62], [-0.2, 0.7], [-0.1, 0.45]], 0.0025, 'reefBedDeep'],
    [[[0.5, -0.8], [0.85, -0.95], [1.3, -0.95], [1.4, -0.85], [0.8, -0.83]], 0.0025, 'reefBedDeep'],
  ]) L.fine(gardenSlab(points, 0.008 + y), token)
  const SHORE = [[-1.46, 0.42], [-1.26, 0.78], [-0.92, 0.78], [-0.62, 0.5], [-0.5, 0.12], [-0.52, -0.3], [-0.56, -0.7], [-0.68, -1.12], [-0.92, -1.36], [-1.24, -1.4], [-1.48, -1.16], [-1.56, -0.7], [-1.53, -0.1]]
  const loop = smoothLoop(SHORE).slice(0, -1)
  const mid = [-1.03, -0.28]
  L.fine(sandMound(loop, mid, [[1.16, 0.006], [1.1, 0.055], [1.04, 0.098], [1, WY + 0.002]]), 'beachSand')
  L.fine(sandMound(loop, mid, [[1.012, WY - 0.004], [0.975, WY + 0.012], [0.945, WY + 0.022]]), 'wetSand')
  L.fine(sandMound(loop, mid, [[0.965, WY + 0.013], [0.9, WY + 0.031], [0.82, S - 0.006], [0.74, S]]), 'beachSand')
  // 海水：只有水面與四周的側面，看得進水裡
  L.fine(roundedSlab(E - 0.006, 0.42, 0.002), 'reefWater', [0, WY - 0.002, 0])
  const edge = roundedShape(E - 0.006, 0.42).getPoints(10)
  const side = edge.slice(1).flatMap((q, i) => {
    const [a, c] = [edge[i], q]
    return [[a.x, 0, a.y], [c.x, WY - 0.002, c.y], [c.x, 0, c.y], [a.x, 0, a.y], [a.x, WY - 0.002, a.y], [c.x, WY - 0.002, c.y]]
  })
  const skirt = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(side.flat(), 3))
  skirt.computeVertexNormals()
  L.fine(skirt, 'reefWater')
  // 岸邊的白浪與遠處的細浪
  const foam = (k, r, from, to) => L.fine(taperTube(loop.slice(from, to).map(([x, z], i) => v3(mid[0] + (x - mid[0]) * (k + Math.sin(i * 0.9) * 0.006), WY + 0.0015, mid[1] + (z - mid[1]) * (k + Math.sin(i * 0.9) * 0.006))), (t) => r * Math.sin(Math.min(1, Math.max(0, t * 0.94 + 0.03)) * Math.PI) ** 0.6, { sides: 5, tall: 0.35 }), 'parkFoam')
  foam(1.024, 0.0085, 0, 72)
  foam(1.075, 0.0055, 2, 24)
  foam(1.07, 0.0052, 28, 48)
  foam(1.12, 0.004, 8, 20)

  // ---- 棧道與平台 ----
  const [J, A, B] = [[-0.2, -0.35], [0.35, 0.22], [0.35, -0.84]]
  const lodge = [-1.03, -0.35]
  boardwalk(L, [lodge[0] + 0.33, J[1]], [J[0] - 0.05, J[1]], D, { foot: 0.05 })
  boardwalk(L, [J[0] + 0.05, J[1] + 0.055], [A[0] - 0.055, A[1] - 0.055], D - 0.0008)
  boardwalk(L, [J[0] + 0.05, J[1] - 0.055], [B[0] - 0.055, B[1] + 0.055], D - 0.0008)
  boardwalk(L, [A[0], A[1] - 0.06], [B[0], B[1] + 0.06], D - 0.0016, { rails: [[0, 0.12], [0, 1]] })
  for (const [x, z] of [J, A, B]) {
    for (let i = 0; i < 8; i += 1) L.fine(box(0.19, 0.0095, 0.0215), ['bridgeWood', 'logLight', 'hanokWood'][(i * 2) % 3], [x, D - 0.0035, z - 0.0835 + i * 0.0238])
    for (const s of [-1, 1]) for (const e of [-1, 1]) L.fine(cyl(0.0085, 0.0098, D - 0.008, 7), 'hanokDark', [x + s * 0.075, (D - 0.008) / 2, z + e * 0.075])
  }
  const villas = [
    { at: [0.2, 1.05], rot: 0, from: [A[0] - 0.035, A[1] + 0.07], seed: 0 },
    { at: [1.0, 0.94], rot: HALF / 2, from: [A[0] + 0.075, A[1] + 0.075], seed: 1 },
    { at: [1.12, 0.16], rot: HALF, from: [A[0] + 0.08, 0.16], seed: 2 },
    { at: [1.12, -0.58], rot: HALF, from: [B[0] + 0.02, -0.58], seed: 3 },
    { at: [0.98, -1.3], rot: HALF * 1.45, from: [B[0] + 0.08, B[1] - 0.05], seed: 4 },
    { at: [0.12, -1.38], rot: Math.PI, from: [B[0] - 0.055, B[1] - 0.075], seed: 5 },
  ]
  for (const { at: [x, z], rot, from, seed } of villas) {
    const T = placed(L, [x, 0, z], rot)
    overwaterVilla(T, D, seed)
    // 從樞紐平台接到屋後的小棧道
    const door = [x - Math.sin(rot) * 0.196, z - Math.cos(rot) * 0.196]
    boardwalk(L, from, door, D - 0.0024 - seed * 0.0002, { width: 0.1, rails: [[0.12, 0.95], [0.12, 0.95]] })
  }
  reefLamp(L, [J[0] + 0.085, J[1]], D, Math.PI)
  reefLamp(L, [B[0] - 0.02, B[1] - 0.085], D, 2.4)
  reefLamp(L, [A[0] - 0.085, A[1] + 0.045], D, 0.8)

  // ---- 沙洲：主屋、椰林、海灘傘、吊床與碼頭 ----
  const I = placed(L, [0, S, 0])
  islandLodge(placed(L, [lodge[0], S, lodge[1]], HALF), D - S)
  // 小碼頭與停靠的木艇
  boardwalk(L, [-0.98, -1.2], [-0.98, -1.68], D - 0.03, { width: 0.15, rails: [[0.3, 1], [0.3, 0.55]] })
  withTag({ kind: 'steps' }, () => {
    for (let i = 0; i < 3; i += 1) L.fine(box(0.14, 0.012, 0.026), 'bridgeWood', [-0.98, S + 0.012 + i * 0.014, -1.135 - i * 0.024])
  })
  reefLamp(L, [-1.035, -1.655], D - 0.03, 0.3)
  rowboat(L, [-0.72, WY - 0.003, -1.55], HALF * 0.92)
  L.strut([-0.905, D + 0.01, -1.6], [-0.74, WY + 0.045, -1.42], 0.0016, 'straw', false, 4)
  for (const [x, z, h, lean, turn] of [[-1.42, 0.2, 0.5, 0.05, 2.4], [-1.13, 0.32, 0.46, 0.06, 1.2], [-1.44, -0.16, 0.62, 0.05, 3.4], [-1.42, -0.88, 0.68, 0.05, 2.8], [-1.06, -1.02, 0.6, 0.06, -0.6], [-1.3, 0.5, 0.36, 0.07, 1.8]]) palmTree(I, [x, z], h, 0, lean, turn)
  for (const [x, z, s, turn] of [[-1.42, -0.52, 0.8, 1], [-1.24, -1.0, 0.8, 4], [-1.3, 0.3, 0.62, 3]]) bananaPlant(I, [x, z], s, 0, turn)
  for (const [x, z, s] of [[-1.42, 0.36, 1.2], [-1.24, 0.24, 1.2], [-1.35, 0.06, 1], [-1.42, -0.34, 1.1], [-1.43, -0.7, 1.2], [-1.3, -0.95, 1.1], [-1.16, -0.98, 1.2], [-0.94, -0.96, 1.2], [-1.36, -1.08, 1.1], [-1.18, 0.46, 1], [-1.02, 0.24, 0.8]]) fernBush(I, [x, z], s)
  for (const [x, z, s, f] of [[-1.13, -1.22, 0.6, null], [-0.92, -1.08, 0.75, 'berrySoft'], [-1.24, -1.14, 0.75, 'blossom'], [-1.38, 0.46, 0.7, 'berrySoft'], [-1.22, 0.38, 0.65, null], [-1.02, 0.36, 0.6, 'blossom'], [-0.7, -0.92, 0.6, 'berrySoft']]) azalea(I, [x, z], s, f)
  for (const [x, z, a] of [[-0.84, 0.44, 0.5], [-0.78, 0.35, 0.5], [-0.66, -0.66, -0.35], [-0.7, -0.76, -0.35]]) sunbed(I, [x, z], a, 0)
  beachUmbrella(I, [-0.9, 0.37], 0, 1.05)
  beachUmbrella(I, [-0.76, -0.67], 0, 1.05)
  // 椰樹之間的吊床
  withTag({ kind: 'prop' }, () => {
    const [p, q] = [[-1.09, 0.6], [-0.92, 0.6]]
    for (const [x, z] of [p, q]) I.fine(cyl(0.005, 0.006, 0.12, 7), 'hanokDark', [x, 0.06, z])
    for (let i = -3; i <= 3; i += 1) I.fine(taperTube(smoothLine([[p[0], 0.108, p[1]], [p[0] + 0.05, 0.062, p[1] + i * 0.0065], [q[0] - 0.05, 0.062, q[1] + i * 0.0065], [q[0], 0.108, q[1]]], 10), () => 0.0042, { sides: 5, tall: 0.6 }), i % 2 ? 'linen' : 'rosePale')
  })
  for (const [x, z] of [[-0.66, -0.2], [-0.66, -0.5]]) pottedPlant(I, [x, z], 1.1, 'berrySoft', 'clay')
  for (const [x, z, k] of [[-1.28, 0.64, 0], [-0.72, 0.5, 1], [-0.63, 0.06, 2], [-1.12, 0.7, 2], [-0.72, -1.02, 1], [-0.64, -0.36, 0]]) {
    if (k) I.fine(ball(0.009, 7, 5), k > 1 ? 'blossom' : 'linen', [x, 0, z], [0, x * 7, 0], [1.2, 0.6, 1])
    else for (let i = 0; i < 5; i += 1) I.fine(cone(0.0052, 0.02, 4), 'monk', [x + Math.cos(i * 1.257) * 0.009, 0.001, z + Math.sin(i * 1.257) * 0.009], [HALF, 0, -i * 1.257 - HALF], [1, 1, 0.5])
  }
  for (const [x, z, r] of [[-1.33, 0.6, 0.024], [-1.29, 0.57, 0.016], [-0.86, -1.16, 0.02]]) boulder(I, [x, z], r, -0.004, false, 'taihu')

  // ---- 珊瑚礁、魚群、獨木舟與戲水的人 ----
  for (const [x, z, r, seed] of [[-0.82, 1.32, 0.2, 1], [-0.38, 1.5, 0.12, 2], [-1.2, 1.38, 0.1, 5], [1.46, -1.36, 0.15, 3], [1.58, -0.18, 0.08, 4], [1.56, 0.62, 0.08, 6], [0.56, 1.42, 0.09, 7], [-0.12, 0.28, 0.08, 8], [0.62, -0.32, 0.07, 9], [-0.36, -1.3, 0.09, 10], [-0.1, 0.72, 0.07, 11]]) coralPatch(placed(L, [0, 0.008, 0]), [x, z], r, seed)
  for (const [cx, cz, rx, rz, phase, dir, token] of [[-0.82, 1.32, 0.3, 0.2, 0, 1, 'monk'], [-0.82, 1.32, 0.27, 0.23, 0.35, 1, 'coralGold'], [-0.82, 1.32, 0.33, 0.18, 0.7, -1, 'berrySoft'], [0.7, -0.24, 0.17, 0.16, 0.2, 1, 'coralGold'], [0.7, -0.24, 0.14, 0.18, 0.7, 1, 'monk'], [-0.36, -1.3, 0.13, 0.15, 0.4, -1, 'berrySoft']]) {
    const K = L.rig([cx, 0.085, cz], { type: 'swim', cx, cz, rx, rz, phase, dir })
    K.fine(ball(0.0095, 8, 6), token, [0, 0, 0], [0, 0, 0], [0.5, 0.85, 1.7])
    K.fine(cone(0.0085, 0.013, 4), token, [0, 0, -0.019], [HALF, 0, 0], [0.4, 1, 1])
    K.fine(box(0.0098, 0.0125, 0.003), 'linen', [0, 0, 0.004])
  }
  kayak(L, [0.6, WY - 0.004, 1.12], 0.75, 'kayakPink')
  kayak(L, [1.5, WY - 0.004, 0.42], HALF + 0.35, 'kayakOrange')
  kayak(L, [1.42, WY - 0.004, -0.92], 0.25, 'kayakPink')
  kayak(L, [0, WY - 0.004, 1.61], 0, 'truckTeal', [-1.25, 1.25])
  for (const [x, z, token] of [[-0.3, 0.56, 'berrySoft'], [-0.18, 0.5, 'indigo'], [0.62, -0.08, 'parkButter']]) {
    L.fine(ball(0.0125, 9, 7), 'cream', [x, WY + 0.021, z])
    L.fine(ball(0.0128, 9, 7), 'cedarDeep', [x, WY + 0.025, z - 0.002])
    L.fine(ball(0.017, 9, 6), token, [x, WY + 0.003, z], [0, 0, 0], [1.1, 0.7, 0.8])
    L.fine(new TorusGeometry(0.031, 0.0014, 4, 22).rotateX(HALF), 'parkFoam', [x, WY + 0.001, z])
  }
  L.fine(new TorusGeometry(0.028, 0.01, 8, 20).rotateX(HALF), 'rose', [-0.24, WY + 0.005, 0.64])
  for (let k = 0; k < 6; k += 1) L.fine(ball(0.0072, 6, 5), 'linen', [-0.24 + Math.cos(k * 1.047) * 0.028, WY + 0.01, 0.64 + Math.sin(k * 1.047) * 0.028], [0, 0, 0], [1, 0.8, 1])
  traveler(L, [0.02, -0.155], D, 0.8, ['linen', 'sand', 'rose'], 'clay')
  traveler(L, [-0.36, -0.33], D, HALF, ['berrySoft', 'linen', 'truckTeal'], null)
}

// ---- 中東北非特色住宿 ----
// 馬蹄形拱（上圓下束）的輪廓：寬 w（拱券最寬處）、高 h
function moorShape(w, h, pinch = 0.84) {
  const r = w / 2
  const a = Math.acos(pinch)
  const cy = h - r
  const shape = new Shape().moveTo(-r * pinch, 0).lineTo(r * pinch, 0).lineTo(r * pinch, cy - Math.sin(a) * r)
  shape.absarc(0, cy, r, -a, Math.PI + a, false)
  shape.closePath()
  return shape
}
const moorPane = (w, h, depth) => new ExtrudeGeometry(moorShape(w, h), { depth, bevelEnabled: false, curveSegments: 9 })

// 雕花飾帶：深色底帶與一排菱形浮雕（F 的 z = 0 為牆面）
function moorBand(F, x, y, w, h = 0.026) {
  F.fine(box(w, h, 0.007), 'riadTrim', [x, y, 0.001])
  for (const s of [-1, 1]) F.fine(box(w + 0.004, 0.0045, 0.011), 'riadLight', [x, y + s * h * 0.5, 0.001])
  const count = Math.max(1, Math.round(w / (h * 0.85)))
  for (let i = 0; i < count; i += 1) {
    const cx = x - w / 2 + (w / count) * (i + 0.5)
    F.fine(box(h * 0.42, h * 0.42, 0.011), i % 2 ? 'riadLight' : 'zelligeSand', [cx, y, 0.001], [0, 0, HALF / 2])
  }
}

// 馬蹄窗：石雕窗框、透光窗格與細窗櫺
function moorWindow(F, x, y, w, h, lit = true) {
  F.fine(moorPane(w + 0.016, h + 0.009, 0.007), 'riadTrim', [x, y - 0.002, -0.001])
  F.fine(moorPane(w, h, 0.0085), lit ? 'suiteLit' : 'riadDeep', [x, y, -0.001])
  F.fine(box(0.0035, h * 0.95, 0.018), 'riadDeep', [x, y + h * 0.48, 0.001])
  F.fine(box(w * 0.84, 0.0032, 0.018), 'riadDeep', [x, y + h * 0.42, 0.001])
  F.fine(box(w + 0.02, 0.007, 0.016), 'riadLight', [x, y - 0.004, 0.003])
}

// 木格凸窗陽台（mashrabiya）
function mashrabiya(F, x, y, w, h) {
  F.fine(box(w, h, 0.04), 'hanokWood', [x, y + h / 2, 0.02])
  F.fine(box(w + 0.014, 0.009, 0.052), 'hanokDark', [x, y, 0.024])
  F.fine(box(w + 0.02, 0.011, 0.058), 'hanokDark', [x, y + h, 0.026])
  const cols = Math.round(w / 0.013)
  for (let i = 0; i <= cols; i += 1) F.fine(box(0.003, h - 0.012, 0.003), 'hanokDark', [x - w / 2 + (w / cols) * i, y + h / 2, 0.0415])
  for (const t of [0.25, 0.5, 0.75]) F.fine(box(w, 0.003, 0.003), 'hanokDark', [x, y + h * t, 0.0416])
  for (const s of [-1, 1]) F.strut([x + s * w * 0.4, y, 0.036], [x + s * w * 0.4, y - 0.03, 0.002], 0.004, 'hanokDark', false, 5)
}

// 一圈階梯形城垛，沿矩形屋頂邊
function merlons(F, [x0, x1, z0, z1], y, token = 'riadPink', step = 0.062) {
  const run = (a, b, fixed, alongX) => {
    const count = Math.max(1, Math.round((b - a) / step))
    for (let i = 0; i <= count; i += 1) {
      const t = a + ((b - a) / count) * i
      const at = (h) => (alongX ? [t, y + h, fixed] : [fixed, y + h, t])
      F.fine(box(alongX ? 0.036 : 0.02, 0.026, alongX ? 0.02 : 0.036), token, at(0.013))
      F.fine(box(alongX ? 0.018 : 0.02, 0.018, alongX ? 0.02 : 0.018), token, at(0.035))
    }
  }
  run(x0, x1, z0, true)
  run(x0, x1, z1, true)
  run(z0 + step, z1 - step, x0, false)
  run(z0 + step, z1 - step, x1, false)
}

// 灰泥石欄杆：上下橫條與小圓柱，由 a 到 b
function moorRail(L, [x1, z1], [x2, z2], y, h = 0.05, light = 'riadLight', base = 'riadPink') {
  const w = Math.hypot(x2 - x1, z2 - z1)
  const R = placed(L, [(x1 + x2) / 2, y, (z1 + z2) / 2], -Math.atan2(z2 - z1, x2 - x1))
  R.fine(box(w, 0.011, 0.022), light, [0, h, 0])
  R.fine(box(w, 0.01, 0.022), base, [0, 0.005, 0])
  const count = Math.max(2, Math.round(w / 0.024))
  for (let i = 0; i <= count; i += 1) {
    const post = i % 8 === 0 || i === count
    R.fine(post ? box(0.022, h + 0.012, 0.026) : cyl(0.0042, 0.0058, h - 0.008, 6), light, [-w / 2 + (w / count) * i, post ? (h + 0.012) / 2 : h / 2, 0])
  }
}

// 圓頂：鼓座、瓜稜圓頂與金色塔尖
function moorDome(F, [x, y, z], r, token = 'domeRose') {
  F.fine(cyl(r * 1.02, r * 1.06, r * 0.26, 24), 'riadLight', [x, y + r * 0.13, z])
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2
    F.fine(box(r * 0.13, r * 0.13, 0.008), 'riadTrim', [x + Math.sin(a) * r * 1.035, y + r * 0.13, z + Math.cos(a) * r * 1.035], [0, a, 0])
  }
  F.fine(new LatheGeometry(smoothLine([[r * 0.96, 0, 0], [r * 1.03, r * 0.24, 0], [r * 0.93, r * 0.6, 0], [r * 0.55, r * 0.95, 0], [r * 0.14, r * 1.14, 0], [0.0006, r * 1.24, 0]], 20).map((p) => new Vector2(Math.max(p.x, 0.0005), p.y)), 28), token, [x, y + r * 0.26, z])
  const top = y + r * 1.5
  F.fine(cyl(0.0035, 0.007, 0.03, 7), 'gilt', [x, top + 0.008, z])
  for (const [dy, s] of [[0.012, 0.012], [0.034, 0.0085]]) F.fine(ball(s, 9, 7), 'gilt', [x, top + dy, z])
  F.fine(cone(0.005, 0.034, 7), 'gilt', [x, top + 0.056, z])
}

// 宣禮塔式樓塔：方塔身、城垛、四柱涼亭與小圓頂
function moorTurret(F, [x, y, z], s = 1) {
  const T = placed(F, [x, y, z])
  const k = (v) => v * s
  T.add(box(k(0.2), k(0.2), k(0.2)), 'riadPink', [0, k(0.1), 0])
  for (let i = 0; i < 4; i += 1) {
    const W = placed(T, [0, 0, 0], i * HALF)
    const G = placed(W, [0, 0, k(0.1)])
    moorWindow(G, 0, k(0.04), k(0.06), k(0.1), i !== 2)
    moorBand(G, 0, k(0.172), k(0.2), k(0.022))
  }
  merlons(T, [-k(0.094), k(0.094), -k(0.094), k(0.094)], k(0.2), 'riadLight', k(0.063))
  T.add(box(k(0.16), k(0.02), k(0.16)), 'riadLight', [0, k(0.208), 0])
  for (const a of [-1, 1]) for (const c of [-1, 1]) T.fine(box(k(0.03), k(0.13), k(0.03)), 'riadPink', [a * k(0.056), k(0.28), c * k(0.056)])
  for (let i = 0; i < 4; i += 1) {
    const shape = new Shape([new Vector2(-k(0.056), 0), new Vector2(k(0.056), 0), new Vector2(k(0.056), k(0.06)), new Vector2(-k(0.056), k(0.06))])
    const hole = new Path()
    hole.absarc(0, k(0.004), k(0.036), 0, Math.PI, false)
    shape.holes.push(hole)
    placed(T, [0, k(0.285), 0], i * HALF).fine(new ExtrudeGeometry(shape, { depth: k(0.018), bevelEnabled: false, curveSegments: 8 }), 'riadLight', [0, 0, k(0.05)])
  }
  T.fine(ball(k(0.018), 8, 6), 'lamp', [0, k(0.27), 0])
  T.add(box(k(0.17), k(0.018), k(0.17)), 'riadLight', [0, k(0.354), 0])
  T.fine(cyl(k(0.052), k(0.056), k(0.05), 12), 'riadPink', [0, k(0.388), 0])
  moorDome(T, [0, k(0.41), 0], k(0.058))
}

// 摩洛哥風提燈：金屬框、暖光玻璃與圓頂；hang 為吊在牆上或樑下
const fanous = tagged('prop', function fanous(L, [x, y, z], size = 1) {
  const T = placed(L, [x, y, z])
  const s = size
  T.fine(polyPrism(6, 0.014 * s, 0.006 * s), 'bronzeDeep', [0, 0.003 * s, 0])
  T.fine(polyPrism(6, 0.0125 * s, 0.03 * s, 0.0145 * s), 'lamp', [0, 0.021 * s, 0])
  for (let i = 0; i < 6; i += 1) T.fine(box(0.0028 * s, 0.032 * s, 0.0028 * s), 'bronzeDeep', [Math.sin((i + 0.5) * 1.047) * 0.0158 * s, 0.021 * s, Math.cos((i + 0.5) * 1.047) * 0.0158 * s])
  T.fine(polyPrism(6, 0.0175 * s, 0.018 * s, 0.004 * s), 'bronzeDeep', [0, 0.046 * s, 0])
  T.fine(new TorusGeometry(0.006 * s, 0.0014 * s, 5, 12), 'bronze', [0, 0.061 * s, 0])
})
// 牆上的提燈（附托架）
function wallFanous(F, x, y) {
  F.strut([x, y + 0.05, 0], [x, y + 0.056, 0.03], 0.0025, 'bronzeDeep', false, 5)
  F.fine(box(0.013, 0.026, 0.013), 'lamp', [x, y + 0.024, 0.03])
  F.fine(cone(0.0125, 0.014, 6), 'bronzeDeep', [x, y + 0.044, 0.03])
  F.fine(cyl(0.0095, 0.006, 0.006, 6), 'bronzeDeep', [x, y + 0.008, 0.03])
}

// 駱駝：立姿或臥姿，背上鋪著流蘇毯
const camel = tagged('prop', function camel(L, [x, z], y, rotY, { sit = false, size = 1, rug = 'zelligeBlue' } = {}) {
  const C = placed(L, [x, y, z], rotY)
  const k = (...p) => p.map((v) => v * size)
  const up = sit ? 0.03 : 0.1
  C.fine(ball(0.034 * size, 14, 10), 'camel', k(0, up + 0.012, 0), [0, 0, 0], [1.75, 0.98, 0.9])
  C.fine(ball(0.024 * size, 12, 9), 'camel', k(-0.004, up + 0.045, 0), [0, 0, 0], [1.05, 1.15, 0.8])
  C.fine(ball(0.013 * size, 9, 7), 'camelDeep', k(-0.004, up + 0.064, 0), [0, 0, 0], [1.05, 0.9, 0.85])
  C.fine(taperTube(smoothLine([k(0.045, up + 0.012, 0), k(0.074, up + 0.0, 0), k(0.09, up + 0.035, 0), k(0.094, up + 0.078, 0)], 12), (t) => (0.0165 - 0.0075 * t) * size, { sides: 8 }), 'camel')
  C.fine(ball(0.0125 * size, 10, 7), 'camel', k(0.104, up + 0.083, 0), [0, 0, -0.18], [1.65, 0.85, 0.8])
  C.fine(ball(0.0072 * size, 7, 5), 'camelDeep', k(0.121, up + 0.079, 0))
  for (const s of [-1, 1]) {
    C.fine(ball(0.0045 * size, 6, 4), 'camelDeep', k(0.09, up + 0.095, s * 0.0075), [0, 0, 0], [0.7, 1.3, 0.7])
    C.fine(ball(0.0018 * size, 5, 4), 'riadDeep', k(0.109, up + 0.088, s * 0.0088))
  }
  C.fine(taperTube(smoothLine([k(-0.056, up + 0.018, 0), k(-0.067, up + 0.004, 0), k(-0.066, up - 0.02, 0)], 5), () => 0.0028 * size, { sides: 5 }), 'camelDeep')
  if (sit) for (const [dx, s] of [[0.036, -1], [0.036, 1], [-0.034, -1], [-0.034, 1]]) C.fine(capsule(0.0085 * size, 0.034 * size).rotateZ(HALF), 'camelDeep', k(dx, 0.01, s * 0.03))
  else for (const [dx, s, step] of [[0.036, -1, 0.012], [0.04, 1, -0.008], [-0.038, -1, -0.01], [-0.034, 1, 0.012]]) {
    C.fine(taperTube([v3(...k(dx, up, s * 0.017)), v3(...k(dx + step * 0.4, 0.052, s * 0.0175)), v3(...k(dx + step, 0.004, s * 0.018))], (t) => (0.0092 - 0.0042 * t) * size, { sides: 6 }), 'camel')
    C.fine(ball(0.0072 * size, 7, 5), 'camelDeep', k(dx + step + 0.002, 0.004, s * 0.018), [0, 0, 0], [1.3, 0.6, 1])
  }
  // 鞍毯與流蘇
  for (const s of [-1, 1]) {
    C.fine(rbox(0.056 * size, 0.036 * size, 0.004 * size, 0.0015), rug, k(-0.004, up + 0.024, s * 0.032), [s * 0.12, 0, 0])
    C.fine(box(0.056 * size, 0.005 * size, 0.0048 * size), 'parkButter', k(-0.004, up + 0.01, s * 0.0338), [s * 0.12, 0, 0])
    for (let i = 0; i < 5; i += 1) C.fine(cyl(0.0014 * size, 0.0022 * size, 0.009 * size, 4), 'rose', k(-0.026 + i * 0.011, up + 0.001, s * 0.0345))
  }
  C.fine(ball(0.0275 * size, 12, 8), rug, k(-0.004, up + 0.046, 0), [0, 0, 0], [0.95, 1.03, 0.86])
  C.fine(ball(0.013 * size, 9, 6), 'linen', k(-0.004, up + 0.072, 0), [0, 0, 0], [1.2, 0.5, 1])
})

// 條紋沙漠帳篷：尖脊、下垂的側牆與掀開的門簾；L 的 +z 為門口
const desertTent = tagged('prop', function desertTent(L, [x, z], y, rotY, { w = 0.3, d = 0.26, h = 0.17, token = 'rose' } = {}) {
  const T = placed(L, [x, y, z], rotY)
  const wall = h * 0.45
  const n = 9
  for (const s of [-1, 1]) for (let i = 0; i < n; i += 1) {
    const z0 = -d / 2 + (d / n) * (i + 0.5)
    const slope = Math.hypot(w / 2, h - wall)
    const angle = Math.atan2(h - wall, w / 2)
    const t = i % 2 ? 'linen' : token
    T.fine(box(slope + 0.012, 0.0045, d / n + 0.0005), t, [s * (w / 4 + 0.003), (h + wall) / 2 - 0.001, z0], [0, 0, -s * angle])
    T.fine(box(0.0045, wall, d / n + 0.0005), t, [s * (w / 2 + 0.006), wall / 2, z0], [0, 0, s * 0.08])
    T.fine(cone(d / n / 2, 0.016, 3).rotateX(Math.PI), t, [s * (w / 2 + 0.011), wall - 0.006, z0], [0, HALF / 1.5, 0], [0.4, 1, 1])
  }
  const end = new Shape([new Vector2(-w / 2, 0), new Vector2(w / 2, 0), new Vector2(w / 2, wall), new Vector2(0, h), new Vector2(-w / 2, wall)])
  T.fine(new ExtrudeGeometry(end, { depth: 0.004, bevelEnabled: false }), 'linen', [0, 0, -d / 2])
  for (const s of [-1, 1]) {
    const flap = new Shape([new Vector2(s * w * 0.5, 0), new Vector2(s * w * 0.27, 0), new Vector2(s * w * 0.16, h * 0.42), new Vector2(0, h), new Vector2(s * w * 0.5, wall)])
    T.fine(new ExtrudeGeometry(flap, { depth: 0.004, bevelEnabled: false }), token, [0, 0, d / 2 - 0.006])
    const inner = new Shape([new Vector2(s * w * 0.4, 0), new Vector2(s * w * 0.27, 0), new Vector2(s * w * 0.16, h * 0.42), new Vector2(0, h), new Vector2(s * w * 0.24, h * 0.5)])
    T.fine(new ExtrudeGeometry(inner, { depth: 0.004, bevelEnabled: false }), 'linen', [0, 0, d / 2 - 0.003])
    T.strut([s * (w / 2 + 0.004), wall, d / 2], [s * (w / 2 + 0.07), 0, d / 2 + 0.045], 0.0014, 'straw', false, 4)
    T.strut([s * (w / 2 + 0.004), wall, -d / 2], [s * (w / 2 + 0.07), 0, -d / 2 - 0.045], 0.0014, 'straw', false, 4)
  }
  for (const s of [-1, 1]) {
    T.fine(cyl(0.004, 0.0045, h + 0.03, 6), 'hanokDark', [0, (h + 0.03) / 2, s * (d / 2 - 0.012)])
    T.fine(ball(0.006, 7, 5), 'gilt', [0, h + 0.032, s * (d / 2 - 0.012)])
  }
  T.fine(rbox(w * 0.8, 0.006, d * 0.82, 0.002), 'coralPink', [0, 0.003, 0])
  T.fine(rbox(w * 0.62, 0.02, 0.06, 0.006), 'riadRose', [0, 0.015, -d * 0.28])
  for (const [dx, t] of [[-0.06, 'zelligeTeal'], [0, 'parkButter'], [0.06, 'linen']]) T.fine(rbox(0.042, 0.03, 0.014, 0.006), t, [dx, 0.038, -d * 0.34], [-0.25, 0, 0])
  T.fine(ball(0.009, 8, 6), 'lamp', [0, h * 0.62, 0])
})

// 遮陽布棚：四根木桿撐起垂墜的布，底下是地毯、坐墊與矮桌
const shadeStall = tagged('prop', function shadeStall(L, [x, z], y, rotY, { w = 0.26, d = 0.2, token = 'linen' } = {}) {
  const T = placed(L, [x, y, z], rotY)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) T.fine(cyl(0.0038, 0.0048, sz < 0 ? 0.17 : 0.14, 6), 'hanokDark', [(sx * w) / 2, sz < 0 ? 0.085 : 0.07, (sz * d) / 2])
  const n = 8
  for (let i = 0; i < n; i += 1) {
    const a = i / n
    const b = (i + 1) / n
    const sag = (t) => -0.02 * Math.sin(t * Math.PI)
    const [xa, xb] = [-w / 2 + w * a, -w / 2 + w * b]
    const strip = [v3(xa, 0.17 + sag(a), -d / 2), v3(xb, 0.17 + sag(b), -d / 2), v3(xb, 0.14 + sag(b), d / 2 + 0.012), v3(xa, 0.14 + sag(a), d / 2 + 0.012)]
    const tri = [0, 2, 1, 0, 3, 2, 0, 1, 2, 0, 2, 3].flatMap((k, j) => (j < 6 ? strip[k].toArray() : strip[k].clone().add(v3(0, -0.003, 0)).toArray()))
    const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(tri, 3))
    g.computeVertexNormals()
    T.fine(g, token === 'linen' ? 'linen' : i % 2 ? 'linen' : token)
    T.fine(box(w / n - 0.002, 0.018, 0.003), i % 2 ? 'riadRose' : 'linen', [(xa + xb) / 2, 0.133 + sag((a + b) / 2), d / 2 + 0.013])
  }
  T.fine(box(w * 0.88, 0.004, d * 0.84), 'coralPink', [0, 0.003, 0])
  T.fine(box(w * 0.72, 0.0045, d * 0.64), 'riadRose', [0, 0.0035, 0])
  T.fine(rbox(w * 0.8, 0.018, 0.045, 0.005), 'riadPink', [0, 0.013, -d * 0.3])
  for (const [dx, t] of [[-0.075, 'zelligeTeal'], [-0.025, 'linen'], [0.025, 'parkButter'], [0.075, 'berrySoft']]) T.fine(rbox(0.038, 0.026, 0.013, 0.005), t, [dx, 0.034, -d * 0.4], [-0.25, 0, 0])
  T.fine(cyl(0.024, 0.024, 0.004, 12), 'gilt', [0, 0.026, d * 0.1])
  T.fine(cyl(0.006, 0.016, 0.022, 8), 'hanokDark', [0, 0.013, d * 0.1])
  T.fine(ball(0.0075, 8, 6), 'steel', [0, 0.034, d * 0.1])
})

// 營火圈：石砌火盆、跳動的火焰與一圈坐墊
function desertFire(L, [x, z], y, cushions = 7, r = 0.115, skip = () => false) {
  const T = placed(L, [x, y, z])
  withTag({ kind: 'prop' }, () => {
    T.fine(cyl(0.036, 0.042, 0.016, 14), 'hanokDark', [0, 0.008, 0])
    for (let i = 0; i < 12; i += 1) T.fine(ball(0.0095, 7, 5), i % 2 ? 'taihu' : 'parkRock', [Math.cos(i * 0.5236) * 0.041, 0.01, Math.sin(i * 0.5236) * 0.041])
    for (let i = 0; i < 4; i += 1) T.strut([Math.cos(i * 1.57 + 0.4) * 0.024, 0.016, Math.sin(i * 1.57 + 0.4) * 0.024], [Math.cos(i * 1.57 + 0.4) * -0.004, 0.034, Math.sin(i * 1.57 + 0.4) * -0.004], 0.0048, 'logDeep', false, 6)
  })
  for (const [dx, dz, h, token, times] of [[0, 0, 0.056, 'lamp', 9], [0.011, 0.006, 0.04, 'monk', 13], [-0.011, 0.004, 0.036, 'parkButter', 11], [0.001, -0.011, 0.042, 'monk', 7]]) T.rig([dx, 0.02, dz], { type: 'bob', times, height: 0.007 }).fine(cone(0.0105, h, 7), token, [0, h / 2, 0])
  for (let i = 0; i < cushions; i += 1) {
    const a = (i / cushions) * Math.PI * 2 + 0.3
    const [cx, cz] = [Math.cos(a) * r, Math.sin(a) * r]
    if (skip(x + cx, z + cz)) continue
    withTag({ kind: 'prop' }, () => T.fine(rbox(0.05, 0.018, 0.042, 0.007), ['riadRose', 'linen', 'coralPink', 'pinkSoft'][i % 4], [cx, 0.009, cz], [0, -a + HALF, 0]))
  }
}

// 獨立的馬蹄拱門（通往宮殿的步道入口）；沿 x 跨開
const moorArchway = tagged('building', function moorArchway(L, [x, z], y, rotY, w = 0.24, h = 0.3) {
  const T = placed(L, [x, y, z], rotY)
  const shape = moorShape(w + 0.07, h + 0.035, 0.9)
  const inner = new Path(moorShape(w, h, 0.9).getPoints(10))
  shape.holes.push(inner)
  T.fine(new ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 14 }), 'riadRose', [0, 0, -0.025])
  const cy = h - w / 2
  for (const s of [-1, 1]) for (let i = 0; i < 13; i += 1) {
    const a = -0.3 + (i / 12) * (Math.PI + 0.6)
    T.fine(box(0.012, 0.012, 0.004), 'riadLight', [Math.cos(a) * (w / 2 + 0.018), cy + Math.sin(a) * (w / 2 + 0.018), s * 0.0295], [0, 0, a + HALF / 2])
  }
  for (const s of [-1, 1]) T.fine(box(0.05, 0.03, 0.068), 'riadPink', [s * (w * 0.45 + 0.016), 0.015, 0])
})

// 中庭噴泉：四瓣花形水池、兩層水盤與落下的水柱
function riadFountain(L, [x, z], y, r = 0.2) {
  const F = placed(L, [x, y, z])
  const lobe = (k) => Array.from({ length: 64 }, (_, i) => {
    const a = (i / 64) * Math.PI * 2
    const d = r * k * (0.86 + 0.14 * Math.abs(Math.cos(a * 2)) ** 0.7)
    return [Math.cos(a) * d, Math.sin(a) * d]
  })
  F.fine(flatSlab(lobe(1.14), 0.012), 'zelligeSand')
  F.fine(flatSlab(lobe(1), 0.052), 'riadLight')
  F.fine(flatSlab(lobe(1.05), 0.012), 'domeCream', [0, 0.044, 0])
  F.fine(flatSlab(lobe(0.9), 0.0015), 'basin', [0, 0.056, 0])
  for (let i = 0; i < 24; i += 1) {
    const [px, pz] = lobe(1.012)[Math.round((i / 24) * 64) % 64]
    F.fine(box(0.013, 0.013, 0.013), i % 2 ? 'zelligeBlue' : 'zelligeTeal', [px, 0.026, pz], [0, -Math.atan2(pz, px), HALF / 2])
  }
  const bowl = (by, R) => {
    F.fine(new LatheGeometry([[0.001, 0], [R * 0.3, 0], [R * 0.85, R * 0.2], [R, R * 0.36], [R * 0.9, R * 0.36], [0.001, R * 0.26]].map(([a, h]) => new Vector2(a, h)), 22), 'domeCream', [0, by, 0])
    F.fine(cyl(R * 0.89, R * 0.89, 0.003, 22), 'basin', [0, by + R * 0.33, 0])
  }
  F.fine(cyl(0.022, 0.036, 0.075, 10), 'domeCream', [0, 0.09, 0])
  bowl(0.122, 0.082)
  F.fine(cyl(0.012, 0.018, 0.06, 10), 'domeCream', [0, 0.17, 0])
  bowl(0.196, 0.046)
  F.fine(cyl(0.006, 0.01, 0.03, 8), 'domeCream', [0, 0.222, 0])
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2
    const [c, s] = [Math.cos(a), Math.sin(a)]
    F.fine(taperTube(smoothLine([[c * 0.08, 0.152, s * 0.08], [c * 0.098, 0.13, s * 0.098], [c * 0.106, 0.06, s * 0.106]], 5), () => 0.002, { sides: 4 }), 'parkFoam')
    if (i % 2) F.fine(taperTube(smoothLine([[c * 0.044, 0.212, s * 0.044], [c * 0.056, 0.198, s * 0.056], [c * 0.06, 0.152, s * 0.06]], 5), () => 0.0018, { sides: 4 }), 'parkFoam')
  }
  F.rig([0, 0.24, 0], { type: 'bob', times: 8, height: 0.02 }).fine(ball(0.0105, 8, 6), 'snow', [0, 0, 0], [0, 0, 0], [1, 1.6, 1])
}

// 中東北非特色住宿：L 形玫瑰宮殿、馬賽克中庭與四周的沙漠營地
function moorishHotel(b) {
  const L = unlined(plinth(b, '中東北非特色住宿', 3.6, 1.4, { ornate: 0 }))
  b.outline = 'soft'
  const [X0, Z1] = [-1.06, 1.06] // 前面兩道圍牆的外側
  const FAR = 1.46 // 後面兩翼的外側
  const [C, T1] = [0.034, 0.3] // 中庭地面、拱廊屋頂露台高度
  const clamp = (v) => Math.min(1, Math.max(0, v))

  // ---- 沙漠：起伏的沙丘（宮殿、步道與營地底下壓平） ----
  const FLAT = [[-1.5, -0.2, 0.34], [0.2, 1.5, 0.34], [-1.42, -1.18, 0.26], [1.18, 1.42, 0.26], [-0.64, 1.3, 0.3], [-0.32, 1.46, 0.24], [0.82, 1.4, 0.24], [-1.3, 0.62, 0.26], [-1.55, -0.82, 0.16], [-1.24, -0.72, 0.24], [0.5, 1.46, 0.2]]
  const RIDGES = [[-1.5, 1.34, 0.6, 0.1], [-1.24, 1.52, 0.2, 0.085], [-1.62, 0.95, 1.1, 0.06], [-0.9, 1.62, 0.1, 0.055], [-1.64, -0.62, 1.3, 0.05], [0.62, 1.64, 0.2, 0.04], [1.6, 0.2, 1.4, 0.05], [1.62, -0.9, 1.7, 0.05], [0.9, -1.62, 0.1, 0.05], [-0.4, -1.62, 0, 0.05]]
  const ground = (x, z) => {
    const out = Math.max(X0 - x, z - Z1, x - FAR, -FAR - z)
    if (out < 0) return 0.004
    let y = 0
    for (const [cx, cz, a, h] of RIDGES) {
      const [dx, dz] = [x - cx, z - cz]
      const u = dx * Math.cos(a) + dz * Math.sin(a)
      const v = -dx * Math.sin(a) + dz * Math.cos(a) + Math.sin(u * 7) * 0.03
      y += h * Math.exp(-((u / 0.34) ** 2)) * Math.exp(-((v / (v > 0 ? 0.07 : 0.15)) ** 2))
    }
    const flat = FLAT.reduce((m, [cx, cz, r]) => Math.min(m, clamp((Math.hypot(x - cx, z - cz) - r * 0.8) / 0.14)), 1)
    const rim = clamp((1.75 - Math.max(Math.abs(x), Math.abs(z))) / 0.1) * clamp((2.2 - Math.hypot(x, z)) / 0.12)
    const ripple = Math.sin(x * 60 + z * 34 + Math.sin(x * 9) * 2) * 0.0016
    return 0.026 + (y * 1.7 * clamp(out / 0.12) + ripple) * flat * rim
  }
  L.fine(roundedSlab(3.48, 0.3, 0.02), 'duneDeep')
  const N = 116
  const M = 1.735
  const cells = []
  const inBase = (x, z) => Math.abs(x) < M && Math.abs(z) < M && !(Math.abs(x) > M - 0.3 && Math.abs(z) > M - 0.3 && Math.hypot(Math.abs(x) - M + 0.3, Math.abs(z) - M + 0.3) > 0.3)
  for (let i = 0; i < N; i += 1) for (let j = 0; j < N; j += 1) {
    const [x, z, s] = [-M + (2 * M * i) / N, -M + (2 * M * j) / N, (2 * M) / N]
    const inside = (px, pz) => px > X0 + 0.06 && px < FAR - 0.06 && pz < Z1 - 0.06 && pz > -FAR + 0.06
    if (inside(x, z) && inside(x + s, z + s)) continue
    const q = [[x, z], [x, z + s], [x + s, z + s], [x + s, z]]
    if (!q.every(([px, pz]) => inBase(px * 0.999, pz * 0.999))) continue
    const p = q.map(([px, pz]) => [px, ground(px, pz) + 0.001, pz])
    cells.push(...p[0], ...p[1], ...p[2], ...p[0], ...p[2], ...p[3])
  }
  const dunes = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(cells, 3))
  dunes.computeVertexNormals()
  // 平滑法線：直接由高度函數的斜率算
  const nor = []
  for (let i = 0; i < cells.length; i += 3) {
    const [x, z] = [cells[i], cells[i + 2]]
    const n = v3(ground(x - 0.012, z) - ground(x + 0.012, z), 0.024, ground(x, z - 0.012) - ground(x, z + 0.012)).normalize()
    nor.push(n.x, n.y, n.z)
  }
  dunes.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  L.fine(dunes, 'dune')

  // ---- 中庭：馬賽克地磚、花圃與噴泉 ----
  L.fine(box(FAR - X0 - 0.1, C, FAR + Z1 - 0.1), 'zelligeSand', [(FAR + X0) / 2, C / 2, (Z1 - FAR) / 2])
  const [CX, CZ] = [-0.17, 0.17]
  const plots = [[0.3, -0.3, 0.2, 0.2], [-0.62, 0.62, 0.22, 0.22], [-0.62, -0.3, 0.17, 0.17], [0.3, 0.62, 0.17, 0.17]]
  const tileStep = 0.066
  for (let i = -12; i <= 13; i += 1) for (let j = -13; j <= 12; j += 1) {
    const [x, z] = [CX + i * tileStep, CZ + j * tileStep]
    if (x < X0 + 0.17 || x > 0.83 || z > Z1 - 0.17 || z < -0.83) continue
    const d = Math.hypot(x - CX, z - CZ)
    if (d < 0.25 || plots.some(([px, pz, hw, hd]) => Math.abs(x - px) < hw + 0.02 && Math.abs(z - pz) < hd + 0.02)) continue
    const k = (Math.abs(i) + Math.abs(j)) % 4
    L.fine(box(0.04, 0.003, 0.04), ['domeCream', 'riadPink', 'domeCream', 'zelligeBlue'][k], [x, C + 0.0012, z], [0, HALF / 2, 0])
    if (k % 2 === 0) L.fine(box(0.015, 0.0034, 0.015), k ? 'zelligeTeal' : 'riadRose', [x, C + 0.0014, z])
  }
  for (const [r, token] of [[0.285, 'zelligeBlue'], [0.315, 'domeCream'], [0.335, 'zelligeTeal']]) L.fine(new TorusGeometry(r, 0.0058, 5, 8).rotateX(HALF).rotateY(HALF / 4), token, [CX, C + 0.0005, CZ], [0, 0, 0], [1, 0.5, 1])
  riadFountain(L, [CX, CZ], C)
  plots.forEach(([px, pz, hw, hd], n) => {
    L.fine(box(hw * 2, 0.026, hd * 2), 'riadLight', [px, C + 0.013, pz])
    L.fine(box(hw * 2 - 0.03, 0.029, hd * 2 - 0.03), 'logDeep', [px, C + 0.0145, pz])
    for (const s of [-1, 1]) {
      const count = Math.round(hw / 0.02)
      for (let i = 0; i <= count; i += 1) {
        L.fine(box(0.009, 0.009, 0.004), i % 2 ? 'zelligeBlue' : 'riadRose', [px - hw + 0.012 + ((hw * 2 - 0.024) / count) * i, C + 0.013, pz + s * hd], [0, 0, HALF / 2])
        L.fine(box(0.004, 0.009, 0.009), i % 2 ? 'zelligeBlue' : 'riadRose', [px + s * hw, C + 0.013, pz - hd + 0.012 + ((hd * 2 - 0.024) / count) * i], [HALF / 2, 0, 0])
      }
    }
    const Y = C + 0.028
    const count = Math.round(hw * 560)
    for (let i = 0; i < count; i += 1) {
      const [u, v] = [((i * 0.61803 + n * 0.3) % 1) * 2 - 1, ((i * 0.75488 + n * 0.2) % 1) * 2 - 1]
      if (Math.hypot(u, v) < 0.16) continue
      L.fine(ball(0.0125 + (i % 3) * 0.003, 6, 4), ['parkLeaf', 'moss', 'parkLeafDeep', 'berrySoft', 'parkLeaf', 'palmLeaf', 'linen'][(i * i + n) % 7], [px + u * (hw - 0.034), Y + 0.004, pz + v * (hd - 0.034)], [i, i, 0], [1.1, 0.8, 1])
    }
    palmTree(L, [px, pz], [0.36, 0.2, 0.3, 0.3][n], Y, 0.015, n * 1.3)
  })

  // ---- 宮殿：沿對角線對稱，同一套畫兩次（m 為鏡像） ----
  const half = (F, m) => {
    const P = (x, y, z, rot = 0) => placed(F, [m * x, y, z], m * rot)
    const block = (x0, x1, z0, z1, y0, y1, token = 'riadLight') => F.add(box(x1 - x0, y1 - y0, z1 - z0), token, [(m * (x0 + x1)) / 2, (y0 + y1) / 2, (z0 + z1) / 2])
    const roofRim = (x0, x1, z0, z1, y) => {
      for (const z of [z0, z1]) F.fine(box(x1 - x0 + 0.012, 0.034, 0.022), 'riadLight', [(m * (x0 + x1)) / 2, y + 0.012, z])
      for (const x of [x0, x1]) F.fine(box(0.022, 0.034, z1 - z0), 'riadLight', [m * x, y + 0.012, (z0 + z1) / 2])
      F.fine(box(x1 - x0 - 0.012, 0.005, z1 - z0 - 0.012), 'riadPink', [(m * (x0 + x1)) / 2, y + 0.001, (z0 + z1) / 2])
    }
    const B = -0.86 // 兩層客房的正面
    // 端塔
    const TW = [X0, -0.6, -FAR, -1.0]
    block(...TW, 0, 0.64, 'riadRose')
    merlons(F, [m > 0 ? TW[0] : -TW[1], m > 0 ? TW[1] : -TW[0], TW[2], TW[3]].map((v, i) => v + (i % 2 ? -0.008 : 0.008)), 0.64, 'riadRose')
    F.fine(box(TW[1] - TW[0] - 0.03, 0.006, TW[3] - TW[2] - 0.03), 'riadPink', [(m * (TW[0] + TW[1])) / 2, 0.642, (TW[2] + TW[3]) / 2])
    for (const [x, z, rot, w] of [[X0, -1.23, -HALF, 0.46], [-0.83, -FAR, Math.PI, 0.46], [-0.83, -1.0, 0, 0.46]]) {
      const W = P(x, 0, z, rot)
      moorBand(W, 0, 0.6, w, 0.03)
      if (rot === 0) {
        moorWindow(W, 0.0, 0.41, 0.07, 0.13)
        continue
      }
      for (const dx of [-0.12, 0, 0.12]) moorWindow(W, dx, 0.11, 0.056, 0.12, dx !== 0)
      if (rot < 0) mashrabiya(W, 0.0, 0.35, 0.15, 0.13)
      for (const dx of rot < 0 ? [-0.15, 0.15] : [-0.1, 0.1]) moorWindow(W, dx, 0.36, 0.05, 0.11)
      for (const dx of [-0.19, 0.19]) wallFanous(W, dx, 0.24)
    }
    moorTurret(F, [m * -0.83, 0.64, -1.23], 1.08)
    // 端塔旁的客房、圓頂主樓、內側客房
    block(-0.6, -0.3, -FAR, B, 0, 0.56)
    roofRim(-0.6, -0.3, -FAR, B, 0.56)
    const D0 = [-0.3, 0.3, -FAR + 0.02, -0.76]
    block(...D0, 0, 0.8)
    block(0.3, 0.62, -FAR, B, 0, 0.6)
    roofRim(0.3, 0.62, -FAR, B, 0.6)
    merlons(F, [D0[0] + 0.008, D0[1] - 0.008, D0[2] + 0.008, D0[3] - 0.008], 0.8, 'riadLight')
    F.fine(box(0.58, 0.006, 0.66), 'riadPink', [0, 0.802, (D0[2] + D0[3]) / 2])
    moorDome(F, [0, 0.8, -1.1], 0.205, m > 0 ? 'domeRose' : 'domeCream')
    // 圓頂主樓正面：雕花大拱與露台陽台
    const G = P(0, 0, D0[3])
    moorBand(G, 0, 0.765, 0.6, 0.034)
    for (const s of [-1, 1]) for (let i = 0; i < 13; i += 1) {
      G.fine(box(0.03, 0.0265, 0.006), 'riadPink', [s * 0.205, 0.345 + i * 0.03, 0.002])
      G.fine(box(0.013, 0.013, 0.01), 'riadLight', [s * 0.205, 0.345 + i * 0.03, 0.002], [0, 0, HALF / 2])
    }
    for (let i = 0; i < 14; i += 1) G.fine(box(0.013, 0.013, 0.01), 'riadTrim', [-0.195 + i * 0.03, 0.726, 0.002], [0, 0, HALF / 2])
    G.fine(moorPane(0.34, 0.38, 0.008), 'riadTrim', [0, 0.33, 0])
    G.fine(moorPane(0.31, 0.362, 0.0095), 'riadPink', [0, 0.332, 0])
    for (const dx of [-0.07, 0.07]) moorWindow(placed(G, [0, 0, 0.009]), dx, 0.345, 0.082, 0.15)
    moorWindow(placed(G, [0, 0, 0.009]), 0, 0.545, 0.1, 0.12)
    moorRail(G, [-0.13, 0.05], [0.13, 0.05], 0.525, 0.036)
    G.fine(box(0.28, 0.012, 0.062), 'riadLight', [0, 0.52, 0.03])
    for (const s of [-1, 1]) wallFanous(G, s * 0.262, 0.42)
    // 客房正面與背面、側面的窗
    for (const [x0, x1, top] of [[-0.6, -0.3, 0.56], [0.3, 0.62, 0.6]]) {
      const c = (x0 + x1) / 2
      const W = P(c, 0, B)
      moorBand(W, 0, top - 0.03, x1 - x0, 0.024)
      for (const dx of [-0.085, 0, 0.085]) moorWindow(W, dx, 0.335, 0.052, 0.11, dx !== 0)
      if (x0 > 0) mashrabiya(W, 0.02, 0.475, 0.1, 0.07)
      const K = P(c, 0, -FAR, Math.PI)
      moorBand(K, 0, top - 0.03, x1 - x0, 0.024)
      for (const y of [0.1, 0.34]) for (const dx of [-0.08, 0.08]) moorWindow(K, dx, y, 0.056, 0.12, (y > 0.2) === dx > 0)
    }
    const K = P(0, 0, D0[2], Math.PI)
    moorBand(K, 0, 0.765, 0.6, 0.034)
    for (const y of [0.1, 0.34, 0.57]) for (const dx of [-0.18, 0, 0.18]) moorWindow(K, dx, y, 0.066, 0.14, (dx * 10 + y * 10) % 2 > 0.4)
    for (const [x, rot] of [[-0.3, -HALF], [0.3, HALF]]) for (const z of [-1.27, -1.06, -0.9]) moorWindow(P(x, 0, z, rot), 0, 0.63, 0.05, 0.1)
    // 拱廊：連續馬蹄拱、正中央加高的大拱，屋頂是有欄杆的露台
    const A = -0.62
    const arcade = new Shape([new Vector2(-0.62, 0), new Vector2(0.62, 0), new Vector2(0.62, T1 - C), new Vector2(-0.62, T1 - C)])
    const centers = [-0.53, -0.35, 0.35, 0.53]
    for (const cx of centers) arcade.holes.push(new Path(moorShape(0.14, 0.215).getPoints(8).map((p) => new Vector2(p.x + cx, p.y + 0.0005))))
    arcade.holes.push(new Path([new Vector2(-0.19, 0.0005), new Vector2(0.19, 0.0005), new Vector2(0.19, 0.25), new Vector2(-0.19, 0.25)]))
    const E = P(0, C, A)
    E.fine(new ExtrudeGeometry(arcade, { depth: 0.036, bevelEnabled: false, curveSegments: 9 }), 'riadLight', [0, 0, -0.036])
    for (const s of [-1, 1]) moorBand(E, s * 0.42, T1 - C - 0.022, 0.4, 0.026)
    for (const cx of [-0.62, -0.44, -0.26, 0.26, 0.44, 0.62]) for (const dz of [0.012]) {
      E.fine(cyl(0.0085, 0.0095, 0.11, 9), 'domeCream', [cx, 0.063, dz])
      E.fine(box(0.026, 0.012, 0.024), 'riadTrim', [cx, 0.124, dz])
      E.fine(box(0.026, 0.01, 0.026), 'riadTrim', [cx, 0.005, dz])
    }
    // 大拱門（凸出的雕花框）
    const portal = new Shape([new Vector2(-0.205, 0), new Vector2(0.205, 0), new Vector2(0.205, 0.38), new Vector2(-0.205, 0.38)])
    portal.holes.push(new Path(moorShape(0.27, 0.31).getPoints(10).map((p) => new Vector2(p.x, p.y + 0.0005))))
    E.fine(new ExtrudeGeometry(portal, { depth: 0.07, bevelEnabled: false, curveSegments: 12 }), 'riadPink', [0, 0, -0.036])
    const H = placed(E, [0, 0, 0.034])
    moorBand(H, 0, 0.358, 0.41, 0.03)
    for (const s of [-1, 1]) for (let i = 0; i < 11; i += 1) H.fine(box(0.014, 0.014, 0.01), i % 2 ? 'riadLight' : 'riadTrim', [s * 0.178, 0.02 + i * 0.03, 0.001], [0, 0, HALF / 2])
    for (let i = 0; i < 15; i += 1) {
      const a = -0.25 + (i / 14) * (Math.PI + 0.5)
      H.fine(box(0.015, 0.015, 0.008), i % 2 ? 'riadLight' : 'riadTrim', [Math.cos(a) * 0.15, 0.175 + Math.sin(a) * 0.15, 0.001], [0, 0, a])
    }
    F.fine(box(0.42, 0.014, 0.09), 'riadLight', [0, C + 0.386, A])
    // 拱廊裡的後牆、門與吊燈、露台樓板
    block(-0.62, 0.62, B - 0.01, B + 0.006, 0, T1, 'riadRose')
    for (const cx of centers) {
      moorWindow(P(cx, C, B + 0.008), 0, 0.012, 0.09, 0.17)
      brassLantern(F, [m * cx, T1 - 0.012, -0.73], 1.1)
    }
    moorWindow(P(0, C, -0.752), 0, 0.01, 0.14, 0.22)
    block(-0.62, 0.62, B, A - 0.002, T1 - 0.02, T1, 'riadPink')
    moorRail(F, [m * -0.6, A - 0.012], [m * -0.22, A - 0.012], T1)
    moorRail(F, [m * 0.22, A - 0.012], [m * 0.6, A - 0.012], T1)
    // 前方圍牆與門樓（沿 x = X0，由端塔到近角）
    const [WT, WH] = [0.15, 0.31]
    const [g0, g1, GZ] = [-0.41, 0.01, -0.2]
    for (const [z0, z1] of [[-1.0, g0], [g1, Z1]]) {
      const c = (z0 + z1) / 2
      block(X0, X0 + WT, z0, z1, 0, WH, 'riadPink')
      const W = P(X0, 0, c, -HALF)
      moorBand(W, 0, WH - 0.028, z1 - z0, 0.03)
      W.fine(box(z1 - z0, 0.018, 0.01), 'riadRose', [0, 0.009, 0.002])
      const V = P(X0 + WT, 0, c, HALF)
      moorBand(V, 0, WH - 0.028, z1 - z0 - (z1 === Z1 ? WT * 2 : 0), 0.026)
      for (const s of [-1, 1]) F.fine(box(0.022, 0.05, z1 - z0), 'riadPink', [m * (X0 + WT / 2 + s * (WT / 2 - 0.011)), WH + 0.022, c])
      F.fine(box(WT - 0.03, 0.004, z1 - z0), 'riadLight', [m * (X0 + WT / 2), WH + 0.001, c])
      const n = Math.round((z1 - z0) / 0.24)
      for (let i = 0; i < n; i += 1) {
        const dz = -(z1 - z0) / 2 + ((z1 - z0) / n) * (i + 0.5)
        if (c + dz < Z1 - 0.2) moorWindow(W, m * dz, 0.13, 0.045, 0.085) // 近角樓的位置不開窗
      }
    }
    // 門樓
    const [gd, gh] = [0.3, 0.45]
    const Q = P(X0 + 0.09, 0, GZ, -HALF)
    const gate = new Shape([new Vector2(-0.21, 0), new Vector2(0.21, 0), new Vector2(0.21, gh), new Vector2(-0.21, gh)])
    gate.holes.push(new Path(moorShape(0.21, 0.32).getPoints(10).map((p) => new Vector2(p.x, p.y + 0.0005))))
    Q.fine(new ExtrudeGeometry(gate, { depth: gd, bevelEnabled: false, curveSegments: 12 }), 'riadRose', [0, 0, -gd / 2])
    for (const rot of [0, Math.PI]) {
      const S = placed(Q, [0, 0, 0], rot)
      const O = placed(S, [0, 0, gd / 2])
      moorBand(O, 0, gh - 0.034, 0.42, 0.034)
      for (const s of [-1, 1]) for (let i = 0; i < 12; i += 1) O.fine(box(0.016, 0.016, 0.01), i % 2 ? 'riadLight' : 'riadTrim', [s * 0.162, 0.024 + i * 0.03, 0.001], [0, 0, HALF / 2])
      for (let i = 0; i < 15; i += 1) {
        const a = -0.25 + (i / 14) * (Math.PI + 0.5)
        O.fine(box(0.015, 0.015, 0.008), i % 2 ? 'zelligeSand' : 'riadTrim', [Math.cos(a) * 0.121, 0.215 + Math.sin(a) * 0.121, 0.001], [0, 0, a])
      }
      if (rot === 0) for (const s of [-1, 1]) wallFanous(O, s * 0.19, 0.19)
    }
    for (const s of [-1, 1]) {
      Q.fine(box(0.024, 0.045, gd + 0.01), 'riadPink', [s * 0.2, gh + 0.02, 0])
      Q.fine(box(0.4, 0.045, 0.024), 'riadPink', [0, gh + 0.02, s * (gd / 2 - 0.008)])
      const D = placed(Q, [s * 0.083, 0.02, 0.06], s * 0.18)
      D.fine(box(0.01, 0.25, 0.09), 'hanokWood', [0, 0.125, -0.048])
      for (let i = 0; i < 4; i += 1) for (let k = 0; k < 3; k += 1) D.fine(ball(0.0038, 6, 4), 'gilt', [-s * 0.006, 0.04 + i * 0.056, -0.018 - k * 0.028])
    }
    Q.fine(box(0.4, 0.005, gd - 0.03), 'riadLight', [0, gh + 0.002, 0])
    // 門前的馬賽克步道與獨立拱門
    const path = P(-1.4, 0.02, GZ)
    path.fine(box(0.66, 0.006, 0.25), 'zelligeSand', [m * 0.0, 0.003, 0])
    for (let i = 0; i < 10; i += 1) for (let j = 0; j < 4; j += 1) path.fine(box(0.034, 0.003, 0.034), ['riadPink', 'domeCream', 'zelligeBlue'][(i + j * 2) % 3], [-0.29 + i * 0.0645, 0.007, -0.093 + j * 0.062], [0, HALF / 2, 0])
    for (const s of [-1, 1]) path.fine(box(0.66, 0.012, 0.014), 'riadLight', [0, 0.005, s * 0.128])
    moorArchway(F, [m * -1.5, GZ], 0.022, HALF, 0.22, 0.29)
    for (const s of [-1, 1]) fanous(F, [m * -1.52, 0.027, GZ + s * 0.23], 1.5)
    // 露台的盆栽
    for (const [x, z] of [[-0.5, -0.72], [0.5, -0.72], [-0.42, -1.3], [0.45, -1.32]]) pottedPlant(placed(F, [0, z < -1 ? (x < 0 ? 0.563 : 0.603) : T1, 0]), [m * x, z], 0.95, x > 0 ? null : 'berrySoft', 'clay')
    pottedPlant(placed(F, [0, C, 0]), [m * -0.25, A + 0.07], 1.2, null, 'clay')
    pottedPlant(placed(F, [0, C, 0]), [m * 0.25, A + 0.07], 1.2, null, 'clay')
  }
  half(L, 1)
  half(placed(L, [0, 0, 0], -HALF), -1)

  // 近角：兩道圍牆相接的矮角樓
  L.add(box(0.19, 0.36, 0.19), 'riadRose', [X0 + 0.085, 0.18, Z1 - 0.085])
  L.fine(box(0.16, 0.005, 0.16), 'riadLight', [X0 + 0.085, 0.362, Z1 - 0.085])
  for (const s of [-1, 1]) {
    L.fine(box(0.2, 0.034, 0.022), 'riadPink', [X0 + 0.085, 0.37, Z1 - 0.085 + s * 0.088])
    L.fine(box(0.022, 0.034, 0.2), 'riadPink', [X0 + 0.085 + s * 0.088, 0.37, Z1 - 0.085])
  }
  for (let i = 0; i < 4; i += 1) moorBand(placed(placed(L, [X0 + 0.085, 0, Z1 - 0.085], i * HALF), [0, 0, 0.095]), 0, 0.33, 0.19, 0.03)

  // ---- 後角：屋頂花園、涼棚與樓塔 ----
  const R = 0.44
  L.add(box(FAR - 0.62, R, FAR - 0.62), 'riadLight', [(FAR + 0.62) / 2, R / 2, -(FAR + 0.62) / 2])
  L.fine(box(FAR - 0.65, 0.006, FAR - 0.65), 'riadPink', [(FAR + 0.62) / 2, R + 0.001, -(FAR + 0.62) / 2])
  L.add(box(0.262, T1 - 0.02, 0.262), 'riadRose', [0.745, (T1 - 0.02) / 2, -0.745])
  L.fine(box(0.245, 0.02, 0.245), 'riadPink', [0.74, T1 - 0.01, -0.74])
  for (const [a, c] of [[[0.62, -0.62], [0.62, -0.86]], [[0.62, -0.62], [0.86, -0.62]]]) moorRail(L, a, c, R + 0.002, 0.046)
  for (const [x, z, rot] of [[1.04, -FAR, Math.PI], [FAR, -1.04, HALF]]) {
    const W = placed(L, [x, 0, z], rot)
    moorBand(W, 0, R - 0.028, 0.84, 0.03)
    for (const dx of [-0.3, -0.1, 0.1, 0.3]) moorWindow(W, dx, 0.13, 0.062, 0.14, dx !== 0.1)
    moorRail(L, rot === HALF ? [FAR - 0.012, -0.64] : [0.64, -FAR + 0.012], rot === HALF ? [FAR - 0.012, -1.12] : [1.12, -FAR + 0.012], R + 0.002, 0.046)
  }
  L.add(box(0.32, 0.24, 0.32), 'riadRose', [1.3, R + 0.12, -1.3])
  for (let i = 0; i < 4; i += 1) {
    const W = placed(L, [1.3, R, -1.3], i * HALF)
    const G = placed(W, [0, 0, 0.16])
    moorBand(G, 0, 0.212, 0.32, 0.026)
    moorWindow(G, 0, 0.012, 0.075, 0.15)
  }
  merlons(L, [1.148, 1.452, -1.452, -1.148], R + 0.24, 'riadRose')
  moorTurret(L, [1.3, R + 0.24, -1.3], 1.05)
  timberPergola(L, [0.86, -1.24], 0.36, 0.26, R + 0.004, 0.15)
  loungeSet(L, [0.86, -1.24], 0, R + 0.004)
  for (const [x, z] of [[0.72, -1.02], [1.36, -0.72], [1.02, -0.72], [1.1, -1.05]]) pottedPlant(placed(L, [0, R + 0.004, 0]), [x, z], 1.05, x > 1.2 ? 'berrySoft' : null, 'clay')

  // ---- 沙漠營地：帳篷、駱駝、布棚、營火、仙人掌與棕櫚 ----
  const at = (x, z) => ground(x, z)
  desertTent(L, [-1.42, -1.2], 0.027, -HALF, { w: 0.28, d: 0.24, token: 'riadRose' })
  desertTent(L, [1.24, 1.38], 0.027, 0.1, { w: 0.28, d: 0.24, token: 'riadRose' })
  desertTent(L, [-0.66, 1.26], 0.027, 0, { w: 0.28, d: 0.24, token: 'riadRose' })
  shadeStall(L, [-1.24, -0.72], 0.027, -HALF, { w: 0.28, d: 0.2 })
  shadeStall(L, [-1.27, 0.56], 0.027, -HALF, { w: 0.3, d: 0.22 })
  desertFire(L, [-0.32, 1.48], 0.027, 7, 0.115)
  desertFire(L, [0.84, 1.42], 0.027, 8, 0.125)
  camel(L, [-1.55, -0.82], at(-1.55, -0.82), 0.7, { sit: true, size: 1.15, rug: 'rose' })
  camel(L, [-1.52, 0.24], at(-1.52, 0.24), -1.1, { size: 1.15 })
  for (const [x, z, h, lean, turn] of [[-1.26, -1.56, 0.62, 0.03, 0.6], [1.56, 1.1, 0.62, 0.03, 2], [-1.2, 0.2, 0.42, 0.03, 1], [-1.22, 1.2, 0.46, 0.04, 2.5], [0.5, 1.22, 0.46, 0.04, 4], [1.6, -0.4, 0.55, 0.04, 1.2], [0.4, -1.6, 0.55, 0.04, 3.4]]) palmTree(L, [x, z], h, at(x, z) - 0.004, lean, turn)
  const S = (y) => placed(L, [0, y, 0])
  saguaro(S(at(-0.98, 1.2)), [-0.98, 1.2], 0.72, 0.4)
  for (const [x, z, s] of [[-1.12, 1.32, 1.1], [-0.92, 1.3, 0.8], [0.66, 1.18, 1], [-1.18, 0.86, 0.9], [-1.6, -0.5, 0.9], [1.58, 0.7, 0.9], [1.6, -1.2, 1], [-0.2, -1.6, 1]]) agave(S(at(x, z)), [x, z], s)
  for (const [x, z] of [[-1.36, 1.02], [-1.64, 0.6], [0.02, 1.66], [1.62, 0.32], [-0.9, -1.62], [1.1, -1.62]]) tuft(S(at(x, z)), [x, z], 0.9, 'duneDeep')
  for (const [x, z, s] of [[0.5, 1.46, 1], [0.58, 1.38, 0.8]]) withTag({ kind: 'prop' }, () => {
    L.fine(box(0.07 * s, 0.05 * s, 0.05 * s), 'hanokWood', [x, 0.027 + 0.025 * s, z], [0, 0.3, 0])
    for (const dy of [0.008, 0.042]) L.fine(box(0.073 * s, 0.006 * s, 0.053 * s), 'hanokDark', [x, 0.027 + dy * s, z], [0, 0.3, 0])
  })
  for (const [x, z] of [[-0.12, 1.3], [-1.42, 0.78], [1.0, 1.2]]) fanous(L, [x, 0.027, z], 1.35)
  people(L, [[-0.66, 0.2, C, 'indigo'], [-0.05, 0.6, C, 'linen'], [-0.02, -0.42, C, 'riadRose']])
  people(L, [[0.28, 1.36, 0.03, 'zelligeTeal'], [0.16, 1.22, 0.03, 'coralPink']])
  people(L, [[-1.33, -0.24, 0.03, 'indigo']])
  people(L, [[0.98, -0.9, R + 0.005, 'zelligeBlue']])
}

// ---- 起伏地形（紐澳、蒙古、非洲的特色住宿共用） ----
// 圓角正方形內為正：離邊緣的距離（M 為半邊長、R 為轉角半徑）
const insetOf = (M, R) => (x, z) => {
  const [dx, dz] = [Math.abs(x) - (M - R), Math.abs(z) - (M - R)]
  return R - (Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0))
}
// 由高度函數長出一整片地形：zones 依序為 [色票, f]，f > 0 的範圍用那個顏色（邊界沿等值線切開，不會有鋸齒），其餘用 base
function terrain(L, { M, R, N, height, zones = [], base, clip = null }) {
  const groups = new Map()
  const push = (token, tri) => {
    if (!groups.has(token)) groups.set(token, [])
    groups.get(token).push(tri)
  }
  // 三角形沿 f = 0 切成正負兩邊
  const split = (tri, f) => {
    const v = tri.map(([x, z]) => f(x, z))
    if (v.every((a) => a >= 0)) return [[tri], []]
    if (v.every((a) => a < 0)) return [[], [tri]]
    const sides = [[], []]
    for (let i = 0; i < 3; i += 1) {
      const [p, q, a, c] = [tri[i], tri[(i + 1) % 3], v[i], v[(i + 1) % 3]]
      sides[a >= 0 ? 0 : 1].push(p)
      if (a >= 0 !== c >= 0) {
        const t = a / (a - c)
        const m = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
        sides[0].push(m)
        sides[1].push(m)
      }
    }
    return sides.map((poly) => poly.slice(2).map((_, i) => [poly[0], poly[i + 1], poly[i + 2]]))
  }
  const inset = insetOf(M, R)
  const s = (2 * M) / N
  for (let i = 0; i < N; i += 1) for (let j = 0; j < N; j += 1) {
    const [x, z] = [-M + i * s, -M + j * s]
    const quad = (i + j) % 2 ? [[[x, z], [x, z + s], [x + s, z + s]], [[x, z], [x + s, z + s], [x + s, z]]] : [[[x, z], [x, z + s], [x + s, z]], [[x + s, z], [x, z + s], [x + s, z + s]]]
    let rest = quad.flatMap((tri) => split(tri, inset)[0])
    if (clip) rest = rest.flatMap((tri) => split(tri, clip)[0])
    for (const [token, f] of zones) {
      const next = []
      for (const tri of rest) {
        const [yes, no] = split(tri, f)
        yes.forEach((t) => push(token, t))
        next.push(...no)
      }
      rest = next
    }
    rest.forEach((tri) => push(base, tri))
  }
  for (const [token, list] of groups) {
    const [position, normal] = [[], []]
    for (const tri of list) for (const [x, z] of tri) {
      position.push(x, height(x, z), z)
      const n = v3(height(x - 0.012, z) - height(x + 0.012, z), 0.024, height(x, z - 0.012) - height(x, z + 0.012)).normalize()
      normal.push(n.x, n.y, n.z)
    }
    L.fine(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(position, 3)).setAttribute('normal', new Float32BufferAttribute(normal, 3)), token)
  }
}
// 地形四周的剖面：strata 由下往上為 [色票, (x, z, 地面高度, 沿邊距離) => 這一層的頂面高度]
function terrainSides(L, { M, R, height, strata }) {
  const outline = roundedShape(M * 2, R).getSpacedPoints(220)
  const layers = strata.map(() => [])
  let along = 0
  const at = (p, k, u) => {
    const top = height(p.x, p.y)
    return k < 0 ? 0 : Math.min(top, k === strata.length - 1 ? top : strata[k][1](p.x, p.y, top, u))
  }
  for (let i = 0; i < outline.length - 1; i += 1) {
    const [a, c] = [outline[i], outline[i + 1]]
    const next = along + a.distanceTo(c)
    strata.forEach((_, k) => {
      const [a0, a1, c0, c1] = [at(a, k - 1, along), at(a, k, along), at(c, k - 1, next), at(c, k, next)]
      if (a1 - a0 < 1e-4 && c1 - c0 < 1e-4) return
      layers[k].push(a.x, a0, a.y, c.x, c1, c.y, c.x, c0, c.y, a.x, a0, a.y, a.x, a1, a.y, c.x, c1, c.y)
    })
    along = next
  }
  layers.forEach((list, k) => {
    if (!list.length) return
    const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(list, 3))
    g.computeVertexNormals()
    L.fine(g, strata[k][0])
  })
}
const ramp = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// ---- 紐澳式特色住宿 ----
// 浪板鐵皮屋頂：低斜度雙坡，屋脊沿 x；zr 為屋脊離中心的前後偏移，一條條凸起的浪板順著坡面
function ironGable(F, [x, y, z], w, d, h, zr = 0) {
  const R = placed(F, [x, y, z])
  for (const s of [-1, 1]) {
    const run = d / 2 - s * zr
    const slope = Math.hypot(run, h)
    const tilt = Math.atan2(h, run)
    const S = placed(R, [0, h / 2, zr + (s * run) / 2])
    S.fine(box(w, 0.011, slope + 0.006), 'ironRoof', [0, 0, 0], [s * tilt, 0, 0])
    const count = Math.round(w / 0.0225)
    for (let i = 0; i <= count; i += 1) S.fine(cyl(0.0042, 0.0042, slope + 0.008, 5).rotateX(HALF), 'ironRib', [-w / 2 + 0.003 + ((w - 0.006) / count) * i, 0.0058 * Math.cos(tilt), s * 0.0058 * Math.sin(tilt)], [s * tilt, 0, 0])
    R.fine(box(w + 0.012, 0.019, 0.01), 'hanokDark', [0, -0.006, zr + s * run])
    for (const e of [-1, 1]) S.fine(box(0.01, 0.022, slope + 0.012), 'hanokDark', [e * (w / 2 + 0.003), -0.004, 0], [s * tilt, 0, 0])
  }
  R.fine(box(w + 0.01, 0.01, 0.034), 'ironRib', [0, h + 0.006, zr])
}

// 直條木板屋身與山牆；front／back／left／right 為各面開口（格式同 plankWall）
function weatherboardBox(F, [x0, x1, z0, z1], h, rise, zr, { front = [], back = [], left = [], right = [] } = {}) {
  const [w, d, cx, cz] = [x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2]
  F.fine(box(w - 0.014, h, d - 0.014), 'logDeep', [cx, h / 2, cz])
  plankWall(placed(F, [cx, 0, z1]), w, h, front)
  plankWall(placed(F, [cx, 0, z0], Math.PI), w, h, back)
  plankWall(placed(F, [x1, 0, cz], HALF), d, h, right)
  plankWall(placed(F, [x0, 0, cz], -HALF), d, h, left)
  for (const s of [-1, 1]) {
    const G = placed(F, [s > 0 ? x1 : x0, h, cz], s * HALF)
    const shape = new Shape([new Vector2(-d / 2, 0), new Vector2(d / 2, 0), new Vector2(-s * zr, rise)])
    G.fine(new ExtrudeGeometry(shape, { depth: 0.01, bevelEnabled: false }), 'hanokWood', [0, 0, -0.008])
    const count = Math.round(d / 0.02)
    for (let i = 1; i < count; i += 1) {
      const t = -d / 2 + (d / count) * i
      const peak = -s * zr
      const top = t < peak ? ((t + d / 2) / (peak + d / 2)) * rise : ((d / 2 - t) / (d / 2 - peak)) * rise
      if (top > 0.01) G.fine(box(0.003, top, 0.004), 'logDeep', [t, top / 2, 0.003])
    }
  }
}

// 灰白樹幹、一團團雲狀樹冠的尤加利樹
const gumTree = tagged('prop', function gumTree(L, [x, z], y, size = 1, seed = 0) {
  const T = placed(L, [x, y - 0.012, z], seed * 1.7)
  const k = (...p) => p.map((v) => v * size)
  T.fine(taperTube(smoothLine([k(0, 0, 0), k(0.018, 0.12, 0.006), k(-0.006, 0.24, 0), k(0.01, 0.34, 0)], 9), (t) => (0.0165 - 0.0075 * t) * size, { sides: 7 }), 'gumBark')
  for (const [px, py, pz, from, r] of [[-0.12, 0.38, 0.02, 0.16, 0.075], [0.125, 0.4, 0.03, 0.2, 0.08], [0.02, 0.41, -0.115, 0.24, 0.07], [-0.01, 0.4, 0.115, 0.22, 0.072], [-0.065, 0.5, -0.03, 0.3, 0.085], [0.075, 0.52, 0.01, 0.31, 0.085], [0.005, 0.585, 0.02, 0.33, 0.075]]) {
    T.fine(taperTube(smoothLine([k(0.004, from, 0), k(px * 0.45, (from + py) / 2 - 0.012, pz * 0.45), k(px * 0.92, py - 0.012, pz * 0.92)], 6), (t) => (0.0088 - 0.0055 * t) * size, { sides: 5 }), 'gumBark')
    for (let i = 0; i < 30; i += 1) {
      const [a, t] = [i * 2.39996 + px * 20 + seed, Math.sqrt((i + 0.5) / 30)]
      T.fine(ball((0.017 + ((i * 7) % 5) * 0.0018) * size, 6, 4), ['gumLeaf', 'gumLight', 'gumDeep', 'gumLeaf', 'gumLight'][(i * 3 + seed) % 5], k(px + Math.cos(a) * r * t, py + 0.036 * (1 - t * t) + ((i % 3) - 1) * 0.006, pz + Math.sin(a) * r * t), [i, a, 0], [1.15, 0.72, 1.15])
    }
  }
})

// 聖誕樹（pohutukawa）：低矮分岔的樹幹、圓傘狀樹冠綴滿紅花
const pohutukawa = tagged('prop', function pohutukawa(L, [x, z], y, size = 1, seed = 0) {
  const T = placed(L, [x, y - 0.012, z], seed * 2.1)
  const k = (...p) => p.map((v) => v * size)
  T.fine(taperTube(smoothLine([k(0, 0, 0), k(0.012, 0.07, 0), k(0, 0.14, 0.004)], 6), (t) => (0.022 - 0.008 * t) * size, { sides: 7 }), 'hanokDark')
  for (let i = 0; i < 6; i += 1) {
    const a = i * 1.047 + seed
    T.fine(taperTube(smoothLine([k(0, 0.11, 0), k(Math.cos(a) * 0.05, 0.2, Math.sin(a) * 0.05), k(Math.cos(a) * 0.12, 0.28, Math.sin(a) * 0.12)], 6), (t) => (0.0115 - 0.007 * t) * size, { sides: 5 }), 'hanokDark')
  }
  for (let i = 0; i < 150; i += 1) {
    const [a, t] = [i * 2.39996 + seed, (i + 0.5) / 150]
    const [sx, sy] = [Math.sqrt(1 - (1 - t * 1.05) ** 2 * (t < 0.95 ? 1 : 0)), 1 - t * 1.05]
    const red = i % 4 === 0
    T.fine(ball((red ? 0.0125 : 0.0205 + (i % 3) * 0.002) * size, 6, 4), red ? (i % 8 ? 'coralPink' : 'berrySoft') : ['parkLeafDeep', 'spruce', 'moss'][i % 3], k(Math.cos(a) * 0.165 * sx, 0.285 + sy * 0.11 + (red ? 0.008 : 0), Math.sin(a) * 0.165 * sx), [i, a, 0], [1.1, 0.8, 1.1])
  }
})

// 樹蕨（ponga）：深色樹幹頂著一圈羽狀大葉
const treeFern = tagged('prop', function treeFern(L, [x, z], y, h = 0.26, seed = 0) {
  const T = placed(L, [x, y - 0.012, z], seed)
  T.fine(taperTube(smoothLine([[0, 0, 0], [0.006, h * 0.5, 0], [0, h, 0]], 6), (t) => 0.0125 - 0.003 * t, { sides: 7 }), 'hanokDark')
  for (let i = 0; i < 14; i += 1) T.fine(leafBlade(0.155 + (i % 3) * 0.014, 0.052, { feather: true, rise: i > 9 ? 0.95 : 0.52, droop: i > 9 ? 0.85 : 0.92 }), ['palmLight', 'bananaLeaf', 'palmLeaf'][i % 3], [0, h - 0.004, 0], [0, i * 2.4, 0])
  for (let i = 0; i < 4; i += 1) T.fine(new TorusGeometry(0.009, 0.0026, 5, 9, 4.6), 'palmLight', [Math.cos(i * 1.57) * 0.01, h + 0.016, Math.sin(i * 1.57) * 0.01], [0, -i * 1.57, 0])
})

// 叢生草（tussock）與亞麻：一束往外彎的細長葉
const tussock = tagged('prop', function tussock(L, [x, z], y, size = 1, token = 'tussock') {
  for (let i = 0; i < 13; i += 1) L.fine(leafBlade((0.062 + (i % 4) * 0.009) * size, 0.0065 * size, { rise: 1.5 + (i % 3) * 0.45, droop: 1.15, segments: 3 }), i % 4 ? token : 'bushGrassDeep', [x, y - 0.002, z], [0, i * 2.4 + x * 5, 0])
})

// 海岸大石：幾顆稜角分明的石頭疊在一起，半埋在坡地裡，屬於地形的一部分（和 boulder 一樣不標記小物件）
function crag(L, [x, z], y, r, seed = 0, tokens = ['taihu', 'parkRockLight', 'parkRock']) {
  for (let i = 0; i < 3; i += 1) {
    const a = seed + i * 2.1
    const s = r * (i ? 0.62 - i * 0.08 : 1)
    const g = new SphereGeometry(s, 7, 5).toNonIndexed()
    const p = g.attributes.position
    for (let k = 0; k < p.count; k += 1) {
      const [px, py, pz] = [p.getX(k), p.getY(k), p.getZ(k)]
      const f = 1 + 0.16 * Math.sin(px * 90 + seed * 3) * Math.cos(pz * 80 + py * 60 + seed)
      p.setXYZ(k, px * f, py * f, pz * f)
    }
    g.computeVertexNormals()
    L.fine(g, tokens[(i + Math.round(seed)) % 3], [x + (i ? Math.cos(a) * r * 0.95 : 0), y + s * 0.42, z + (i ? Math.sin(a) * r * 0.95 : 0)], [seed, a, 0.2], [1.2, 0.86, 1])
  }
}

// 休旅車：方正車身、車頂行李架與備胎
const campWagon = tagged('vehicle', function campWagon(L, [x, z], y, angle, token = 'suvSand', load = true) {
  const V = placed(L, [x, y, z], angle)
  V.fine(rbox(0.226, 0.04, 0.094, 0.01), token, [0, 0.045, 0])
  V.fine(rbox(0.158, 0.042, 0.086, 0.009), token, [-0.03, 0.084, 0])
  V.fine(box(0.146, 0.024, 0.0885), 'autoGlass', [-0.03, 0.084, 0])
  V.fine(box(0.004, 0.026, 0.072), 'autoGlass', [0.0495, 0.083, 0], [0, 0, 0.18])
  V.fine(box(0.004, 0.022, 0.066), 'autoGlass', [-0.1095, 0.084, 0])
  for (const s of [-1, 1]) {
    for (const t of [-0.104, -0.062, -0.016, 0.034]) V.fine(box(0.007, 0.03, 0.003), token, [t, 0.084, s * 0.0438])
    for (const wx of [-0.07, 0.072]) {
      V.fine(cyl(0.0235, 0.0235, 0.017, 16).rotateX(HALF), 'graphite', [wx, 0.0235, s * 0.043])
      V.fine(cyl(0.0125, 0.0125, 0.0185, 10).rotateX(HALF), 'steel', [wx, 0.0235, s * 0.0435])
      V.fine(new TorusGeometry(0.0275, 0.0048, 5, 12, Math.PI).translate(0, 0, 0), 'bronzeDeep', [wx, 0.026, s * 0.0465], [0, 0, 0], [1, 1, 1.2])
    }
    V.fine(box(0.17, 0.007, 0.007), 'bronzeDeep', [0, 0.024, s * 0.0475])
    V.fine(ball(0.0085, 8, 6), 'lamp', [0.112, 0.05, s * 0.034], [0, 0, 0], [0.5, 1, 1])
    V.fine(box(0.004, 0.014, 0.008), 'lanternRed', [-0.114, 0.052, s * 0.04])
    V.fine(box(0.012, 0.009, 0.01), token, [0.045, 0.076, s * 0.05])
    V.fine(box(0.146, 0.0035, 0.0035), 'graphite', [-0.03, 0.114, s * 0.036])
  }
  for (let i = 0; i < 6; i += 1) V.fine(box(0.0035, 0.0035, 0.074), 'graphite', [-0.1 + i * 0.028, 0.112, 0])
  V.fine(box(0.005, 0.017, 0.04), 'graphite', [0.113, 0.05, 0])
  for (const e of [-1, 1]) V.fine(rbox(0.012, 0.014, 0.094, 0.004), 'bronzeDeep', [e * 0.117, 0.029, 0])
  V.fine(cyl(0.021, 0.021, 0.012, 14).rotateZ(HALF), 'graphite', [-0.12, 0.062, 0])
  if (!load) return
  V.fine(rbox(0.05, 0.02, 0.05, 0.005), 'hanokWood', [-0.066, 0.125, 0.004])
  V.fine(cyl(0.0105, 0.0105, 0.06, 9).rotateX(HALF), 'sage', [-0.012, 0.126, 0])
})

// 木階梯：由上而下的踏板、斜樑與兩側扶手，沿 z 往外走
function timberStair(L, x, [z0, y0], [z1, y1], w, foot = () => 0) {
  withTag({ kind: 'steps' }, () => {
    const count = Math.max(2, Math.round((y0 - y1) / 0.021))
    for (let i = 0; i < count; i += 1) L.fine(box(w, 0.008, (z1 - z0) / count + 0.006), i % 2 ? 'bridgeWood' : 'logLight', [x, y0 - ((y0 - y1) * (i + 0.7)) / count, z0 + ((z1 - z0) / count) * (i + 0.5)])
    for (const s of [-1, 1]) {
      L.strut([x + s * (w / 2), y0 - 0.014, z0], [x + s * (w / 2), y1 - 0.01, z1], 0.007, 'hanokDark', false, 5)
      L.strut([x + s * (w / 2), y0 + 0.055, z0], [x + s * (w / 2), y1 + 0.058, z1], 0.0048, 'logLight', false, 5)
      const posts = Math.max(2, Math.round((z1 - z0) / 0.1))
      for (let i = 0; i <= posts; i += 1) {
        const t = i / posts
        const [pz, py] = [z0 + (z1 - z0) * t, y0 + (y1 - y0) * t]
        const g = foot(x + s * (w / 2), pz)
        L.fine(box(0.0085, py + 0.058 - g, 0.0085), 'hanokDark', [x + s * (w / 2), (py + 0.058 + g) / 2, pz])
      }
    }
  })
}

// 海鷗
const gull = (L, [x, y, z], rotY) => withTag({ kind: 'prop' }, () => {
  const T = placed(L, [x, y, z], rotY)
  T.fine(ball(0.0085, 9, 6), 'snow', [0, 0.014, 0], [0, 0, 0.25], [1.7, 0.85, 0.9])
  T.fine(ball(0.0056, 7, 5), 'snow', [0.0125, 0.024, 0])
  T.fine(cone(0.0018, 0.007, 5).rotateZ(-HALF), 'monk', [0.0205, 0.0235, 0])
  for (const s of [-1, 1]) {
    T.fine(ball(0.0065, 7, 5), 'taihu', [-0.003, 0.0155, s * 0.0058], [0, 0, 0.25], [1.7, 0.6, 0.4])
    T.fine(cyl(0.0008, 0.0008, 0.008, 4), 'monk', [0.001, 0.004, s * 0.003])
  }
})

// 紐澳式特色住宿：海灣坡地上的木屋、環繞露台與伸進海裡的棧橋
function tasmanHotel(b) {
  const L = unlined(plinth(b, '紐澳式特色住宿', 3.6, 1.4, { ornate: 0 }))
  b.outline = 'soft'
  const [M, R] = [1.74, 0.34]
  const WY = 0.1 // 海面
  const PAD = 0.32 // 木屋地基

  // ---- 地形：後高前低的草坡、沙灘與海底，四周看得見土層剖面 ----
  const shoreZ = (x) => {
    const pts = [[-1.8, 1.24], [-1.3, 1.06], [-0.85, 0.86], [-0.45, 0.86], [-0.05, 0.74], [0.35, 0.8], [0.75, 0.72], [1.15, 0.84], [1.8, 0.78]]
    const i = Math.max(1, pts.findIndex(([px]) => px >= x))
    const [[x0, z0], [x1, z1]] = [pts[i - 1], pts[i]]
    return z0 + (z1 - z0) * ramp(x0, x1, x) + Math.sin(x * 11) * 0.012
  }
  const wild = (x, z) => {
    const d = shoreZ(x) - z
    if (d < 0) return Math.max(0.014, WY + d * 0.3)
    const beach = WY + 0.05 * ramp(0, 0.24, d)
    const steep = 0.16 + 0.16 * ramp(0.2, 1.2, x) // 右側岸邊較陡
    const hill = 0.2 * ramp(0.17, 0.17 + steep * 2.6, d) + 0.11 * ramp(0.6, 1.8, d)
    const crest = 0.15 * Math.exp(-(((x - 1.35) / 0.6) ** 2 + ((z + 1.4) / 0.45) ** 2)) + 0.09 * Math.exp(-(((x + 1.25) / 0.5) ** 2 + ((z + 1.6) / 0.4) ** 2)) + 0.07 * Math.exp(-(((x - 0.1) / 0.6) ** 2 + ((z + 1.6) / 0.3) ** 2))
    return beach + hill + crest * ramp(0.3, 0.9, d) + (Math.sin(x * 7 + z * 3) * 0.008 + Math.sin(x * 13 - z * 11) * 0.004) * ramp(0.25, 0.6, d)
  }
  const pad = (x, z, [x0, x1, z0, z1], soft) => 1 - ramp(0, soft, Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)))
  const height = (x, z) => {
    let y = wild(x, z)
    for (const [area, soft, level] of [[[-1.42, 1.1, -1.02, -0.3], 0.26, PAD], [[-1.32, -0.86, -1.05, 0.02], 0.2, PAD - 0.004]]) {
      const k = pad(x, z, area, soft)
      y = y * (1 - k) + level * k
    }
    return y
  }
  // 碎石車道：由左後邊緣彎到屋前
  const drive = smoothLine([[-0.86, 0, -1.8], [-1.02, 0, -1.4], [-1.16, 0, -0.95], [-1.14, 0, -0.5], [-0.98, 0, -0.12], [-0.86, 0, 0.1]], 60).map(({ x, z }) => [x, z])
  const nearDrive = (x, z) => drive.reduce((m, [px, pz], i) => Math.min(m, Math.hypot(px - x, pz - z) - (0.16 + 0.05 * Math.sin((i / 60) * Math.PI))), 9)
  const inland = (x, z) => shoreZ(x) - z
  terrain(L, {
    M, R, N: 104, height, base: 'bushGrass',
    zones: [
      ['reefBed', (x, z) => -inland(x, z) - 0.09],
      ['wetSand', (x, z) => 0.035 - inland(x, z) + Math.sin(x * 23) * 0.006],
      ['beachSand', (x, z) => 0.215 - inland(x, z) + Math.sin(x * 9 + 1) * 0.035 - 0.13 * ramp(0.45, 0.8, x)],
      ['gravelDeep', (x, z) => -nearDrive(x, z) + Math.sin(x * 40 + z * 31) * 0.006],
    ],
  })
  terrainSides(L, {
    M, R, height,
    strata: [
      ['soilDeep', (x, z, y, u) => y * 0.28 + Math.sin(u * 5) * 0.012],
      ['soil', (x, z, y, u) => y * 0.62 + Math.sin(u * 4 + 1) * 0.014],
      ['soilLight', (x, z, y, u) => y - 0.045 + Math.sin(u * 9) * 0.006],
      ['soil', (x, z, y) => y - 0.016],
      ['bushGrassDeep', () => 9],
    ],
  })
  // 海水：只有低於海面的地方有水
  terrain(L, { M: M - 0.002, R, N: 60, height: () => WY, base: 'reefWater', clip: (x, z) => WY + 0.004 - height(x, z) })
  const edge = roundedShape((M - 0.002) * 2, R).getSpacedPoints(200)
  const wall = []
  for (let i = 0; i < edge.length - 1; i += 1) {
    const [p, q] = [edge[i], edge[i + 1]]
    const [hp, hq] = [Math.min(WY, height(p.x, p.y)), Math.min(WY, height(q.x, q.y))]
    if (hp < WY || hq < WY) wall.push(p.x, hp, p.y, q.x, WY, q.y, q.x, hq, q.y, p.x, hp, p.y, p.x, WY, p.y, q.x, WY, q.y)
  }
  const skirt = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(wall, 3))
  skirt.computeVertexNormals()
  L.fine(skirt, 'reefWater')
  for (const [off, r, from, to] of [[0.012, 0.0075, -1.7, 1.7], [0.07, 0.005, -1.55, 0.3], [0.075, 0.0045, 0.75, 1.65], [0.14, 0.004, -1.2, -0.1]]) {
    const line = Array.from({ length: 64 }, (_, i) => {
      const x = from + ((to - from) * i) / 63
      return v3(x, WY + 0.002, shoreZ(x) + off + Math.sin(x * 17 + off * 90) * 0.009)
    })
    L.fine(taperTube(line, (t) => r * Math.sin((t * 0.92 + 0.04) * Math.PI) ** 0.5, { sides: 5, tall: 0.35 }), 'parkFoam')
  }
  for (let i = 0; i < 130; i += 1) {
    const [px, pz] = drive[(i * 7) % 61]
    const [x, z] = [px + Math.sin(i * 12.9) * 0.15, pz + Math.cos(i * 7.7) * 0.15]
    if (Math.max(Math.abs(x), Math.abs(z)) < M - 0.05 && nearDrive(x, z) < -0.02) L.fine(ball(0.006 + (i % 3) * 0.0015, 5, 3), ['gravel', 'rockLight', 'soilLight'][i % 3], [x, height(x, z) + 0.001, z], [i, i, 0], [1.2, 0.6, 1])
  }

  // ---- 木屋：三段高低錯落的浪板屋頂 ----
  const F = 0.07 // 屋子地板離地
  const H = placed(L, [0, PAD + F, 0])
  for (const [x0, x1, z0, z1] of [[-0.74, -0.32, -0.78, -0.3], [-0.32, 0.5, -0.92, -0.32], [0.5, 0.96, -0.94, -0.46]]) {
    L.fine(box(x1 - x0 - 0.03, F + 0.03, z1 - z0 - 0.03), 'soilDeep', [(x0 + x1) / 2, PAD + F / 2 - 0.02, (z0 + z1) / 2])
  }
  weatherboardBox(H, [-0.74, -0.32, -0.78, -0.3], 0.215, 0.075, 0, { front: [[-0.02, 0.23, 'door']], left: [[0.1, 0.12, 'window'], [-0.13, 0.06, 'window']], back: [[0, 0.14, 'window']] })
  weatherboardBox(H, [-0.32, 0.5, -0.92, -0.32], 0.265, 0.115, -0.06, { front: [[-0.31, 0.09, 'window'], [-0.05, 0.3, 'door'], [0.27, 0.2, 'door']], back: [[-0.22, 0.16, 'window'], [0.2, 0.16, 'window']], left: [[0.2, 0.07, 'window']] })
  weatherboardBox(H, [0.5, 0.96, -0.94, -0.46], 0.235, 0.09, 0, { front: [[-0.02, 0.26, 'door']], right: [[0, 0.2, 'window']], back: [[0, 0.16, 'window']] })
  ironGable(H, [-0.545, 0.212, -0.54], 0.51, 0.6, 0.088)
  ironGable(H, [0.09, 0.256, -0.57], 0.93, 0.86, 0.14, -0.115)
  ironGable(H, [0.755, 0.23, -0.7], 0.52, 0.6, 0.106)
  H.fine(box(0.46, 0.016, 0.02), 'hanokDark', [0.33, 0.25, -0.165])
  for (const x of [-0.3, 0.12, 0.52]) H.fine(box(0.015, 0.25, 0.015), 'hanokDark', [x, 0.125, -0.17])
  H.fine(box(0.84, 0.014, 0.016), 'hanokDark', [0.11, 0.247, -0.17])
  // 煙囪、天窗與窗邊壁燈
  H.fine(cyl(0.0125, 0.0125, 0.13, 10), 'steel', [0.38, 0.4, -0.6])
  H.fine(cyl(0.02, 0.02, 0.01, 10), 'graphite', [0.38, 0.468, -0.6])
  H.fine(cone(0.021, 0.014, 10), 'steel', [0.38, 0.482, -0.6])
  for (const [x, z] of [[-0.68, -0.294], [-0.38, -0.294], [-0.12, -0.314], [0.14, -0.314], [0.56, -0.454], [0.9, -0.454]]) {
    H.fine(box(0.012, 0.026, 0.012), 'lamp', [x, 0.165, z])
    H.fine(box(0.016, 0.005, 0.018), 'graphite', [x, 0.181, z])
  }
  // 左側窗的鐵皮遮陽
  H.fine(box(0.05, 0.007, 0.15), 'ironRoof', [-0.77, 0.19, -0.44], [0, 0, 0.45])

  // ---- 環繞露台：木板、欄杆、餐桌、藤椅、躺椅與烤肉爐 ----
  const D = PAD + F - 0.004
  const decks = [[-0.76, -0.26, -0.3, 0.06], [-0.26, 0.5, -0.32, 0.13], [0.5, 1.24, -0.46, 0.1], [0.96, 1.24, -0.86, -0.46]]
  decks.forEach(([x0, x1, z0, z1], k) => {
    const n = Math.round((z1 - z0) / 0.0235)
    for (let i = 0; i < n; i += 1) L.fine(box(x1 - x0, 0.01, (z1 - z0) / n - 0.0022), ['bridgeWood', 'logLight', 'hanokWood', 'logLight'][(i * 3 + k) % 4], [(x0 + x1) / 2, D - 0.005 - k * 0.0003, z0 + ((z1 - z0) / n) * (i + 0.5)])
    L.fine(box(x1 - x0, 0.026, 0.012), 'hanokDark', [(x0 + x1) / 2, D - 0.018, z1])
    for (const x of [x0, x1]) L.fine(box(0.012, 0.026, z1 - z0), 'hanokDark', [x, D - 0.018, (z0 + z1) / 2])
    const posts = Math.max(1, Math.round((x1 - x0) / 0.2))
    for (let i = 0; i <= posts; i += 1) {
      const x = x0 + 0.012 + ((x1 - x0 - 0.024) / posts) * i
      const g = height(x, z1 - 0.012) - 0.02
      L.fine(box(0.015, D - g, 0.015), 'hanokDark', [x, (D + g) / 2, z1 - 0.012])
    }
  })
  const SX = 0.64 // 通往棧橋的階梯
  for (const [p, q] of [
    [[-0.752, 0.052], [-0.262, 0.052]], [[-0.752, -0.12], [-0.752, 0.052]], [[-0.262, 0.056], [-0.262, 0.122]], [[-0.262, 0.122], [0.496, 0.122]], [[0.506, 0.092], [SX - 0.085, 0.092]],
    [[SX + 0.085, 0.092], [1.232, 0.092]], [[1.232, 0.092], [1.232, -0.852]], [[1.232, -0.852], [0.97, -0.852]],
  ]) deckRail(L, p, q, D, 0.06)
  timberStair(placed(L, [-0.76, 0, -0.2], -HALF), 0, [0, D], [0.09, PAD + 0.012], 0.14, () => PAD)
  const T = placed(L, [0, D, 0])
  withTag({ kind: 'prop' }, () => {
    T.fine(box(0.17, 0.008, 0.08), 'hanokWood', [-0.5, 0.05, -0.1])
    for (const s of [-1, 1]) {
      T.fine(box(0.008, 0.046, 0.066), 'hanokDark', [-0.5 + s * 0.068, 0.023, -0.1])
      T.fine(box(0.16, 0.007, 0.024), 'hanokWood', [-0.5, 0.03, -0.1 + s * 0.068])
      for (const e of [-1, 1]) T.fine(box(0.007, 0.028, 0.02), 'hanokDark', [-0.5 + e * 0.06, 0.014, -0.1 + s * 0.068])
    }
    T.fine(ball(0.009, 8, 6), 'gumLight', [-0.5, 0.064, -0.1])
  })
  const wicker = (x, z, rot) => withTag({ kind: 'prop' }, () => {
    const C = placed(T, [x, 0, z], rot)
    C.fine(rbox(0.052, 0.022, 0.05, 0.008), 'straw', [0, 0.021, 0])
    C.fine(rbox(0.054, 0.04, 0.011, 0.005), 'straw', [0, 0.045, -0.023], [-0.15, 0, 0])
    for (const s of [-1, 1]) C.fine(rbox(0.009, 0.026, 0.046, 0.004), 'straw', [s * 0.026, 0.034, 0])
    C.fine(rbox(0.04, 0.009, 0.038, 0.004), 'linen', [0, 0.035, 0.003])
    C.fine(rbox(0.036, 0.026, 0.008, 0.004), 'linen', [0, 0.05, -0.015], [-0.15, 0, 0])
  })
  wicker(0.2, -0.02, 0.35)
  wicker(0.34, -0.02, -0.35)
  withTag({ kind: 'prop' }, () => {
    T.fine(cyl(0.02, 0.02, 0.005, 12), 'hanokWood', [0.27, 0.034, 0.03])
    T.fine(cyl(0.004, 0.012, 0.032, 7), 'hanokDark', [0.27, 0.016, 0.03])
  })
  for (const x of [0.8, 0.92]) sunbed(L, [x, -0.16], HALF, D)
  withTag({ kind: 'prop' }, () => {
    const G = placed(T, [1.13, 0, -0.12], -HALF)
    G.fine(box(0.085, 0.036, 0.04), 'graphite', [0, 0.036, 0])
    G.fine(cyl(0.0205, 0.0205, 0.078, 12, 1).rotateZ(HALF), 'steel', [0, 0.057, 0])
    G.fine(box(0.05, 0.004, 0.004), 'graphite', [0, 0.066, 0.021])
    for (const s of [-1, 1]) {
      G.fine(box(0.032, 0.004, 0.036), 'steel', [s * 0.058, 0.054, 0])
      G.fine(cyl(0.007, 0.007, 0.006, 8).rotateX(HALF), 'graphite', [s * 0.034, 0.007, 0.019])
      G.fine(box(0.005, 0.02, 0.034), 'graphite', [s * 0.036, 0.01, 0])
    }
  })
  for (const [x, z, f] of [[-0.7, 0.0, 'berrySoft'], [0.5, 0.06, null], [1.17, 0.04, 'linen'], [1.1, -0.78, null]]) pottedPlant(T, [x, z], 0.9, f, 'clay')

  // ---- 下到海邊的長階梯與棧橋 ----
  const [JY, J0] = [0.185, 0.76]
  timberStair(L, SX, [0.1, D], [0.4, 0.27], 0.13, (x, z) => height(x, z) - 0.02)
  L.fine(box(0.15, 0.01, 0.075), 'bridgeWood', [SX, 0.266, 0.435])
  timberStair(L, SX, [0.47, 0.27], [J0, JY], 0.13, (x, z) => height(x, z) - 0.02)
  boardwalk(L, [SX, J0], [SX, 1.6], JY, { width: 0.14, rails: [null, null], foot: 0.012 })
  for (const [s, z] of [[-1, 0.92], [1, 0.92], [-1, 1.24], [1, 1.24], [-1, 1.585], [1, 1.585]]) {
    L.fine(cyl(0.0095, 0.0095, 0.07, 8), 'hanokDark', [SX + s * 0.073, JY + 0.02, z])
    L.fine(cyl(0.0115, 0.0115, 0.006, 8), 'linen', [SX + s * 0.073, JY + 0.054, z])
  }
  reefLamp(L, [SX + 0.055, 1.42], JY, HALF, 0.2)
  rowboat(L, [SX - 0.18, WY - 0.003, 1.28], HALF * 0.86)
  L.strut([SX - 0.078, JY + 0.03, 1.24], [SX - 0.165, WY + 0.045, 1.17], 0.0016, 'straw', false, 4)
  kayak(L, [-0.5, WY - 0.004, 1.45], 0.3, 'kayakOrange', [-0.5, 0.75])
  gull(L, [SX - 0.073, JY + 0.057, 1.585], 0.6)
  gull(L, [0.1, WY + 0.05, 0.62], 2.2)

  // ---- 岸邊大石、漂流木、通往沙灘的石階 ----
  const O = (x, z, dy = 0) => height(x, z) + dy
  for (const [x, z, r, s] of [
    [0.36, 0.66, 0.07, 1], [0.22, 0.72, 0.055, 2.4], [0.44, 0.78, 0.045, 3], [-0.18, 0.7, 0.07, 4], [-0.34, 0.74, 0.055, 5], [-0.06, 0.8, 0.04, 6], [0.92, 0.62, 0.09, 7], [1.08, 0.7, 0.1, 8.2], [1.26, 0.66, 0.11, 9.4],
    [1.46, 0.68, 0.12, 10], [1.2, 0.84, 0.06, 11], [1.4, 0.9, 0.055, 12.5], [1.02, 0.88, 0.05, 13], [1.6, 0.86, 0.06, 14], [1.18, 1.12, 0.045, 15], [-1.32, 0.78, 0.065, 16], [-1.18, 0.72, 0.05, 17], [1.27, 0.27, 0.06, 18], [-1.5, -0.12, 0.06, 19], [0.55, -1.42, 0.06, 20], [-0.35, -1.3, 0.05, 21], [1.0, -1.36, 0.045, 22],
  ]) crag(L, [x, z], O(x, z, -0.012), r, s)
  withTag({ kind: 'prop' }, () => {
    for (const [x, z, a, l, r] of [[-0.95, 0.92, 0.3, 0.26, 0.013], [-0.92, 0.95, -0.35, 0.2, 0.01], [-1.0, 0.88, 1.2, 0.11, 0.008]]) {
      const y = WY + 0.035
      const [c, s] = [Math.cos(a), Math.sin(a)]
      L.fine(taperTube(smoothLine([[x - (c * l) / 2, y, z + (s * l) / 2 - 0.05], [x, y + 0.008, z - 0.045], [x + (c * l) / 2, y + 0.012, z - (s * l) / 2 - 0.05]], 7), (t) => r * (1 - 0.55 * t), { sides: 6 }), 'gumBark')
    }
  })
  withTag({ kind: 'steps' }, () => {
    for (let i = 0; i < 9; i += 1) {
      const [x, z] = [-0.83 + i * 0.012, 0.14 + i * 0.062]
      L.fine(rbox(0.16, 0.016, 0.052, 0.004), ['rockLight', 'flagstone', 'taihu'][i % 3], [x, O(x, z, 0.004), z], [0, 0.1, 0])
    }
  })
  for (const s of [-1, 1]) {
    const line = [[-0.83, 0.14], [-0.79, 0.36], [-0.74, 0.6]].map(([x, z]) => [x + s * 0.1, z])
    line.forEach(([x, z]) => L.fine(box(0.009, 0.075, 0.009), 'hanokDark', [x, O(x, z, 0.03), z]))
    if (s > 0) for (let i = 1; i < 3; i += 1) for (const dy of [0.035, 0.06]) L.strut([line[i - 1][0], O(...line[i - 1], dy), line[i - 1][1]], [line[i][0], O(...line[i], dy), line[i][1]], 0.0036, 'logLight', false, 5)
  }
  // 右側岸邊的木柵
  const fence = [[1.32, -0.02], [1.42, 0.14], [1.4, 0.3], [1.28, 0.42], [1.12, 0.46], [0.96, 0.42]]
  fence.forEach(([x, z], i) => {
    L.fine(box(0.012, 0.09, 0.012), 'hanokDark', [x, O(x, z, 0.036), z])
    if (i) for (const dy of [0.036, 0.066]) L.strut([fence[i - 1][0], O(...fence[i - 1], dy), fence[i - 1][1]], [x, O(x, z, dy), z], 0.0048, 'hanokWood', false, 5)
  })

  // ---- 植栽 ----
  const crown = (x, z, r) => Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => height(x + Math.cos(i * 0.785) * r, z + Math.sin(i * 0.785) * r)))
  for (const [x, z, s, k] of [[-1.38, -1.5, 0.92, 1], [-0.55, -1.5, 1.12, 2], [1.36, -1.42, 1.12, 3], [-1.56, 0.36, 0.8, 4]]) gumTree(L, [x, z], O(x, z), s, k)
  for (const [x, z, s, k] of [[0.72, -1.48, 1.12, 1], [1.5, -0.32, 1.12, 2]]) pohutukawa(L, [x, z], O(x, z), s, k)
  for (const [x, z, h, k] of [[-1.54, -0.98, 0.26, 1], [-0.12, -1.5, 0.28, 2], [1.54, -0.92, 0.32, 3], [1.56, 0.28, 0.27, 4], [-1.5, -0.42, 0.22, 5]]) treeFern(L, [x, z], O(x, z), h, k)
  for (const [x, z, s, t] of [
    [-1.6, -0.7, 1, 'tussock'], [-1.4, 0.12, 1.1, 'tussock'], [-1.56, 0.62, 1.1, 'tussock'], [-1.2, 0.36, 1, 'gumLight'], [-1.05, 0.5, 1.1, 'tussock'], [-0.55, 0.34, 1.1, 'gumLight'], [-0.38, 0.52, 1, 'tussock'], [0.05, 0.5, 1.1, 'tussock'], [0.36, 0.44, 1, 'gumLight'], [0.86, 0.32, 1, 'tussock'], [1.12, 0.26, 1, 'gumLight'],
    [1.58, 0.52, 1.1, 'tussock'], [1.4, -0.62, 1, 'tussock'], [1.6, -1.2, 1, 'gumLight'], [1.0, -1.58, 1.1, 'tussock'], [0.32, -1.3, 1, 'tussock'], [-0.86, -1.3, 1, 'gumLight'], [-1.12, -1.6, 1, 'tussock'], [0.2, -1.6, 1.1, 'gumLight'], [-1.36, 0.92, 0.9, 'tussock'],
  ]) tussock(L, [x, z], O(x, z), s, t)
  for (const [x, z, s, f] of [
    [-0.84, -0.88, 0.95, null], [-0.85, -0.55, 0.7, null], [-0.6, 0.16, 0.8, 'berrySoft'], [-0.4, 0.17, 0.8, null], [-0.16, 0.26, 0.85, 'linen'], [0.14, 0.24, 0.85, null], [0.42, 0.24, 0.8, 'linen'], [0.88, 0.2, 0.8, null], [1.06, 0.18, 0.75, 'berrySoft'], [1.3, -0.56, 0.95, null], [1.08, -1.12, 1.1, null], [0.5, -1.16, 1.0, null], [0.1, -1.12, 1.0, null], [-0.6, -1.08, 0.95, 'linen'],
    [-1.6, -1.24, 0.95, null], [-1.36, 0.42, 0.9, null], [-0.96, 0.32, 0.85, 'berrySoft'], [-0.5, 0.52, 0.85, null], [1.58, 0.06, 0.8, null], [-1.62, 0.12, 0.9, null], [-1.28, 0.6, 0.9, 'linen'], [1.24, -1.55, 0.95, null], [1.6, -0.66, 0.85, 'linen'],
  ]) azalea(placed(L, [0, crown(x, z, 0.05 * s) - 0.01, 0]), [x, z], s, f)
  // 貼著坡面的小草葉
  for (let i = 0; i < 900; i += 1) {
    const [x, z] = [Math.sin(i * 12.9898) * 1.7, Math.sin(i * 78.233 + 1) * 1.7]
    if (insetOf(M, R)(x, z) < 0.04 || inland(x, z) < 0.3 || nearDrive(x, z) < 0.03 || (x > -1.05 && x < 1.3 && z > -1.0 && z < 0.2)) continue
    for (let k = 0; k < 4; k += 1) L.fine(leafBlade(0.034 + (i % 3) * 0.007, 0.006, { rise: 1.6, droop: 1.1, segments: 2 }), ['bushGrassDeep', 'gumLight', 'tussock', 'gumDeep'][(i + k) % 4], [x, O(x, z, -0.002), z], [0, i + k * 1.6, 0])
  }
  // 珊瑚礁石與戲水的人
  for (const [x, z, r, k] of [[-0.85, 1.42, 0.07, 3], [1.35, 1.36, 0.08, 7]]) coralPatch(placed(L, [0, 0.012, 0]), [x, z], r, k)

  // ---- 車與旅客 ----
  campWagon(L, [-1.13, -0.62], PAD + 0.004, -1.2)
  traveler(L, [-0.93, -0.2], PAD + 0.002, 1.2, ['linen', 'sage', 'clay'], 'onggiLight')
  traveler(L, [SX - 0.02, 1.02], JY, 0.3, ['berrySoft', 'sand', 'truckTeal'], null)
}

// ---- 南亞式特色住宿 ----
// 多葉拱：起拱點以上由一圈小弧組成，拱尖微微尖起；回傳由左到右的點
function cuspLine(cx, w, h, lobes = 5) {
  const [r, rise] = [w / 2, w * 0.6]
  const pts = [[cx - r, 0]]
  const n = lobes * 4
  for (let i = 0; i <= n; i += 1) {
    const t = (i / n) * Math.PI
    const k = 0.86 + 0.14 * Math.abs(Math.sin(t * lobes))
    const tip = 1 + 0.16 * Math.max(0, Math.sin(t)) ** 14
    pts.push([cx - Math.cos(t) * r * (i % n ? k : 1), h - rise + Math.sin(t) * rise * k * tip * 0.92])
  }
  pts.push([cx + r, 0])
  return pts
}
const cuspPane = (w, h, depth, lobes = 5) => new ExtrudeGeometry(new Shape(cuspLine(0, w, h, lobes).map(([x, y]) => new Vector2(x, y))), { depth, bevelEnabled: false })

// 一整排多葉拱廊：牆板開 n 個拱洞，柱子立在每個牆墩前
function rajArcade(F, w, y, h, n, { x = 0, z = 0, d = 0.024, token = 'rajPink', lobes = 5 } = {}) {
  const A = placed(F, [x, y, z])
  const bay = w / n
  const pts = [[-w / 2, 0]]
  for (let i = 0; i < n; i += 1) pts.push(...cuspLine(-w / 2 + bay * (i + 0.5), bay - 0.026, h - 0.045, lobes))
  pts.push([w / 2, 0], [w / 2, h], [-w / 2, h])
  A.fine(new ExtrudeGeometry(new Shape(pts.map(([a, c]) => new Vector2(a, c))), { depth: d, bevelEnabled: false }), token, [0, 0, -d])
  A.fine(box(w, 0.008, 0.008), 'rajLight', [0, h - 0.022, 0.002])
  for (let i = 0; i <= n; i += 1) {
    const px = -w / 2 + bay * i + (i ? (i === n ? -0.0065 : 0) : 0.0065)
    const top = h - 0.045 - (bay - 0.026) * 0.6
    A.fine(cyl(0.0068, 0.0082, top, 8), 'rajLight', [px, top / 2, 0.004])
    A.fine(box(0.022, 0.018, 0.02), 'rajLight', [px, 0.009, 0.004])
    A.fine(box(0.022, 0.011, 0.02), 'rajLight', [px, top, 0.004])
  }
}

// 出挑的石板披簷：沿牆面微微往下斜，底下有一排牛腿
function chajja(F, x, y, w, out = 0.07, z = 0) {
  F.fine(box(w, 0.009, out + 0.012), 'rajLight', [x, y, z + out / 2 - 0.004], [0.32, 0, 0])
  F.fine(box(w, 0.012, 0.01), 'rajLight', [x, y + 0.016, z + 0.004])
  const n = Math.max(1, Math.round(w / 0.07))
  for (let i = 0; i <= n; i += 1) F.fine(box(0.008, 0.022, out * 0.5), 'rajDeep', [x - w / 2 + 0.008 + ((w - 0.016) / n) * i, y - 0.012, z + out * 0.22], [0.5, 0, 0])
}

// 瓜稜圓頂＋蓮瓣頂座與金色尖頂
function melonDome(F, [x, y, z], r, token = 'rajLight') {
  F.fine(cyl(r * 0.98, r * 1.04, r * 0.2, 20), 'rajPink', [x, y + r * 0.1, z])
  const [cols, rows] = [48, 12]
  const line = smoothLine([[0.95, 0, 0], [1.08, 0.32, 0], [0.98, 0.7, 0], [0.6, 1.04, 0], [0.18, 1.22, 0], [0.001, 1.3, 0]], rows)
  const pos = []
  const at = (i, j) => {
    const a = (i / cols) * Math.PI * 2
    const p = line[j]
    const k = p.x * r * (0.94 + 0.06 * Math.abs(Math.cos(a * 8)))
    return [x + Math.cos(a) * k, y + r * 0.18 + p.y * r, z + Math.sin(a) * k]
  }
  for (let j = 0; j < line.length - 1; j += 1) for (let i = 0; i < cols; i += 1) {
    const [a, c, d, e] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
    pos.push(...a, ...d, ...c, ...a, ...e, ...d)
  }
  const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  F.fine(g, token)
  const top = y + r * 1.46
  F.fine(cyl(r * 0.24, r * 0.36, r * 0.1, 10), 'rajDeep', [x, top - r * 0.02, z])
  F.fine(ball(r * 0.13, 8, 6), 'gilt', [x, top + r * 0.12, z])
  F.fine(ball(r * 0.085, 8, 6), 'gilt', [x, top + r * 0.3, z])
  F.fine(cone(r * 0.05, r * 0.4, 6), 'gilt', [x, top + r * 0.52, z])
}

// 小圓亭 chhatri：四柱、多葉拱、石板簷與圓頂
function chhatri(F, [x, y, z], s = 1) {
  const T = placed(F, [x, y, z])
  const [w, h] = [0.15 * s, 0.13 * s]
  T.fine(box(w * 1.16, 0.014, w * 1.16), 'rajLight', [0, 0.007, 0])
  for (let i = 0; i < 4; i += 1) {
    const W = placed(T, [0, 0.012, 0], i * HALF)
    W.fine(new ExtrudeGeometry(new Shape([[-w / 2, 0], ...cuspLine(0, w * 0.76, h * 0.84, 3), [w / 2, 0], [w / 2, h], [-w / 2, h]].map(([a, c]) => new Vector2(a, c))), { depth: 0.012 * s, bevelEnabled: false }), 'rajPink', [0, 0, w / 2 - 0.012 * s])
    W.fine(box(w * 1.32, 0.007, 0.034 * s), 'rajLight', [0, h + 0.004, w * 0.57], [0.34, 0, 0])
  }
  T.fine(box(w * 1.06, 0.014, w * 1.06), 'rajLight', [0, h + 0.018, 0])
  T.fine(ball(0.009 * s, 7, 5), 'lamp', [0, h * 0.86, 0])
  melonDome(T, [0, h + 0.024, 0], w * 0.46)
}

// 尖拱窗：框、亮燈的窗格與小窗簷
function rajWindow(F, x, y, w = 0.05, h = 0.085, lit = true) {
  F.fine(cuspPane(w + 0.018, h + 0.012, 0.008), 'rajLight', [x, y - 0.004, -0.002])
  F.fine(cuspPane(w, h, 0.0085), lit ? 'suiteLit' : 'rajShade', [x, y, 0])
  F.fine(box(0.003, h * 0.92, 0.0115), 'rajShade', [x, y + h * 0.46, 0.0035])
  F.fine(box(w * 0.9, 0.003, 0.0115), 'rajShade', [x, y + h * 0.4, 0.0035])
  F.fine(box(w + 0.034, 0.007, 0.03), 'rajLight', [x, y + h + 0.018, 0.012], [0.35, 0, 0])
  F.fine(box(w + 0.026, 0.008, 0.016), 'rajLight', [x, y - 0.006, 0.005])
}

// 凸窗陽台 jharokha：托座、三個小拱窗、石板簷與弧頂
function jharokha(F, x, y, s = 1) {
  const T = placed(F, [x, y, 0])
  const [w, h, d] = [0.15 * s, 0.1 * s, 0.045 * s]
  T.fine(box(w * 0.5, 0.012, d * 0.5), 'rajDeep', [0, -0.032 * s, d * 0.25])
  T.fine(box(w * 0.78, 0.014, d * 0.78), 'rajDeep', [0, -0.019 * s, d * 0.39])
  T.fine(box(w * 1.08, 0.012, d * 1.1), 'rajLight', [0, -0.004, d * 0.55])
  T.fine(box(w * 0.94, h, d * 0.86), 'rajPink', [0, h / 2, d * 0.43])
  for (let i = 0; i < 3; i += 1) T.fine(cuspPane(w * 0.23, h * 0.62, 0.004, 3), 'suiteLit', [(i - 1) * w * 0.3, h * 0.28, d * 0.84])
  for (let i = 0; i < 4; i += 1) T.fine(cyl(0.0034 * s, 0.0044 * s, h, 6), 'rajLight', [(i - 1.5) * w * 0.3, h / 2, d * 0.9])
  T.fine(box(w * 0.96, 0.02 * s, 0.006), 'rajLight', [0, h * 0.13, d * 0.9])
  T.fine(box(w * 1.24, 0.007, 0.034 * s), 'rajLight', [0, h + 0.004, d + 0.004], [0.36, 0, 0])
  for (const e of [-1, 1]) T.fine(box(0.03 * s, 0.007, d * 1.1), 'rajLight', [e * w * 0.54, h + 0.004, d * 0.5], [0, 0, -e * 0.36])
  T.fine(cyl(d * 0.82, d * 0.82, w * 0.96, 14, 1, false, 0, Math.PI).rotateZ(HALF).rotateX(-HALF), 'rajLight', [0, h + 0.008, d * 0.02], [0, 0, 0], [1, 0.95, 1])
  for (const e of [-1, 0, 1]) T.fine(cone(0.0036 * s, 0.024 * s, 6), 'gilt', [e * w * 0.3, h + 0.008 + d * 0.78, d * 0.02])
}

// Bangla 弧頂：屋脊與屋簷都往兩端彎下的瓜稜長頂，屋脊立一排金色尖頂
function banglaRoof(F, [x, y, z], w, d, h, tips = 3) {
  const [nu, nv] = [72, 12]
  const at = (i, j) => {
    const [u, v] = [(i / nu) * 2 - 1, (j / nv) * 2 - 1]
    const arch = (1 - Math.abs(v) ** 2.3) ** 0.62
    const rib = 1 - 0.1 * (1 - Math.abs(Math.sin(u * Math.PI * 6))) ** 2
    return [u * w * 0.5, h * arch * rib - h * 0.3 * u * u, v * d * 0.5]
  }
  const pos = []
  for (let i = 0; i < nu; i += 1) for (let j = 0; j < nv; j += 1) {
    const [a, b, c, e] = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)]
    pos.push(...a, ...b, ...c, ...a, ...c, ...e)
  }
  for (const [i, s] of [[0, 1], [nu, -1]]) for (let j = 0; j < nv; j += 1) {
    const [p, q] = [at(i, j), at(i, j + 1)]
    const c = [p[0], -h * 0.3, 0]
    pos.push(...c, ...(s > 0 ? [...p, ...q] : [...q, ...p]).reverse().reduce((acc, _, k, arr) => (k % 3 ? acc : [...acc, arr[k + 2], arr[k + 1], arr[k]]), []))
  }
  const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  const T = placed(F, [x, y + h * 0.3, z])
  T.fine(g, 'rajLight')
  for (let i = 0; i < tips; i += 1) {
    const u = tips > 1 ? (i / (tips - 1)) * 1.3 - 0.65 : 0
    const ty = h - h * 0.3 * u * u
    T.fine(ball(0.0085, 7, 5), 'gilt', [u * w * 0.5, ty + 0.004, 0])
    T.fine(cone(0.0045, 0.042, 6), 'gilt', [u * w * 0.5, ty + 0.026, 0])
  }
}

// 石象：站在石座上、鼻子垂下，披著繡毯；wild 為草原上的真象（沒有石座與繡毯）
const stoneElephant = tagged('prop', function stoneElephant(L, [x, z], y, rotY, s = 1, wild = false) {
  const T = placed(L, [x, wild ? y - 0.035 * s : y, z], rotY)
  const k = (...p) => p.map((v) => v * s)
  const c = wild ? 'elephantGrey' : 'rajLight'
  const c2 = wild ? 'elephantDeep' : 'rajPink'
  if (!wild) {
    T.fine(box(...k(0.15, 0.028, 0.1)), 'rajDeep', k(0, 0.014, 0))
    T.fine(box(...k(0.16, 0.008, 0.11)), c, k(0, 0.03, 0))
  }
  T.fine(ball(0.044 * s, 14, 10), c, k(-0.008, 0.098, 0), [0, 0, 0], [1.28, 0.95, 0.86])
  T.fine(ball(0.03 * s, 12, 9), c, k(0.054, 0.116, 0), [0, 0, 0], [0.95, 1.1, 0.95])
  for (const a of [-1, 1]) {
    for (const lx of [-0.036, 0.024]) {
      T.fine(cyl(0.0125 * s, 0.014 * s, 0.056 * s, 9), c, k(lx, 0.061, a * 0.02))
      T.fine(cyl(0.0148 * s, 0.0148 * s, 0.006 * s, 9), c2, k(lx, 0.038, a * 0.02))
    }
    T.fine(ball(0.024 * s, 10, 7), c2, k(0.042, 0.112, a * 0.03), [0, a * 0.5, 0], [0.85, 1.15, 0.26])
    T.fine(taperTube(smoothLine([k(0.072, 0.1, a * 0.012), k(0.086, 0.09, a * 0.017), k(0.098, 0.094, a * 0.018)], 5), (t) => (0.0036 - 0.0026 * t) * s, { sides: 5 }), 'domeCream')
    T.fine(ball(0.0028 * s, 5, 4), 'rajShade', k(0.074, 0.124, a * 0.019))
  }
  T.fine(taperTube(smoothLine([k(0.074, 0.11, 0), k(0.092, 0.086, 0), k(0.092, 0.058, 0), k(0.104, 0.044, 0)], 9), (t) => (0.0125 - 0.0065 * t) * s, { sides: 8 }), c)
  T.fine(taperTube(smoothLine([k(-0.062, 0.108, 0), k(-0.07, 0.086, 0), k(-0.068, 0.064, 0)], 5), () => 0.0028 * s, { sides: 5 }), c)
  if (wild) return
  T.fine(ball(0.0455 * s, 14, 8), 'dusty', k(-0.01, 0.103, 0), [0, 0, 0], [0.72, 0.95, 0.9])
  T.fine(ball(0.0468 * s, 14, 8), 'gilt', k(-0.01, 0.103, 0), [0, 0, 0], [0.12, 0.95, 0.9])
})

// 孔雀：寶藍色身體、往後拖著長尾羽
const peafowl = tagged('prop', function peafowl(L, [x, z], y, rotY, s = 1) {
  const T = placed(L, [x, y, z], rotY)
  const k = (...p) => p.map((v) => v * s)
  for (const a of [-1, 1]) T.fine(cyl(0.0012 * s, 0.0012 * s, 0.03 * s, 4), 'rajShade', k(0.002, 0.015, a * 0.006))
  T.fine(ball(0.0165 * s, 10, 7), 'peacock', k(0, 0.04, 0), [0, 0, 0.25], [1.4, 0.95, 0.9])
  T.fine(taperTube(smoothLine([k(0.014, 0.046, 0), k(0.026, 0.062, 0), k(0.024, 0.08, 0), k(0.03, 0.09, 0)], 7), (t) => (0.0088 - 0.0045 * t) * s, { sides: 7 }), 'peacock')
  T.fine(ball(0.0062 * s, 7, 5), 'peacock', k(0.031, 0.092, 0))
  T.fine(cone(0.002 * s, 0.009 * s, 5).rotateZ(-HALF), 'straw', k(0.041, 0.091, 0))
  for (let i = -1; i < 2; i += 1) {
    T.fine(cyl(0.0005, 0.0005, 0.014 * s, 3), 'peacock', k(0.028, 0.103, i * 0.003), [i * 0.4, 0, 0.2])
    T.fine(ball(0.0018 * s, 5, 4), 'coralTeal', k(0.0265, 0.111, i * 0.006))
  }
  const line = smoothLine([k(-0.014, 0.044, 0), k(-0.06, 0.036, 0), k(-0.13, 0.016, 0)], 9)
  T.fine(taperTube(line, (t) => (0.011 + 0.02 * Math.sin(t * 2.4)) * s, { sides: 10, tall: 0.32 }), 'peacockTail')
  for (let i = 0; i < 22; i += 1) {
    const t = 0.24 + (i / 22) * 0.74
    const p = line[Math.min(line.length - 1, Math.round(t * (line.length - 1)))]
    const off = (((i * 7) % 5) - 2) * 0.0075 * s
    T.fine(ball(0.0036 * s, 6, 4), i % 3 ? 'coralGold' : 'peacock', [p.x, p.y + 0.0075 * s, off], [0, 0, 0.2], [1.3, 0.45, 1])
  }
})

// 八角圓頂崗亭
function watchTurret(L, [x, z], r = 0.145, h = 0.3) {
  const T = placed(L, [x, 0, z], Math.PI / 8)
  const oct = (a, c, hh, token, y) => T.fine(cyl(a, c, hh, 8), token, [0, y, 0], [0, Math.PI / 8, 0])
  oct(r * 1.12, r * 1.18, 0.05, 'rajDeep', 0.025)
  oct(r * 1.08, r * 1.12, 0.014, 'rajLight', 0.056)
  oct(r, r, h - 0.06, 'rajPink', 0.06 + (h - 0.06) / 2)
  for (let i = 0; i < 8; i += 1) {
    const W = placed(T, [0, 0, 0], i * (Math.PI / 4))
    const G = placed(W, [0, 0, r * Math.cos(Math.PI / 8)])
    G.fine(cuspPane(0.062, 0.115, 0.006, 3), 'rajLight', [0, 0.095, -0.001])
    G.fine(cuspPane(0.047, 0.1, 0.0085, 3), i % 2 ? 'suiteLit' : 'rajDeep', [0, 0.098, -0.001])
    for (let k = -2; k < 3; k += 1) G.fine(box(0.002, 0.066, 0.0095), 'rajLight', [k * 0.0095, 0.132, 0.002])
    for (let k = 0; k < 5; k += 1) G.fine(box(0.044, 0.002, 0.0095), 'rajLight', [0, 0.106 + k * 0.014, 0.002])
    G.fine(box(0.07, 0.012, 0.008), 'rajLight', [0, 0.226, 0])
    G.fine(box(0.14, 0.008, 0.062), 'rajLight', [0, h - 0.004, 0.022], [0.34, 0, 0])
  }
  oct(r * 0.98, r * 1.02, 0.034, 'rajPink', h + 0.02)
  melonDome(T, [0, h + 0.034, 0], r * 0.86)
}

// 宮殿圍牆：外側一排尖拱壁龕、牆頭扇形垛口；沿 x 畫、外側朝 +z
function rajWall(F, x0, x1, h = 0.25) {
  const w = x1 - x0
  F.fine(box(w, h, 0.05), 'rajPink', [(x0 + x1) / 2, h / 2, 0])
  F.fine(box(w, 0.04, 0.066), 'rajDeep', [(x0 + x1) / 2, 0.02, 0])
  F.fine(box(w, 0.012, 0.066), 'rajLight', [(x0 + x1) / 2, h - 0.004, 0])
  const n = Math.max(1, Math.round(w / 0.1))
  for (const s of [-1, 1]) {
    const S = placed(F, [(x0 + x1) / 2, 0, 0], s > 0 ? 0 : Math.PI)
    for (let i = 0; i < n; i += 1) {
      const x = -w / 2 + (w / n) * (i + 0.5)
      S.fine(cuspPane(w / n - 0.022, h - 0.075, 0.005, 3), 'rajLight', [x, 0.046, 0.0235])
      S.fine(cuspPane(w / n - 0.036, h - 0.09, 0.007, 3), 'rajDeep', [x, 0.047, 0.0235])
    }
  }
  const m = Math.max(1, Math.round(w / 0.042))
  for (let i = 0; i < m; i += 1) {
    const x = x0 + (w / m) * (i + 0.5)
    F.fine(cyl(0.0185, 0.0185, 0.03, 12, 1, false, 0, Math.PI).rotateX(HALF).rotateZ(HALF), 'rajLight', [x, h + 0.004, 0], [0, 0, 0], [1, 1.25, 1])
  }
}

// 南亞式特色住宿：L 形粉色宮殿環抱水池中庭，左側大門、右前方花園
function rajasthanHotel(b) {
  const L = unlined(plinth(b, '南亞式特色住宿', 3.6, 1.4, { ornate: 0 }))
  b.outline = 'soft'
  const [C, A, U] = [0.06, 0.27, 0.25] // 中庭高度、一樓與二樓樓高
  const H = A + U
  const IN = 1.12 // 兩翼正面到中心的距離
  const D = 0.46
  L.fine(roundedSlab(3.48, 0.3, 0.02), 'flagstone')
  stonePaving(L, [-1.72, -1.4, -1.2, 1.36], 0.0215, 0.1, ['rajLight', 'flagstone', 'limestone'])

  // ---- 中庭地面（中間挖出水池）與階梯式水池 ----
  const [PX, PZ] = [-0.04, -0.17]
  const plus = (a, c) => [[-c, -a], [c, -a], [c, -c], [a, -c], [a, c], [c, c], [c, a], [-c, a], [-c, c], [-a, c], [-a, -c], [-c, -c]]
  const EDGE = 0.8 // 中庭平台前緣，再過去是花園
  const court = new Shape([[-1.32, 1.6], [1.6, 1.6], [1.6, -EDGE], [-1.32, -EDGE]].map(([x, z]) => new Vector2(x, z)))
  court.holes.push(new Path(plus(0.54, 0.27).map(([x, z]) => new Vector2(x + PX, -(z + PZ)))))
  L.fine(new ExtrudeGeometry(court, { depth: C - 0.006, bevelEnabled: false }).rotateX(-HALF), 'rajDeep')
  const step = 0.105
  for (let i = 0; i < 24; i += 1) for (let j = 0; j < 19; j += 1) {
    const [x, z] = [-1.24 + i * step, -1.17 + j * step]
    const [dx, dz] = [Math.abs(x - PX), Math.abs(z - PZ)]
    if ((dx < 0.6 && dz < 0.33) || (dx < 0.33 && dz < 0.6)) continue
    L.fine(box(step - 0.004, 0.007, step - 0.004), ['limestone', 'flagstone', 'limestone', 'rajLight', 'flagstone'][(i * i * 3 + j * 7 + i * j) % 5], [x, C - 0.0035, z])
  }
  const ringOf = (a, c, a2, c2, y, h, token) => {
    const shape = new Shape(plus(a, c).map(([x, z]) => new Vector2(x, -z)))
    shape.holes.push(new Path(plus(a2, c2).map(([x, z]) => new Vector2(x, -z))))
    L.fine(new ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }).rotateX(-HALF), token, [PX, y, PZ])
  }
  ringOf(0.6, 0.33, 0.54, 0.27, C - 0.008, 0.016, 'rajLight')
  ringOf(0.54, 0.27, 0.515, 0.245, 0.02, 0.034, 'rajPink')
  ringOf(0.515, 0.245, 0.49, 0.22, 0.02, 0.022, 'rajLight')
  L.fine(flatSlab(plus(0.49, 0.22).map(([x, z]) => [x, z]), 0.002), 'zelligeSand', [PX, 0.0205, PZ])
  L.fine(flatSlab(plus(0.512, 0.242).map(([x, z]) => [x, z]), 0.0015), 'reefWater', [PX, 0.036, PZ])
  // 多層噴泉與四座小噴水
  const Q = placed(L, [PX, 0.02, PZ])
  const bowl = (y, r) => {
    Q.fine(new LatheGeometry([[0.001, 0], [r * 0.3, 0], [r * 0.85, r * 0.2], [r, r * 0.36], [r * 0.9, r * 0.36], [0.001, r * 0.26]].map(([a, h]) => new Vector2(a, h)), 24), 'rajLight', [0, y, 0])
    Q.fine(cyl(r * 0.89, r * 0.89, 0.003, 22), 'basin', [0, y + r * 0.33, 0])
  }
  Q.fine(cyl(0.05, 0.06, 0.03, 8), 'rajPink', [0, 0.015, 0])
  Q.fine(cyl(0.02, 0.032, 0.05, 10), 'rajLight', [0, 0.05, 0])
  bowl(0.07, 0.115)
  Q.fine(cyl(0.013, 0.02, 0.05, 10), 'rajLight', [0, 0.125, 0])
  bowl(0.146, 0.06)
  Q.fine(cyl(0.006, 0.011, 0.034, 8), 'rajLight', [0, 0.18, 0])
  for (let i = 0; i < 16; i += 1) {
    const [c, s] = [Math.cos((i / 16) * Math.PI * 2), Math.sin((i / 16) * Math.PI * 2)]
    Q.fine(taperTube(smoothLine([[c * 0.112, 0.112, s * 0.112], [c * 0.128, 0.09, s * 0.128], [c * 0.134, 0.017, s * 0.134]], 5), () => 0.002, { sides: 4 }), 'parkFoam')
    if (i % 2) Q.fine(taperTube(smoothLine([[c * 0.058, 0.167, s * 0.058], [c * 0.07, 0.15, s * 0.07], [c * 0.074, 0.112, s * 0.074]], 5), () => 0.0018, { sides: 4 }), 'parkFoam')
  }
  Q.rig([0, 0.205, 0], { type: 'bob', times: 8, height: 0.02 }).fine(ball(0.011, 8, 6), 'snow', [0, 0, 0], [0, 0, 0], [1, 1.8, 1])
  for (const [dx, dz] of [[0.32, 0], [-0.32, 0], [0, 0.32], [0, -0.32]]) {
    Q.fine(cyl(0.012, 0.018, 0.022, 8), 'rajLight', [dx, 0.012, dz])
    Q.rig([dx, 0.05, dz], { type: 'bob', times: 10, height: 0.014 }).fine(cone(0.0075, 0.062, 7), 'snow', [0, 0, 0])
  }
  // 四角的 L 形花圃
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const at = (x, z) => [PX + sx * x, PZ + sz * z]
    withTag({ kind: 'prop' }, () => {
      const L6 = [[0.345, 0.345], [0.6, 0.345], [0.6, 0.48], [0.48, 0.48], [0.48, 0.6], [0.345, 0.6]].map(([x, z]) => at(x, z))
      const pts = sx * sz > 0 ? L6 : [...L6].reverse()
      L.fine(flatSlab(pts, 0.022), 'rajLight', [0, C, 0])
      const [cx, cz] = at(0.45, 0.45)
      L.fine(flatSlab(pts.map(([x, z]) => [cx + (x - cx) * 0.86, cz + (z - cz) * 0.86]), 0.028), 'moss', [0, C, 0])
      for (let i = 0; i < 74; i += 1) {
        const t = i / 74
        const seg = L6.length * t
        const [p, q] = [L6[Math.floor(seg)], L6[(Math.floor(seg) + 1) % L6.length]]
        const f = seg % 1
        const [x, z] = [cx + (p[0] + (q[0] - p[0]) * f - cx) * 0.83, cz + (p[1] + (q[1] - p[1]) * f - cz) * 0.83]
        L.fine(ball(0.0145, 6, 4), i % 2 ? 'parkLeafDeep' : 'moss', [x, C + 0.036, z], [0, i, 0], [1, 0.95, 1])
      }
      for (let i = 0; i < 26; i += 1) {
        const [u, v] = [0.38 + ((i * 37) % 19) * 0.0108, 0.38 + ((i * 23) % 17) * 0.012]
        if (u > 0.455 && v > 0.455) continue
        const [x, z] = at(u, v)
        L.fine(ball(0.009, 5, 4), ['petal', 'berrySoft', 'linen', 'sage'][i % 4], [x, C + 0.036, z])
      }
      const [px, pz] = at(0.41, 0.41)
      for (let i = 0; i < 9; i += 1) L.fine(leafBlade(0.085, 0.024, { feather: true, rise: 1.0, droop: 0.95 }), i % 2 ? 'palmLight' : 'bananaLeaf', [px, C + 0.036, pz], [0, i * 0.7, 0])
    })
    for (const [x, z] of [[0.64, 0.38], [0.38, 0.64]]) pottedPlant(placed(L, [0, C, 0]), at(x, z), 0.85, 'linen', 'rajLight')
  }

  // ---- 兩翼（corner 為靠後角的那一側：+1 在右、−1 在左） ----
  const wing = (F, corner) => {
    const at = (x) => x * corner // 局部座標：x 由外端 −1.12 到後角 +1.12
    F.add(box(IN * 2 + (corner > 0 ? D : 0), H, D - 0.13), 'rajDeep', [corner > 0 ? D / 2 : 0, H / 2, -0.13 - (D - 0.13) / 2])
    F.fine(box(IN * 2, 0.02, 0.13), 'rajLight', [0, A - 0.004, -0.065])
    F.fine(box(IN * 2, 0.02, 0.13), 'rajLight', [0, H - 0.006, -0.065])
    F.fine(box(IN * 2, 0.012, 0.13), 'limestone', [0, 0.003, -0.065])
    // 拱廊段：[起, 迄, 開間, 往前凸出]
    for (const [x0, x1, n, out] of [[-0.72, -0.44, 2, 0], [-0.44, 0.32, 5, 0.07], [0.32, 1.12, 6, 0]]) {
      const [w, cx] = [x1 - x0, at((x0 + x1) / 2)]
      const S = placed(F, [cx, 0, out])
      rajArcade(S, w, 0, A, n)
      rajArcade(S, w, A, U, n)
      if (out) for (const y of [A - 0.004, H - 0.006]) S.fine(box(w, 0.02, out), 'rajLight', [0, y, -out / 2])
      if (out) for (const e of [-1, 1]) S.fine(box(0.02, H, out), 'rajPink', [e * (w / 2 - 0.01), H / 2, -out / 2])
      moorRail(S, [-w / 2 + 0.01, -0.012], [w / 2 - 0.01, -0.012], A + 0.006, 0.05, 'rajLight', 'rajPink')
      chajja(S, 0, A + 0.006, w, 0.055)
      chajja(S, 0, H + 0.002, w, 0.065)
      for (let i = 0; i < n; i += 1) {
        const x = -w / 2 + (w / n) * (i + 0.5)
        const K = placed(S, [x, 0, -0.13 - out])
        K.fine(cuspPane(0.072, 0.17, 0.006, 3), 'rajLight', [0, 0.008, -0.001])
        K.fine(cuspPane(0.056, 0.155, 0.009, 3), i % 2 ? 'suiteLit' : 'hanokWood', [0, 0.008, -0.001])
        K.fine(cuspPane(0.062, 0.135, 0.006, 3), 'rajLight', [0, A + 0.03, -0.001])
        K.fine(cuspPane(0.048, 0.12, 0.009, 3), i % 3 ? 'suiteLit' : 'rajShade', [0, A + 0.032, -0.001])
        S.fine(ball(0.0075, 7, 5), 'lamp', [x, A - 0.05, -0.065])
      }
    }
    // 正中央的凸窗
    jharokha(placed(F, [at(-0.06), 0, 0.07]), 0, A + 0.075, 1.05)
    // 外端實牆樓塊
    const E = placed(F, [at(-0.92), 0, 0])
    E.add(box(0.4, H, D + 0.03), 'rajPink', [0, H / 2, -D / 2 + 0.015])
    const front = placed(E, [0, 0, 0.03])
    rajWindow(front, -0.1, 0.07, 0.06, 0.11)
    rajWindow(front, 0.1, 0.07, 0.06, 0.11)
    jharokha(front, 0, A + 0.075, 1.15)
    for (const s of [-1, 1]) rajWindow(front, s * 0.145, A + 0.07, 0.04, 0.08, s > 0)
    chajja(front, 0, A + 0.006, 0.42, 0.05)
    chajja(front, 0, H + 0.002, 0.43, 0.06)
    const side = placed(E, [at(-0.2), 0, -D / 2 + 0.015], at(-HALF))
    chajja(side, 0, A + 0.006, D + 0.04, 0.045)
    chajja(side, 0, H + 0.002, D + 0.05, 0.06)
    jharokha(side, 0, A + 0.075, 1.15)
    for (const s of [-1, 1]) rajWindow(side, s * 0.165, A + 0.07, 0.045, 0.085, s < 0)
    if (corner > 0) for (const s of [-1, 0, 1]) rajWindow(side, s * 0.14, 0.09, 0.05, 0.095)
    else {
      // 通往花園的小門與粉色遮陽棚
      side.fine(cuspPane(0.11, 0.175, 0.008, 3), 'rajLight', [-0.02, 0.002, -0.001])
      side.fine(cuspPane(0.088, 0.16, 0.0115, 3), 'hanokWood', [-0.02, 0.002, -0.001])
      side.fine(box(0.003, 0.14, 0.014), 'rajShade', [-0.02, 0.07, 0.003])
      for (let i = 0; i < 9; i += 1) side.fine(cyl(0.075, 0.075, 0.0165, 10, 1, false, 0, HALF).rotateZ(HALF), i % 2 ? 'petal' : 'berrySoft', [-0.02 + (i - 4) * 0.0165, 0.176, 0], [0, 0, 0], [1, 0.8, 1])
      for (const s of [-1, 1]) rajWindow(side, s * 0.165, 0.09, 0.04, 0.085, false)
    }
    // 背面
    const back = placed(F, [corner > 0 ? D / 2 : 0, 0, -D], Math.PI)
    const bw = IN * 2 + (corner > 0 ? D : 0)
    back.fine(box(bw + 0.01, H, 0.012), 'rajPink', [0, H / 2, 0])
    chajja(back, 0, A + 0.006, bw, 0.04, 0.006)
    chajja(back, 0, H + 0.002, bw + 0.02, 0.05, 0.006)
    const n = Math.round(bw / 0.21)
    for (let i = 0; i < n; i += 1) {
      const x = -bw / 2 + (bw / n) * (i + 0.5)
      const W = placed(back, [x, 0, 0.006])
      rajWindow(W, 0, 0.07, 0.062, 0.12, i % 3 !== 1)
      if (i % 3 === 1) jharokha(W, 0, A + 0.075, 1.05)
      else rajWindow(W, 0, A + 0.06, 0.056, 0.1, i % 2 === 0)
    }

    // ---- 屋頂露台 ----
    const R = placed(F, [0, H, 0])
    R.fine(box(IN * 2, 0.014, D + 0.02), 'rajLight', [0, 0.005, -D / 2])
    R.fine(box(0.76, 0.014, 0.08), 'rajLight', [at(-0.06), 0.005, 0.035])
    const top = 0.012
    const rail = (p, q) => moorRail(R, p, q, top, 0.052, 'rajLight', 'rajPink')
    rail([at(-1.1), 0.02], [at(-0.44), 0.02])
    rail([at(0.32), -0.012], [at(1.12), -0.012])
    rail([at(-1.1), -D + 0.012], [at(1.12), -D + 0.012])
    rail([at(-1.108), 0.02], [at(-1.108), -D + 0.012])
    chhatri(R, [at(-1.02), top, -0.07], 0.98)
    chhatri(R, [at(-1.02), top, -0.385], 0.98)
    // 中央弧頂樓閣
    const P = placed(R, [at(-0.06), top, -0.165])
    const [pw, pd, ph] = [0.7, 0.42, 0.19]
    for (const [rot, w, d, k] of [[0, pw, pd, 5], [Math.PI, pw, pd, 5], [HALF, pd, pw, 3], [-HALF, pd, pw, 3]]) {
      const S = placed(P, [0, 0, 0], rot)
      rajArcade(S, w, 0, ph, k, { z: d / 2, d: 0.016 })
      moorRail(S, [-w / 2 + 0.012, d / 2 - 0.008], [w / 2 - 0.012, d / 2 - 0.008], 0, 0.04, 'rajLight', 'rajPink')
      chajja(S, 0, ph + 0.002, w + 0.05, 0.055, d / 2)
    }
    P.fine(box(pw + 0.02, 0.018, pd + 0.02), 'rajLight', [0, ph + 0.012, 0])
    for (const x of [-0.18, 0.18]) P.fine(ball(0.011, 8, 6), 'lamp', [x, ph - 0.03, 0])
    P.fine(box(0.44, 0.05, 0.25), 'rajPink', [0, ph + 0.045, -0.02])
    banglaRoof(P, [0, ph + 0.05, -0.02], 0.5, 0.3, 0.15, 3)
    // 正面拱起的弧形簷口與小圓頂
    P.fine(box(0.3, 0.06, 0.05), 'rajPink', [0, ph + 0.05, pd / 2 - 0.035])
    banglaRoof(P, [0, ph + 0.058, pd / 2 - 0.03], 0.36, 0.13, 0.095, 0)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      P.fine(cyl(0.038, 0.042, 0.03, 8), 'rajPink', [sx * (pw / 2 - 0.05), ph + 0.034, sz * (pd / 2 - 0.05)])
      melonDome(P, [sx * (pw / 2 - 0.05), ph + 0.048, sz * (pd / 2 - 0.05)], 0.044)
    }
    // 屋頂餐座
    const roof = placed(R, [0, top, 0])
    for (const [x, z, a] of [[-0.82, -0.12, 0.3], [-0.66, -0.3, 1.2], [0.56, -0.16, 0], [0.56, -0.32, 0.4], [0.76, -0.24, 0.9], [0.98, -0.12, 0.5]]) cafeTable(roof, [at(x), z], a, 0)
    timberPergola(roof, [at(0.66), -0.24], 0.4, 0.32, 0, 0.15)
    if (corner < 0) timberPergola(roof, [at(-0.74), -0.22], 0.27, 0.32, 0, 0.15)
    for (const [x, z] of [[-0.55, -0.08], [-0.55, -0.4], [-0.905, -0.4], [0.4, -0.05], [0.4, -0.4], [0.93, -0.4], [1.05, -0.3]]) pottedPlant(roof, [at(x), z], 1.05, null, 'clay')
  }
  wing(placed(L, [0, C, -IN]), 1)
  wing(placed(L, [IN, C, 0], -HALF), -1)
  // 後角的方形城垛樓
  const K = placed(L, [IN + D / 2, C, -IN - D / 2])
  K.add(box(D + 0.02, H + 0.27, D + 0.02), 'rajPink', [0, (H + 0.27) / 2, 0])
  for (let i = 0; i < 4; i += 1) {
    const S = placed(K, [0, 0, 0], i * HALF)
    const W = placed(S, [0, 0, D / 2 + 0.01])
    chajja(W, 0, H + 0.22, D + 0.08, 0.05)
    rajWindow(W, -0.12, H + 0.08, 0.05, 0.09)
    if (i === 0 || i === 3) {
      W.fine(cuspPane(0.085, 0.15, 0.006, 3), 'rajLight', [0.05, H + 0.012, -0.001])
      W.fine(cuspPane(0.068, 0.135, 0.009, 3), 'hanokWood', [0.05, H + 0.012, -0.001])
    } else {
      rajWindow(W, 0.1, H + 0.08, 0.05, 0.09)
      if (i === 2) continue // 這一面的下兩層由左翼背面畫
      for (const s of [-1, 1]) for (const y of [0.07, A + 0.06]) rajWindow(W, s * 0.11, y, 0.056, 0.11, s > 0)
      chajja(W, 0, A + 0.006, D + 0.03, 0.04)
      chajja(W, 0, H + 0.002, D + 0.03, 0.05)
    }
  }
  merlons(K, [-D / 2, D / 2, -D / 2, D / 2], H + 0.27, 'rajPink', 0.056)

  // ---- 左側圍牆、大門與兩座崗亭 ----
  const WX = -1.34
  const G0 = 0.02 // 大門中心
  const W = placed(L, [WX, 0.02, 0], -HALF)
  rajWall(W, -1.22, G0 - 0.27)
  rajWall(W, G0 + 0.27, 1.22)
  watchTurret(L, [WX, -1.34])
  watchTurret(L, [WX, 1.34])
  const G = placed(L, [WX, 0.02, G0], -HALF)
  const [gw, gd, gh] = [0.54, 0.22, 0.38]
  const face = new Shape([[-gw / 2, 0], ...cuspLine(0, 0.2, 0.285, 5), [gw / 2, 0], [gw / 2, gh], [-gw / 2, gh]].map(([x, y]) => new Vector2(x, y)))
  G.fine(new ExtrudeGeometry(face, { depth: gd, bevelEnabled: false }), 'rajPink', [0, 0, -gd / 2])
  G.fine(box(0.2, 0.008, gd + 0.05), 'rajLight', [0, 0.002, 0])
  for (const s of [-1, 1]) {
    const S = placed(G, [0, 0, 0], s > 0 ? 0 : Math.PI)
    const X = placed(S, [0, 0, gd / 2])
    const arch = cuspLine(0, 0.25, 0.32, 5)
    const frame = new Shape([...arch, ...[...cuspLine(0, 0.206, 0.288, 5)].reverse()].map(([x, y]) => new Vector2(x, y)))
    X.fine(new ExtrudeGeometry(frame, { depth: 0.01, bevelEnabled: false }), 'rajLight', [0, 0, -0.001])
    for (const e of [-1, 1]) {
      X.fine(box(0.012, 0.33, 0.012), 'rajLight', [e * 0.15, 0.165, 0.002])
      X.fine(box(0.012, 0.33, 0.012), 'rajLight', [e * 0.258, 0.165, 0.002])
      for (const y of [0.05, 0.19]) {
        X.fine(cuspPane(0.07, 0.115, 0.006, 3), 'rajLight', [e * 0.204, y, -0.001])
        X.fine(cuspPane(0.052, 0.098, 0.009, 3), y > 0.1 ? 'suiteLit' : 'rajDeep', [e * 0.204, y + 0.004, -0.001])
      }
      X.fine(ball(0.011, 8, 6), 'lamp', [e * 0.133, 0.2, 0.022])
    }
    for (let i = 0; i < 15; i += 1) X.fine(box(0.013, 0.013, 0.008), i % 2 ? 'rajLight' : 'gilt', [-0.245 + i * 0.035, 0.348, 0], [0, 0, HALF / 2])
    chajja(X, 0, gh + 0.002, gw + 0.03, 0.05)
    // 打開的木雕大門
    if (s < 0) for (const e of [-1, 1]) {
      const V = placed(X, [e * 0.1, 0, 0.006], e * 1.15)
      V.fine(box(0.092, 0.235, 0.009), 'hanokWood', [-e * 0.046, 0.12, 0])
      for (let r = 0; r < 4; r += 1) for (let c = 0; c < 2; c += 1) V.fine(box(0.032, 0.044, 0.014), 'hanokDark', [-e * (0.026 + c * 0.04), 0.036 + r * 0.055, 0])
      for (let r = 0; r < 4; r += 1) V.fine(ball(0.0035, 5, 4), 'gilt', [-e * 0.046, 0.036 + r * 0.055, 0.008])
    }
  }
  G.fine(box(gw + 0.02, 0.016, gd + 0.02), 'rajLight', [0, gh + 0.008, 0])
  merlons(G, [-0.13, 0.13, -gd / 2 + 0.012, gd / 2 - 0.012], gh + 0.014, 'rajPink', 0.05)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) chhatri(G, [sx * 0.205, gh + 0.014, sz * 0.056], 0.62)
  // 石象、旗桿、牆腳花圃與旅客
  for (const s of [-1, 1]) {
    stoneElephant(L, [-1.56, G0 + s * 0.42], 0.024, Math.PI, 1.05)
    withTag({ kind: 'prop' }, () => {
      const [fx, fz] = [-1.6, G0 + s * 0.6]
      L.fine(cyl(0.02, 0.026, 0.02, 8), 'rajDeep', [fx, 0.032, fz])
      L.fine(cyl(0.0035, 0.0045, 0.34, 6), 'bronzeDeep', [fx, 0.2, fz])
      L.fine(ball(0.007, 7, 5), 'gilt', [fx, 0.372, fz])
      L.fine(new ExtrudeGeometry(new Shape([[0, 0], [0.085, -0.03], [0, -0.06]].map(([x, y]) => new Vector2(x, y))), { depth: 0.003, bevelEnabled: false }), 'berrySoft', [fx + 0.004, 0.362, fz], [0.12, 0.35, 0])
    })
  }
  for (const [z0, z1] of [[-1.12, -0.36], [0.4, 1.12]]) {
    L.fine(box(0.11, 0.02, z1 - z0), 'rajLight', [-1.435, 0.03, (z0 + z1) / 2])
    L.fine(box(0.092, 0.012, z1 - z0 - 0.018), 'soilDeep', [-1.435, 0.036, (z0 + z1) / 2])
    const n = Math.round((z1 - z0) / 0.1)
    for (let i = 0; i < n; i += 1) {
      const z = z0 + ((z1 - z0) / n) * (i + 0.5)
      if (i % 3 === 1) fernBush(L, [-1.435, z], 0.72, 0.04)
      else azalea(placed(L, [0, 0.034, 0]), [-1.437, z], 0.66, ['petal', 'berrySoft', null][i % 3])
    }
  }
  traveler(L, [-1.6, -0.06], 0.024, HALF, ['peacock', 'hanokDark', 'clay'], 'graphite')
  traveler(L, [-1.52, 0.12], 0.024, HALF * 0.8, ['kayakOrange', 'linen', 'berrySoft'], 'berrySoft')
  traveler(L, [-1.12, 0.03], C, HALF, ['berrySoft', 'sage', 'straw'], null)

  // ---- 右前方花園 ----
  const X0 = WX + 0.03
  L.fine(roundedSlab(3.46, 0.29, 0.004), 'flagstone', [0, 0.0195, 0])
  const lawn = roundedShape(3.42, 0.28).getSpacedPoints(120).filter((p) => p.y > EDGE + 0.02 && p.x > X0).map((p) => [p.x, p.y])
  const ends = [[X0, EDGE + 0.02], [1.71, EDGE + 0.02], ...lawn, [X0, 1.71]].sort((p, q) => Math.atan2(p[1] - 1.25, p[0]) - Math.atan2(q[1] - 1.25, q[0]))
  L.fine(flatSlab(ends, 0.012), 'parkLawn', [0, 0.022, 0])
  const g = 0.034
  // 平台前緣的欄杆與通往涼亭、花園的台階
  L.fine(box(2.42, 0.018, 0.03), 'rajLight', [-0.1, C - 0.004, EDGE - 0.004])
  moorRail(L, [-1.29, EDGE - 0.014], [0.12, EDGE - 0.014], C + 0.002, 0.056, 'rajLight', 'rajPink')
  moorRail(L, [0.72, EDGE - 0.014], [1.1, EDGE - 0.014], C + 0.002, 0.056, 'rajLight', 'rajPink')
  for (const x of [0.1, 0.74]) {
    L.fine(box(0.045, 0.1, 0.045), 'rajPink', [x, C + 0.05, EDGE - 0.014])
    L.fine(box(0.055, 0.01, 0.055), 'rajLight', [x, C + 0.103, EDGE - 0.014])
    melonDome(L, [x, C + 0.106, EDGE - 0.014], 0.022)
  }
  // 涼亭：抬高的石座、多葉拱與平頂圍欄
  const [VX, VZ] = [0.42, 1.2]
  const V = placed(L, [VX, g, VZ])
  V.fine(box(0.5, 0.07, 0.5), 'rajPink', [0, 0.035, 0])
  V.fine(box(0.52, 0.012, 0.52), 'rajLight', [0, 0.07, 0])
  for (let i = 0; i < 4; i += 1) {
    const S = placed(V, [0, 0, 0], i * HALF)
    if (i !== 1) withTag({ kind: 'steps' }, () => { for (let k = 0; k < 3; k += 1) S.fine(box(0.26 - k * 0.02 + 0.04, 0.019 * (3 - k), 0.036), k % 2 ? 'rajPink' : 'rajLight', [0, 0.0095 * (3 - k), 0.268 + k * 0.034]) })
    else moorRail(S, [-0.2, 0.2], [0.2, 0.2], 0.076, 0.045, 'rajLight', 'rajPink')
    rajArcade(S, 0.42, 0.076, 0.21, 3, { z: 0.21, d: 0.016, lobes: 3 })
    chajja(S, 0, 0.288, 0.5, 0.075, 0.21)
    S.fine(box(0.44, 0.045, 0.016), 'rajPink', [0, 0.325, 0.212])
    S.fine(box(0.46, 0.008, 0.026), 'rajLight', [0, 0.35, 0.212])
  }
  V.fine(box(0.42, 0.012, 0.42), 'rajLight', [0, 0.3, 0])
  V.fine(ball(0.015, 8, 6), 'lamp', [0, 0.235, 0])
  cafeTable(V, [-0.07, -0.05], 0.4, 0.077)
  cafeTable(V, [0.08, 0.07], 1.4, 0.077)
  // 踏石小徑
  withTag({ kind: 'steps' }, () => {
    for (const [x, z] of [[0.86, 1.22], [0.95, 1.26], [1.04, 1.29], [1.13, 1.28], [1.21, 1.22], [0.42, 1.62], [0.0, 1.24], [-0.09, 1.28], [-0.18, 1.32], [-0.28, 1.33], [-0.38, 1.3], [-0.47, 1.25], [-0.54, 1.17], [-0.58, 1.08], [-0.6, 0.98]]) L.fine(cyl(0.042, 0.044, 0.01, 9), (x * 100 | 0) % 2 ? 'limestone' : 'flagstone', [x, g + 0.002, z], [0, x * 9, 0], [1, 1, 0.78])
  })
  peafowl(L, [1.02, 1.45], g, -0.6, 1.3)
  peafowl(L, [-0.3, 1.52], g, -1.0, 1.3)
  pohutukawa(L, [-0.88, 1.32], g, 0.82, 3)
  palmTree(L, [1.5, 1.42], 0.34, g, 0.04, 1)
  palmTree(L, [-1.08, 0.98], 0.36, g, 0.03, 2)
  for (const [x, z, s, f] of [
    [-1.08, 1.56, 0.95, null], [-0.92, 1.62, 0.8, 'petal'], [-0.72, 1.62, 0.85, 'linen'], [-0.52, 1.62, 0.75, null], [-0.7, 0.9, 0.9, 'petal'], [-0.9, 0.92, 0.85, 'linen'], [-0.46, 0.9, 0.8, null], [-0.28, 0.9, 0.85, 'linen'], [-0.1, 0.9, 0.75, 'berrySoft'],
    [0.0, 1.5, 0.75, null], [0.1, 1.62, 0.8, 'petal'], [0.76, 1.62, 0.8, 'berrySoft'], [0.94, 1.63, 0.75, null], [1.12, 1.62, 0.85, 'petal'], [1.3, 1.6, 0.8, 'linen'], [0.86, 0.9, 0.85, 'berrySoft'], [1.02, 0.9, 0.85, 'petal'], [1.03, 1.06, 0.7, null], [1.52, 1.22, 0.75, 'berrySoft'], [-1.22, 0.9, 0.7, null], [-1.1, 1.18, 0.75, 'berrySoft'],
  ]) azalea(placed(L, [0, g - 0.004, 0]), [x, z], s, f)
  for (const [x, z, s] of [[-0.66, 1.48, 0.8], [0.72, 1.5, 0.7], [1.36, 1.42, 0.8], [-1.0, 1.42, 0.7], [1.62, 1.3, 0.7]]) fernBush(L, [x, z], s, g)
  // 後側與右側牆外的綠帶
  for (let i = 0; i < 14; i += 1) {
    azalea(placed(L, [0, 0.022, 0]), [-1.02 + i * 0.195, -1.665], 0.6, [null, 'petal', 'linen', null, 'berrySoft'][i % 5])
    azalea(placed(L, [0, 0.022, 0]), [1.665, 1.02 - i * 0.195], 0.6, ['linen', null, 'petal'][i % 3])
  }
  // 中庭盆栽與散步的房客
  for (const [x, z] of [[-1.0, -0.94], [0.94, -0.94], [0.94, 0.62], [-0.98, 0.62], [0.5, -0.98], [-0.42, -0.98], [0.98, 0.3], [0.98, -0.45]]) pottedPlant(placed(L, [0, C, 0]), [x, z], 1.4, null, 'clay')
  people(L, [[-0.85, -0.4, C, 'kayakOrange'], [0.78, -0.72, C, 'berrySoft'], [0.2, 0.6, C, 'peacockTail'], [-0.7, 0.62, C, 'linen'], [0.78, 0.1, C]])
}

// ---- 蒙古式特色住宿 ----
// 蒙古包：羊毛氈圓牆與穹頂、繩索、紅色天窗木圈（toono）與繡花紋樣，門朝自己的 +z
function ger(L, [x, z], y, r, wall, rise, rotY, { stove = false, n = 12 } = {}) {
  const T = placed(L, [x, y, z], rotY)
  const R0 = r * 1.035
  const R1 = r * 0.21
  // 屋頂剖面：由屋簷到天窗微微鼓起
  const roof = (t) => [R0 + (R1 - R0) * t, wall + rise * (t + 0.16 * Math.sin(t * Math.PI))]
  const on = (a, t, lift = 0) => {
    const [d, h] = roof(t)
    return [Math.sin(a) * d, h + lift, Math.cos(a) * d]
  }
  T.fine(cyl(r * 1.05, r * 1.07, 0.02, 40), 'hanokDark', [0, 0.006, 0])
  T.fine(cyl(r * 0.985, r, wall, 48), 'felt', [0, wall / 2, 0])
  T.fine(cyl(r * 1.006, r * 1.012, wall * 0.2, 48), 'feltDeep', [0, wall * 0.1 + 0.012, 0])
  // 氈片重疊的直縫與三道圍繩
  for (let i = 0; i < n; i += 1) {
    const a = ((i + 0.5) / n) * Math.PI * 2
    T.fine(box(0.004, wall * 0.96, 0.004), 'feltDeep', [Math.sin(a) * r * 0.998, wall / 2, Math.cos(a) * r * 0.998], [0, a, 0])
  }
  for (const [k, w] of [[0.3, 0.0046], [0.62, 0.0046], [0.93, 0.0036]]) T.fine(new TorusGeometry(r * (1.004 - k * 0.012), w, 5, 56).rotateX(HALF), 'feltRope', [0, wall * k, 0])
  // 屋頂氈面、垂下的簷邊
  const line = Array.from({ length: 13 }, (_, i) => new Vector2(...roof(i / 12)))
  T.fine(new LatheGeometry([new Vector2(R0 - 0.012, wall - 0.022), new Vector2(R0 + 0.003, wall - 0.022), ...line, new Vector2(0.0005, wall + rise * 0.98)], 56), 'felt')
  T.fine(new TorusGeometry(R0 + 0.002, 0.0034, 5, 56).rotateX(HALF), 'gerPink', [0, wall - 0.016, 0])
  for (let i = 0; i < n; i += 1) {
    const a = ((i + 0.5) / n) * Math.PI * 2
    T.fine(taperTube([0, 0.2, 0.4, 0.6, 0.8, 0.98].map((t) => v3(...on(a, t, 0.002))), () => 0.0032, { sides: 5 }), 'feltRope')
  }
  // 天窗：紅木圈、放射木條、透光的內裡與四角繡花披布
  const top = wall + rise
  T.fine(cyl(R1 * 0.9, R1 * 0.9, 0.006, 28), 'suiteLit', [0, top + 0.002, 0])
  T.fine(new TorusGeometry(R1 * 0.98, 0.0095, 7, 32).rotateX(HALF), 'gerRed', [0, top + 0.004, 0])
  T.fine(new TorusGeometry(R1 * 0.4, 0.005, 6, 20).rotateX(HALF), 'gerRed', [0, top + R1 * 0.36, 0])
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2
    T.fine(taperTube(smoothLine([[Math.sin(a) * R1 * 0.96, top + 0.004, Math.cos(a) * R1 * 0.96], [Math.sin(a) * R1 * 0.72, top + R1 * 0.26, Math.cos(a) * R1 * 0.72], [Math.sin(a) * R1 * 0.4, top + R1 * 0.36, Math.cos(a) * R1 * 0.4]], 5), () => 0.0042, { sides: 5 }), 'gerRed')
  }
  const star = (a) => {
    const q = Math.abs(((a / HALF) % 1) - 0.5) * 2 // 0 為四角、1 為凹處
    return 0.95 - 0.4 * (1 - q) ** 1.4
  }
  for (const [scale, w, token] of [[1, 0.0042, 'gerPink'], [1.045, 0.0024, 'gerRed']]) {
    const loop = Array.from({ length: 81 }, (_, i) => {
      const a = (i / 80) * Math.PI * 2
      return v3(...on(a, Math.min(0.97, star(a) * scale), 0.0035))
    })
    T.fine(taperTube(loop, () => w, { sides: 5 }), token)
  }
  // 屋頂上的卷草紋：兩個對稱的渦卷加中央菱形
  const motif = (a0, t0, s, token) => {
    const span = roof(t0)[0]
    const put = (u, v) => v3(...on(a0 + (u * s) / span, t0 + (v * s) / Math.hypot(R0 - R1, rise), 0.0032))
    for (const e of [-1, 1]) {
      const curl = Array.from({ length: 20 }, (_, i) => {
        const [k, q] = [i / 19, (i / 19) * 4.6]
        return put(e * (0.36 + Math.cos(q + 2.6) * 0.3 * (1 - k * 0.68)), 0.02 + Math.sin(q + 2.6) * 0.34 * (1 - k * 0.68))
      })
      T.fine(taperTube(curl, () => 0.0026, { sides: 4 }), token)
      for (const [p, q] of [[[0, -0.42], [0.36, -0.46]], [[0.36, -0.46], [0.74, -0.3]], [[0, 0.52], [0.17, 0.2]], [[0.17, 0.2], [0, -0.12]]]) T.strut(put(e * p[0], p[1]).toArray(), put(e * q[0], q[1]).toArray(), 0.0026, token, false, 5)
      T.fine(ball(0.0042, 6, 4), token, put(e * 0.74, -0.3).toArray())
    }
  }
  for (let i = 0; i < 4; i += 1) motif(i * HALF + HALF / 2, 0.4, r * 0.17, 'gerPink')
  motif(0, 0.2, r * 0.26, 'gerRed')
  // 木門：門框、雙扇雕花門、小窗與門檻台階
  const [dw, dh] = [Math.max(0.12, r * 0.36), wall * 0.93]
  const E = placed(T, [0, 0, r * 0.97])
  E.fine(box(dw + 0.034, dh + 0.018, 0.034), 'gerRed', [0, dh / 2 + 0.004, 0.006])
  E.fine(box(dw + 0.05, 0.012, 0.046), 'gerRed', [0, dh + 0.014, 0.008])
  for (const s of [-1, 1]) {
    E.fine(box(dw / 2 - 0.003, dh - 0.012, 0.01), 'gerPink', [s * dw * 0.25, dh / 2, 0.022])
    for (const [k, h, token] of [[0.2, 0.26, 'gerRed'], [0.47, 0.16, 'gerRed'], [0.78, 0.3, 'suiteLit']]) {
      E.fine(box(dw / 2 - 0.018, dh * h, 0.005), token, [s * dw * 0.25, dh * k, 0.0265])
      E.fine(box(dw / 2 - 0.03, dh * h * 0.55, 0.0055), token === 'gerRed' ? 'gerPink' : 'suiteLit', [s * dw * 0.25, dh * k, 0.028])
    }
    E.fine(ball(0.0042, 6, 5), 'gilt', [s * 0.01, dh * 0.47, 0.031])
    E.fine(box(0.007, dh, 0.008), 'gilt', [s * (dw / 2 + 0.009), dh / 2, 0.024])
  }
  withTag({ kind: 'steps' }, () => {
    E.fine(box(dw + 0.05, 0.014, 0.05), 'hanokWood', [0, 0.007, 0.05])
    E.fine(box(dw + 0.02, 0.022, 0.026), 'logLight', [0, 0.011, 0.034])
  })
  if (!stove) return
  const [sx, sy] = [-R1 * 0.36, top + R1 * 0.1]
  T.fine(cyl(0.011, 0.011, 0.19, 9), 'graphite', [sx, sy + 0.09, 0])
  T.fine(cyl(0.0145, 0.0145, 0.012, 9), 'graphite', [sx, sy + 0.18, 0])
  T.fine(cone(0.019, 0.013, 9), 'graphite', [sx, sy + 0.2, 0])
  for (const [dx, laps] of [[0, 2], [0.008, 3]]) T.rig([sx + dx, sy + 0.22, 0], { type: 'drift', height: 0.24, laps, grow: 1.1 }).fine(ball(0.013, 8, 6), 'steam', [0, 0, 0])
}

// 蒙古馬：短腿壯碩；graze 時低頭吃草
const steppeHorse = tagged('prop', function steppeHorse(L, [x, z], y, rotY, token = 'horseBay', graze = false, s = 1) {
  const T = placed(L, [x, y, z], rotY)
  const k = (...p) => p.map((v) => v * s)
  const dark = token === 'horseWhite' ? 'feltDeep' : 'mane'
  T.fine(ball(0.034 * s, 14, 10), token, k(-0.002, 0.092, 0), [0, 0, 0], [1.65, 0.92, 0.82])
  T.fine(ball(0.0305 * s, 12, 9), token, k(-0.04, 0.096, 0), [0, 0, 0], [0.95, 1, 0.88])
  T.fine(ball(0.029 * s, 12, 9), token, k(0.036, 0.096, 0), [0, 0, 0], [0.9, 1.05, 0.82])
  for (const a of [-1, 1]) for (const [lx, bend] of [[-0.046, -0.006], [0.04, 0.004]]) {
    T.fine(taperTube(smoothLine([k(lx, 0.084, a * 0.014), k(lx + bend, 0.044, a * 0.015), k(lx, 0.01, a * 0.015)], 6), (t) => (0.0115 - 0.0065 * t) * s, { sides: 7 }), token)
    T.fine(cyl(0.0056 * s, 0.0072 * s, 0.012 * s, 8), dark, k(lx + 0.001, 0.006, a * 0.015))
  }
  const [neck, head, tilt] = graze ? [[[0.048, 0.106, 0], [0.078, 0.088, 0], [0.098, 0.054, 0]], [0.112, 0.032, 0], -1.05] : [[[0.046, 0.108, 0], [0.07, 0.136, 0], [0.084, 0.162, 0]], [0.103, 0.163, 0], -0.55]
  const line = smoothLine(neck.map((p) => k(...p)), 9)
  T.fine(taperTube(line, (t) => (0.0215 - 0.0095 * t) * s, { sides: 9 }), token)
  const H = placed(T, k(...head))
  H.fine(capsule(0.0105 * s, 0.026 * s).rotateZ(-HALF), token, [0, 0, 0], [0, 0, tilt], [1, 1, 0.85])
  H.fine(ball(0.0088 * s, 8, 6), dark, [Math.cos(tilt) * 0.02 * s, Math.sin(tilt) * 0.02 * s, 0])
  for (const a of [-1, 1]) {
    H.fine(cone(0.0035 * s, 0.013 * s, 5), token, [-0.012 * s, 0.014 * s, a * 0.006 * s], [0, 0, graze ? -0.7 : 0.1])
    H.fine(ball(0.0018 * s, 5, 4), 'graphite', [-0.001, 0.004 * s, a * 0.0092 * s])
  }
  line.forEach((p, i) => {
    if (i % 2) return
    T.fine(ball(0.0085 * s, 6, 5), dark, [p.x - (graze ? -0.006 : 0.012) * s, p.y + 0.014 * s, 0], [0, 0, 0], [1, 1.25, 0.6])
  })
  T.fine(taperTube(smoothLine([k(-0.066, 0.108, 0), k(-0.084, 0.088, 0), k(-0.083, 0.042, 0)], 7), (t) => (0.006 + 0.004 * Math.sin(t * 3)) * s, { sides: 6 }), dark)
})

// 木輪大車：兩個輻條輪、車斗與落地的車轅；cargo 為 'logs'／'sacks'／null
const oxCart = tagged('prop', function oxCart(L, [x, z], y, rotY, cargo = null) {
  const T = placed(L, [x, y, z], rotY)
  const C = placed(T, [0, 0.062, 0])
  const S = placed(C, [0, 0, 0])
  S.fine(box(0.15, 0.008, 0.088), 'hanokWood', [0, 0, 0])
  for (const s of [-1, 1]) {
    for (const h of [0.014, 0.034]) S.fine(box(0.156, 0.014, 0.006), h > 0.02 ? 'logLight' : 'hanokWood', [0, h, s * 0.044])
    for (const e of [-0.07, 0, 0.07]) S.fine(box(0.007, 0.05, 0.008), 'hanokDark', [e, 0.022, s * 0.047])
    S.fine(box(0.006, 0.04, 0.088), 'hanokWood', [s * 0.075, 0.022, 0])
    S.strut([0.07, -0.004, s * 0.036], [0.215, -0.052, s * 0.03], 0.0052, 'hanokDark', false, 6)
    const W = placed(T, [-0.012, 0.053, s * 0.064])
    W.fine(new TorusGeometry(0.047, 0.0058, 6, 24), 'hanokDark')
    W.fine(cyl(0.011, 0.011, 0.016, 10).rotateX(HALF), 'hanokDark')
    for (let i = 0; i < 10; i += 1) W.fine(box(0.0048, 0.094, 0.005), 'logLight', [0, 0, 0], [0, 0, (i * Math.PI) / 10])
  }
  T.fine(cyl(0.0046, 0.0046, 0.14, 6).rotateX(HALF), 'hanokDark', [-0.012, 0.053, 0])
  T.fine(box(0.006, 0.006, 0.07), 'hanokDark', [0.208, 0.014, 0])
  if (cargo === 'logs') for (let i = 0; i < 7; i += 1) S.fine(cyl(0.0095, 0.0095, 0.13, 8).rotateZ(HALF), i % 2 ? 'logLight' : 'bark', [0, 0.014 + Math.floor(i / 4) * 0.016, -0.028 + (i % 4) * 0.018 + Math.floor(i / 4) * 0.009])
  if (cargo === 'sacks') for (const [sx, sz, t] of [[-0.04, -0.016, 'linen'], [-0.035, 0.022, 'feltDeep'], [0.015, 0, 'straw'], [0.05, 0.016, 'linen']]) S.fine(ball(0.022, 9, 7), t, [sx, 0.024, sz], [0, sx * 20, 0], [1.1, 0.9, 0.85])
})

// 木桶與奶桶
const cask = tagged('prop', function cask(L, [x, z], y, s = 1, lid = true) {
  L.fine(new LatheGeometry([[0.001, 0], [0.02, 0], [0.0245, 0.022], [0.0205, 0.046], [lid ? 0.001 : 0.017, lid ? 0.047 : 0.046], [0.001, lid ? 0.047 : 0.036]].map(([a, h]) => new Vector2(a * s, h * s)), 14), 'hanokWood', [x, y, z])
  for (const h of [0.01, 0.036]) L.fine(cyl(0.0236 * s, 0.0232 * s, 0.0045 * s, 14, 1, true), 'graphite', [x, y + h * s, z])
})

// 劈木圍欄：沿折線立樁，兩道橫木順著地面起伏
function railFence(L, points, height, { h = 0.11, gap = 0.2 } = {}) {
  const posts = []
  points.slice(1).forEach(([x1, z1], i) => {
    const [x0, z0] = points[i]
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / gap))
    for (let k = i ? 1 : 0; k <= n; k += 1) posts.push([x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n])
  })
  posts.forEach(([x, z], i) => {
    const y = height(x, z)
    L.fine(cyl(0.0082, 0.0098, h + 0.03, 7), 'hanokDark', [x, y + h / 2 - 0.012, z])
    if (!i) return
    const [px, pz] = posts[i - 1]
    for (const k of [0.42, 0.8]) L.strut([px, height(px, pz) + h * k, pz], [x, y + h * k, z], 0.0056, i % 2 ? 'hanokWood' : 'logLight', false, 6)
  })
}

// 穿蒙古袍的牧民
const herder = (L, [x, z], y, robe, amp = 0.07, dir = [1, 0]) => withTag({ kind: 'person' }, () => {
  const P = L.rig([x, y, z], { type: 'walk', dir, amp, laps: 1, steps: 14 })
  P.fine(cyl(0.012, 0.022, 0.07, 12), robe, [0, 0.043, 0])
  P.fine(cyl(0.0158, 0.0165, 0.009, 12), 'parkButter', [0, 0.053, 0])
  for (const s of [-1, 1]) {
    P.fine(rbox(0.012, 0.01, 0.022, 0.003), 'mane', [s * 0.009, 0.005, 0.003])
    P.fine(capsule(0.0062, 0.026), robe, [s * 0.0175, 0.062, 0.003], [0.2, 0, s * 0.35])
  }
  P.fine(ball(0.0135, 10, 8), 'cream', [0, 0.092, 0])
  P.fine(cyl(0.0145, 0.0165, 0.009, 12), 'mane', [0, 0.101, 0])
  P.fine(cone(0.0125, 0.02, 10), 'gerRed', [0, 0.115, 0])
})

// 蒙古式特色住宿：草原上的六座蒙古包、馬欄、小溪與營火
function mongolianCamp(b) {
  const L = unlined(plinth(b, '蒙古式特色住宿', 3.6, 1.4, { ornate: 0 }))
  b.outline = 'soft'
  const [M, R] = [1.74, 0.34]
  const GERS = [ // [x, z, 半徑, 牆高, 屋頂高, 門的方向, 煙囪]
    [0.02, -0.26, 0.48, 0.27, 0.23, 0.1, true],
    [1.2, -1.16, 0.32, 0.21, 0.155, -0.95, false],
    [-0.86, -1.18, 0.33, 0.21, 0.16, 0.25, false],
    [1.32, 0.02, 0.32, 0.21, 0.155, -1.35, false],
    [1.18, 1.02, 0.32, 0.21, 0.155, -1.3, false],
    [-0.9, 0.72, 0.34, 0.215, 0.165, 0.15, true],
  ]
  // 泥土小徑：由營火廣場分向每座蒙古包與左前、右前的出口
  const PATHS = [
    [[-1.8, 0.02], [-1.3, -0.06], [-0.85, 0.12], [-0.4, 0.42], [0.1, 0.56]], [[-1.0, 0.0], [-0.72, -0.36], [-0.66, -0.78], [-0.3, -1.1], [0.1, -1.3]], [[0.1, 0.56], [0.55, 0.36], [0.72, -0.1], [0.72, -0.5], [0.86, -0.86]],
    [[0.72, 0.05], [0.9, 0.06]], [[0.3, 0.6], [0.6, 0.86], [0.78, 1.08]], [[0.3, 0.62], [0.34, 1.0], [0.42, 1.4], [0.46, 1.8]], [[-0.4, 0.5], [-0.62, 0.92], [-0.76, 1.16]],
  ].map((line) => smoothLine(line.map(([x, z]) => [x, 0, z]), 26).map((p) => [p.x, p.z]))
  const nearPath = (x, z) => Math.min(Math.hypot((x - 0.16) / 1.35, z - 0.62) - 0.27, ...PATHS.map((line) => line.reduce((m, [px, pz], i) => Math.min(m, Math.hypot(px - x, pz - z) - 0.062 - 0.014 * Math.sin(i * 1.3)), 9)))
  const brook = smoothLine([[1.82, 0, -0.62], [1.52, 0, -0.6], [1.2, 0, -0.66], [0.94, 0, -0.62], [0.74, 0, -0.74], [0.6, 0, -0.96], [0.52, 0, -1.3], [0.56, 0, -1.8]], 60).map((p) => [p.x, p.z])
  const nearBrook = (x, z) => brook.reduce((m, [px, pz], i) => Math.min(m, Math.hypot(px - x, pz - z) - 0.052 - 0.01 * Math.sin(i * 0.9)), 9)
  const Y = 0.1
  const height = (x, z) => {
    let y = Y + 0.028 * Math.sin(x * 2.1 + 0.6) * Math.cos(z * 1.9 - 0.4) + 0.016 * Math.sin(x * 4.7 + z * 3.1) + 0.05 * ramp(0.9, 1.7, z * -0.7 + x * 0.35)
    for (const [gx, gz, r] of GERS) {
      const k = 1 - ramp(r + 0.05, r + 0.24, Math.hypot(x - gx, z - gz))
      y = y * (1 - k) + (Y + 0.012) * k
    }
    const c = 1 - ramp(0.3, 0.55, Math.hypot((x - 0.2) / 1.6, z - 0.66))
    y = y * (1 - c) + Y * c
    const p = 1 - ramp(-0.05, 0.03, nearPath(x, z))
    const w = 1 - ramp(-0.05, 0.06, nearBrook(x, z))
    return y - p * 0.008 - w * 0.045
  }
  const speck = (x, z) => Math.sin(x * 47 + z * 13) * 0.007 + Math.sin(z * 53 - x * 21) * 0.006
  terrain(L, {
    M, R, N: 110, height, base: 'steppe',
    zones: [
      ['gravel', (x, z) => 0.012 - nearBrook(x, z)],
      ['dirtPath', (x, z) => -nearPath(x, z) + speck(x, z)],
    ],
  })
  terrainSides(L, { M, R, height, strata: [['soilDeep', (x, z, y, u) => y * 0.4 + Math.sin(u * 6) * 0.006], ['soil', (x, z, y) => y - 0.02], ['steppeDeep', () => 9]] })
  // 小溪的水面、溪石
  const bank = (s) => brook.map(([x, z], i) => {
    const [a, c] = [brook[Math.max(0, i - 1)], brook[Math.min(brook.length - 1, i + 1)]]
    const l = Math.hypot(c[0] - a[0], c[1] - a[1])
    return [x - (s * (c[1] - a[1]) * 0.052) / l, z + (s * (c[0] - a[0]) * 0.052) / l]
  })
  const [bl, br] = [bank(1), bank(-1)]
  const inside = insetOf(M, R)
  const water = []
  for (let i = 0; i < brook.length - 1; i += 1) {
    const q = [bl[i], bl[i + 1], br[i + 1], br[i]]
    if (q.some(([x, z]) => inside(x, z) < 0.004)) continue
    const p = q.map(([x, z]) => [x, height(...brook[i]) * 0.5 + height(...brook[Math.min(brook.length - 1, i + 1)]) * 0.5 + 0.014, z])
    water.push(...p[0], ...p[1], ...p[2], ...p[0], ...p[2], ...p[3])
  }
  const stream = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(water, 3))
  stream.computeVertexNormals()
  L.fine(stream, 'basin')
  brook.forEach(([x, z], i) => {
    if (i % 2 || inside(x, z) < 0.06) return
    for (const [side, s] of [[bl, 1], [br, -1]]) {
      const [px, pz] = side[i]
      L.fine(ball(0.012 + ((i * 7 + s) % 4) * 0.004, 6, 5), ['taihu', 'rockLight', 'parkRock'][(i + s + 3) % 3], [px, height(px, pz) + 0.008, pz], [i, i * 2, 0], [1.3, 0.75, 1])
    }
  })
  const O = (x, z, dy = 0) => height(x, z) + dy
  for (const [x, z, r, w, h, a, stove] of GERS) ger(L, [x, z], Y + 0.01, r, w, h, a, { stove, n: r > 0.4 ? 16 : 12 })

  // ---- 馬欄、拴馬繩與圍籬 ----
  railFence(L, [[0.38, -1.62], [-0.18, -1.62], [-0.22, -1.24]], height)
  railFence(L, [[0.12, -1.02], [0.42, -1.08], [0.44, -1.2]], height)
  steppeHorse(L, [0.04, -1.42], O(0.04, -1.42), 0.5, 'horseBay', true, 1.08)
  steppeHorse(L, [0.26, -1.24], O(0.26, -1.24), 0.2, 'horseWhite', true, 1.02)
  steppeHorse(L, [-0.42, -0.84], O(-0.42, -0.84), -0.5, 'horseBay', false, 1.08)
  withTag({ kind: 'prop' }, () => {
    for (const x of [-0.5, -0.24]) {
      L.fine(cyl(0.0085, 0.0105, 0.23, 8), 'hanokDark', [x, O(x, -1.0, 0.1), -1.0])
      L.fine(ball(0.0125, 8, 6), 'hanokDark', [x, O(x, -1.0, 0.216), -1.0])
      L.fine(cyl(0.0112, 0.0112, 0.022, 8), 'coralTeal', [x, O(x, -1.0, 0.17), -1.0])
    }
    const [y0, y1] = [O(-0.5, -1.0, 0.195), O(-0.24, -1.0, 0.195)]
    L.fine(taperTube(smoothLine([[-0.5, y0, -1.0], [-0.37, (y0 + y1) / 2 - 0.02, -1.0], [-0.24, y1, -1.0]], 9), () => 0.0034, { sides: 5 }), 'feltRope')
    for (let i = 1; i < 5; i += 1) L.fine(box(0.012, 0.045, 0.003), ['coralTeal', 'parkButter', 'gerRed', 'linen'][i - 1], [-0.5 + i * 0.052, (y0 + y1) / 2 - 0.036, -1.0], [0, 0, 0.1])
  })
  railFence(L, [[-0.42, -1.64], [-1.36, -1.64], [-1.56, -1.52], [-1.64, -1.3], [-1.64, -0.36]], height)
  railFence(L, [[-1.6, 0.4], [-1.62, 1.26], [-1.5, 1.52], [-1.24, 1.64], [0.2, 1.64]], height)
  railFence(L, [[0.72, 1.64], [1.24, 1.64], [1.52, 1.5], [1.64, 1.24], [1.64, 0.5]], height)

  // ---- 營火廣場：篝火、野餐桌、長凳與聊天的人 ----
  const CY = Y - 0.007
  desertFire(L, [0.12, 0.72], CY, 0)
  withTag({ kind: 'prop' }, () => {
    for (let i = 0; i < 13; i += 1) L.fine(ball(0.015 + (i % 3) * 0.002, 7, 5), ['taihu', 'parkRock', 'rockLight'][i % 3], [0.12 + Math.cos(i * 0.483) * 0.068, CY + 0.007, 0.72 + Math.sin(i * 0.483) * 0.068], [i, i, 0], [1.1, 0.8, 1])
    for (let i = 0; i < 3; i += 1) L.strut([0.12 + Math.cos(i * 2.094) * 0.09, CY, 0.72 + Math.sin(i * 2.094) * 0.09], [0.12, CY + 0.17, 0.72], 0.0036, 'hanokDark', false, 5)
    L.fine(cyl(0.001, 0.001, 0.05, 4), 'graphite', [0.12, CY + 0.143, 0.72])
    L.fine(ball(0.022, 12, 8), 'graphite', [0.12, CY + 0.106, 0.72], [0, 0, 0], [1, 0.78, 1])
  })
  for (const [dx, laps] of [[0, 2], [0.012, 3], [-0.01, 4]]) L.rig([0.12 + dx, CY + 0.2, 0.72], { type: 'drift', height: 0.3, laps, grow: 1.3 }).fine(ball(0.014, 8, 6), 'steam', [0, 0, 0])
  withTag({ kind: 'prop' }, () => {
    const T = placed(L, [0.6, CY, 0.6], 0.25)
    for (let i = 0; i < 4; i += 1) T.fine(box(0.23, 0.009, 0.026), i % 2 ? 'hanokWood' : 'logLight', [0, 0.072, -0.042 + i * 0.028])
    for (const e of [-1, 1]) {
      for (const s of [-1, 1]) T.strut([e * 0.085, 0.002, s * 0.055], [e * 0.085, 0.068, s * 0.02], 0.0058, 'hanokDark', false, 6)
      T.fine(box(0.009, 0.009, 0.21), 'hanokDark', [e * 0.085, 0.032, 0])
      T.fine(box(0.23, 0.009, 0.036), 'logLight', [0, 0.041, e * 0.098])
    }
    for (const [x, z, t] of [[-0.07, -0.01, 'linen'], [0.0, 0.018, 'felt'], [0.075, -0.014, 'linen']]) {
      T.fine(cyl(0.017, 0.012, 0.008, 12), t, [x, 0.081, z])
      T.fine(ball(0.009, 7, 5), x ? 'monk' : 'berrySoft', [x, 0.086, z], [0, 0, 0], [1.2, 0.7, 1.2])
    }
    T.fine(new LatheGeometry([[0.001, 0], [0.011, 0], [0.013, 0.014], [0.006, 0.026], [0.007, 0.032], [0.001, 0.032]].map(([a, h]) => new Vector2(a, h)), 12), 'steel', [0.036, 0.077, -0.022])
    const B = placed(L, [0.36, CY, 0.9], -0.75)
    B.fine(box(0.16, 0.01, 0.036), 'logLight', [0, 0.04, 0])
    for (const e of [-1, 1]) B.fine(box(0.012, 0.038, 0.032), 'hanokDark', [e * 0.058, 0.019, 0])
  })
  herder(L, [-0.1, 0.6], CY, 'gerRed', 0.03, [0, 1])
  herder(L, [-0.17, 0.76], CY, 'gerPink', 0.03, [0, 1])
  herder(L, [-1.26, -0.06], O(-1.26, -0.06, 0.003), 'horseBay', 0.05, [1, 0])
  herder(L, [0.62, 0.36], CY + 0.004, 'zelligeTeal', 0.05, [1, 0])

  // ---- 蒙古包旁的柴堆、木桶、馬鞍架與大車 ----
  withTag({ kind: 'prop' }, () => {
    const W = placed(L, [-0.46, Y + 0.004, 0.13], -0.82)
    for (let i = 0; i < 15; i += 1) {
      const [row, k] = i < 6 ? [0, i] : i < 11 ? [1, i - 6] : [2, i - 11]
      W.fine(cyl(0.0125, 0.0125, 0.15, 8).rotateX(HALF), i % 3 ? 'logLight' : 'bark', [-0.066 + (k + row / 2) * 0.026, 0.013 + row * 0.0225, 0])
      W.fine(cyl(0.009, 0.009, 0.152, 8).rotateX(HALF), 'straw', [-0.066 + (k + row / 2) * 0.026, 0.013 + row * 0.0225, 0])
    }
  })
  withTag({ kind: 'prop' }, () => {
    const B = placed(L, [-0.14, Y + 0.004, 0.31], -0.28)
    B.fine(rbox(0.09, 0.045, 0.05, 0.004), 'hanokWood', [0, 0.024, 0])
    B.fine(rbox(0.094, 0.012, 0.054, 0.004), 'gerRed', [0, 0.05, 0])
    for (const e of [-1, 1]) B.fine(box(0.006, 0.05, 0.053), 'gilt', [e * 0.03, 0.026, 0])
  })
  for (const [x, z, s, lid] of [[0.46, 0.2, 1.2, true], [0.53, 0.12, 0.95, false], [0.98, 0.27, 1.15, true], [0.86, 1.28, 1.1, true], [-0.52, 0.98, 1.05, true], [-0.47, -1.02, 0.9, false], [0.89, -0.23, 1, true]]) cask(L, [x, z], O(x, z, 0.001), s, lid)
  withTag({ kind: 'prop' }, () => {
    const [x, z] = [0.6, -0.16]
    const y = O(x, z)
    for (const s of [-1, 1]) L.strut([x, y, z + s * 0.045], [x, y + 0.075, z], 0.005, 'hanokDark', false, 6)
    L.strut([x - 0.05, y + 0.074, z], [x + 0.05, y + 0.074, z], 0.0065, 'hanokDark', false, 6)
    L.fine(cyl(0.024, 0.024, 0.056, 12, 1, false, 0, Math.PI).rotateZ(HALF).rotateX(-HALF), 'horseBay', [x, y + 0.071, z])
    L.fine(cyl(0.0255, 0.0255, 0.028, 12, 1, false, 0, Math.PI).rotateZ(HALF).rotateX(-HALF), 'gerRed', [x, y + 0.071, z])
  })
  oxCart(L, [1.5, -0.42], O(1.5, -0.42), 2.7, 'logs')
  oxCart(L, [0.72, 1.36], O(0.72, 1.36), 0.5, null)
  oxCart(L, [-0.26, 1.22], O(-0.26, 1.22), 0.35, 'sacks')

  // ---- 石頭、草叢與野花 ----
  for (const [x, z, r, s] of [[-1.3, -0.62, 0.075, 1], [-1.14, -0.52, 0.045, 3], [1.56, -0.86, 0.07, 5], [1.44, -0.76, 0.04, 6], [-1.42, -1.42, 0.05, 8], [0.8, -1.5, 0.05, 9], [1.5, 0.52, 0.045, 11], [-1.4, 1.36, 0.05, 12], [-0.1, 1.44, 0.04, 14], [0.86, 0.6, 0.03, 15], [-0.36, -1.44, 0.035, 17]]) crag(L, [x, z], O(x, z, -0.01), r, s)
  const free = (x, z, pad) => inside(x, z) > 0.03 && nearPath(x, z) > pad && nearBrook(x, z) > 0.03 && GERS.every(([gx, gz, r]) => Math.hypot(x - gx, z - gz) > r + 0.03)
  for (let i = 0; i < 2600; i += 1) {
    const [x, z] = [(((i * 0.754877) % 1) * 2 - 1) * 1.71, (((i * 0.569841) % 1) * 2 - 1) * 1.71]
    if (!free(x, z, 0.02)) continue
    const s = 0.8 + ((i * 7) % 5) * 0.14
    for (let k = 0; k < 4; k += 1) L.fine(leafBlade(0.036 * s, 0.0062, { rise: 1.9, droop: 1.0, segments: 2 }), ['steppeDeep', 'gumLight', 'steppe', 'tussock', 'steppeDeep'][(i + k) % 5], [x, O(x, z, -0.003), z], [0, i + k * 1.6, 0])
    if (i % 9 === 0) L.fine(ball(0.0062, 5, 4), ['linen', 'peacock', 'gerPink', 'linen', 'parkButter'][(i / 9) % 5], [x + 0.008, O(x, z, 0.026 * s), z])
  }
  for (const [x, z, s] of [[-1.5, -0.9, 1], [-1.36, -0.24, 0.9], [-0.46, 1.44, 1], [-1.36, 1.1, 1], [0.16, 1.34, 0.9], [1.0, 1.52, 1], [1.56, 1.36, 0.9], [1.58, -1.5, 1], [0.76, -1.24, 0.9], [-0.42, -1.5, 0.9], [-1.3, 0.3, 1], [1.62, 0.36, 0.9], [0.6, -1.58, 0.9]]) tussock(L, [x, z], O(x, z), s, 'tussock')
}

// ---- 非洲式特色住宿 ----
// 傘狀金合歡：分岔的細枝托著一層層扁平樹冠
const acaciaTree = tagged('prop', function acaciaTree(L, [x, z], y, size = 1, seed = 0) {
  const T = placed(L, [x, y - 0.012, z], seed * 1.9)
  const k = (...p) => p.map((v) => v * size)
  T.fine(taperTube(smoothLine([k(0, 0, 0), k(0.014, 0.08, 0), k(-0.004, 0.17, 0.004)], 7), (t) => (0.0185 - 0.006 * t) * size, { sides: 7 }), 'bark')
  const pads = [[-0.135, 0.33, 0.03, 0.1], [0.13, 0.35, -0.02, 0.105], [0.02, 0.375, 0.115, 0.095], [-0.03, 0.385, -0.12, 0.095], [0.0, 0.42, 0.0, 0.12]]
  pads.forEach(([px, py, pz, r], j) => {
    T.fine(taperTube(smoothLine([k(-0.004, 0.16, 0.004), k(px * 0.35, 0.245, pz * 0.35), k(px * 0.85, py - 0.014, pz * 0.85)], 7), (t) => (0.0112 - 0.007 * t) * size, { sides: 5 }), 'bark')
    for (let i = 0; i < 46; i += 1) {
      const [a, t] = [i * 2.39996 + j + seed, Math.sqrt((i + 0.5) / 46)]
      T.fine(ball((0.0165 + ((i * 7) % 5) * 0.0018) * size, 6, 4), ['acacia', 'acaciaDeep', 'acacia', 'gumLight'][(i * 3 + j) % 4], k(px + Math.cos(a) * r * t, py + 0.018 * (1 - t * t) + ((i % 3) - 1) * 0.004, pz + Math.sin(a) * r * t), [0, a, 0], [1.25, 0.5, 1.25])
    }
  })
})

// 猴麵包樹：酒桶般的粗樹幹，短枝頂著小叢樹葉
const baobabTree = tagged('prop', function baobabTree(L, [x, z], y, size = 1) {
  const T = placed(L, [x, y - 0.012, z])
  const k = (...p) => p.map((v) => v * size)
  const cols = 28
  const line = smoothLine([[0.075, 0, 0], [0.058, 0.03, 0], [0.066, 0.12, 0], [0.056, 0.22, 0], [0.034, 0.29, 0], [0.012, 0.31, 0]], 14)
  const pos = []
  const at = (i, j) => {
    const a = (i / cols) * Math.PI * 2
    const d = line[j].x * (1 + 0.07 * Math.sin(a * 7 + line[j].y * 6)) * size
    return [Math.cos(a) * d, line[j].y * size, Math.sin(a) * d]
  }
  for (let j = 0; j < line.length - 1; j += 1) for (let i = 0; i < cols; i += 1) {
    const [a, c, d, e] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
    pos.push(...a, ...d, ...c, ...a, ...e, ...d)
  }
  const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  T.fine(g, 'baobab')
  for (let i = 0; i < 9; i += 1) {
    const a = i * 2.4
    const [c, s, r] = [Math.cos(a), Math.sin(a), 0.09 + (i % 3) * 0.024]
    const tip = k(c * r, 0.355 + (i % 4) * 0.022, s * r)
    T.fine(taperTube(smoothLine([k(c * 0.016, 0.26, s * 0.016), k(c * r * 0.6, 0.325, s * r * 0.6), tip], 7), (t) => (0.0165 - 0.0115 * t) * size, { sides: 6 }), 'baobab')
    for (let j = 0; j < 12; j += 1) {
      const [b, t] = [j * 2.4 + i, Math.sqrt((j + 0.5) / 12)]
      T.fine(ball(0.0125 * size, 6, 4), (i + j) % 3 ? 'acacia' : 'acaciaDeep', [tip[0] + Math.cos(b) * 0.034 * t * size, tip[1] + 0.01 * (1 - t) * size, tip[2] + Math.sin(b) * 0.034 * t * size], [0, b, 0], [1.2, 0.7, 1.2])
    }
  }
})

// 長頸鹿與羚羊：細長的腿、花斑、角
const giraffeOf = tagged('prop', function giraffeOf(L, [x, z], y, rotY, s = 1) {
  const T = placed(L, [x, y, z], rotY)
  const k = (...p) => p.map((v) => v * s)
  T.fine(ball(0.031 * s, 14, 10), 'giraffe', k(0, 0.13, 0), [0, 0, 0.2], [1.45, 0.95, 0.78])
  for (const a of [-1, 1]) for (const lx of [-0.032, 0.03]) {
    T.fine(taperTube(smoothLine([k(lx, 0.125, a * 0.012), k(lx * 1.04, 0.062, a * 0.013), k(lx, 0.006, a * 0.013)], 6), (t) => (0.0092 - 0.005 * t) * s, { sides: 6 }), 'giraffe')
    T.fine(cyl(0.0046 * s, 0.0058 * s, 0.01 * s, 7), 'mane', k(lx, 0.005, a * 0.013))
  }
  const neck = smoothLine([k(0.03, 0.142, 0), k(0.058, 0.195, 0), k(0.078, 0.262, 0)], 11)
  T.fine(taperTube(neck, (t) => (0.0165 - 0.0085 * t) * s, { sides: 9 }), 'giraffe')
  T.fine(ball(0.0105 * s, 10, 7), 'giraffe', k(0.089, 0.268, 0), [0, 0, -0.35], [1.7, 0.85, 0.85])
  T.fine(ball(0.006 * s, 8, 6), 'mane', k(0.105, 0.261, 0), [0, 0, -0.35], [1, 0.8, 0.9])
  for (const a of [-1, 1]) {
    T.fine(cyl(0.0013 * s, 0.0013 * s, 0.015 * s, 5), 'mane', k(0.081, 0.282, a * 0.004))
    T.fine(ball(0.0024 * s, 5, 4), 'mane', k(0.081, 0.29, a * 0.004))
    T.fine(ball(0.0045 * s, 6, 4), 'giraffe', k(0.077, 0.275, a * 0.0105), [0, 0, 0], [0.7, 0.6, 1.5])
    T.fine(ball(0.0016 * s, 5, 4), 'graphite', k(0.092, 0.272, a * 0.0082))
    for (const [u, v, r] of [[-0.03, 0.142, 0.0085], [-0.012, 0.15, 0.0075], [-0.016, 0.128, 0.0085], [0.004, 0.137, 0.008], [0.022, 0.148, 0.0085], [0.018, 0.128, 0.0075], [-0.036, 0.124, 0.007], [0.003, 0.116, 0.0065]]) T.fine(ball(r * s, 6, 4), 'giraffeSpot', k(u, v, a * (0.0225 - Math.abs(u) * 0.14)), [0, 0, u * 40], [1, 0.85, 0.24])
    neck.forEach((p, i) => { if (i % 2) T.fine(ball((0.0062 - i * 0.00022) * s, 6, 4), 'giraffeSpot', [p.x + ((i % 4) - 2) * 0.0014 * s, p.y, a * (0.0142 - 0.0075 * (i / 11)) * s], [0, 0, 0.4], [0.9, 1.05, 0.3]) })
  }
  neck.forEach((p, i) => { if (i) T.fine(ball(0.0034 * s, 5, 4), 'giraffeSpot', [p.x - (0.0145 - 0.0075 * (i / 11)) * s, p.y + 0.004 * s, 0], [0, 0, 0], [0.8, 1.5, 0.6]) })
  T.fine(taperTube(smoothLine([k(-0.043, 0.134, 0), k(-0.052, 0.108, 0), k(-0.05, 0.088, 0)], 5), () => 0.0018 * s, { sides: 4 }), 'giraffe')
  T.fine(ball(0.0042 * s, 5, 4), 'mane', k(-0.05, 0.084, 0), [0, 0, 0], [0.7, 1.4, 0.7])
})
const antelopeOf = tagged('prop', function antelopeOf(L, [x, z], y, rotY, s = 1, graze = false) {
  const T = placed(L, [x, y, z], rotY)
  const k = (...p) => p.map((v) => v * s)
  T.fine(ball(0.0215 * s, 12, 8), 'antelope', k(0, 0.066, 0), [0, 0, 0], [1.6, 0.9, 0.75])
  T.fine(ball(0.02 * s, 10, 7), 'linen', k(0, 0.0605, 0), [0, 0, 0], [1.4, 0.72, 0.68])
  for (const a of [-1, 1]) {
    for (const lx of [-0.024, 0.023]) T.fine(taperTube([k(lx, 0.062, a * 0.009), k(lx, 0.001, a * 0.0095)].map((p) => v3(...p)), (t) => (0.0056 - 0.003 * t) * s, { sides: 5 }), 'antelope')
    T.fine(ball(0.006 * s, 6, 4), 'giraffeSpot', k(0, 0.066, a * 0.0135), [0, 0, 0.1], [3.2, 0.5, 0.4])
  }
  const [mid, head] = graze ? [[0.043, 0.058, 0], [0.055, 0.032, 0]] : [[0.037, 0.09, 0], [0.043, 0.112, 0]]
  T.fine(taperTube(smoothLine([k(0.026, 0.072, 0), k(...mid), k(...head)], 7), (t) => (0.0105 - 0.005 * t) * s, { sides: 7 }), 'antelope')
  T.fine(ball(0.0068 * s, 8, 6), 'antelope', k(head[0] + 0.006, head[1] + 0.001, 0), [0, 0, graze ? -1.1 : -0.35], [1.65, 0.9, 0.85])
  for (const a of [-1, 1]) T.fine(taperTube(smoothLine([k(head[0] + 0.001, head[1] + 0.006, a * 0.0035), k(head[0] - 0.007, head[1] + 0.022, a * 0.008), k(head[0] - 0.004, head[1] + 0.04, a * 0.007)], 6), (t) => (0.0019 - 0.0013 * t) * s, { sides: 5 }), 'mane')
})
// 水邊的白鷺
const egret = (L, [x, y, z], rotY) => withTag({ kind: 'prop' }, () => {
  const T = placed(L, [x, y, z], rotY)
  for (const a of [-1, 1]) T.fine(cyl(0.001, 0.001, 0.036, 4), 'graphite', [0, 0.018, a * 0.004])
  T.fine(ball(0.0105, 9, 6), 'snow', [0, 0.042, 0], [0, 0, 0.35], [1.8, 0.85, 0.85])
  T.fine(taperTube(smoothLine([[0.013, 0.047, 0], [0.023, 0.058, 0], [0.017, 0.07, 0], [0.024, 0.08, 0]], 9), (t) => 0.0042 - 0.0018 * t, { sides: 6 }), 'snow')
  T.fine(ball(0.0044, 7, 5), 'snow', [0.025, 0.081, 0])
  T.fine(cone(0.0016, 0.015, 5).rotateZ(-HALF), 'monk', [0.036, 0.08, 0])
})

// 帆布帳篷屋：高腳木平台、兩個尖頂的帆布外帳往前延伸成遮陽棚、前廊躺椅與台階；正面朝自己的 +z
function safariTent(L, [x, z], y, rotY, groundOf, seed = 0) {
  const T = placed(L, [x, y, z], rotY)
  const [PW, Z0, Z1, F] = [0.48, -0.37, 0.36, 0.1]
  const n = Math.round((Z1 - Z0) / 0.0245)
  for (let i = 0; i < n; i += 1) T.fine(box(PW, 0.01, (Z1 - Z0) / n - 0.0024), ['bridgeWood', 'logLight', 'hanokWood', 'logLight'][(i * 3 + seed) % 4], [0, F - 0.005, Z0 + ((Z1 - Z0) / n) * (i + 0.5)])
  for (const s of [-1, 1]) {
    T.fine(box(0.012, 0.024, Z1 - Z0), 'hanokDark', [s * (PW / 2 - 0.004), F - 0.02, (Z0 + Z1) / 2])
    T.fine(box(PW, 0.024, 0.012), 'hanokDark', [0, F - 0.02, s > 0 ? Z1 - 0.004 : Z0 + 0.004])
    for (let i = 0; i < 5; i += 1) T.fine(cyl(0.0078, 0.009, F + 0.02, 7), 'hanokDark', [s * (PW / 2 - 0.02), F / 2 - 0.015, Z0 + 0.02 + ((Z1 - Z0 - 0.04) / 4) * i])
  }
  const D = placed(T, [0, F, 0])
  // 帆布內帳：牆面、縱向縫線、紗窗與捲起的窗簾
  const [w, z0, z1, h] = [0.32, -0.32, 0.06, 0.17]
  D.fine(box(w, h, z1 - z0), 'canvasTan', [0, h / 2, (z0 + z1) / 2])
  for (const s of [-1, 1]) {
    for (let i = 0; i <= 4; i += 1) D.fine(box(0.006, h, 0.006), 'canvasDeep', [s * w * 0.5, h / 2, z0 + ((z1 - z0) / 4) * i])
    for (const c of [-0.225, -0.035]) {
      D.fine(box(0.005, 0.075, 0.07), 'suiteLit', [s * w * 0.5, 0.095, c])
      for (let i = -1; i < 2; i += 1) D.fine(box(0.007, 0.075, 0.0025), 'canvasDeep', [s * w * 0.5, 0.095, c + i * 0.0225])
      D.fine(cyl(0.0085, 0.0085, 0.078, 8).rotateX(HALF), 'canvasDeep', [s * (w * 0.5 + 0.005), 0.139, c])
    }
  }
  D.fine(box(0.09, 0.07, 0.005), 'suiteLit', [0, 0.095, z0])
  D.fine(cyl(0.0085, 0.0085, 0.098, 8).rotateZ(HALF), 'canvasDeep', [0, 0.136, z0 - 0.005])
  const X = placed(D, [0, 0, z1])
  X.fine(box(0.15, 0.145, 0.006), 'suiteLit', [0, 0.073, 0])
  X.fine(box(0.004, 0.145, 0.009), 'canvasDeep', [0, 0.073, 0])
  for (const s of [-1, 1]) {
    X.fine(box(0.026, 0.148, 0.016), 'canvasDeep', [s * 0.088, 0.074, 0.004])
    X.fine(cyl(0.0135, 0.017, 0.14, 8), 'canvasTan', [s * 0.088, 0.072, 0.01])
    X.fine(box(0.03, 0.006, 0.026), 'hanokWood', [s * 0.088, 0.085, 0.01])
  }
  // 外帳：中脊有兩個尖頂、四邊垂墜的弧形篷布，前半段放平成遮陽棚
  const [HW, A, B, EAVE] = [0.235, -0.38, 0.31, 0.172]
  const roofAt = (u, z) => {
    const t = Math.abs(u)
    const ends = Math.min(ramp(A - 0.02, -0.2, z), 1 - 0.78 * ramp(0.0, 0.14, z))
    const peak = 1 + 0.16 * Math.max(Math.exp(-(((z + 0.2) / 0.05) ** 2)), Math.exp(-(((z + 0.015) / 0.05) ** 2)))
    return EAVE + 0.125 * ends * peak * (1 - t) ** (1.12 + 0.3 * ends) - 0.008 * Math.sin(((z - A) / (B - A)) * Math.PI) * t ** 4 - 0.012 * ramp(0.1, B, z)
  }
  const [nu, nz] = [18, 30]
  const pos = []
  const put = (i, j) => [((i / nu) * 2 - 1) * HW, roofAt((i / nu) * 2 - 1, A + ((B - A) * j) / nz), A + ((B - A) * j) / nz]
  for (let i = 0; i < nu; i += 1) for (let j = 0; j < nz; j += 1) {
    const [a, c, d, e] = [put(i, j), put(i, j + 1), put(i + 1, j + 1), put(i + 1, j)]
    pos.push(...a, ...c, ...d, ...a, ...d, ...e)
  }
  const top = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pos, 3))
  top.computeVertexNormals()
  D.fine(top, 'canvasTan')
  const under = []
  for (let i = 0; i < pos.length; i += 9) under.push(pos[i], pos[i + 1] - 0.004, pos[i + 2], pos[i + 6], pos[i + 7] - 0.004, pos[i + 8], pos[i + 3], pos[i + 4] - 0.004, pos[i + 5])
  const low = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(under, 3))
  low.computeVertexNormals()
  D.fine(low, 'canvasDeep')
  for (const s of [-1, 1]) {
    D.fine(taperTube(Array.from({ length: 16 }, (_, i) => v3(s * HW, roofAt(1, A + ((B - A) * i) / 15) - 0.004, A + ((B - A) * i) / 15)), () => 0.0052, { sides: 5 }), 'canvasDeep')
    D.fine(taperTube(Array.from({ length: 12 }, (_, i) => v3(((i / 11) * 2 - 1) * HW, roofAt((i / 11) * 2 - 1, s > 0 ? B : A) - 0.004, s > 0 ? B : A)), () => 0.0052, { sides: 5 }), 'canvasDeep')
  }
  D.fine(taperTube(Array.from({ length: 24 }, (_, i) => v3(0, roofAt(0, -0.24 + (0.52 * i) / 23) + 0.001, -0.24 + (0.52 * i) / 23)), () => 0.004, { sides: 5 }), 'canvasDeep')
  for (const c of [-0.2, -0.015]) {
    D.fine(cone(0.014, 0.024, 8), 'canvasDeep', [0, roofAt(0, c) + 0.004, c])
    D.fine(ball(0.0065, 7, 5), 'hanokDark', [0, roofAt(0, c) + 0.019, c])
  }
  for (const s of [-1, 1]) for (const c of [A + 0.01, -0.1, 0.12, B - 0.008]) {
    const px = s * (HW - 0.004)
    D.strut([px, 0.001, c], [px, roofAt(1, c) - 0.004, c], 0.0056, 'hanokDark', false, 6)
  }
  // 前廊：欄杆、躺椅、邊桌、提燈與台階
  for (const s of [-1, 1]) deckRail(D, [s * (PW / 2 - 0.008), 0.09], [s * (PW / 2 - 0.008), Z1 - 0.01], 0, 0.055)
  deckRail(D, [-PW / 2 + 0.008, Z1 - 0.008], [0.02, Z1 - 0.008], 0, 0.055)
  deckRail(D, [0.18, Z1 - 0.008], [PW / 2 - 0.008, Z1 - 0.008], 0, 0.055)
  timberStair(T, 0.1, [Z1, F], [Z1 + 0.13, 0.006], 0.13, () => groundOf)
  sunbed(D, [-0.15, 0.2], -HALF, 0)
  sunbed(D, [-0.045, 0.2], -HALF, 0)
  withTag({ kind: 'prop' }, () => {
    D.fine(cyl(0.017, 0.017, 0.005, 12), 'hanokWood', [-0.098, 0.027, 0.265])
    D.fine(cyl(0.0035, 0.01, 0.026, 6), 'hanokDark', [-0.098, 0.013, 0.265])
    D.fine(ball(0.0065, 7, 5), 'lamp', [-0.098, 0.036, 0.265], [0, 0, 0], [1, 1.25, 1])
  })
}

// 木造瞭望台：斜撐高腳、圍欄平台、茅草頂與爬梯
const watchPost = tagged('building', function watchPost(L, [x, z], y, rotY) {
  const T = placed(L, [x, y, z], rotY)
  const P = 0.27
  for (const a of [-1, 1]) for (const c of [-1, 1]) {
    T.strut([a * 0.085, -0.01, c * 0.085], [a * 0.068, P + 0.17, c * 0.068], 0.0078, 'hanokDark', false, 7)
  }
  for (const [k, h] of [[0.082, 0.06], [0.076, 0.17]]) for (const s of [-1, 1]) {
    T.strut([-k, h, s * k], [k, h, s * k], 0.0052, 'hanokWood', false, 6)
    T.strut([s * k, h, -k], [s * k, h, k], 0.0052, 'hanokWood', false, 6)
  }
  for (const s of [-1, 1]) {
    T.strut([-0.08, 0.06, s * 0.081], [0.075, 0.17, s * 0.076], 0.004, 'logLight', false, 5)
    T.strut([0.08, 0.06, s * 0.081], [-0.075, 0.17, s * 0.076], 0.004, 'logLight', false, 5)
    T.strut([s * 0.081, 0.06, -0.08], [s * 0.076, 0.17, 0.075], 0.004, 'logLight', false, 5)
  }
  for (let i = 0; i < 8; i += 1) T.fine(box(0.19, 0.01, 0.0215), i % 2 ? 'logLight' : 'bridgeWood', [0, P, -0.083 + i * 0.0237])
  for (const [p, q] of [[[-0.086, -0.086], [0.086, -0.086]], [[-0.086, 0.086], [0.086, 0.086]], [[-0.086, -0.086], [-0.086, 0.086]], [[0.086, 0.02], [0.086, 0.086]]]) deckRail(T, p, q, P + 0.005, 0.06)
  thatchRoof(T, [0, P + 0.165, 0], 0.24, 0.24, 0.07, 0.01, { layers: 3 })
  for (const s of [-1, 1]) T.strut([0.17, -0.004, -0.035 + s * 0.022], [0.094, P + 0.03, -0.035 + s * 0.022], 0.0048, 'hanokDark', false, 6)
  for (let i = 0; i < 9; i += 1) T.fine(box(0.007, 0.006, 0.044), 'logLight', [0.166 - i * 0.0083, 0.018 + i * 0.03, -0.035])
})

// 敞篷獵遊車：帆布頂、開放車廂與三排座椅
const safariJeep = tagged('vehicle', function safariJeep(L, [x, z], y, angle) {
  const V = placed(L, [x, y, z], angle)
  V.fine(rbox(0.232, 0.034, 0.094, 0.008), 'suvSand', [0, 0.045, 0])
  V.fine(rbox(0.066, 0.02, 0.084, 0.007), 'suvSand', [0.076, 0.068, 0])
  V.fine(box(0.144, 0.022, 0.088), 'suvSand', [-0.034, 0.066, 0])
  V.fine(box(0.132, 0.012, 0.074), 'graphite', [-0.034, 0.074, 0])
  V.fine(box(0.004, 0.036, 0.078), 'autoGlass', [0.04, 0.095, 0], [0, 0, 0.2])
  for (const px of [-0.004, -0.042, -0.08]) for (const s of [-1, 1]) {
    V.fine(rbox(0.026, 0.01, 0.03, 0.003), 'bronzeDeep', [px, 0.083, s * 0.019])
    V.fine(rbox(0.008, 0.032, 0.03, 0.003), 'bronzeDeep', [px - 0.014, 0.098, s * 0.019], [0, 0, 0.12])
  }
  for (const s of [-1, 1]) {
    for (const t of [-0.102, -0.034, 0.034]) V.fine(cyl(0.0026, 0.0026, 0.075, 6), 'graphite', [t, 0.112, s * 0.041])
    V.fine(box(0.15, 0.004, 0.004), 'graphite', [-0.034, 0.1, s * 0.042])
    for (const wx of [-0.07, 0.074]) {
      V.fine(cyl(0.0245, 0.0245, 0.018, 16).rotateX(HALF), 'graphite', [wx, 0.0245, s * 0.043])
      V.fine(cyl(0.0125, 0.0125, 0.0195, 10).rotateX(HALF), 'suvSand', [wx, 0.0245, s * 0.0435])
      V.fine(new TorusGeometry(0.0285, 0.0048, 5, 12, Math.PI), 'bronzeDeep', [wx, 0.027, s * 0.0465], [0, 0, 0], [1, 1, 1.2])
    }
    V.fine(ball(0.0085, 8, 6), 'lamp', [0.115, 0.05, s * 0.033], [0, 0, 0], [0.5, 1, 1])
    V.fine(box(0.004, 0.012, 0.008), 'lanternRed', [-0.117, 0.05, s * 0.039])
  }
  V.fine(rbox(0.162, 0.009, 0.096, 0.004), 'canvasTan', [-0.034, 0.152, 0])
  V.fine(box(0.166, 0.004, 0.1), 'canvasDeep', [-0.034, 0.147, 0])
  V.fine(box(0.005, 0.015, 0.04), 'graphite', [0.116, 0.048, 0])
  for (const e of [-1, 1]) V.fine(rbox(0.012, 0.014, 0.094, 0.004), 'bronzeDeep', [e * 0.12, 0.031, 0])
  V.fine(cyl(0.021, 0.021, 0.012, 14).rotateZ(HALF), 'graphite', [-0.124, 0.064, 0])
})

// 非洲式特色住宿：稀樹草原上的茅草大廳、四座帳篷屋、水塘與動物
function savannaCamp(b) {
  const L = unlined(plinth(b, '非洲式特色住宿', 3.6, 1.4, { ornate: 0 }))
  b.outline = 'soft'
  const [M, R, Y] = [1.74, 0.34, 0.1]
  const TENTS = [[-1.05, -1.08], [-1.0, 0.62], [1.42, -0.86], [1.4, 0.56]]
  const POND = [0.5, 1.26]
  const nearPond = (x, z) => {
    const [dx, dz] = [(x - POND[0]) / 1.32, z - POND[1]]
    const a = Math.atan2(dz, dx)
    return Math.hypot(dx, dz) - 0.285 - 0.035 * Math.sin(a * 3 + 1) - 0.02 * Math.sin(a * 5)
  }
  const track = smoothLine([[0.86, 0, 0.02], [0.4, 0, -0.02], [0.08, 0, 0.16], [-0.1, 0, 0.5], [-0.28, 0, 0.9], [-0.3, 0, 1.3], [-0.22, 0, 1.8]], 60).map((p) => [p.x, p.z])
  const nearTrack = (x, z) => track.reduce((m, [px, pz]) => Math.min(m, Math.hypot(px - x, pz - z)), 9)
  const gravelWalk = smoothLine([[-1.8, 0, -0.32], [-1.3, 0, -0.32], [-0.85, 0, -0.4], [-0.62, 0, -0.34]], 30).map((p) => [p.x, p.z])
  const nearGravel = (x, z) => gravelWalk.reduce((m, [px, pz]) => Math.min(m, Math.hypot(px - x, pz - z)), 9) - 0.085
  const FIRE = [0.6, -0.36]
  const flats = [...TENTS.map(([x, z]) => [x, z + 0.04, 0.42]), [0.55, -1.2, 0.72], [...FIRE, 0.36], [0.92, 0.5, 0.16]]
  const height = (x, z) => {
    let y = Y + 0.026 * Math.sin(x * 2.3 - 0.4) * Math.cos(z * 2.0 + 0.7) + 0.014 * Math.sin(x * 5.1 - z * 3.7) + 0.05 * ramp(1.0, 1.75, -z) + 0.02 * ramp(1.0, 1.7, -x)
    for (const [fx, fz, r] of flats) {
      const k = 1 - ramp(r, r + 0.2, Math.hypot(x - fx, z - fz))
      y = y * (1 - k) + Y * k
    }
    const d = nearTrack(x, z)
    const ruts = Math.exp(-(((d - 0.05) / 0.018) ** 2)) * 0.006
    const w = nearPond(x, z)
    const shore = 1 - ramp(0.0, 0.16, w)
    y = y * (1 - shore) + (Y - 0.022) * shore
    return y - ruts - 0.055 * (1 - ramp(-0.12, 0.0, w))
  }
  const speck = (x, z) => Math.sin(x * 43 + z * 17) * 0.008 + Math.sin(z * 57 - x * 23) * 0.007
  terrain(L, {
    M, R, N: 112, height, base: 'savanna',
    zones: [
      ['reefBed', (x, z) => -0.03 - nearPond(x, z)],
      ['wetSand', (x, z) => 0.055 - nearPond(x, z) + speck(x, z)],
      ['gravel', (x, z) => -nearGravel(x, z) + speck(x, z)],
      ['trackSand', (x, z) => 0.034 - Math.abs(nearTrack(x, z) - 0.055) + speck(x, z) * 0.6],
      ['savannaLight', (x, z) => 0.15 - nearTrack(x, z) + speck(x, z)],
    ],
  })
  terrainSides(L, { M, R, height, strata: [['soilDeep', (x, z, y, u) => y * 0.38 + Math.sin(u * 6) * 0.007], ['soil', (x, z, y) => y - 0.022], ['savannaDeep', () => 9]] })
  const inside = insetOf(M, R)
  const O = (x, z, dy = 0) => height(x, z) + dy
  // 水塘
  terrain(L, { M: M - 0.02, R, N: 70, height: () => Y - 0.034, base: 'basin', clip: (x, z) => Math.min(Y - 0.031 - height(x, z), 0.1 - nearPond(x, z)) })
  const rocky = ['kopje', 'kopjeDeep', 'parkRockLight']

  // ---- 茅草大廳：高腳露台、十字茅草屋頂、開放餐廳 ----
  const F = 0.12
  const H = placed(L, [0.55, Y, -1.2])
  const [HW, HZ0, HZ1] = [0.56, -0.42, 0.42]
  const planks = Math.round((HZ1 - HZ0) / 0.0245)
  for (let i = 0; i < planks; i += 1) H.fine(box(HW * 2, 0.01, (HZ1 - HZ0) / planks - 0.0024), ['bridgeWood', 'logLight', 'hanokWood', 'logLight'][(i * 3) % 4], [0, F - 0.005, HZ0 + ((HZ1 - HZ0) / planks) * (i + 0.5)])
  for (const s of [-1, 1]) {
    H.fine(box(HW * 2, 0.026, 0.012), 'hanokDark', [0, F - 0.02, s > 0 ? HZ1 - 0.004 : HZ0 + 0.004])
    H.fine(box(0.012, 0.026, HZ1 - HZ0), 'hanokDark', [s * (HW - 0.004), F - 0.02, 0])
    for (let i = 0; i < 6; i += 1) for (const z of [HZ0 + 0.02, 0, HZ1 - 0.02]) if (s > 0 || i < 5) H.fine(cyl(0.0095, 0.011, F + 0.02, 7), 'hanokDark', [s * (HW - 0.02) * (1 - i * 0.2), F / 2 - 0.015, z])
  }
  const G = placed(H, [0, F, 0])
  // 後半部的客廳：抹灰牆與木格窗；前半部敞開
  G.fine(box(0.42, 0.22, 0.26), 'canvasTan', [-0.25, 0.11, -0.24])
  G.fine(box(0.3, 0.22, 0.16), 'canvasTan', [0.2, 0.11, -0.29])
  const lit = (P, x, y, w, h) => {
    P.fine(box(w + 0.014, h + 0.014, 0.006), 'hanokDark', [x, y, 0])
    P.fine(box(w, h, 0.0085), 'suiteLit', [x, y, 0])
    for (const e of [-1, 1]) P.fine(box(0.003, h, 0.011), 'hanokDark', [x + (e * w) / 6, y, 0])
    P.fine(box(w, 0.003, 0.011), 'hanokDark', [x, y, 0])
  }
  lit(placed(G, [0, 0, -0.108]), -0.36, 0.12, 0.1, 0.1)
  lit(placed(G, [0, 0, -0.108]), -0.16, 0.095, 0.13, 0.16)
  lit(placed(G, [0, 0, -0.208]), 0.2, 0.11, 0.17, 0.12)
  lit(placed(G, [-0.462, 0, -0.24], -HALF), 0, 0.12, 0.13, 0.1)
  lit(placed(G, [0.352, 0, -0.29], HALF), 0, 0.12, 0.07, 0.1)
  for (const x of [-0.36, -0.14, 0.2]) lit(placed(G, [x, 0, -0.372], Math.PI), 0, 0.12, 0.1, 0.09)
  for (const x of [-0.49, -0.3, -0.1, 0.12, 0.32, 0.46]) for (const z of [-0.385, 0.05]) G.fine(cyl(0.0085, 0.0098, 0.235, 8), 'hanokDark', [x, 0.1175, z])
  for (const x of [-0.24, 0.24]) G.fine(cyl(0.0098, 0.0112, 0.235, 8), 'hanokDark', [x, 0.1175, 0.29])
  for (const z of [-0.385, 0.05]) G.fine(box(1.02, 0.014, 0.014), 'hanokDark', [-0.015, 0.228, z])
  for (const x of [-0.24, 0.24]) G.fine(box(0.014, 0.014, 0.36), 'hanokDark', [x, 0.228, 0.12])
  thatchRoof(G, [-0.015, 0.228, -0.165], 1.13, 0.58, 0.255, 0.74, { layers: 6 })
  thatchRoof(placed(G, [0, 0, 0], HALF), [-0.09, 0.23, 0], 0.55, 0.62, 0.235, 0.55, { layers: 6 })
  // 正面山牆的木桁架
  const W = placed(G, [0, 0.23, 0.33])
  W.fine(box(0.52, 0.014, 0.014), 'hanokDark', [0, 0, 0])
  for (const s of [-1, 1]) {
    W.strut([s * 0.27, 0, 0], [0, 0.205, 0], 0.0085, 'hanokDark', false, 7)
    W.strut([s * 0.13, 0.005, 0], [s * 0.066, 0.145, 0], 0.0055, 'hanokWood', false, 6)
    W.strut([0, 0.02, 0], [s * 0.13, 0.09, 0], 0.0055, 'hanokWood', false, 6)
  }
  W.strut([0, 0, 0], [0, 0.2, 0], 0.007, 'hanokWood', false, 6)
  // 餐桌、吧台與吊燈
  const diner = (x, z, rot) => withTag({ kind: 'prop' }, () => {
    const Q = placed(G, [x, 0, z], rot)
    Q.fine(box(0.13, 0.008, 0.066), 'hanokWood', [0, 0.05, 0])
    for (const e of [-1, 1]) for (const c of [-1, 1]) Q.fine(box(0.007, 0.046, 0.007), 'hanokDark', [e * 0.055, 0.023, c * 0.025])
    for (const e of [-1, 1]) for (const c of [-0.036, 0.036]) {
      Q.fine(box(0.026, 0.005, 0.024), 'straw', [c, 0.028, e * 0.055])
      Q.fine(box(0.026, 0.03, 0.004), 'straw', [c, 0.044, e * 0.066])
      Q.fine(box(0.02, 0.026, 0.018), 'hanokDark', [c, 0.013, e * 0.055])
      Q.fine(cyl(0.0095, 0.0095, 0.003, 12), 'linen', [c, 0.0555, e * 0.018])
    }
    Q.fine(ball(0.0075, 7, 5), 'lamp', [0, 0.061, 0])
  })
  diner(-0.13, 0.13, 0)
  diner(0.11, 0.17, 0)
  diner(0.42, 0.21, HALF)
  diner(-0.42, 0.2, HALF)
  withTag({ kind: 'prop' }, () => {
    G.fine(rbox(0.17, 0.055, 0.03, 0.004), 'hanokWood', [0.2, 0.028, -0.12])
    G.fine(box(0.18, 0.006, 0.042), 'logLight', [0.2, 0.058, -0.12])
    for (let i = 0; i < 4; i += 1) G.fine(cyl(0.0042, 0.005, 0.02, 7), ['sage', 'clay', 'zelligeTeal', 'linen'][i], [0.14 + i * 0.04, 0.071, -0.125])
  })
  for (const [x, z] of [[-0.13, 0.13], [0.11, 0.17], [0.2, -0.05], [-0.36, -0.03]]) G.fine(ball(0.0105, 8, 6), 'lamp', [x, 0.19, z])
  const top = Y + F
  for (const [p, q] of [[[-0.55, -0.41], [-0.55, 0.41]], [[0.55, -0.41], [0.55, 0.41]], [[-0.55, 0.412], [-0.37, 0.412]], [[-0.21, 0.412], [-0.03, 0.412]], [[0.21, 0.412], [0.55, 0.412]]]) deckRail(G, p, q, 0, 0.06)
  timberStair(H, 0.09, [HZ1, F], [HZ1 + 0.13, 0.006], 0.22, () => 0)
  timberStair(H, -0.29, [HZ1, F], [HZ1 + 0.07, 0.07], 0.14, () => 0)

  // ---- 營火圓場：石板、矮石牆與木長凳 ----
  const [FX, FZ] = FIRE
  L.fine(cyl(0.29, 0.3, 0.014, 40), 'kopje', [FX, Y + 0.006, FZ])
  for (let k = 0; k < 3; k += 1) {
    const count = 12 + k * 8
    for (let i = 0; i < count; i += 1) {
      const a = ((i + k * 0.5) / count) * Math.PI * 2
      L.fine(box(0.05, 0.007, 0.052), ['limestone', 'flagstone', 'kopje'][(i * 5 + k) % 3], [FX + Math.cos(a) * (0.115 + k * 0.066), Y + 0.013, FZ + Math.sin(a) * (0.115 + k * 0.066)], [0, -a, 0])
    }
  }
  desertFire(L, [FX, FZ], Y + 0.016, 0)
  for (let i = 0; i < 12; i += 1) L.fine(ball(0.0155, 7, 5), rocky[i % 3], [FX + Math.cos(i * 0.5236) * 0.062, Y + 0.023, FZ + Math.sin(i * 0.5236) * 0.062], [i, i, 0], [1.1, 0.8, 1])
  for (const a of [-0.62, 0.35, 1.35, 2.5, 3.5]) withTag({ kind: 'prop' }, () => {
    const B = placed(L, [FX + Math.cos(a) * 0.17, Y + 0.016, FZ + Math.sin(a) * 0.17], -a + HALF)
    B.fine(rbox(0.095, 0.016, 0.034, 0.005), 'logLight', [0, 0.03, 0])
    for (const e of [-1, 1]) B.fine(box(0.014, 0.024, 0.028), 'hanokDark', [e * 0.032, 0.012, 0])
  })
  for (let i = 0; i < 19; i += 1) {
    const a = -0.5 + i * 0.155
    if (a > 0.55 && a < 0.95) continue
    L.fine(rbox(0.048, 0.034 + (i % 3) * 0.006, 0.032, 0.008), rocky[i % 3], [FX + Math.cos(a) * 0.29, Y + 0.02, FZ + Math.sin(a) * 0.29], [0, -a + HALF, 0])
  }
  for (const [dx, laps] of [[0, 2], [0.01, 3]]) L.rig([FX + dx, Y + 0.09, FZ], { type: 'drift', height: 0.26, laps, grow: 1.2 }).fine(ball(0.013, 8, 6), 'steam', [0, 0, 0])

  // ---- 帳篷屋與木棧道 ----
  TENTS.forEach(([x, z], i) => safariTent(L, [x, z], Y, 0, 0, i))
  const DY = Y + 0.07
  boardwalk(L, [0.26, -0.71], [0.02, -0.55], DY, { rails: [[0, 1], [0, 1]], foot: Y - 0.01 })
  boardwalk(L, [-0.02, -0.55], [-0.4, -0.26], DY - 0.0006, { rails: [[0, 1], [0, 0.86]], foot: Y - 0.01 })
  boardwalk(L, [-0.4, -0.3], [-0.62, -0.02], DY - 0.0012, { rails: [[0.32, 1], [0.14, 1]], foot: Y - 0.01 })
  boardwalk(L, [-0.38, -0.2], [-0.02, 0.02], DY - 0.0018, { rails: [[0, 1], [0.14, 1]], foot: Y - 0.01 })
  boardwalk(L, [0.95, -0.34], [1.2, -0.12], DY, { rails: [[0, 1], [0, 1]], foot: Y - 0.01 })
  boardwalk(L, [1.2, -0.14], [1.4, 0.16], DY - 0.0006, { rails: [[0, 1], [0, 1]], foot: Y - 0.01 })
  for (const [x, z, turn] of [[-1.34, -0.46, 0], [-0.68, -0.5, 2], [1.08, -0.42, 3], [1.02, -0.02, 1], [-0.66, 0.2, 2.4]]) reefLamp(L, [x, z], O(x, z), turn, 0.17)

  // ---- 瞭望台、動物、水塘與獵遊車 ----
  watchPost(L, [0.92, 0.5], Y, 0.5)
  stoneElephant(L, [0.42, 0.68], O(0.42, 0.68, 0.002), -0.75, 1.55, true)
  stoneElephant(L, [0.2, 0.86], O(0.2, 0.86, 0.002), -0.5, 0.85, true)
  giraffeOf(L, [0.98, 0.95], O(0.98, 0.95), 2.6, 1.25)
  giraffeOf(L, [0.32, 0.36], O(0.32, 0.36), 0.4, 1.0)
  antelopeOf(L, [1.18, 1.3], O(1.18, 1.3), 2.9, 1.15)
  antelopeOf(L, [1.38, 1.44], O(1.38, 1.44), 2.3, 1.25, true)
  antelopeOf(L, [-0.42, 0.32], O(-0.42, 0.32), 0.5, 1.05, true)
  for (const [x, z, a] of [[0.62, 1.34, 0.4], [0.44, 1.42, 2.6], [0.74, 1.2, -0.6]]) egret(L, [x, Y - 0.036, z], a)
  safariJeep(L, [-0.3, 1.16], O(-0.3, 1.16, 0.002), -1.62)
  for (const [x, z, r, k] of [[0.94, 1.3, 0.055, 1], [0.92, 1.44, 0.04, 2], [0.08, 1.16, 0.05, 3], [0.1, 1.42, 0.035, 4], [0.52, 0.93, 0.03, 5], [0.88, 1.12, 0.03, 6], [-1.52, -0.72, 0.075, 7], [-1.38, -0.62, 0.055, 8], [-1.56, -0.54, 0.05, 9], [1.44, -1.52, 0.11, 10], [1.3, -1.58, 0.07, 11], [-0.06, -0.98, 0.05, 12], [0.16, -0.36, 0.055, 13], [0.1, -0.26, 0.04, 14], [-1.42, 0.62, 0.05, 15], [-0.2, -1.6, 0.045, 16], [1.62, 1.2, 0.045, 17], [-0.6, 1.52, 0.04, 18]]) crag(L, [x, z], O(x, z, -0.01), r, k, rocky)
  // 睡蓮與水邊蘆葦
  for (const [x, z] of [[0.3, 1.2], [0.36, 1.28], [0.28, 1.3], [0.66, 1.08]]) L.fine(cyl(0.016, 0.016, 0.0025, 11), 'parkLeafDeep', [x, Y - 0.032, z])
  for (const [x, z, s] of [[0.34, 0.99, 1], [0.72, 0.95, 1.1], [0.86, 1.5, 1], [0.32, 1.58, 1], [0.03, 1.28, 1]]) tussock(L, [x, z], O(x, z, -0.004), s, 'gumLight')

  // ---- 樹木與草 ----
  for (const [x, z, s, k] of [[-1.5, -1.48, 1.0, 1], [1.62, -1.4, 0.98, 2], [1.6, 1.5, 0.72, 3], [-1.5, 0.12, 0.66, 4], [1.6, -0.14, 0.62, 5], [-0.62, -1.56, 0.7, 6]]) acaciaTree(L, [x, z], O(x, z), s, k)
  baobabTree(L, [-0.28, -1.34], O(-0.28, -1.34), 1.15)
  for (const [x, z, s, f] of [[-0.06, -0.72, 0.8, null], [1.2, -0.38, 0.75, null], [-1.4, 1.0, 0.85, null], [-0.6, 1.16, 0.8, null], [-1.5, -0.98, 0.8, null], [0.98, -0.62, 0.75, 'linen'], [-0.72, -0.72, 0.8, null], [-1.6, 1.3, 0.8, null], [-1.1, 1.5, 0.85, null], [0.06, 0.62, 0.7, null], [-0.62, 0.42, 0.7, null], [1.12, 1.56, 0.7, null]]) azalea(placed(L, [0, Math.max(O(x - 0.04, z), O(x + 0.04, z), O(x, z - 0.04), O(x, z + 0.04)) - 0.008, 0]), [x, z], s, f)
  const free = (x, z) => inside(x, z) > 0.03 && nearTrack(x, z) > 0.15 && nearGravel(x, z) > 0.02 && nearPond(x, z) > 0.07
    && TENTS.every(([tx, tz]) => Math.abs(x - tx) > 0.27 || z < tz - 0.4 || z > tz + 0.52) && !(x > -0.05 && x < 1.15 && z > -1.65 && z < -0.6) && Math.hypot(x - FX, z - FZ) > 0.33
  for (let i = 0; i < 2500; i += 1) {
    const [x, z] = [(((i * 0.754877) % 1) * 2 - 1) * 1.71, (((i * 0.569841) % 1) * 2 - 1) * 1.71]
    if (!free(x, z)) continue
    const s = 0.8 + ((i * 7) % 5) * 0.16
    for (let k = 0; k < 3; k += 1) L.fine(leafBlade(0.047 * s, 0.0066, { rise: 2.2, droop: 0.95, segments: 2 }), ['savannaDeep', 'savannaLight', 'tussock', 'savanna', 'straw'][(i + k) % 5], [x, O(x, z, -0.003), z], [0, i + k * 2.1, 0])
  }
  for (const [x, z, s] of [[-1.2, 0.0, 1], [-0.72, 0.9, 1], [-0.5, -0.8, 1], [1.1, 0.12, 1], [-1.62, 0.7, 0.9], [-0.86, 1.46, 1.1], [0.62, 0.3, 0.9], [-0.2, 0.3, 1], [1.52, 1.12, 0.9], [-0.86, -1.6, 1], [-0.4, -1.0, 0.9], [-0.62, 1.6, 0.9]]) tussock(L, [x, z], O(x, z), s, 'tussock')
  traveler(L, [0.5, 0.06], O(0.5, 0.06), 0.4, ['linen', 'sand', 'clay'], null)
  people(L, [[FX + 0.1, FZ + 0.09, Y + 0.017]].map(([x, z, y]) => [x + 0.13, z + 0.2, y - 0.016]))
}

// ---------- 台灣式特色住宿（山城茶樓） ----------
const HILL_STONE = ['hillStone', 'hillStoneLight', 'hillStoneDeep', 'hillStone', 'taihu']
// 石砌平台：實心石台，四面露出地面的部分砌上一塊塊石頭；outside(x, z) 為外側地面高度
function masonry(L, [x0, x1, z0, z1], top, outside, { pave = 0.1 } = {}) {
  L.fine(box(x1 - x0 - 0.008, top - 0.004, z1 - z0 - 0.008), 'hillStoneDeep', [(x0 + x1) / 2, (top - 0.004) / 2, (z0 + z1) / 2])
  const rh = 0.038
  for (const [w, at, turn] of [[x1 - x0, (l) => [l, z1], 0], [x1 - x0, (l) => [l, z0], 0], [z1 - z0, (l) => [x0, l], HALF], [z1 - z0, (l) => [x1, l], HALF]]) {
    const from = turn ? z0 : x0
    const [mx, mz] = at(from + w / 2)
    const [ox, oz] = turn ? [Math.sign(mx - (x0 + x1) / 2) * 0.03, 0] : [0, Math.sign(mz - (z0 + z1) / 2) * 0.03]
    for (let r = 0; top - rh * r > 0.02; r += 1) {
      let l = 0
      for (let i = 0; l < w - 0.004; i += 1) {
        const sw = Math.min(w - l, 0.05 + ((r * 7 + i * 5) % 6) * 0.009)
        const [px, pz] = at(from + l + sw / 2)
        const y = top - 0.004 - rh * (r + 0.5)
        if (y + rh > outside(px + ox, pz + oz)) L.fine(box(sw - 0.005, rh - 0.005, 0.012), HILL_STONE[(r * 3 + i * 2) % 5], [px, y, pz], [0, turn, 0])
        l += sw
      }
    }
  }
  if (pave) stonePaving(L, [x0 + 0.004, x1 - 0.004, z0 + 0.004, z1 - 0.004], top - 0.003, pave, ['flagstone', 'hillStoneLight', 'rockLight', 'hillStoneLight'])
}
// 石階：dir 為往上爬的方向（單位向量），from 為最低處的中點 [x, y, z]，run 為水平長度、rise 為高度；兩側有斜面石護欄
function stoneFlight(L, [x, y, z], [dx, dz], run, rise, w, { curbs = [-1, 1], curb = 0.045 } = {}) {
  const S = placed(L, [x, 0, z], Math.atan2(-dx, -dz)) // 自己的 −z 為往上
  withTag({ kind: 'steps' }, () => {
    const n = Math.round(rise / 0.024)
    for (let i = 0; i < n; i += 1) {
      const top = y + (rise * (i + 1)) / n
      S.fine(box(w, top, run / n - 0.0015), 'hillStoneDeep', [0, top / 2 - 0.004, -(run / n) * (i + 0.5)])
      for (let k = 0; k < 3; k += 1) S.fine(box(w / 3 - 0.004, 0.007, run / n + 0.004), HILL_STONE[(i * 2 + k) % 2], [(k - 1) * (w / 3), top - 0.003, -(run / n) * (i + 0.5) + 0.002])
    }
    for (const s of curbs) {
      const shape = new Shape().moveTo(0, 0).lineTo(0, y + curb).lineTo(run, y + rise + curb).lineTo(run, 0).closePath()
      S.fine(new ExtrudeGeometry(shape, { depth: 0.026, bevelEnabled: false }).rotateY(HALF), 'hillStone', [s * (w / 2 + 0.012) - 0.013, 0, 0])
      const cope = new Shape().moveTo(-0.006, y + curb).lineTo(run + 0.006, y + rise + curb).lineTo(run + 0.006, y + rise + curb + 0.01).lineTo(-0.006, y + curb + 0.01).closePath()
      S.fine(new ExtrudeGeometry(cope, { depth: 0.036, bevelEnabled: false }).rotateY(HALF), 'hillStoneLight', [s * (w / 2 + 0.012) - 0.018, 0, 0])
    }
  })
}
// 沿任意多邊形牆面的一圈披簷（茶樓切角）：pts 為牆面、depth 為出挑，屋瓦一片疊一片
function polySkirt(L, pts, y, depth, h, { skip = [] } = {}) {
  const outer = offsetPolygon(pts, depth)
  pts.forEach((p, i) => {
    const j = (i + 1) % pts.length
    if (skip.includes(i)) return
    const [F, w] = wallOf(L, pts, i, y)
    const [ux, uz] = [(p[0] - pts[j][0]) / w, (p[1] - pts[j][1]) / w]
    const e1 = (outer[i][0] - p[0]) * ux + (outer[i][1] - p[1]) * uz
    const e2 = -((outer[j][0] - pts[j][0]) * ux + (outer[j][1] - pts[j][1]) * uz)
    const [A, B, C, D] = [[-w / 2, h, 0], [w / 2, h, 0], [w / 2 + e1, 0, depth], [-w / 2 - e2, 0, depth]]
    const down = ([a, b, c]) => [a, b - 0.014, c]
    const faces = [[A, D, C, B], [down(A), down(B), down(C), down(D)], [D, down(D), down(C), C]]
    faces.forEach(([a, b, c, d], k) => {
      const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3))
      g.computeVertexNormals()
      F.fine(g, k ? RIDGE : ROOF)
    })
    const total = w + e1 + e2
    const n = Math.round(total / 0.036)
    for (let k = 0; k < n; k += 1) {
      const l = -w / 2 - e2 + (total / n) * (k + 0.5)
      const s0 = l > w / 2 ? (l - w / 2) / e1 : l < -w / 2 ? (-w / 2 - l) / e2 : 0
      const parts = Math.max(1, Math.round((1 - s0) * 3))
      for (let q = 0; q < parts; q += 1) {
        const [t0, t1] = [s0 + ((1 - s0) * q) / parts, s0 + ((1 - s0) * (q + 1)) / parts]
        F.strut([l, h * (1 - t0) + 0.001, depth * t0], [l, h * (1 - t1) + 0.005, depth * t1 + 0.004], 0.0105, ROOF, false, 7)
      }
      F.fine(box(0.009, 0.01, 0.035), 'cedarDeep', [l, -0.016, depth - 0.022])
    }
    F.fine(rbox(w + 0.01, 0.024, 0.024, 0.008), RIDGE, [0, h + 0.004, 0.006])
  })
  pts.forEach((p, i) => {
    if (skip.includes(i) && skip.includes((i + pts.length - 1) % pts.length)) return
    const o = outer[i]
    const [vx, vz] = [o[0] - p[0], o[1] - p[1]]
    const line = [[1.08, 0.03], [1.02, 0.012], [0.9, 0.012], [0.6, h * 0.4 + 0.008], [0.3, h * 0.7 + 0.008], [0, h + 0.008]].map(([t, dy]) => v3(p[0] + vx * t, y + dy, p[1] + vz * t))
    L.fine(taperTube(line, (t) => 0.0125 * Math.min(1, 0.45 + t * 4), { sides: 7, tall: 1.2 }), RIDGE)
  })
}
// 沿折線等距掛一排紅燈籠
function lanternRow(L, pts, y, { gap = 0.105, size = 1.3, closed = false, skip = [] } = {}) {
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length]
    if ((!closed && i === pts.length - 1) || skip.includes(i)) return
    const len = Math.hypot(q[0] - p[0], q[1] - p[1])
    const n = Math.max(1, Math.round(len / gap))
    for (let k = 0; k < n; k += 1) {
      const t = (k + 0.5) / n
      silkLantern(L, [p[0] + (q[0] - p[0]) * t, y, p[1] + (q[1] - p[1]) * t], size)
    }
  })
}
// 雕花木欄杆：上下橫木、立柱，每格一個回字紋
function fretRail(F, w, h = 0.07) {
  for (const [y, t] of [[0.006, 0.008], [h, 0.011]]) F.fine(box(w + 0.006, t, 0.013), 'cedar', [0, y, 0])
  const n = Math.max(1, Math.round(w / 0.1))
  const pw = w / n
  for (let i = 0; i <= n; i += 1) {
    F.fine(box(0.011, h + 0.016, 0.014), 'cedarDeep', [-w / 2 + pw * i, h / 2 + 0.006, 0])
    if (i === n) continue
    const c = -w / 2 + pw * (i + 0.5)
    for (const s of [-1, 1]) {
      F.fine(box(0.004, h - 0.01, 0.007), 'cedar', [c + s * pw * 0.3, h / 2, 0])
      F.fine(box(0.004, h * 0.42, 0.007), 'cedar', [c + s * pw * 0.13, h / 2, 0])
      F.fine(box(pw * 0.6, 0.004, 0.007), 'cedar', [c, h / 2 + s * h * 0.3, 0])
      F.fine(box(pw * 0.26, 0.004, 0.007), 'cedar', [c, h / 2 + s * h * 0.2, 0])
      F.fine(box(pw * 0.2, 0.004, 0.007), 'cedar', [c + s * pw * 0.38, h / 2, 0])
    }
  }
}
// 亮著暖光的木格窗
function glowLattice(F, x, y, w, h, panels = 2) {
  cedarLattice(retoken(F, { window: 'suiteLit' }), [x, y, 0.002], w, h, panels)
}
// 木門：兩扇板門、門楣與紅春聯
function hillDoor(F, x, h = 0.15, w = 0.09, couplets = true) {
  F.fine(box(w + 0.022, h + 0.012, 0.012), 'cedarDeep', [x, (h + 0.012) / 2, 0.001])
  for (const s of [-1, 1]) {
    F.fine(box(w / 2 - 0.003, h - 0.004, 0.016), 'cedar', [x + s * w * 0.25, h / 2, 0.002])
    F.fine(box(w / 2 - 0.018, h * 0.36, 0.0185), 'suiteLit', [x + s * w * 0.25, h * 0.7, 0.002])
    F.fine(box(0.003, h * 0.36, 0.02), 'cedarDeep', [x + s * w * 0.25, h * 0.7, 0.002])
    F.fine(ball(0.004, 6, 4), 'gold', [x + s * 0.007, h * 0.42, 0.012])
    if (couplets) {
      F.fine(box(0.013, h * 0.72, 0.004), 'gerRed', [x + s * (w / 2 + 0.021), h * 0.55, 0.004])
      for (let k = 0; k < 4; k += 1) F.fine(box(0.006, 0.008, 0.002), 'gilt', [x + s * (w / 2 + 0.021), h * (0.32 + k * 0.155), 0.0066])
    }
  }
  if (couplets) F.fine(box(w * 0.7, 0.013, 0.004), 'gerRed', [x, h + 0.02, 0.004])
}
// 紅磚牆面（框架內）：磚色底與橫向灰縫、錯開的直縫
function brickPanel(F, x, y, w, h) {
  F.fine(box(w, h, 0.01), 'jiufenBrick', [x, y + h / 2, 0])
  const rows = Math.max(1, Math.round(h / 0.02))
  for (let r = 0; r < rows; r += 1) {
    const by = y + (h / rows) * (r + 0.5)
    const n = Math.max(1, Math.round(w / 0.046))
    for (let i = 0; i < n; i += 1) if ((r * 3 + i * 5) % 4 !== 1) F.fine(box(w / n - 0.004, h / rows - 0.003, 0.0125), (r + i * 2) % 3 ? 'hanokBrick' : 'jiufenBrickLight', [x - w / 2 + (w / n) * (i + (r % 2 ? 0.62 : 0.5) - (r % 2 && i === n - 1 ? 0.12 : 0)), by, 0])
  }
}
// 山城小屋的牆：wall 為 plaster／wood／brick，items 為 [種類, 位置, 寬, 高, 底]
function hillWall(F, w, h, wall, items = []) {
  if (wall === 'wood') {
    F.fine(box(w, h, 0.01), 'cedarDeep', [0, h / 2, -0.005])
    const n = Math.round(w / 0.022)
    for (let i = 0; i < n; i += 1) F.fine(box(w / n - 0.002, h, 0.006), i % 4 === 1 ? 'jiufenWood' : 'cedar', [-w / 2 + (w / n) * (i + 0.5), h / 2, 0])
  } else if (wall === 'brick') brickPanel(F, 0, 0, w, h)
  else {
    F.fine(box(w, h, 0.01), 'jiufenPlaster', [0, h / 2, -0.003])
    for (let i = 0; i < Math.round(w / 0.055); i += 1) F.fine(box(0.05, 0.026, 0.014), HILL_STONE[(i * 3) % 5], [-w / 2 + (w / Math.round(w / 0.055)) * (i + 0.5), 0.013, -0.002])
  }
  for (const s of [-1, 1]) F.fine(box(0.014, h, 0.02), 'cedarDeep', [s * (w / 2 - 0.004), h / 2, 0])
  F.fine(box(w + 0.006, 0.013, 0.02), 'cedarDeep', [0, h - 0.006, 0])
  for (const [kind, x, iw = 0.09, ih = 0.09, y = h * 0.4] of items) {
    if (kind === 'door') hillDoor(F, x, ih > 0.1 ? ih : 0.15, iw)
    else {
      glowLattice(placed(F, [0, 0, 0.003]), x, y, iw, ih, iw > 0.13 ? 3 : 2)
      if (kind === 'hood') pentRoof(placed(F, [x, y + ih + 0.014, 0.004]), [0, 0, 0], iw + 0.05, 0.05, 0.032)
    }
  }
}
function hillHouse(T, { w, d, h, wall = 'plaster', front = [], back = [], left = [], right = [], rise = 0.17, alongX = true, gable = 'jiufenPlaster', roof = true }) {
  T.fine(box(w - 0.012, h, d - 0.012), wall === 'plaster' ? 'jiufenPlaster' : 'cedarDeep', [0, h / 2, 0])
  hillWall(placed(T, [0, 0, d / 2]), w, h, wall, front)
  hillWall(placed(T, [0, 0, -d / 2], Math.PI), w, h, wall, back)
  hillWall(placed(T, [-w / 2, 0, 0], -HALF), d, h, wall, left)
  hillWall(placed(T, [w / 2, 0, 0], HALF), d, h, wall, right)
  if (!roof) return
  const R = placed(T, [0, h, 0], alongX ? 0 : HALF)
  inkRoof(retoken(R, { templeWall: gable }), [0, 0, 0], alongX ? w : d, alongX ? d : w, rise, { over: 0.07, side: 0.05 })
}
// 木桌、四張方凳與一套茶具
const teaTable = tagged('prop', function teaTable(L, [x, z], y, rotY = 0) {
  const T = placed(L, [x, y, z], rotY)
  T.fine(rbox(0.1, 0.01, 0.074, 0.003), 'jiufenWood', [0, 0.05, 0])
  for (const a of [-1, 1]) for (const c of [-1, 1]) T.fine(box(0.008, 0.046, 0.008), 'cedarDeep', [a * 0.042, 0.023, c * 0.029])
  for (const [a, c] of [[-0.03, -0.062], [0.03, -0.062], [-0.03, 0.062], [0.03, 0.062]]) {
    T.fine(box(0.034, 0.007, 0.03), 'cedar', [a, 0.031, c])
    for (const e of [-1, 1]) T.fine(box(0.006, 0.028, 0.026), 'cedarDeep', [a + e * 0.012, 0.014, c])
  }
  T.fine(ball(0.0105, 9, 7), 'onggi', [0, 0.064, 0], [0, 0, 0], [1.1, 0.85, 1])
  T.fine(ball(0.003, 5, 4), 'onggi', [0, 0.075, 0])
  T.strut([0.009, 0.062, 0], [0.019, 0.07, 0], 0.0022, 'onggi', false, 5)
  for (const [a, c] of [[-0.03, -0.022], [0.032, -0.02], [-0.03, 0.022], [0.032, 0.022]]) {
    T.fine(cyl(0.006, 0.006, 0.0015, 10), 'linen', [a, 0.0565, c])
    T.fine(cyl(0.0042, 0.003, 0.006, 9), 'white', [a, 0.06, c])
  }
})
// 撐粉色紙傘的旅客
const parasolLady = tagged('person', function parasolLady(L, [x, z], y, rotY) {
  const P = placed(L, [x, y, z], rotY)
  P.fine(cyl(0.011, 0.02, 0.05, 12), 'carRed', [0, 0.034, 0])
  for (const s of [-1, 1]) P.fine(cyl(0.004, 0.004, 0.02, 6), 'cream', [s * 0.006, 0.009, 0])
  P.fine(capsule(0.0135, 0.022), 'petal', [0, 0.072, 0], [0, 0, 0], [1, 1, 0.8])
  P.fine(ball(0.0132, 10, 8), 'cream', [0, 0.105, 0.001])
  P.fine(ball(0.0142, 10, 7), 'bark', [0, 0.108, -0.003], [0, 0, 0], [1, 0.95, 1])
  P.strut([0.02, 0.075, 0.01], [0.024, 0.16, 0], 0.0018, 'cedarDeep', false, 5)
  P.fine(capsule(0.0045, 0.028), 'petal', [0.018, 0.077, 0.006], [0.3, 0, -0.2])
  P.fine(cone(0.056, 0.024, 14), 'petal', [0.024, 0.162, 0], [0, 0, 0])
  P.fine(cone(0.02, 0.0095, 14), 'rose', [0.024, 0.171, 0])
})
// 矮院牆：灰泥牆與紅瓦壓頂
function tileCopedWall(L, [x1, z1], [x2, z2], y, h = 0.12) {
  const w = Math.hypot(x2 - x1, z2 - z1)
  const F = placed(L, [(x1 + x2) / 2, y, (z1 + z2) / 2], -Math.atan2(z2 - z1, x2 - x1))
  F.fine(box(w, h, 0.03), 'jiufenPlaster', [0, h / 2, 0])
  F.fine(box(w + 0.004, 0.03, 0.036), 'hillStone', [0, 0.015, 0])
  tiledGable(F, [0, h, 0], w + 0.03, 0.085, 0.032, 0.03)
}
// 三層茶樓：切角平面、兩圈披簷、頂樓環繞陽台與歇山大屋頂；座標沿用場景 x／z，y 由木平台算起
function hillTeahouse(L, F0) {
  const T = placed(L, [0, F0, 0])
  const P = [[1.5, 0.86], [0.66, 0.86], [0.42, 0.62], [0.42, -0.62], [1.5, -0.62]]
  const [Y2, Y3] = [0.31, 0.6]
  T.fine(flatSlab(P, Y3), 'cedarDeep', [0, 0, 0])
  const storey = (y, h, first) => P.forEach((_, i) => {
    const [W, w] = wallOf(T, P, i, y)
    const n = Math.max(1, Math.round(w / 0.17))
    const bw = w / n
    const base = first ? 0.075 : 0.06
    for (let k = 0; k < n; k += 1) {
      const c = -w / 2 + bw * (k + 0.5)
      const door = first && ((i === 1) || (i === 2 && (k === 2 || k === 5)) || (i === 0 && k === 3))
      const solid = (i === 2 && k >= n - 2) || (i === 4 && k % 2) || i === 3
      if (door) {
        W.fine(box(bw - 0.03, 0.2, 0.012), 'suiteLit', [c, 0.1, 0.002])
        const leaf = i === 1 ? 0.055 : 0.036
        for (const s of [-1, 1]) {
          W.fine(box(leaf, 0.2, 0.018), 'cedar', [c + s * (bw / 2 - 0.018 - leaf / 2), 0.1, 0.004])
          W.fine(box(leaf - 0.014, 0.11, 0.021), 'suiteLit', [c + s * (bw / 2 - 0.018 - leaf / 2), 0.125, 0.004])
          for (const q of [-0.03, 0, 0.03]) W.fine(box(leaf - 0.012, 0.003, 0.023), 'cedarDeep', [c + s * (bw / 2 - 0.018 - leaf / 2), 0.125 + q, 0.004])
        }
        continue
      }
      if (solid) {
        brickPanel(W, c, 0, bw - 0.012, h - 0.03)
        if (i !== 3 || k % 2) glowLattice(placed(W, [0, 0, 0.006]), c, base + 0.02, bw * 0.55, 0.11, 2)
        continue
      }
      if (first && i === 0) for (let r = 0; r < 3; r += 1) for (let q = 0; q < 3; q += 1) W.fine(box(bw / 3 - 0.004, base / 3 - 0.003, 0.014), HILL_STONE[(r * 2 + q + k) % 5], [c + (q - 1) * (bw / 3), (base / 3) * (r + 0.5), 0])
      else brickPanel(W, c, 0, bw - 0.012, base)
      glowLattice(W, c, base, bw - 0.018, h - base - 0.05, 3)
    }
    for (let k = 0; k <= n; k += 1) W.fine(box(0.018, h, 0.026), 'cedarDeep', [-w / 2 + bw * k, h / 2, 0])
    W.fine(box(w + 0.01, 0.03, 0.024), 'cedar', [0, h - 0.03, 0])
    if (first || i === 3) return
    // 二樓窗下的花台：綠葉往下垂
    for (let k = 0; k < n; k += 1) {
      const c = -w / 2 + bw * (k + 0.5)
      if (i === 4 && k % 2) continue
      W.fine(box(bw * 0.62, 0.018, 0.026), 'clay', [c, base + 0.002, 0.022])
      for (let q = 0; q < 9; q += 1) W.fine(ball(0.0105 + (q % 3) * 0.002, 6, 5), LEAVES[(q + k) % 4], [c + (q / 8 - 0.5) * bw * 0.6, base + 0.013 - (q % 2) * 0.017, 0.029 + (q % 3) * 0.004], [q, q, 0], [1.1, 0.8, 1])
    }
  })
  storey(0, Y2, true)
  storey(Y2, Y3 - Y2, false)
  polySkirt(T, P, 0.245, 0.135, 0.075)
  polySkirt(T, P, 0.52, 0.125, 0.07)
  lanternRow(T, offsetPolygon(P, 0.122), 0.238, { closed: true, skip: [3] })
  lanternRow(T, offsetPolygon(P, 0.112), 0.513, { closed: true, skip: [3] })
  // 三樓：環繞陽台、內縮的茶室
  T.fine(flatSlab(offsetPolygon(P, 0.03), 0.014), 'jiufenWood', [0, Y3, 0])
  offsetPolygon(P, 0.018).forEach((_, i, ring) => {
    const [W, w] = wallOf(T, ring, i, Y3 + 0.014)
    fretRail(W, w)
  })
  const Q = [[1.42, 0.62], [0.76, 0.62], [0.76, -0.54], [1.42, -0.54]]
  const [y3, h3] = [Y3 + 0.014, 0.235]
  T.fine(flatSlab(Q, h3), 'cedarDeep', [0, y3, 0])
  Q.forEach((_, i) => {
    const [W, w] = wallOf(T, Q, i, y3)
    const n = Math.round(w / 0.16)
    const bw = w / n
    for (let k = 0; k < n; k += 1) {
      const c = -w / 2 + bw * (k + 0.5)
      if ((i === 1 && (k === 2 || k === 5)) || (i === 0 && k === 1)) {
        W.fine(box(bw - 0.03, 0.17, 0.012), 'suiteLit', [c, 0.085, 0.002])
        for (const s of [-1, 1]) W.fine(box(0.03, 0.17, 0.02), 'cedar', [c + s * (bw / 2 - 0.028), 0.085, 0.004])
      } else {
        brickPanel(W, c, 0, bw - 0.012, 0.06)
        glowLattice(W, c, 0.06, bw - 0.018, 0.125, 3)
      }
    }
    for (let k = 0; k <= n; k += 1) W.fine(box(0.017, h3, 0.024), 'cedarDeep', [-w / 2 + bw * k, h3 / 2, 0])
    W.fine(box(w + 0.02, 0.034, 0.028), 'cedar', [0, h3 - 0.02, 0])
  })
  // 撐住屋簷的廊柱
  for (const [x, z] of [[0.44, -0.6], [0.44, -0.2], [0.44, 0.2], [0.44, 0.6], [0.68, 0.84], [1.08, 0.84], [1.48, 0.84]]) T.fine(cyl(0.0095, 0.011, h3 + 0.03, 8), 'cedarDeep', [x, y3 + (h3 + 0.03) / 2, z])
  const eave = y3 + h3 - 0.012
  const rose = retoken(T, { hanokTile: ROOF, hanokRidge: RIDGE, hanokDark: 'cedarDeep', hanokBrick: 'jiufenPlaster', hanokWood: 'cedar', castleTrim: RIDGE })
  hanokRoof(placed(rose, [0.97, eave, 0.12], HALF), [0, 0, 0], 1.72, 1.24, 0.36, { skirt: 0.5, lift: 0.055, out: 0.03, pitch: 0.044, courses: 0.06, curve: 0.36 })
  lanternRow(T, [[1.52, 0.955], [0.375, 0.955], [0.375, -0.7]], eave - 0.004, { gap: 0.125, size: 1.35 })
  for (const [x, z, r] of [[0.59, 0.36, 0], [0.59, -0.02, 0], [0.59, -0.4, 0], [0.94, 0.75, 0], [1.24, 0.75, 0]]) teaTable(placed(T, [0, 0, 0]), [x, z], y3, r)
}

// 台灣式特色住宿：依山而建的石階茶樓、紅燈籠與觀景露台
function taiwanInn(b) {
  withTiles('jiufenTile', 'jiufenRidge', () => taiwanInnScene(b))
}
function taiwanInnScene(b) {
  const L = unlined(plinth(b, '台灣式特色住宿', 3.6, 1.4, { ornate: 0 }))
  b.outline = 'soft'
  const [M, R] = [1.74, 0.34]
  // 各層平台：[x0, x1, z0, z1, 高度]
  const PADS = [
    [-1.42, -0.1, 0.54, 1.2, 0.2], [-1.1, -0.46, -0.06, 0.56, 0.2], // 山腳廣場、木造小店
    [-1.66, -1.06, -0.94, -0.06, 0.56], [-0.7, -0.46, -0.42, -0.1, 0.78], // 茶攤、石階轉角
    [-1.52, -0.8, -1.64, -1.12, 1.04], [-1.04, -0.4, -1.14, -0.86, 1.04], // 小屋、上層平台
    [-0.2, 1.06, -1.64, -0.88, 1.16], // 山頂院落
    [-0.46, 0.38, -0.88, 0.42, 0.56], [0.36, 1.58, -0.7, 0.92, 0.56], // 茶樓前巷、茶樓地基
  ]
  const FLIGHTS = [[-1.42, -1.16, -0.06, 0.54, 'z', 0.56, 0.2], [-1.06, -0.7, -0.39, -0.13, 'x', 0.56, 0.78], [-0.7, -0.46, -0.86, -0.42, 'z', 1.04, 0.78], [-0.4, -0.2, -1.13, -0.89, 'x', 1.04, 1.16], [-0.42, -0.14, 0.42, 1.0, 'z', 0.56, 0.2], [-1.14, -0.76, 1.2, 1.6, 'z', 0.2, 0.05]]
  const natural = (x, z) => {
    const s = ramp(1.28, -1.5, z)
    return 0.05 + 0.95 * s + 0.36 * ramp(-0.2, 1.65, x) * (1 - s) + 0.012 * Math.sin(x * 7 + z * 4) + 0.012 * Math.sin(z * 9 - x * 5)
  }
  const height = (x, z) => {
    let inside = 9
    let y = natural(x, z)
    for (const [x0, x1, z0, z1, level] of PADS) {
      const d = Math.hypot(Math.max(x0 - x, x - x1, 0), Math.max(z0 - z, z - z1, 0))
      if (d === 0) inside = Math.min(inside, level - 0.03)
      else if (d < 0.16 && y > level - 0.02) y = Math.min(y, level - 0.02 + (y - level + 0.02) * ramp(0, 0.16, d))
    }
    for (const [x0, x1, z0, z1, axis, a, c] of FLIGHTS) {
      const d = Math.hypot(Math.max(x0 - x, x - x1, 0), Math.max(z0 - z, z - z1, 0))
      const t = axis === 'z' ? (z - z0) / (z1 - z0) : (x - x0) / (x1 - x0)
      const level = a + (c - a) * Math.min(1, Math.max(0, t)) - 0.02
      if (d < 0.14 && y > level) y = Math.min(y, level + (y - level) * ramp(0.03, 0.14, d))
    }
    return Math.max(0.03, Math.min(y, inside))
  }
  const O = (x, z, dy = 0) => height(x, z) + dy
  const speck = (x, z) => Math.sin(x * 41 + z * 19) * 0.03 + Math.sin(z * 53 - x * 27) * 0.03
  const steep = (x, z) => Math.hypot(height(x + 0.03, z) - height(x - 0.03, z), height(x, z + 0.03) - height(x, z - 0.03)) / 0.06
  terrain(L, { M, R, N: 116, height, base: 'hillGrass', zones: [['hillRock', (x, z) => steep(x, z) - 1.25 + speck(x, z) * 4], ['hillGrassDeep', (x, z) => Math.sin(x * 5.3 + 1) * Math.cos(z * 4.7) - 0.62 + speck(x, z)]] })
  terrainSides(L, { M, R, height, strata: [['hillEarthDeep', (x, z, y, u) => y * 0.3 + Math.sin(u * 7) * 0.018], ['hillEarth', (x, z, y, u) => y * 0.68 + Math.sin(u * 4.3 + 1) * 0.022], ['hillEarthLight', (x, z, y) => y - 0.022], ['hillGrassDeep', () => 9]] })
  const inside = insetOf(M, R)
  PADS.forEach(([x0, x1, z0, z1, y]) => masonry(L, [x0, x1, z0, z1], y, height))

  // ---- 石階 ----
  stoneFlight(L, [-0.95, 0.05, 1.6], [0, -1], 0.4, 0.15, 0.32)
  stoneFlight(L, [-1.29, 0.2, 0.54], [0, -1], 0.6, 0.36, 0.24)
  stoneFlight(L, [-1.06, 0.56, -0.26], [1, 0], 0.36, 0.22, 0.24)
  stoneFlight(L, [-0.58, 0.78, -0.42], [0, -1], 0.44, 0.26, 0.2)
  stoneFlight(L, [-0.4, 1.04, -1.01], [1, 0], 0.2, 0.12, 0.2)
  stoneFlight(L, [-0.28, 0.2, 1.0], [0, -1], 0.58, 0.36, 0.23)

  // ---- 茶樓與懸空木平台 ----
  const DY = 0.578
  const left = (z) => (z < 0.98 ? 0.02 : 0.02 + (z - 0.98))
  for (let i = 0; i < 38; i += 1) {
    const z = 0.38 + 0.0235 * i
    if (z > 1.26) break
    const [x0, x1] = [left(z), 1.66]
    L.fine(box(x1 - x0, 0.014, 0.021), ['jiufenWood', 'cedar', 'jiufenWood', 'logLight'][(i * 3) % 4], [(x0 + x1) / 2, DY - 0.007, z])
  }
  const edge = [[0.36, 0.44], [0.028, 0.44], [0.028, 0.978], [0.3, 1.25], [1.652, 1.25], [1.652, 0.9]]
  edge.slice(2).forEach((q, i) => {
    const p = edge[i + 1]
    const w = Math.hypot(q[0] - p[0], q[1] - p[1])
    const F = placed(L, [(p[0] + q[0]) / 2, DY, (p[1] + q[1]) / 2], -Math.atan2(q[1] - p[1], q[0] - p[0]))
    fretRail(F, w, 0.075)
    F.fine(box(w, 0.03, 0.016), 'cedarDeep', [0, -0.022, 0])
  })
  for (const [x, z] of [[0.05, 0.62], [0.05, 0.94], [0.32, 1.21], [0.66, 1.21], [1.0, 1.21], [1.34, 1.21], [1.62, 1.18], [0.4, 1.0], [0.85, 1.02], [1.3, 1.02]]) L.fine(cyl(0.013, 0.015, DY - 0.02 - O(x, z, -0.03), 8), 'cedarDeep', [x, (DY - 0.02 + O(x, z, -0.03)) / 2, z])
  for (const z of [0.98, 1.2]) L.fine(box(1.3, 0.02, 0.02), 'cedarDeep', [1.0, DY - 0.026, z])
  hillTeahouse(L, DY)
  for (const [x, z, r] of [[0.21, 0.72, 0], [0.5, 1.09, 0], [0.82, 1.1, 0], [1.14, 1.1, 0], [1.46, 1.09, 0]]) teaTable(L, [x, z], DY, r)
  const pots = (list, y) => list.forEach(([x, z, s, f]) => pottedPlant(placed(L, [0, y, 0]), [x, z], s, f))
  pots([[0.62, 0.97, 0.85, null], [0.33, 0.7, 0.85, null], [1.56, 0.94, 0.8, 'blossom']], DY)
  withTag({ kind: 'prop' }, () => {
    // 門口的菜單黑板
    const S = placed(L, [0.2, 0.56, 0.24], -0.5)
    S.fine(box(0.05, 0.075, 0.006), 'cedar', [0, 0.05, 0], [-0.16, 0, 0])
    S.fine(box(0.04, 0.06, 0.008), 'graphite', [0, 0.052, 0], [-0.16, 0, 0])
    for (let k = 0; k < 4; k += 1) S.fine(box(0.022 + (k % 2) * 0.006, 0.0025, 0.002), 'linen', [0, 0.034 + k * 0.012, 0.0065 + 0.0], [-0.16, 0, 0])
  })

  // ---- 茶樓旁的磚造小樓：二樓陽台、屋頂花園 ----
  const B = placed(L, [-0.04, 0.56, -0.66])
  hillHouse(B, { w: 0.76, d: 0.42, h: 0.6, wall: 'brick', roof: false, left: [['window', 0, 0.1, 0.09, 0.44]] })
  const BF = placed(B, [0, 0, 0.21])
  hillDoor(placed(BF, [0, 0, 0.006]), -0.26, 0.155, 0.085)
  glowLattice(placed(BF, [0, 0, 0.006]), 0.02, 0.07, 0.14, 0.1, 3)
  pentRoof(BF, [0.02, 0.2, 0.006], 0.22, 0.09, 0.05)
  for (const x of [-0.05, 0.09]) silkLantern(BF, [x, 0.196, 0.075], 1.25)
  BF.fine(box(0.44, 0.014, 0.13), 'jiufenWood', [-0.13, 0.31, 0.07])
  for (const x of [-0.33, 0.07]) BF.strut([x, 0.23, 0.008], [x, 0.304, 0.12], 0.007, 'cedarDeep', false, 6)
  fretRail(placed(BF, [-0.13, 0.317, 0.128]), 0.43, 0.066)
  for (const s of [-1, 1]) fretRail(placed(BF, [-0.13 + s * 0.215, 0.317, 0.068], HALF), 0.11, 0.066)
  glowLattice(placed(BF, [0, 0, 0.006]), -0.13, 0.325, 0.26, 0.14, 4)
  glowLattice(placed(BF, [0, 0, 0.006]), 0.22, 0.37, 0.12, 0.1, 2)
  pentRoof(BF, [-0.13, 0.49, 0.006], 0.5, 0.15, 0.07)
  for (const x of [-0.34, 0.08]) BF.fine(cyl(0.007, 0.008, 0.18, 7), 'cedarDeep', [x, 0.407, 0.125])
  for (const x of [-0.3, -0.13, 0.04]) silkLantern(BF, [x, 0.486, 0.135], 1.25)
  B.fine(box(0.8, 0.03, 0.46), 'hillStoneLight', [0, 0.59, 0])
  // 牆上垂下的爬藤
  for (const [x, y0, len] of [[0.13, 0.58, 0.2], [0.17, 0.58, 0.31], [0.31, 0.58, 0.36], [0.35, 0.58, 0.25]]) for (let k = 0; k < len / 0.012; k += 1) BF.fine(ball(0.0105 + (k % 3) * 0.002, 6, 5), LEAVES[(k * 3 + Math.round(x * 50)) % 4], [x + Math.sin(k * 1.7) * 0.014, y0 - k * 0.012, 0.022], [k, k, 0], [1.2, 0.8, 0.8])

  // ---- 山腳的木造小店 ----
  const S = placed(L, [-0.78, 0.2, 0.24])
  hillHouse(S, { w: 0.5, d: 0.48, h: 0.42, wall: 'wood', alongX: false, gable: 'cedar', rise: 0.17, left: [['window', -0.12, 0.1, 0.09, 0.09], ['window', 0.1, 0.1, 0.09, 0.09], ['window', -0.12, 0.1, 0.09, 0.27], ['window', 0.1, 0.1, 0.09, 0.27]], right: [['window', 0, 0.12, 0.09, 0.27]], back: [['window', 0, 0.12, 0.09, 0.27]] })
  const SF = placed(S, [0, 0, 0.246])
  hillDoor(SF, -0.13, 0.155, 0.1, false)
  glowLattice(SF, 0.09, 0.055, 0.2, 0.1, 4)
  SF.fine(box(0.22, 0.05, 0.03), 'jiufenWood', [0.09, 0.025, 0.01])
  pentRoof(SF, [0, 0.185, 0], 0.54, 0.105, 0.055)
  glowLattice(SF, 0, 0.275, 0.26, 0.095, 5)
  pentRoof(SF, [0, 0.385, 0], 0.34, 0.06, 0.035)
  for (const x of [-0.22, 0.0, 0.22]) silkLantern(SF, [x, 0.182, 0.092], 1.2)
  for (const x of [-0.252, 0.252]) {
    SF.fine(box(0.034, 0.12, 0.01), x < 0 ? 'jiufenPlaster' : 'gerRed', [x, 0.31, 0.03])
    for (let k = 0; k < 4; k += 1) SF.fine(box(0.015, 0.013, 0.013), x < 0 ? 'cedarDeep' : 'gilt', [x, 0.27 + k * 0.026, 0.03])
  }

  // ---- 石階旁的茶攤：屋頂是石欄杆露台 ----
  const K = placed(L, [-1.37, 0.56, -0.68])
  hillHouse(K, { w: 0.52, d: 0.44, h: 0.28, roof: false, left: [['hood', 0, 0.1, 0.09, 0.12]], right: [['window', 0, 0.1, 0.09, 0.12]], back: [] })
  const KF = placed(K, [0, 0, 0.224])
  hillDoor(KF, 0.13, 0.16, 0.12, false)
  glowLattice(KF, -0.1, 0.07, 0.16, 0.1, 3)
  KF.fine(box(0.18, 0.05, 0.036), 'jiufenWood', [-0.1, 0.03, 0.012])
  pentRoof(KF, [0.0, 0.2, 0], 0.5, 0.11, 0.06)
  for (const x of [-0.2, 0.0, 0.2]) silkLantern(KF, [x, 0.197, 0.094], 1.2)
  K.fine(box(0.56, 0.026, 0.48), 'hillStoneLight', [0, 0.289, 0])
  const KR = placed(K, [0, 0.302, 0])
  for (const [p, q] of [[[-0.265, 0.225], [0.265, 0.225]], [[-0.265, -0.225], [0.265, -0.225]], [[-0.265, -0.225], [-0.265, 0.225]], [[0.265, -0.225], [0.265, 0.225]]]) stoneBalusters(KR, p, q, 0, 0.062)
  teaTable(KR, [0.0, 0.01], 0, 0)
  pottedPlant(KR, [-0.19, -0.15], 0.8, 'blossom')
  pottedPlant(KR, [0.19, -0.15], 0.9)

  // ---- 半山腰的灰泥小屋 ----
  const C = placed(L, [-1.18, 1.04, -1.4])
  hillHouse(C, { w: 0.58, d: 0.4, h: 0.23, front: [['door', 0.15, 0.1, 0.16], ['hood', -0.13, 0.12, 0.08, 0.062]], left: [['hood', 0, 0.1, 0.08, 0.062]], right: [['window', 0, 0.1, 0.08, 0.09]], back: [['window', -0.12, 0.1, 0.08, 0.09], ['window', 0.12, 0.1, 0.08, 0.09]], rise: 0.18 })
  for (const x of [0.03, 0.26]) silkLantern(C, [x, 0.208, 0.252], 1.25)

  // ---- 山頂的院落：瓦頂院門與客房 ----
  const G = placed(L, [-0.16, 1.16, -1.01], -HALF)
  for (const s of [-1, 1]) {
    G.fine(box(0.03, 0.2, 0.034), 'cedarDeep', [s * 0.115, 0.1, 0])
    silkLantern(G, [s * 0.135, 0.192, 0.075], 1.3)
  }
  G.fine(box(0.29, 0.022, 0.03), 'cedar', [0, 0.198, 0])
  G.fine(box(0.1, 0.034, 0.012), 'gerRed', [0, 0.176, 0.016])
  for (const x of [-0.028, 0, 0.028]) G.fine(box(0.015, 0.018, 0.004), 'gilt', [x, 0.176, 0.024])
  for (const s of [-1, 1]) G.fine(box(0.09, 0.15, 0.01), 'jiufenWood', [s * 0.1, 0.078, -0.05], [0, s * 1.25, 0])
  inkRoof(retoken(G, { templeWall: 'cedar' }), [0, 0.21, 0], 0.3, 0.12, 0.085, { over: 0.045, side: 0.03 })
  tileCopedWall(L, [-0.17, -1.62], [-0.17, -1.17], 1.16)
  tileCopedWall(L, [-0.04, -0.87], [0.34, -0.87], 1.16, 0.09)
  const H = placed(L, [0.5, 1.2, -1.34], -HALF)
  L.fine(box(0.96, 0.04, 0.54), 'hillStone', [0.5, 1.18, -1.34])
  hillHouse(H, { w: 0.44, d: 0.76, h: 0.24, alongX: false, rise: 0.2, front: [['door', 0, 0.11, 0.16], ['window', -0.145, 0.09, 0.09, 0.08], ['window', 0.145, 0.09, 0.09, 0.08]], right: [], left: [['window', -0.24, 0.13, 0.09, 0.08], ['window', 0, 0.13, 0.09, 0.08], ['window', 0.24, 0.13, 0.09, 0.08]], back: [['window', 0, 0.13, 0.09, 0.08]] })
  const HS = placed(H, [0.22, 0, 0], HALF) // 朝前院（+z）的長邊
  for (const x of [-0.24, 0, 0.24]) glowLattice(placed(HS, [0, 0, 0.006]), x, 0.07, 0.16, 0.11, 3)
  pentRoof(H, [0, 0.19, 0.386], 0.24, 0.08, 0.045)
  for (const x of [-0.1, 0.1]) silkLantern(H, [x, 0.186, 0.45], 1.25)
  for (const [p, q] of [[[0.02, -1.08], [0.98, -1.08]], [[0.98, -1.6], [0.98, -1.08]]]) {
    const w = Math.hypot(q[0] - p[0], q[1] - p[1])
    fretRail(placed(L, [(p[0] + q[0]) / 2, 1.2, (p[1] + q[1]) / 2], -Math.atan2(q[1] - p[1], q[0] - p[0])), w, 0.06)
  }

  // ---- 街燈與沿石階的燈籠串 ----
  const post = (x, z, y) => parkLamp(retoken(placed(L, [x, y, z]), { parkIron: 'bronzeDeep' }), [0, 0], 0.24)
  post(-1.36, 1.14, 0.2)
  post(-0.52, 1.14, 0.2)
  post(-1.6, -0.1, 0.56)
  post(-0.5, -0.92, 1.04)
  post(-0.4, 0.36, 0.56)
  withTag({ kind: 'prop' }, () => {
    const [p, q] = [[-1.47, 0.47, 0.66], [-1.47, 0.78, -0.02]]
    for (const [x, y, z] of [p, q]) L.fine(cyl(0.006, 0.008, 0.3, 7), 'cedarDeep', [x, y - 0.14, z])
    let last = null
    for (let k = 0; k <= 12; k += 1) {
      const t = k / 12
      const at = [p[0], p[1] + (q[1] - p[1]) * t - 0.06 * Math.sin(t * Math.PI), p[2] + (q[2] - p[2]) * t]
      if (last) L.strut(last, at, 0.0018, 'cedarDeep', false, 4)
      if (k % 2 && k < 12) silkLantern(L, at, 1.2)
      last = at
    }
  })
  railFence(L, [[-1.4, 0.6], [-1.4, 1.0]], () => 0.2, { h: 0.075, gap: 0.13 })
  railFence(L, [[-1.24, 1.18], [-1.18, 1.18]], () => 0.2, { h: 0.075, gap: 0.13 })
  railFence(L, [[-0.7, 1.18], [-0.12, 1.18]], () => 0.2, { h: 0.075, gap: 0.13 })

  // ---- 盆栽、花木、岩石與人 ----
  pots([[-0.55, 0.62, 0.9, null], [-0.56, 0.73, 0.75, 'blossom'], [-1.06, 0.62, 0.8, null], [-1.0, 0.72, 0.65, 'coralPink']], 0.2)
  pots([[-0.4, -0.36, 0.85, null], [-0.17, -0.38, 0.8, 'blossom'], [0.3, 0.0, 0.9, null], [-0.4, 0.2, 0.8, 'coralPink']], 0.56)
  pots([[-1.6, -0.36, 0.8, 'blossom'], [-1.14, -0.36, 0.7, null]], 0.56)
  pots([[-0.85, -1.1, 0.8, null], [-1.42, -1.15, 0.7, 'blossom']], 1.04)
  pots([[-0.1, -1.2, 0.85, null], [0.62, -0.95, 0.8, 'blossom'], [0.86, -0.96, 0.9, null]], 1.16)
  pots([[0.16, -0.76, 0.9, null], [0.27, -0.66, 0.8, 'blossom'], [-0.3, -0.72, 0.9, 'coralPink']], 1.166)
  fernBush(L, [-0.02, -0.3], 1.25, 0.56)
  withTag({ kind: 'prop' }, () => {
    // 巷子裡的茶座與紙傘
    const U = placed(L, [0.12, 0.56, -0.08])
    U.fine(cyl(0.005, 0.005, 0.24, 7), 'cedarDeep', [0, 0.12, 0])
    U.fine(cone(0.105, 0.045, 12), 'petal', [0, 0.235, 0])
    U.fine(ball(0.007, 7, 5), 'cedarDeep', [0, 0.26, 0])
    U.fine(cyl(0.05, 0.05, 0.007, 16), 'jiufenWood', [0, 0.056, 0])
    for (const a of [0.4, 2.5, 4.6]) {
      U.fine(cyl(0.016, 0.014, 0.03, 10), 'cedar', [Math.cos(a) * 0.075, 0.016, Math.sin(a) * 0.075])
      U.fine(cyl(0.004, 0.003, 0.006, 8), 'white', [Math.cos(a) * 0.03, 0.063, Math.sin(a) * 0.03])
    }
  })
  const TREE = ['jiufenLeaf', 'jiufenLeafLight', 'sage', 'jiufenLeafLight']
  for (const [x, z, s] of [[-1.6, 1.1, 0.9], [1.6, -1.02, 0.85], [-0.62, -1.5, 1.15], [1.42, -1.3, 1.2], [0.02, 1.5, 0.75], [1.2, -0.95, 0.9]]) blossomTree(L, [x, z], s, TREE, O(x, z, -0.012))
  const free = (x, z, pad) => inside(x, z) > pad && PADS.every(([x0, x1, z0, z1]) => Math.max(x0 - x, x - x1, z0 - z, z - z1) > pad) && FLIGHTS.every(([x0, x1, z0, z1]) => Math.max(x0 - x, x - x1, z0 - z, z - z1) > pad + 0.03) && !(x > -0.02 && z > 0.38 && z < 1.3)
  for (const [x, z, s, f] of [[-1.6, 0.72, 0.85, 'blossom'], [-1.62, 0.12, 0.8, null], [-1.4, 1.36, 0.85, 'petal'], [-1.62, -1.06, 0.8, null], [-0.52, 1.36, 0.8, 'petal'], [0.36, 1.44, 1, null], [0.74, 1.42, 0.85, 'blossom'], [1.08, 1.46, 0.95, null], [1.4, 1.42, 0.85, 'petal'], [1.68, -0.24, 0.75, null], [1.67, -0.5, 0.8, 'blossom'], [1.18, -1.2, 0.8, 'blossom'], [1.24, -1.52, 0.85, null], [1.68, 0.1, 0.7, null], [-0.3, -1.5, 0.75, null], [-0.05, 1.32, 0.7, null], [-0.06, 0.55, 0.7, 'petal'], [-0.04, 0.8, 0.75, null]]) {
    const y = Math.max(...[[-0.05, 0], [0.05, 0], [0, -0.05], [0, 0.05]].map(([a, c]) => O(x + a, z + c)))
    azalea(placed(L, [0, y - 0.012, 0]), [x, z], s, f)
  }
  for (const [x, z, r, k] of [[-1.32, 1.5, 0.07, 1], [-1.18, 1.58, 0.05, 2], [-0.62, 1.54, 0.065, 3], [-0.46, 1.6, 0.045, 4], [0.2, 1.4, 0.1, 5], [0.34, 1.28, 0.08, 6], [0.62, 1.3, 0.09, 7], [0.9, 1.34, 0.075, 8], [1.22, 1.32, 0.09, 9], [-1.56, 1.24, 0.06, 10], [-1.62, 0.28, 0.06, 11], [1.68, 0.62, 0.07, 12], [0.22, 1.1, 0.09, 13], [0.1, 0.98, 0.07, 14], [1.5, 1.5, 0.06, 15], [1.36, -0.82, 0.08, 16], [1.6, -1.44, 0.07, 17], [-0.6, -1.3, 0.05, 18]]) crag(L, [x, z], O(x, z, -0.02), r, k, ['hillRock', 'hillStoneLight', 'hillStone'])
  for (let i = 0; i < 1150; i += 1) {
    const [x, z] = [(((i * 0.754877) % 1) * 2 - 1) * 1.71, (((i * 0.569841) % 1) * 2 - 1) * 1.71]
    if (!free(x, z, 0.02)) continue
    for (let k = 0; k < 3; k += 1) L.fine(leafBlade(0.036 + (i % 4) * 0.005, 0.0066, { rise: 2, droop: 0.95, segments: 2 }), ['hillGrassDeep', 'hillGrass', 'gumLight', 'gumLeaf'][(i + k) % 4], [x, O(x, z, -0.003), z], [0, i + k * 2.1, 0])
    if (i % 9 === 0) L.fine(ball(0.008, 6, 5), i % 2 ? 'petal' : 'blossom', [x, O(x, z, 0.022), z])
  }
  parasolLady(L, [-0.98, 0.93], 0.2, 0.3)
  traveler(L, [-0.86, 1.0], 0.2, -0.5, ['linen', 'indigo', 'straw'], null)
  traveler(L, [-0.64, 0.9], 0.2, 2.6, ['parkButter', 'sage', 'clay'], null)
  traveler(L, [-0.24, 0.24], 0.56, 0.4, ['parkSky', 'graphite', 'camel'], null)
  people(L, [[-0.2, 0.06, 0.56], [-1.34, -0.24, 0.56]])
}

// ---------- 北歐式特色住宿（極光雪原） ----------
// 極光：垂直的半透明光帶；頂點法線借來存位置（x：由下到上 0～1、y：左右 0～1），顏色與淡出在 modelParts.js 的 auroraShader 計算
function auroraRibbon(L, points, base, height, tall = () => 1) {
  const line = smoothLine(points.map(([x, z, dy = 0]) => [x, dy, z]), 90)
  const [position, normal] = [[], []]
  const rows = 8
  const vertex = (i, j) => {
    const p = line[i]
    const v = j / rows
    const u = i / (line.length - 1)
    position.push(p.x, base + p.y + height * tall(u) * v, p.z)
    const n = v3(v, u, 1).normalize()
    normal.push(n.x, n.y, n.z)
  }
  for (let i = 0; i < line.length - 1; i += 1) for (let j = 0; j < rows; j += 1) for (const [a, c] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) vertex(i + a, j + c)
  L.fine(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(position, 3)).setAttribute('normal', new Float32BufferAttribute(normal, 3)), 'aurora')
}
// 積雪的雙坡屋頂：木屋面上蓋一層圓潤厚雪；屋脊沿自己的 x，w 為屋身長、d 為進深
function snowGable(T, [x, y, z], w, d, rise, { over = 0.05, eave = 0.055, snow = 0.034, wood = 'logDeep', trim = 'logLight' } = {}) {
  const half = d / 2 + eave
  const low = -(rise * eave) / (d / 2)
  const len = w + over * 2
  const board = new Shape().moveTo(-half, low).lineTo(0, rise).lineTo(half, low).lineTo(half, low + 0.013).lineTo(0, rise + 0.015).lineTo(-half, low + 0.013).closePath()
  T.fine(new ExtrudeGeometry(board, { depth: len, bevelEnabled: false }).translate(0, 0, -len / 2).rotateY(HALF), wood, [x, y, z])
  const top = []
  const N = 22
  for (let i = 0; i <= N; i += 1) {
    const t = (i / N) * 2 - 1
    const u = Math.abs(t)
    const lump = 0.0035 * Math.sin(i * 2.3 + w * 20) + 0.0025 * Math.sin(i * 1.1)
    top.push([t * (half + 0.004), low + (rise - low) * (1 - Math.sqrt(u * u + 0.006) + 0.0) + 0.013 + (snow + lump) * Math.min(1, (1 - u) * 9 + 0.35)])
  }
  const cover = new Shape().moveTo(-half, low + 0.012)
  for (const [a, h] of top) cover.lineTo(a, h)
  cover.lineTo(half, low + 0.012).lineTo(0, rise + 0.014).closePath()
  const depth = len - 0.03
  T.fine(new ExtrudeGeometry(cover, { depth, bevelEnabled: true, bevelThickness: 0.011, bevelSize: 0.005, bevelSegments: 3, steps: 1 }).translate(0, 0, -depth / 2).rotateY(HALF), 'snow', [x, y, z])
  // 山牆封簷板
  for (const s of [-1, 1]) for (const k of [-1, 1]) T.strut([x + s * (len / 2 - 0.004), y + low + 0.003, z + k * half], [x + s * (len / 2 - 0.004), y + rise + 0.004, z], 0.0072, trim, false, 6)
}
// 屋頂上的雪塊、窗台雪與冰柱
const icicles = (F, w, y, z) => {
  const n = Math.round(w / 0.019)
  for (let i = 0; i < n; i += 1) F.fine(cone(0.0032, 0.014 + ((i * 7) % 5) * 0.005, 5).rotateX(Math.PI), 'iceBlue', [-w / 2 + (w / n) * (i + 0.5), y - 0.007 - ((i * 7) % 5) * 0.0025, z])
}
// 白框格子窗（北歐紅屋）
function cottageWindow(F, x, y, w = 0.07, h = 0.085, trim = 'linen') {
  F.fine(box(w + 0.02, h + 0.02, 0.012), trim, [x, y, 0.004])
  F.fine(box(w, h, 0.0145), 'suiteLit', [x, y, 0.004])
  F.fine(box(0.004, h, 0.0175), trim, [x, y, 0.004])
  for (const t of [-0.18, 0.18]) F.fine(box(w, 0.0035, 0.0175), trim, [x, y + h * t, 0.004])
  F.fine(rbox(w + 0.03, 0.009, 0.02, 0.004), 'snow', [x, y - h / 2 - 0.008, 0.008])
}
// 直條木板牆
function boardWall(F, w, h, token, deep) {
  F.fine(box(w, h, 0.012), token, [0, h / 2, -0.006])
  const n = Math.round(w / 0.021)
  for (let i = 1; i < n; i += 1) F.fine(box(0.0042, h, 0.0045), deep, [-w / 2 + (w / n) * i, h / 2, 0.001])
}
const chimneySmoke = (T, [x, y, z], size = 1) => {
  for (const [dx, laps] of [[0, 2], [0.012, 3], [-0.008, 2.0]]) T.rig([x + dx, y + Math.abs(dx) * 2, z], { type: 'drift', height: 0.24 * size, laps, grow: 1.6 }).fine(ball(0.015 * size, 8, 6), 'steam', [0, 0, 0])
}
// 紅木屋：直條紅牆、白框窗、突出的山牆門廊、紅磚煙囪與炊煙；門朝自己的 +z、屋脊沿 z
function redCottage(L, [x, z], y, rotY) {
  const T = placed(L, [x, y, z], rotY)
  const [W, D, B, H, RISE] = [0.4, 0.54, 0.05, 0.25, 0.19]
  T.fine(box(W + 0.02, B + 0.06, D + 0.02), 'castleStone', [0, B / 2 - 0.03, 0])
  for (const [r, w, px, pz] of [[0, W, 0, D / 2], [Math.PI, W, 0, -D / 2], [HALF, D, W / 2, 0], [-HALF, D, -W / 2, 0]]) {
    const F = placed(T, [px, B, pz], r)
    boardWall(F, w, H, 'nordicRed', 'nordicRedDeep')
    for (const s of [-1, 1]) F.fine(box(0.015, H, 0.012), 'linen', [s * (w / 2 - 0.006), H / 2, 0.001])
    F.fine(box(w, 0.012, 0.01), 'linen', [0, 0.006, 0.002])
    if (r && r !== Math.PI) for (const c of [-0.14, 0.12]) cottageWindow(F, c, 0.135)
    else {
      const face = new Shape().moveTo(-w / 2, 0).lineTo(w / 2, 0).lineTo(0, RISE).closePath()
      F.fine(new ExtrudeGeometry(face, { depth: 0.012, bevelEnabled: false }), 'nordicRed', [0, H, -0.012])
      for (let i = -8; i <= 8; i += 1) {
        const h = RISE * (1 - Math.abs(i * 0.0225) / (w / 2))
        if (h > 0.03) F.fine(box(0.0042, h - 0.012, 0.0045), 'nordicRedDeep', [i * 0.0225, H + h / 2 - 0.006, 0.001])
      }
      cottageWindow(F, 0, H + 0.062, 0.055, 0.06)
      if (r) cottageWindow(F, 0, 0.135, 0.09, 0.085)
      else cottageWindow(F, 0.125, 0.135, 0.06, 0.085)
    }
  }
  T.fine(box(W - 0.02, H, D - 0.02), 'nordicRedDeep', [0, B + H / 2, 0])
  snowGable(placed(T, [0, B + H, 0], HALF), [0, 0, 0], D, W, RISE, { trim: 'linen' })
  // 門廊
  const P = placed(T, [-0.05, 0, D / 2])
  P.fine(box(0.2, 0.012, 0.13), 'logLight', [0, B - 0.004, 0.065])
  P.fine(box(0.19, B + 0.04, 0.12), 'cedarDeep', [0, B / 2 - 0.03, 0.06])
  P.fine(box(0.082, 0.16, 0.014), 'linen', [0, B + 0.08, 0.004])
  P.fine(box(0.066, 0.148, 0.018), 'logWood', [0, B + 0.074, 0.004])
  P.fine(box(0.04, 0.05, 0.021), 'suiteLit', [0, B + 0.11, 0.004])
  for (const s of [-1, 1]) {
    P.fine(box(0.012, 0.19, 0.012), 'linen', [s * 0.092, B + 0.095, 0.12])
    P.fine(box(0.007, 0.006, 0.1), 'linen', [s * 0.092, B + 0.06, 0.06])
    for (let i = 0; i < 5; i += 1) P.fine(box(0.004, 0.06, 0.004), 'linen', [s * 0.092, B + 0.03, 0.02 + i * 0.02])
  }
  P.fine(ball(0.009, 8, 6), 'lamp', [0.054, B + 0.14, 0.016])
  snowGable(placed(P, [0, B + 0.185, 0.055], HALF), [0, 0, 0], 0.13, 0.19, 0.075, { over: 0.025, eave: 0.03, snow: 0.024, trim: 'linen' })
  P.fine(prism([[-0.09, 0], [0.09, 0], [0, 0.07]].map(([a, c]) => [a, -c]), 0.008).rotateX(HALF), 'nordicRed', [0, B + 0.187, 0.125])
  villaSteps(retoken(P, { rockLight: 'logLight', flagstone: 'logWood', parkRockLight: 'cedarDeep' }), [0, 0.132], 0.12, B, 0, 3)
  // 煙囪與炊煙
  const C = placed(T, [0.06, B + H + RISE * 0.62, -0.08])
  C.fine(box(0.056, 0.15, 0.056), 'hanokBrick', [0, 0.045, 0])
  for (let k = 0; k < 7; k += 1) C.fine(box(0.058, 0.0022, 0.058), 'jiufenBrickLight', [0, -0.01 + k * 0.018, 0])
  C.fine(box(0.066, 0.012, 0.066), 'jiufenBrick', [0, 0.12, 0])
  C.fine(rbox(0.066, 0.014, 0.066, 0.006), 'snow', [0, 0.131, 0])
  chimneySmoke(C, [0, 0.16, 0])
}
// 玻璃圓頂屋：多面體玻璃罩、石造底圈、屋內的床與暖燈、拱頂門廳與木門；門朝自己的 +z
function glassIgloo(L, [x, z], y, rotY, r = 0.3) {
  const T = placed(L, [x, y, z], rotY)
  const N = 20
  T.fine(cyl(r + 0.022, r + 0.03, 0.1, N), 'iglooStone', [0, 0.0, 0])
  T.fine(cyl(r + 0.008, r + 0.008, 0.01, N), 'castleStoneLight', [0, 0.052, 0])
  T.fine(cyl(r - 0.012, r - 0.012, 0.006, N), 'logLight', [0, 0.058, 0])
  const D = placed(T, [0, 0.056, 0])
  // 多面體骨架：正二十面體細分後的上半球
  const g = new IcosahedronGeometry(r, 2)
  const p = g.attributes.position
  const at = (i) => v3(p.getX(i), p.getY(i), p.getZ(i))
  const panes = []
  const seen = new Set()
  for (let i = 0; i < p.count; i += 3) {
    const tri = [at(i), at(i + 1), at(i + 2)]
    if ((tri[0].y + tri[1].y + tri[2].y) / 3 < 0.01) continue
    tri.forEach((q) => {
      if (q.y < 0.03) q.set(...v3(q.x, 0, q.z).normalize().multiplyScalar(r).toArray())
    })
    // 門廳那一面不裝玻璃
    if (tri.every((q) => q.z > r * 0.78 && q.y < r * 0.5)) continue
    for (const q of tri) panes.push(q.x, q.y, q.z)
    tri.forEach((a, k) => {
      const c = tri[(k + 1) % 3]
      const key = [a, c].map((q) => q.toArray().map((n) => n.toFixed(3)).join()).sort().join('|')
      if (seen.has(key) || a.distanceTo(c) < 0.004) return
      seen.add(key)
      D.strut(a.toArray(), c.toArray(), 0.0042, 'iglooFrame', false, 5)
    })
  }
  const glass = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(panes, 3))
  glass.computeVertexNormals()
  D.fine(glass, 'iglooGlass')
  // 頂上的一小片積雪
  // 屋內：雙人床、毛毯、邊桌與暖燈、圓地毯
  D.fine(cyl(0.12, 0.12, 0.004, 20), 'feltDeep', [0, 0.006, 0.05])
  D.fine(rbox(0.19, 0.036, 0.2, 0.008), 'logWood', [0, 0.02, -0.08])
  D.fine(rbox(0.18, 0.026, 0.19, 0.01), 'linen', [0, 0.045, -0.08])
  D.fine(rbox(0.185, 0.02, 0.1, 0.008), 'camel', [0, 0.054, -0.035])
  D.fine(rbox(0.19, 0.075, 0.014, 0.005), 'logLight', [0, 0.05, -0.185])
  for (const s of [-1, 1]) {
    D.fine(rbox(0.07, 0.022, 0.04, 0.01), 'snow', [s * 0.042, 0.066, -0.15])
    D.fine(cyl(0.018, 0.018, 0.05, 10), 'logDeep', [s * 0.13, 0.026, -0.12])
    D.fine(ball(0.018, 10, 8), 'lamp', [s * 0.13, 0.066, -0.12])
    D.fine(rbox(0.05, 0.03, 0.05, 0.012), 'gerPink', [s * 0.13, 0.02, 0.05])
    D.fine(rbox(0.05, 0.04, 0.014, 0.006), 'gerPink', [s * 0.13, 0.045, 0.028])
  }
  // 門廳：弧頂短廊、積雪、木門與壁燈
  const E = placed(T, [0, 0.03, r - 0.03])
  const hoop = (w, h, depth) => {
    const s = new Shape().moveTo(-w / 2, 0).lineTo(-w / 2, h - w / 2)
    s.absarc(0, h - w / 2, w / 2, Math.PI, 0, true).lineTo(w / 2, 0).closePath()
    return new ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 12 })
  }
  E.fine(hoop(0.15, 0.2, 0.15), 'iglooStone')
  E.fine(hoop(0.13, 0.185, 0.154), 'logDeep')
  E.fine(hoop(0.086, 0.158, 0.16), 'logLight')
  for (const dx of [-0.022, 0, 0.022]) E.fine(box(0.0025, 0.13, 0.003), 'logDeep', [dx, 0.068, 0.161])
  E.fine(cyl(0.015, 0.015, 0.005, 12).rotateX(HALF), 'suiteLit', [0, 0.108, 0.161])
  E.fine(ball(0.005, 6, 5), 'gold', [0.03, 0.068, 0.163])
  const arch = Array.from({ length: 13 }, (_, i) => v3(-Math.cos((i / 12) * Math.PI) * 0.08, 0.125 + Math.sin((i / 12) * Math.PI) * 0.083, 0))
  for (let k = 0; k < 7; k += 1) E.fine(taperTube(arch, (t) => 0.006 + 0.0125 * Math.sin(t * Math.PI), { sides: 7 }), 'snow', [0, 0, 0.018 + k * 0.021])
  for (const s of [-1, 1]) {
    E.fine(ball(0.0088, 8, 6), 'lamp', [s * 0.06, 0.13, 0.163])
  }
  return T
}
// 積雪的雲杉
const snowFir = (L, [x, z], y, size) => firTree(retoken(placed(L, [0, y, 0]), { firLight: 'snow', fir: 'frostFir' }), [x, z], size)
// 穿厚外套、戴毛帽的旅人；walk 為散步方向與幅度
const winterFolk = tagged('person', function winterFolk(L, [x, z], y, rotY, [coat, pants, hat], walk = null) {
  const P = placed(walk ? L.rig([x, y, z], { type: 'walk', dir: walk[0], amp: walk[1], laps: 1, steps: 16 }) : placed(L, [x, y, z]), [0, 0, 0], rotY)
  for (const s of [-1, 1]) {
    P.fine(cyl(0.0074, 0.007, 0.046, 7), pants, [s * 0.009, 0.029, 0])
    P.fine(rbox(0.014, 0.012, 0.024, 0.004), 'logDeep', [s * 0.009, 0.006, 0.003])
    P.fine(capsule(0.0062, 0.03), coat, [s * 0.0225, 0.069, 0.003], [0.15, 0, s * 0.22])
    P.fine(ball(0.0058, 6, 5), hat, [s * 0.027, 0.05, 0.006])
  }
  P.fine(cyl(0.0145, 0.02, 0.05, 12), coat, [0, 0.07, 0])
  P.fine(ball(0.015, 10, 7), coat, [0, 0.092, 0], [0, 0, 0], [1.1, 0.7, 0.95])
  P.fine(ring(0.0105, 0.0045), hat, [0, 0.099, 0], [HALF, 0, 0])
  P.fine(ball(0.0135, 10, 8), 'cream', [0, 0.113, 0.001])
  P.fine(ball(0.0145, 10, 7), hat, [0, 0.118, -0.002], [0, 0, 0], [1, 0.92, 1])
  P.fine(cyl(0.0148, 0.0148, 0.006, 12), 'linen', [0, 0.1165, -0.001])
  P.fine(ball(0.0055, 7, 5), 'linen', [0, 0.133, -0.002])
})
const snowmobile = tagged('vehicle', function snowmobile(L, [x, z], y, angle) {
  const V = placed(L, [x, y, z], angle)
  V.fine(rbox(0.13, 0.026, 0.05, 0.011), 'graphite', [-0.035, 0.017, 0])
  for (let i = 0; i < 9; i += 1) V.fine(box(0.004, 0.006, 0.052), 'parkIron', [-0.09 + i * 0.0135, 0.0045, 0])
  V.fine(rbox(0.11, 0.024, 0.044, 0.01), 'hanokDark', [-0.045, 0.05, 0])
  V.fine(rbox(0.028, 0.02, 0.044, 0.008), 'hanokDark', [-0.09, 0.064, 0], [0, 0, 0.3])
  V.fine(rbox(0.09, 0.034, 0.062, 0.014), 'carRed', [0.05, 0.043, 0], [0, 0, -0.16])
  V.fine(rbox(0.05, 0.02, 0.054, 0.008), 'graphite', [0.03, 0.064, 0], [0, 0, -0.2])
  V.fine(box(0.003, 0.034, 0.05), 'iglooGlass', [0.045, 0.087, 0], [0, 0, 0.45])
  V.strut([0.02, 0.064, 0], [0.01, 0.094, 0], 0.004, 'graphite', false, 6)
  V.strut([0.01, 0.094, -0.028], [0.01, 0.094, 0.028], 0.0032, 'graphite', false, 6)
  for (const s of [-1, 1]) {
    V.fine(ball(0.007, 8, 6), 'lamp', [0.093, 0.043, s * 0.017], [0, 0, 0], [0.6, 1, 1])
    V.strut([0.06, 0.034, s * 0.026], [0.066, 0.008, s * 0.046], 0.0034, 'steel', false, 5)
    V.fine(taperTube(smoothLine([[0.01, 0.004, s * 0.047], [0.08, 0.004, s * 0.047], [0.11, 0.008, s * 0.047], [0.124, 0.024, s * 0.047]], 10), () => 0.0052, { sides: 6, tall: 0.6 }), 'graphite')
  }
})
// 木雪橇
const woodenSled = tagged('prop', function woodenSled(L, [x, z], y, angle) {
  const S = placed(L, [x, y, z], angle)
  for (let i = 0; i < 4; i += 1) S.fine(box(0.13, 0.006, 0.0125), 'logLight', [-0.01, 0.036, -0.024 + i * 0.016])
  for (const s of [-1, 1]) {
    S.fine(taperTube(smoothLine([[-0.085, 0.005, s * 0.03], [0.05, 0.005, s * 0.03], [0.08, 0.018, s * 0.03], [0.082, 0.044, s * 0.03], [0.062, 0.05, s * 0.03]], 14), () => 0.0045, { sides: 6 }), 'logWood')
    for (const px of [-0.055, 0.0, 0.04]) S.fine(box(0.007, 0.03, 0.007), 'logDeep', [px, 0.02, s * 0.03])
  }
  S.strut([0.062, 0.05, -0.03], [0.062, 0.05, 0.03], 0.0036, 'logWood', false, 5)
  S.fine(rbox(0.05, 0.016, 0.044, 0.006), 'carRed', [-0.03, 0.047, 0])
})
// 光禿的灌木枝
const bareShrub = tagged('prop', function bareShrub(L, [x, z], y, size = 1) {
  const S = placed(L, [x, y, z], x * 5)
  for (let i = 0; i < 7; i += 1) {
    const a = i * 0.9
    const [c, d] = [Math.cos(a), Math.sin(a)]
    const top = [c * 0.034 * size, (0.055 + (i % 3) * 0.01) * size, d * 0.034 * size]
    S.strut([0, 0, 0], top, 0.0018, 'bark', false, 4)
    for (const e of [-1, 1]) S.strut([top[0] * 0.55, top[1] * 0.55, top[2] * 0.55], [top[0] * 0.8 - d * 0.016 * e * size, top[1] * 0.98, top[2] * 0.8 + c * 0.016 * e * size], 0.0013, 'bark', false, 4)
  }
})
// 原木大木屋：主屋山牆朝 −x、右側凸出的木板側屋、環繞木露台、桶形熱水池
function borealLodge(L, y) {
  const T = placed(L, [1.12, y, 0.38])
  const [W, D, B, H, RISE] = [0.86, 0.6, 0.09, 0.27, 0.26]
  T.fine(box(W + 0.03, B + 0.06, D + 0.03), 'castleStoneDeep', [0, B / 2 - 0.03, 0])
  T.fine(box(W - 0.02, H, D - 0.02), 'logDeep', [0, B + H / 2, 0])
  for (const [r, w, px, pz] of [[0, W, 0, D / 2], [Math.PI, W, 0, -D / 2], [HALF, D, W / 2, 0], [-HALF, D, -W / 2, 0]]) {
    const F = placed(T, [px, B, pz], r)
    logWall(F, w, H)
    if (Math.abs(r) !== HALF) for (const c of r ? [-0.28, 0, 0.28] : [-0.28, -0.08]) lodgeWindow(F, c, 0.14, 0.12, 0.115, false)
    else {
      boardGable(placed(F, [0, H, 0]), w / 2, RISE, { truss: r < 0 })
      F.fine(cyl(0.036, 0.036, 0.024, 16).rotateX(HALF), 'logLight', [0, H + 0.085, 0.002])
      F.fine(cyl(0.028, 0.028, 0.028, 16).rotateX(HALF), 'suiteLit', [0, H + 0.085, 0.002])
      for (const [a, c] of [[0.054, 0.004], [0.004, 0.054]]) F.fine(box(a, c, 0.031), 'logLight', [0, H + 0.085, 0.002])
      if (r < 0) {
        for (const c of [-0.19, 0.19]) lodgeWindow(F, c, 0.145, 0.1, 0.12, false)
        lodgeDoor(F, 0.04, 0.17, 'logLight')
        lodgeDoor(F, -0.04, 0.17, 'logLight')
        for (const s of [-1, 1]) F.fine(ball(0.0095, 8, 6), 'lamp', [s * 0.105, 0.17, 0.02])
      } else lodgeWindow(F, 0.12, 0.14, 0.12, 0.115, false)
    }
  }
  snowGable(T, [0, B + H, 0], W, D, RISE, { over: 0.075, eave: 0.075, snow: 0.046 })
  icicles(placed(T, [-0.18, B + H - 0.055, D / 2 + 0.073]), 0.42, 0, 0)
  icicles(placed(T, [0, B + H - 0.055, -D / 2 - 0.073]), 0.8, 0, 0)
  // 右前方的木板側屋（山牆朝 +z）
  const K = placed(T, [0.24, 0, D / 2 + 0.11])
  const [kw, kd, kh] = [0.36, 0.26, 0.24]
  K.fine(box(kw + 0.02, B + 0.06, kd), 'castleStoneDeep', [0, B / 2 - 0.03, 0])
  K.fine(box(kw - 0.02, kh, kd), 'logDeep', [0, B + kh / 2, 0])
  for (const [r, w, px, pz] of [[0, kw, 0, kd / 2 + 0.006], [HALF, kd, kw / 2, 0], [-HALF, kd, -kw / 2, 0]]) {
    const F = placed(K, [px, B, pz], r)
    boardWall(F, w, kh, 'logLight', 'logDeep')
    if (!r) boardGable(placed(F, [0, kh, 0]), kw / 2, 0.17, { truss: false })
    lodgeWindow(F, 0, 0.13, r ? 0.09 : 0.14, 0.115, false)
  }
  snowGable(placed(K, [0, B + kh, -0.12], HALF), [0, 0, 0], 0.5, kw, 0.17, { over: 0.05, eave: 0.05, snow: 0.04 })
  // 石煙囪
  const C = placed(T, [0.14, B + H + 0.17, -0.12])
  cobbleChimney(C, [0, 0, 0], 0.085, 0.085, 0.2, 0.9)
  C.fine(rbox(0.09, 0.018, 0.09, 0.007), 'snow', [0, 0.215, 0])
  chimneySmoke(C, [0, 0.25, 0], 1.15)
  // 木露台：左側門前平台與前方大露台
  const deck = (x0, x1, z0, z1) => {
    const n = Math.round((z1 - z0) / 0.0245)
    for (let i = 0; i < n; i += 1) T.fine(box(x1 - x0, 0.01, (z1 - z0) / n - 0.0024), ['bridgeWood', 'logLight', 'logWood', 'logLight'][(i * 3) % 4], [(x0 + x1) / 2, B - 0.004, z0 + ((z1 - z0) / n) * (i + 0.5)])
    T.fine(box(x1 - x0 - 0.01, 0.026, z1 - z0 - 0.01), 'logDeep', [(x0 + x1) / 2, B - 0.024, (z0 + z1) / 2])
    for (const px of [x0 + 0.015, (x0 + x1) / 2, x1 - 0.015]) for (const pz of [z0 + 0.015, z1 - 0.015]) T.fine(box(0.018, B + 0.05, 0.018), 'logDeep', [px, B / 2 - 0.045, pz])
  }
  deck(-0.66, -0.44, -0.32, 0.86)
  deck(-0.44, 0.05, D / 2 + 0.02, 0.86)
  const S = placed(T, [0, B, 0])
  for (const [p, q] of [[[-0.65, -0.31], [-0.45, -0.31]], [[-0.65, -0.08], [-0.65, 0.85]], [[-0.65, 0.85], [0.04, 0.85]], [[0.04, 0.6], [0.04, 0.85]]]) {
    logRail(S, p, q, 0, 0.062)
    S.fine(rbox(Math.abs(q[0] - p[0]) + 0.014, 0.009, Math.abs(q[1] - p[1]) + 0.014, 0.004), 'snow', [(p[0] + q[0]) / 2, 0.069, (p[1] + q[1]) / 2])
  }
  timberStair(placed(T, [-0.66, 0, -0.2], -HALF), 0, [0, B], [0.11, 0.006], 0.19, () => 0)
  lodgeLounger(S, [-0.3, 0.66], HALF)
  lodgeLounger(S, [-0.16, 0.66], HALF)
  lodgeLounger(S, [-0.5, 0.66], HALF)
  withTag({ kind: 'prop' }, () => {
    S.fine(rbox(0.05, 0.02, 0.18, 0.005), 'logWood', [-0.475, 0.03, 0.2])
    for (const c of [0.14, 0.26]) S.fine(box(0.04, 0.022, 0.014), 'logDeep', [-0.475, 0.011, c])
  })
}
// 桶形熱水池：木桶、金屬箍、冒煙的熱水與踏階
function hotTub(L, [x, z], y) {
  const T = placed(L, [x, y, z])
  T.fine(rbox(0.36, 0.05, 0.36, 0.008), 'logLight', [0, 0.015, 0])
  for (let i = 0; i < 9; i += 1) T.fine(box(0.35, 0.004, 0.003), 'logDeep', [0, 0.0405, -0.16 + i * 0.04])
  const [r, h] = [0.125, 0.105]
  for (let i = 0; i < 26; i += 1) {
    const a = (i / 26) * Math.PI * 2
    T.fine(box(0.0285, h, 0.012), i % 3 ? 'logWood' : 'bridgeWood', [Math.sin(a) * r, 0.04 + h / 2, Math.cos(a) * r], [0, a, 0])
  }
  for (const dy of [0.066, 0.118]) T.fine(ring(r + 0.0065, 0.0028), 'graphite', [0, dy, 0], [HALF, 0, 0])
  T.fine(ring(r, 0.009), 'logLight', [0, 0.147, 0], [HALF, 0, 0], [1, 1, 0.6])
  T.fine(cyl(r - 0.004, r - 0.004, 0.01, 26), 'pool', [0, 0.13, 0])
  for (const [dx, dz, laps] of [[-0.04, 0.02, 3], [0.045, -0.03, 2], [0.01, 0.05, 4], [0, -0.05, 3]]) T.rig([dx, 0.15, dz], { type: 'drift', height: 0.13, laps, grow: 1.3 }).fine(ball(0.013, 8, 6), 'steam', [0, 0, 0])
  for (let k = 0; k < 2; k += 1) T.fine(box(0.1, 0.028 * (2 - k), 0.03), 'bridgeWood', [-0.03, 0.04 + 0.014 * (2 - k), r + 0.02 + k * 0.028])
}

// 北歐式特色住宿：極光下的玻璃圓頂屋、紅木屋與原木大木屋
function nordicCamp(b) {
  const L = unlined(plinth(b, '北歐式特色住宿', 3.6, 1.4, { ornate: 0 }))
  b.outline = 'soft'
  const [M, R, Y] = [1.74, 0.34, 0.15]
  const DOMES = [[-0.42, -1.3, 0.35], [-1.2, -1.02, 0.85], [-1.0, -0.12, 0.95], [-0.86, 0.94, 2.0]]
  const HOUSES = [[0.36, -1.28, -0.35], [1.12, -0.86, -0.75]]
  const path = smoothLine([[-0.3, 0, 1.8], [-0.24, 0, 1.3], [-0.2, 0, 0.8], [0.02, 0, 0.3], [0.1, 0, -0.16], [0.16, 0, -0.58], [0.3, 0, -0.86]], 60).map((p) => [p.x, p.z])
  const spur = smoothLine([[0.12, 0, -0.42], [0.42, 0, -0.44], [0.72, 0, -0.5]], 20).map((p) => [p.x, p.z])
  const dist = (list) => (x, z) => list.reduce((m, [px, pz]) => Math.min(m, Math.hypot(px - x, pz - z)), 9)
  const [nearPath, nearSpur] = [dist(path), dist(spur)]
  const flats = [...DOMES.map(([x, z]) => [x, z, 0.38]), ...HOUSES.map(([x, z]) => [x, z, 0.4]), [1.1, 0.5, 0.75], [0.22, 0.38, 0.28], [0.36, 1.0, 0.2]]
  const height = (x, z) => {
    let y = Y + 0.03 * Math.sin(x * 2.1 + 0.5) * Math.cos(z * 1.9 - 0.6) + 0.013 * Math.sin(x * 5.3 - z * 4.1) + 0.05 * ramp(1.0, 1.75, -z) + 0.03 * ramp(1.1, 1.75, -x) + 0.024 * Math.exp(-((x + 1.35) ** 2 + (z - 0.42) ** 2) / 0.05)
    for (const [fx, fz, r] of flats) {
      const k = 1 - ramp(r, r + 0.2, Math.hypot(x - fx, z - fz))
      y = y * (1 - k) + Y * k
    }
    const d = nearPath(x, z)
    y -= 0.014 * (1 - ramp(0.09, 0.17, d)) + 0.008 * (1 - ramp(0.05, 0.12, nearSpur(x, z)))
    return y - 0.007 * Math.exp(-(((d - 0.055) / 0.016) ** 2))
  }
  const speck = (x, z) => Math.sin(x * 43 + z * 17) * 0.01 + Math.sin(z * 57 - x * 23) * 0.009
  terrain(L, { M, R, N: 112, height, base: 'snowField', zones: [
    ['snowTrack', (x, z) => 0.022 - Math.abs(nearPath(x, z) - 0.055) + speck(x, z) * 0.5],
    ['snowPacked', (x, z) => 0.13 - nearPath(x, z) + speck(x, z)],
    ['snowPacked', (x, z) => 0.075 - nearSpur(x, z) + speck(x, z)],
  ] })
  terrainSides(L, { M, R, height, strata: [['snowShadow', (x, z, y, u) => y * 0.36 + Math.sin(u * 6) * 0.012], ['snowShade', (x, z, y, u) => y * 0.74 + Math.sin(u * 4 + 1) * 0.012], ['snowField', () => 9]] })
  const O = (x, z, dy = 0) => height(x, z) + dy

  // ---- 住宿 ----
  DOMES.forEach(([x, z, a]) => glassIgloo(L, [x, z], Y - 0.012, a))
  HOUSES.forEach(([x, z, a]) => redCottage(L, [x, z], Y - 0.006, a))
  borealLodge(L, Y - 0.006)
  hotTub(L, [0.2, 0.42], Y)

  // ---- 木棧步道：沿主路左側蜿蜒，分岔到每座圓頂屋 ----
  const planks = (points, w = 0.12) => {
    const line = smoothLine(points.map(([x, z]) => [x, 0, z]), 200)
    let acc = 0
    let k = 0
    for (let i = 1; i < line.length - 1; i += 1) {
      acc += line[i].distanceTo(line[i - 1])
      if (acc < 0.0262) continue
      acc = 0
      k += 1
      const t = line[i + 1].clone().sub(line[i - 1])
      L.fine(box(w + (k % 3) * 0.005, 0.012, 0.0215), ['bridgeWood', 'logLight', 'logWood', 'logLight', 'bridgeWood'][k % 5], [line[i].x, O(line[i].x, line[i].z, 0.014 + (k % 2) * 0.0006), line[i].z], [0, Math.atan2(t.x, t.z), 0])
    }
  }
  const main = [[-0.44, 0.76], [-0.42, 0.42], [-0.26, 0.06], [-0.24, -0.32], [-0.18, -0.62], [-0.24, -0.84]]
  planks(main, 0.13)
  planks([[-0.6, 0.72], [-0.52, 0.7], [-0.47, 0.64]])
  planks([[-0.64, 0.14], [-0.5, 0.2], [-0.4, 0.26]])
  planks([[-0.8, -0.72], [-0.62, -0.56], [-0.42, -0.42], [-0.28, -0.36]])
  for (const [x, z] of [[-0.52, 0.52], [-0.16, -0.12], [-0.6, -0.62], [-0.06, -0.72]]) reefLamp(L, [x, z], O(x, z), x * 4, 0.15)
  parkLamp(retoken(placed(L, [0, O(0.66, -0.66), 0]), { parkIron: 'logDeep' }), [0.66, -0.66], 0.2)
  parkLamp(retoken(placed(L, [0, O(0.36, -0.14), 0]), { parkIron: 'logDeep' }), [0.36, -0.14], 0.2)
  // 踏石與路面石板
  for (const [list, w, seed] of [[path, 0.09, 0], [spur, 0.05, 5]]) list.forEach(([x, z], i) => {
    if (i % 3) return
    for (let k = 0; k < 2; k += 1) {
      const [px, pz] = [x + Math.sin(i * 2.7 + k * 2.4 + seed) * w, z + Math.cos(i * 1.9 + k * 3.1) * 0.03]
      L.fine(cyl(0.021 + ((i + k) % 3) * 0.004, 0.024, 0.008, 7), ['castleStoneLight', 'rockLight', 'castleStone'][(i + k) % 3], [px, O(px, pz, 0.0005), pz], [0, i, 0], [1.25, 1, 0.85])
    }
  })
  for (let i = 0; i < 15; i += 1) {
    const [x, z] = [0.24 + ((i * 0.7549) % 1) * 0.24, 0.62 + ((i * 0.5698) % 1) * 0.24]
    L.fine(cyl(0.028, 0.03, 0.01, 7), ['castleStoneLight', 'rockLight', 'castleStone'][i % 3], [x, O(x, z, 0.002), z], [0, i, 0], [1.2, 1, 0.9])
  }

  // ---- 營火、雪地摩托車、雪橇、柴堆與圍欄 ----
  desertFire(L, [0.36, 1.02], Y, 0)
  for (let i = 0; i < 12; i += 1) L.fine(ball(0.018, 7, 5), i % 2 ? 'castleStone' : 'castleStoneDeep', [0.36 + Math.cos(i * 0.5236) * 0.064, Y + 0.01, 1.02 + Math.sin(i * 0.5236) * 0.064], [i, i, 0], [1.1, 0.8, 1])
  for (const [x, z, a] of [[0.36, 1.2, 0], [0.54, 1.04, HALF], [0.24, 0.9, 0.7]]) logBench(placed(L, [0, O(x, z, -0.002), 0]), [x, z], a)
  woodPile(placed(L, [0, Y - 0.004, 0]), [0.64, 1.34], 0.2)
  snowmobile(L, [-0.02, 1.4], O(-0.02, 1.4, 0.004), 1.0)
  woodenSled(L, [-1.34, 0.44], O(-1.34, 0.44, 0.002), 0.9)
  railFence(L, [[-1.62, -0.72], [-1.58, -0.4], [-1.56, -0.1]], height, { h: 0.1, gap: 0.16 })
  railFence(L, [[-1.6, 0.72], [-1.54, 1.12], [-1.38, 1.42], [-1.0, 1.56], [-0.62, 1.6]], height, { h: 0.1, gap: 0.17 })
  railFence(L, [[0.12, 1.62], [0.6, 1.62], [1.0, 1.6]], height, { h: 0.1, gap: 0.17 })

  // ---- 雪岩、枯枝與積雪雲杉 ----
  for (const [x, z, r, k] of [[-1.46, -0.52, 0.07, 1], [-1.36, 0.76, 0.055, 3], [0.94, 1.5, 0.08, 4], [1.12, 1.54, 0.055, 5], [0.42, -0.12, 0.05, 6], [-0.62, 0.42, 0.045, 7], [-0.78, -0.62, 0.045, 8], [1.6, -0.36, 0.06, 9], [-0.04, 1.02, 0.03, 10]]) {
    crag(L, [x, z], O(x, z, -0.012), r, k, ['castleStone', 'taihu', 'castleStoneDeep'])
    L.fine(ball(r * 0.95, 12, 6), 'snow', [x, O(x, z, r * 0.94), z], [0, k, 0], [1.05, 0.36, 0.95])
  }
  for (const [x, z, s] of [[-0.02, -1.02, 1], [-1.22, 0.36, 0.9], [-0.42, 1.36, 1], [0.82, 1.4, 1], [-1.36, -0.42, 0.9], [0.62, -0.28, 0.9], [-0.68, -0.74, 0.8], [1.0, 1.36, 1], [-1.12, 1.4, 0.8], [0.02, 0.92, 0.7]]) bareShrub(L, [x, z], O(x, z, -0.004), s)
  for (const [x, z, s] of [[-1.58, -1.3, 0.95], [-1.36, -1.52, 1.1], [-0.92, -1.54, 0.78], [-0.02, -1.6, 0.9], [0.8, -1.6, 0.9], [1.08, -1.5, 1.0], [1.4, -1.36, 1.1], [1.6, -1.12, 0.85], [1.6, -0.6, 1.0], [0.5, -0.02, 0.62], [0.66, -0.12, 0.5], [1.6, 1.32, 1.0], [1.3, 1.44, 0.7], [1.64, -0.16, 0.8], [-1.6, 0.2, 0.7], [-1.6, 1.0 - 0.52, 0.5]]) snowFir(L, [x, z], O(x, z, -0.012), s)
  // 小雪堆
  for (const [x, z, r] of [[-0.54, -0.98, 0.07], [0.02, 0.62, 0.05], [-0.66, 1.34, 0.08], [0.74, -0.32, 0.07], [1.42, -0.42, 0.08], [-1.3, 0.62, 0.06], [0.7, 1.52, 0.07]]) L.fine(ball(r, 14, 8), 'snow', [x, O(x, z, -r * 0.1), z], [0, r * 90, 0], [1.35, 0.42, 1])

  // ---- 散步的旅人 ----
  winterFolk(L, [0.02, 0.08], O(0.02, 0.08, 0.004), 2.9, ['coralPink', 'indigo', 'linen'])
  winterFolk(L, [0.09, 0.1], O(0.09, 0.1, 0.004), 2.9, ['spruce', 'graphite', 'carRed'])
  winterFolk(L, [-0.12, 0.62], O(-0.12, 0.62, 0.006), 0.4, ['carRed', 'graphite', 'champagne'])
  winterFolk(L, [-0.2, 0.62], O(-0.2, 0.62, 0.006), 0.2, ['parkSky', 'indigo', 'linen'])
  winterFolk(L, [0.4, -0.45], O(0.4, -0.45, 0.004), HALF, ['ginkgo', 'graphite', 'carRed'], [[1, 0], 0.08])
  winterFolk(L, [0.4, 0.9], O(0.4, 0.9, 0.004), -0.2, ['mansard', 'graphite', 'carRed'])

  // ---- 極光：兩道交錯的光帶 ----
  auroraRibbon(L, [[-1.5, -0.1], [-1.62, -0.5], [-1.2, -0.78], [-0.5, -0.66], [0.2, -0.42], [0.62, -0.62], [0.5, -1.0], [0.0, -1.2]], 1.02, 0.34, (u) => 0.85 + 0.2 * Math.sin(u * 7))
  auroraRibbon(L, [[-0.72, 0.1, -0.02], [-0.95, -0.2, 0.0], [-0.7, -0.46, 0.04], [-0.1, -0.86, 0.06], [0.7, -0.94, 0.02], [1.3, -0.66, 0.05], [1.72, -0.86, 0.1]], 1.0, 0.36, (u) => 0.9 + 0.16 * Math.sin(u * 9 + 2))
}

// ---------- 希臘式特色住宿（聖托里尼懸崖小鎮） ----------
// 岩壁：沿封閉輪廓由下往上一圈圈的斜切岩面，直向岩溝加上深淺岩層；loop 為 [x, z] 輪廓
function cliffRock(L, loop, y0, y1, { seed = 0, flare = 0.06, amp = 0.05, tokens = ['santoRock', 'santoRockLight', 'santoRockDeep'] } = {}) {
  const line = new CatmullRomCurve3(loop.map(([x, z]) => v3(x, 0, z)), true, 'centripetal').getSpacedPoints(Math.round(loop.length * 7)).slice(0, -1)
  const n = line.length
  const area = line.reduce((s, p, i) => s + p.x * line[(i + 1) % n].z - line[(i + 1) % n].x * p.z, 0)
  const rows = Math.max(3, Math.round((y1 - y0) / 0.062))
  const rough = (i, j) => Math.sin(i * 1.31 + seed + Math.sin(j * 0.9) * 0.5) * 0.55 + Math.sin(i * 2.9 + j * 1.7 + seed * 3) * 0.3 + Math.sin(i * 12.9 + j * 78.2 + seed) * 0.32
  const at = (i, j) => {
    const [p, a, c] = [line[i % n], line[(i + n - 1) % n], line[(i + 1) % n]]
    const [tx, tz] = [c.x - a.x, c.z - a.z]
    const len = Math.hypot(tx, tz) * Math.sign(area)
    const t = j / rows
    const d = flare * (1 - t) + amp * rough(i % n, j) * (j === rows ? 0.4 : 1)
    return [p.x + (tz / len) * d, y0 + (y1 - y0) * t, p.z - (tx / len) * d]
  }
  const faces = tokens.map(() => [])
  for (let j = 0; j < rows; j += 1) for (let i = 0; i < n; i += 1) {
    const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
    const k = Math.abs(Math.round(Math.sin(j * 2.3 + seed + Math.sin(i * 0.4) * 1.1) * 1.3 + Math.sin(i * 5.1 + j) * 0.5)) % 3
    faces[k].push(...(area > 0 ? [...a, ...c, ...b, ...a, ...d, ...c] : [...a, ...b, ...c, ...a, ...c, ...d]))
  }
  faces.forEach((list, k) => {
    if (!list.length) return
    const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(list, 3))
    g.computeVertexNormals()
    L.fine(g, tokens[k])
  })
  L.fine(flatSlab(line.map((_, i) => at(i, rows)).map(([x, , z]) => [x, z]), 0.004), tokens[1], [0, y1 - 0.004, 0])
}
// 白灰泥矮牆：圓滑的牆頂
function limeParapet(L, [x1, z1], [x2, z2], y, h = 0.045, t = 0.026) {
  const w = Math.hypot(x2 - x1, z2 - z1)
  const F = placed(L, [(x1 + x2) / 2, y, (z1 + z2) / 2], -Math.atan2(z2 - z1, x2 - x1))
  F.fine(rbox(w + t, h + 0.01, t, 0.01), 'cyclad', [0, h / 2 - 0.005, 0])
}
// 白灰泥平台：實心白牆、頂面不規則石板；edges 為要砌矮牆的邊（[x1, z1, x2, z2]）
function limeTerrace(L, [x0, x1, z0, z1], y, down, { edges = [], skip = () => false, pave = true } = {}) {
  L.fine(box(x1 - x0, down, z1 - z0), 'cyclad', [(x0 + x1) / 2, y - down / 2, (z0 + z1) / 2])
  if (pave) {
    L.fine(box(x1 - x0 - 0.02, 0.003, z1 - z0 - 0.02), 'cycladJoint', [(x0 + x1) / 2, y + 0.0005, (z0 + z1) / 2])
    flagstones(retoken(L, { taihu: 'wallStone', rockLight: 'wallStoneLight', flagstone: 'poolCoping' }), (x, z) => x > x0 + 0.01 && x < x1 - 0.01 && z > z0 + 0.01 && z < z1 - 0.01 && !skip(x, z), [x0, x1, z0, z1], y, 0.056)
  }
  edges.forEach(([a, b, c, d]) => limeParapet(L, [a, b], [c, d], y))
}
// 藍色木門：上半透出室內燈光；arch 為圓拱門
function cycladDoor(F, x, w = 0.075, h = 0.155, arch = false) {
  if (arch) {
    F.fine(archPane(w + 0.026, h + 0.015, 0.008), 'cycladShade', [x, 0, 0])
    F.fine(archPane(w, h, 0.013), 'aegeanBlue', [x, 0, 0])
  } else {
    F.fine(box(w + 0.02, h + 0.012, 0.01), 'cyclad', [x, (h + 0.012) / 2, 0.003])
    F.fine(box(w, h, 0.014), 'aegeanBlue', [x, h / 2, 0.003])
  }
  for (const s of [-1, 1]) {
    F.fine(box(w * 0.34, h * 0.32, 0.016), arch ? 'aegeanBlueDeep' : 'suiteLit', [x + s * w * 0.23, h * 0.64, 0.0045])
    F.fine(box(w * 0.34, h * 0.26, 0.016), 'aegeanBlueDeep', [x + s * w * 0.23, h * 0.22, 0.0045])
    F.fine(box(0.0025, h * 0.32, 0.018), 'aegeanBlue', [x + s * w * 0.23, h * 0.64, 0.005])
  }
  F.fine(ball(0.004, 6, 4), 'gilt', [x + 0.005, h * 0.44, 0.014])
}
// 藍窗框＋兩扇百葉窗
function cycladWindow(F, x, y, w = 0.05, h = 0.066, shutters = true) {
  F.fine(box(w + 0.01, h + 0.01, 0.01), 'aegeanBlue', [x, y, 0.003])
  F.fine(box(w - 0.004, h - 0.004, 0.012), 'suiteLit', [x, y, 0.0035])
  F.fine(box(0.0035, h, 0.015), 'aegeanBlue', [x, y, 0.0035])
  F.fine(box(w, 0.0035, 0.015), 'aegeanBlue', [x, y, 0.0035])
  F.fine(box(w + 0.022, 0.008, 0.02), 'cyclad', [x, y - h / 2 - 0.008, 0.006])
  if (!shutters) return
  for (const s of [-1, 1]) {
    F.fine(box(w * 0.5, h + 0.006, 0.008), 'aegeanBlue', [x + s * (w * 0.77 + 0.004), y, 0.004])
    for (let k = 0; k < 5; k += 1) F.fine(box(w * 0.38, 0.004, 0.011), 'aegeanBlueDeep', [x + s * (w * 0.77 + 0.004), y + h * (k / 5 - 0.4), 0.004])
  }
}
// 藍色木欄杆：每格一個 X
function cycladRail(F, w, h = 0.062) {
  for (const y of [0.008, h]) F.fine(box(w, 0.0065, 0.009), 'aegeanBlue', [0, y, 0])
  const n = Math.max(1, Math.round(w / 0.066))
  for (let i = 0; i <= n; i += 1) {
    const x = -w / 2 + (w / n) * i
    F.fine(box(0.008, h + 0.006, 0.01), 'aegeanBlue', [x, h / 2, 0])
    if (i === n) continue
    F.strut([x, 0.008, 0], [x + w / n, h, 0], 0.0028, 'aegeanBlue', false, 5)
    F.strut([x + w / n, 0.008, 0], [x, h, 0], 0.0028, 'aegeanBlue', false, 5)
  }
}
// 筒拱屋頂：沿自己的 z 軸，兩端半圓牆
function barrelRoof(T, [x, y, z], w, len, k = 0.86) {
  const shape = new Shape()
  shape.absellipse(0, 0, w / 2, (w / 2) * k, 0, Math.PI, false)
  T.fine(new ExtrudeGeometry(shape, { depth: len, bevelEnabled: false, curveSegments: 22 }), 'cyclad', [x, y, z - len / 2])
  for (const s of [-1, 1]) {
    const rim = Array.from({ length: 17 }, (_, i) => v3(x + Math.cos((i / 16) * Math.PI) * (w / 2 - 0.004), y + Math.sin((i / 16) * Math.PI) * ((w / 2) * k - 0.002), z + s * (len / 2 + 0.002)))
    T.fine(taperTube(rim, () => 0.009, { sides: 6 }), 'cyclad')
  }
}
const cycladCross = (T, [x, y, z], s = 1) => {
  T.fine(ball(0.009 * s, 8, 6), 'cyclad', [x, y + 0.004 * s, z])
  T.fine(box(0.006 * s, 0.05 * s, 0.006 * s), 'cyclad', [x, y + 0.03 * s, z])
  T.fine(box(0.028 * s, 0.006 * s, 0.006 * s), 'cyclad', [x, y + 0.038 * s, z])
}
// 藍圓頂：蛋形半球、底緣白線與一圈小白點
function aegeanDome(T, [x, y, z], r, knobs = 8) {
  T.fine(cyl(r + 0.012, r + 0.014, 0.014, 32), 'cyclad', [x, y + 0.004, z])
  T.fine(cap(r, 32, 14), 'aegeanBlue', [x, y + 0.01, z], [0, 0, 0], [1, 0.94, 1])
  for (let i = 0; i < knobs; i += 1) for (const [e, o] of [[0.42, 0], [0.86, 0.5]]) {
    const a = ((i + o) / knobs) * Math.PI * 2
    T.fine(ball(0.0055, 6, 4), 'aegeanBlueDeep', [x + Math.cos(a) * Math.cos(e) * r, y + 0.01 + Math.sin(e) * r * 0.94, z + Math.sin(a) * Math.cos(e) * r])
  }
}
// 九重葛花棚：白色柱子與橫樑，桃紅花叢蓋滿棚頂、從一角垂到地上
const vinePergola = tagged('prop', function vinePergola(L, [x0, x1, z0, z1], y, h = 0.17, side = -1) {
  for (const x of [x0, x1]) for (const z of [z0, z1]) L.fine(rbox(0.022, h, 0.022, 0.006), 'cyclad', [x, y + h / 2, z])
  for (const z of [z0, z1]) L.fine(box(x1 - x0 + 0.07, 0.014, 0.018), 'cyclad', [(x0 + x1) / 2, y + h, z])
  const n = Math.round((x1 - x0) / 0.055)
  for (let i = 0; i <= n; i += 1) L.fine(box(0.01, 0.011, z1 - z0 + 0.075), 'cyclad', [x0 + ((x1 - x0) / n) * i, y + h + 0.012, (z0 + z1) / 2])
  const tokens = ['bougain', 'bougainLight', 'bougain', 'bougainDeep', 'moss', 'bougain']
  const clumps = Math.round((x1 - x0) / 0.06)
  for (let i = 0; i <= clumps; i += 1) {
    const x = x0 - 0.02 + ((x1 - x0 + 0.04) / clumps) * i
    foliage(L, [x, y + h + 0.024 + (i % 3) * 0.004, z0 + (z1 - z0) * (0.25 + ((i * 5) % 7) * 0.09)], [0.045, 0.02, (z1 - z0) * 0.42], 15, 0.0165, tokens, i * 3 + 1)
    foliage(L, [x, y + h + 0.004 - (i % 2) * 0.012, z1 + 0.026], [0.034, 0.018, 0.016], 9, 0.0145, tokens, i * 5 + 2)
  }
  const vx = side < 0 ? x0 : x1
  for (let k = 0; k < 8; k += 1) foliage(L, [vx + side * (0.022 + Math.sin(k * 1.9) * 0.006), y + 0.04 + k * (h / 8), z1 + 0.012], [0.02, 0.012, 0.018], 6, 0.0135, tokens, k * 7 + side)
  L.fine(cyl(0.026, 0.019, 0.034, 12), 'clay', [vx + side * 0.024, y + 0.018, z1 + 0.012])
})
// 陶盆橄欖樹：細瘦分岔的樹幹、銀綠色小葉
const oliveTree = tagged('prop', function oliveTree(L, [x, z], y, s = 1, pot = true) {
  const T = placed(L, [x, y, z], x * 5 + z * 3)
  const base = pot ? 0.05 * s : 0
  if (pot) T.fine(new LatheGeometry([[0.001, 0], [0.024, 0], [0.036, 0.032], [0.037, 0.046], [0.042, 0.049], [0.041, 0.056], [0.001, 0.052]].map(([r, h]) => new Vector2(r * s, h * s)), 16), 'clay')
  T.fine(taperTube(smoothLine([[0, base, 0], [0.008 * s, base + 0.05 * s, 0.003], [-0.004 * s, base + 0.1 * s, 0]], 6), (t) => (0.0085 - 0.003 * t) * s, { sides: 6 }), 'bark')
  for (const [dx, dy, dz, r, c] of [[0.034, 0.12, 0.012, 0.042, 17], [-0.036, 0.128, 0.008, 0.042, 17], [0.002, 0.118, -0.036, 0.038, 14], [0, 0.166, 0.002, 0.042, 19]]) {
    T.fine(taperTube(smoothLine([[0, base + 0.07 * s, 0], [dx * 0.5 * s, base + 0.1 * s, dz * 0.5 * s], [dx * s, base + dy * s, dz * s]], 4), () => 0.0034 * s, { sides: 4 }), 'bark')
    foliage(T, [dx * s, base + dy * s, dz * s], [r * s, 0.024 * s, r * s], c, 0.0145 * s, ['olive', 'oliveLight', 'olive', 'oliveDeep'], c + dx * 60)
  }
})
// 無邊際泳池：白色池緣、看得見池底方格的水面，前緣（+z）讓水貼齊牆邊
function limePool(L, [x0, x1, z0, z1], y) {
  const [w, d, cx, cz] = [x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2]
  L.fine(box(w, 0.012, d), 'poolTile', [cx, y + 0.006, cz])
  L.fine(box(w - 0.012, 0.0135, d - 0.006), 'resortPool', [cx, y + 0.0068, cz + 0.004])
  for (const s of [-1, 1]) L.fine(rbox(0.026, 0.022, d + 0.026, 0.006), 'cyclad', [cx + s * (w / 2 + 0.01), y + 0.006, cz])
  L.fine(rbox(w + 0.046, 0.022, 0.026, 0.006), 'cyclad', [cx, y + 0.006, z0 - 0.01])
  L.fine(rbox(w + 0.03, 0.016, 0.014, 0.005), 'poolStep', [cx, y + 0.003, z1 + 0.003])
  ;['poolShallow', 'poolMid', 'poolStep'].forEach((token, k) => L.fine(box(0.034, 0.001, d * 0.5), token, [x1 - 0.1 + k * 0.034, y + 0.0138 + k * 0.0003, z0 + d * 0.27]))
  for (const s of [-1, 1]) L.fine(taperTube(smoothLine([[x0 + 0.08 + s * 0.022, y + 0.01, z0 - 0.026], [x0 + 0.08 + s * 0.022, y + 0.052, z0 - 0.02], [x0 + 0.08 + s * 0.022, y + 0.056, z0 + 0.006], [x0 + 0.08 + s * 0.022, y + 0.01, z0 + 0.026]], 10), () => 0.0028, { sides: 6 }), 'steel')
}
// 希臘正教小教堂：十字筒拱、八角鼓座與藍圓頂
function aegeanChapel(T) {
  const [H, A, R] = [0.13, 0.27, 0.27] // 牆高、十字臂外緣、臂寬
  T.fine(box(A * 2 + 0.05, 0.018, R + 0.05), 'cycladShade', [0, 0.009, 0])
  T.fine(box(R + 0.05, 0.018, A * 2 + 0.05), 'cycladShade', [0, 0.009, 0])
  T.fine(box(A * 2, H, R), 'cyclad', [0, H / 2, 0])
  T.fine(box(R, H, A * 2), 'cyclad', [0, H / 2, 0])
  T.fine(box(0.43, H - 0.02, 0.43), 'cyclad', [0, (H - 0.02) / 2, 0])
  barrelRoof(T, [0, H, 0], R, A * 2 + 0.01)
  barrelRoof(placed(T, [0, 0, 0], HALF), [0, H, 0], R, A * 2 + 0.01)
  const D = H + 0.075
  T.fine(rbox(0.315, 0.1, 0.315, 0.01), 'cyclad', [0, D, 0])
  T.fine(polyPrism(8, 0.17, 0.145), 'cyclad', [0, D + 0.04, 0], [0, Math.PI / 8, 0])
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2
    const F = placed(T, [Math.sin(a) * 0.156, D + 0.075, Math.cos(a) * 0.156], a)
    F.fine(archPane(0.052, 0.084, 0.006), 'cycladShade', [0, 0, 0])
    F.fine(archPane(0.036, 0.07, 0.009), 'aegeanBlueDeep', [0, 0.004, 0])
    F.fine(archPane(0.013, 0.052, 0.011), 'suiteLit', [0, 0.012, 0])
  }
  T.fine(polyPrism(8, 0.185, 0.014), 'cyclad', [0, D + 0.175, 0], [0, Math.PI / 8, 0])
  aegeanDome(T, [0, D + 0.187, 0], 0.166)
  cycladCross(T, [0, D + 0.348, 0], 1.05)
  // 正面大門與三面的小拱窗
  const F = placed(T, [0, 0, A + 0.004])
  F.fine(archPane(0.12, 0.175, 0.012), 'cycladShade')
  cycladDoor(placed(F, [0, 0, 0.004]), 0, 0.085, 0.15, true)
  F.fine(new TorusGeometry(0.02, 0.005, 6, 18), 'cycladShade', [0, 0.215, 0.006])
  F.fine(cyl(0.018, 0.018, 0.008, 16).rotateX(HALF), 'aegeanBlueDeep', [0, 0.215, 0.004])
  for (const [px, pz, a] of [[A + 0.004, 0, HALF], [-A - 0.004, 0, -HALF], [0, -A - 0.004, Math.PI]]) {
    const W = placed(T, [px, 0.07, pz], a)
    W.fine(archPane(0.062, 0.115, 0.007), 'cycladShade')
    W.fine(archPane(0.046, 0.1, 0.01), 'aegeanBlue', [0, 0.004, 0])
    for (const s of [-1, 1]) for (const dy of [0.02, 0.046]) W.fine(box(0.015, 0.021, 0.0115), 'suiteLit', [s * 0.0095, dy + 0.006, 0.001])
  }
}
// 藍頂鐘塔：四柱拱門掛著銅鐘，上層八角小亭
function aegeanBelfry(T) {
  T.fine(box(0.3, 0.016, 0.3), 'cycladShade', [0, 0.008, 0])
  const [P, H] = [0.112, 0.17]
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    T.fine(rbox(0.056, 0.022, 0.056, 0.006), 'cyclad', [sx * P, 0.022, sz * P])
    T.fine(cyl(0.021, 0.024, 0.09, 14), 'cyclad', [sx * P, 0.06, sz * P])
    T.fine(rbox(0.052, 0.014, 0.052, 0.004), 'terraRidge', [sx * P, 0.1, sz * P])
  }
  for (let i = 0; i < 4; i += 1) {
    const a = i * HALF
    const F = placed(T, [Math.sin(a) * P, 0.1, Math.cos(a) * P], a)
    const s = new Shape().moveTo(-0.14, 0).lineTo(-0.088, 0)
    s.absarc(0, 0, 0.088, Math.PI, 0, true).lineTo(0.14, 0).lineTo(0.14, H - 0.055).lineTo(-0.14, H - 0.055).closePath()
    F.fine(new ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false, curveSegments: 14 }), 'cyclad', [0, 0, -0.025])
    // 拱中央的銅鐘
    F.strut([0, 0.09, 0], [0, 0.056, 0], 0.0025, 'bronzeDeep', false, 5)
    F.fine(new LatheGeometry([[0.001, 0.032], [0.01, 0.03], [0.014, 0.012], [0.021, 0], [0.001, 0.002]].map(([r, y]) => new Vector2(r, y)), 14), 'bronze', [0, 0.026, 0])
    F.fine(ball(0.004, 6, 4), 'bronzeDeep', [0, 0.024, 0])
  }
  T.fine(rbox(0.31, 0.02, 0.31, 0.006), 'cyclad', [0, 0.222, 0])
  T.fine(polyPrism(8, 0.115, 0.03), 'cyclad', [0, 0.23, 0], [0, Math.PI / 8, 0])
  for (let i = 0; i < 8; i += 1) {
    const a = ((i + 0.5) / 8) * Math.PI * 2
    T.fine(cyl(0.012, 0.013, 0.12, 9), 'cyclad', [Math.sin(a) * 0.094, 0.32, Math.cos(a) * 0.094])
    const c = (i / 8) * Math.PI * 2
    const F = placed(T, [Math.sin(c) * 0.087, 0.34, Math.cos(c) * 0.087], c)
    const s = new Shape().moveTo(-0.036, 0).lineTo(-0.027, 0)
    s.absarc(0, 0, 0.027, Math.PI, 0, true).lineTo(0.036, 0).lineTo(0.036, 0.046).lineTo(-0.036, 0.046).closePath()
    F.fine(new ExtrudeGeometry(s, { depth: 0.018, bevelEnabled: false, curveSegments: 8 }), 'cyclad', [0, 0, -0.009])
  }
  T.fine(ball(0.02, 10, 8), 'lamp', [0, 0.3, 0])
  T.fine(polyPrism(8, 0.118, 0.014), 'terraRidge', [0, 0.384, 0], [0, Math.PI / 8, 0])
  aegeanDome(T, [0, 0.394, 0], 0.104, 6)
  cycladCross(T, [0, 0.496, 0], 0.85)
}
// 白色小帆船：藍色船舷、三角帆與舵手；drive 為沿 x 來回的範圍
const aegeanSail = tagged('vehicle', function aegeanSail(L, [x, y, z], drive) {
  const V = L.rig([x, y, z], { type: 'drive', dir: [1, 0], min: drive[0], max: drive[1], ms: 30000 })
  V.fine(ball(0.032, 18, 8), 'cyclad', [0, 0.014, 0], [0, 0, 0], [4, 0.62, 1.15])
  V.fine(ball(0.0325, 18, 6), 'aegeanBlue', [0, 0.021, 0], [0, 0, 0], [3.95, 0.2, 1.16])
  V.fine(rbox(0.16, 0.005, 0.044, 0.002), 'teak', [0, 0.0315, 0])
  V.fine(cyl(0.003, 0.004, 0.27, 7), 'teak', [0.02, 0.165, 0])
  V.strut([0.02, 0.055, 0], [-0.1, 0.055, 0], 0.003, 'teak', false, 6)
  V.fine(new ExtrudeGeometry(new Shape().moveTo(0.014, 0.062).lineTo(-0.098, 0.062).quadraticCurveTo(-0.03, 0.15, 0.014, 0.288).closePath(), { depth: 0.002, bevelEnabled: false, curveSegments: 8 }), 'linen', [0, 0, -0.001])
  V.fine(new ExtrudeGeometry(new Shape().moveTo(0.028, 0.062).lineTo(0.12, 0.04).quadraticCurveTo(0.055, 0.12, 0.026, 0.25).closePath(), { depth: 0.002, bevelEnabled: false, curveSegments: 8 }), 'cyclad', [0, 0, -0.001])
  V.fine(capsule(0.011, 0.018), 'aegeanBlueDeep', [-0.07, 0.05, 0.004])
  V.fine(ball(0.0105, 8, 6), 'cream', [-0.07, 0.077, 0.004])
  V.fine(cyl(0.017, 0.018, 0.003, 12), 'straw', [-0.07, 0.085, 0.004])
})
// 藤椅方桌
const tavernaTable = tagged('prop', function tavernaTable(L, [x, z], y, rotY = 0) {
  const T = placed(L, [x, y, z], rotY)
  T.fine(rbox(0.06, 0.007, 0.06, 0.003), 'linen', [0, 0.046, 0])
  for (const a of [-1, 1]) for (const c of [-1, 1]) T.fine(box(0.005, 0.043, 0.005), 'teak', [a * 0.023, 0.0215, c * 0.023])
  T.fine(cyl(0.006, 0.005, 0.01, 8), 'aegeanBlue', [0, 0.054, 0])
  T.fine(ball(0.007, 6, 5), 'bougain', [0, 0.064, 0])
  for (const s of [-1, 1]) {
    const C = placed(T, [s * 0.055, 0, 0], s * HALF)
    C.fine(rbox(0.032, 0.006, 0.03, 0.002), 'straw', [0, 0.028, 0])
    for (const a of [-1, 1]) {
      C.fine(box(0.004, 0.062, 0.004), 'teak', [a * 0.014, 0.031, 0.013])
      C.fine(box(0.004, 0.028, 0.004), 'teak', [a * 0.014, 0.014, -0.012])
    }
    for (const h of [0.042, 0.056]) C.fine(box(0.03, 0.006, 0.003), 'teak', [0, h, 0.013])
  }
})

// 希臘式特色住宿：懸崖上的白屋、藍圓頂教堂、無邊際泳池與愛琴海
function aegeanVillage(b) {
  const L = unlined(plinth(b, '希臘式特色住宿', 3.6, 1.4, { ornate: 0 }))
  b.outline = 'soft'
  const M = 1.74
  const [S, Q, B, D, E, F, G] = [0.062, 0.12, 0.35, 0.59, 0.78, 0.97, 0.83] // 海面、碼頭與各層平台高度

  // ---- 愛琴海：整塊底座是海，岸邊一圈淺色水與白浪 ----
  L.fine(roundedSlab(M * 2, 0.34, S - 0.004), 'seaDeep')
  const reach = (d) => [[-1.66 - d * 0.1, 0.2], [-1.62 - d * 0.1, 0.66 + d], [-1.2, 0.76 + d], [-0.7, 0.86 + d], [-0.55, 1.02 + d], [0.2, 1.06 + d], [1.0, 1.03 + d], [1.48, 0.98 + d * 0.9], [1.6 + d * 0.12, 0.62 + d * 0.5], [1.64 + d * 0.1, 0.2]]
  for (const [d, token, y] of [[0.17, 'seaMid', S - 0.002], [0.055, 'seaShallow', S]]) L.fine(flatSlab(smoothLine(reach(d).map(([x, z]) => [x, 0, z]), 46).map(({ x, z }) => [x, z + Math.sin(x * 11) * 0.012]), y), token)
  for (const [z0, from, to, y] of [[0.03, 2, 20, S + 0.001], [0.12, 14, 38, S], [0.3, 6, 24, S - 0.003], [0.42, 22, 44, S - 0.003]]) {
    const line = smoothLine(reach(z0).map(([x, z]) => [x, 0, z]), 48).slice(from, to).map(({ x, z }) => v3(x, y, Math.min(1.7, z + Math.sin(x * 13) * 0.014)))
    L.fine(taperTube(line, (t) => 0.0045 * Math.sin(t * Math.PI) + 0.0004, { sides: 5 }), 'parkFoam')
  }

  // ---- 岩壁：由下往上四層往內收 ----
  cliffRock(L, [[-1.58, -1.58], [-0.5, -1.62], [0.6, -1.6], [1.56, -1.58], [1.62, -0.8], [1.6, 0], [1.6, 0.42], [1.5, 0.5], [1.47, 0.3], [1.44, 0.02], [0.9, 0], [0.32, 0.02], [0.2, 0.42], [-0.4, 0.5], [-0.72, 0.62], [-1.05, 0.66], [-1.42, 0.6], [-1.6, 0.3], [-1.62, -0.6]], 0, 0.32, { seed: 2, flare: 0.05 })
  cliffRock(L, [[-1.56, -1.54], [-0.4, -1.57], [0.7, -1.56], [1.5, -1.54], [1.56, -0.7], [1.54, 0.02], [1.3, -0.1], [0.8, -0.13], [0.3, -0.12], [0.1, 0.0], [-0.6, -0.12], [-1.2, 0.02], [-1.5, 0], [-1.58, -0.6]], 0.26, 0.56, { seed: 5, flare: 0.05 })
  cliffRock(L, [[-1.0, -1.5], [0.2, -1.54], [1.42, -1.5], [1.49, -0.8], [1.46, -0.3], [0.9, -0.3], [0.26, -0.3], [0.2, -0.7], [-0.4, -0.92], [-0.95, -1.0]], 0.52, 0.75, { seed: 8, flare: 0.04, amp: 0.04 })
  cliffRock(L, [[-0.96, -1.52], [0.2, -1.55], [1.42, -1.51], [1.43, -0.92], [0.6, -0.92], [-0.4, -0.94], [-0.93, -0.98]], 0.72, 0.94, { seed: 11, flare: 0.03, amp: 0.03 })
  for (const [x, z, r, s] of [[-1.44, 0.78, 0.075, 1], [-1.12, 0.86, 0.095, 2], [-0.84, 0.92, 0.08, 4], [-1.6, 0.5, 0.06, 3], [-0.72, 1.22, 0.05, 5], [1.58, 0.72, 0.07, 6], [1.62, 0.52, 0.06, 7]]) crag(L, [x, z], S - 0.02, r, s, ['santoRock', 'santoRockLight', 'santoRockDeep'])

  // ---- 石砌碼頭與走進海裡的石階 ----
  masonry(retoken(L, { hillStone: 'wallStone', hillStoneLight: 'wallStoneLight', hillStoneDeep: 'wallMortar', taihu: 'santoRockLight' }), [-0.62, 1.46, 0.36, 0.98], Q, () => 0, { pave: 0.075 })
  villaSteps(retoken(L, { parkRockLight: 'wallStoneLight', parkRock: 'wallStone' }), [0.16, 0.98], 0.2, Q, 0, 4, 0.034)
  withTag({ kind: 'prop' }, () => { for (const x of [0.42, 0.86, 1.3]) { L.fine(cyl(0.011, 0.013, 0.05, 9), 'teak', [x, Q + 0.025, 0.95]); L.fine(ball(0.0125, 8, 6), 'linen', [x, Q + 0.052, 0.95]) } })
  L.fine(taperTube(smoothLine([[0.42, Q + 0.035, 0.955], [0.47, 0.09, 1.06], [0.53, 0.095, 1.13]], 10), () => 0.0022, { sides: 5 }), 'straw')
  rowboat(retoken(L, { cedar: 'cyclad', cedarDeep: 'aegeanBlue', straw: 'teak' }), [0.66, S, 1.16], 0.12)
  aegeanSail(L, [-0.2, S - 0.004, 1.5], [-1.05, 1.35])

  // ---- 第一層（B）：碼頭旁的房間與屋頂露台 ----
  limeTerrace(L, [-0.76, 0.38, 0.06, 0.62], B, B, { edges: [[-0.76, 0.61, 0.37, 0.61], [0.37, 0.61, 0.37, 0.12]], skip: (x, z) => x < -0.45 && z < 0.42 })
  limeTerrace(L, [-1.38, -0.76, 0.06, 0.46], B, 0.16, { edges: [[-1.37, 0.45, -0.76, 0.45], [-1.37, 0.07, -1.37, 0.45], [-0.76, 0.46, -0.76, 0.6]] })
  limeTerrace(L, [0.38, 0.92, -0.16, 0.08], B, 0.2, {})
  limeTerrace(L, [0.64, 0.92, 0.08, 0.5], B, B, { edges: [[0.65, 0.49, 0.9, 0.49], [0.65, 0.49, 0.65, 0.12]] })
  const front = placed(L, [0, Q, 0.62])
  cycladDoor(front, -0.42, 0.08, 0.17)
  cycladWindow(front, -0.28, 0.115, 0.045, 0.06, false)
  cycladDoor(front, -0.14, 0.08, 0.17)
  cycladWindow(front, 0.14, 0.115)
  for (const [F2, x, y] of [[front, -0.56, 0.16], [front, 0.3, 0.16]]) {
    F2.strut([x, y + 0.02, 0], [x, y + 0.02, 0.026], 0.0025, 'aegeanBlueDeep', false, 5)
    F2.fine(cone(0.013, 0.012, 10), 'aegeanBlueDeep', [x, y + 0.016, 0.026])
    F2.fine(ball(0.009, 9, 7), 'lamp', [x, y + 0.004, 0.026])
  }
  stoneFlight(retoken(L, { hillStone: 'cyclad', hillStoneLight: 'cyclad', hillStoneDeep: 'cycladShade' }), [0.51, Q, 0.62], [0, -1], 0.54, B - Q, 0.2)
  // 碼頭邊的拱形休憩壁龕：粉色抱枕
  const N = placed(L, [0.78, Q, 0.502])
  N.fine(archPane(0.2, 0.2, 0.006), 'cycladShade')
  N.fine(box(0.19, 0.036, 0.05), 'cyclad', [0, 0.018, 0.025])
  N.fine(rbox(0.18, 0.012, 0.046, 0.004), 'linen', [0, 0.041, 0.026])
  for (const [x, t] of [[-0.06, 'rose'], [-0.02, 'poolStep'], [0.025, 'blossom'], [0.066, 'rose']]) N.fine(rbox(0.036, 0.034, 0.013, 0.006), t, [x, 0.064, 0.014], [-0.2, 0, 0])
  // 岩壁上的酒窖小拱門
  const cave = placed(L, [0.56, B, -0.05])
  cave.fine(archPane(0.17, 0.2, 0.13), 'cyclad', [0, 0, -0.11])
  cycladDoor(placed(cave, [0, 0, 0.022]), 0, 0.095, 0.16, true)

  // ---- 右側筒拱屋：樓下拱廊餐座、樓上藍欄杆陽台 ----
  const V = placed(L, [1.17, Q, 0])
  const [vw, vz] = [0.5, 0.7]
  const arched = (w, h, r) => {
    const s = new Shape().moveTo(-w / 2, 0).lineTo(-r, 0).lineTo(-r, 0.09)
    s.absarc(0, 0.09, r, Math.PI, 0, true).lineTo(r, 0).lineTo(w / 2, 0).lineTo(w / 2, h).lineTo(-w / 2, h).closePath()
    return new ExtrudeGeometry(s, { depth: 0.034, bevelEnabled: false, curveSegments: 16 })
  }
  V.fine(arched(vw, B - Q, 0.13), 'cyclad', [0, 0, vz - 0.034])
  for (const s of [-1, 1]) placed(V, [s * (vw / 2), 0, 0.56], s * HALF).fine(arched(0.28, B - Q, 0.09), 'cyclad', [0, 0, -0.034])
  V.fine(box(vw, B - Q, 0.32), 'cyclad', [0, (B - Q) / 2, 0.26])
  V.fine(box(vw, 0.022, vz - 0.1), 'cyclad', [0, B - Q - 0.011, (vz + 0.1) / 2])
  cycladDoor(placed(V, [0, 0, 0.421]), -0.12, 0.08, 0.16)
  V.fine(ball(0.013, 9, 7), 'lamp', [0, 0.21, 0.55])
  V.strut([0, 0.222, 0.55], [0, 0.25, 0.55], 0.002, 'aegeanBlueDeep', false, 5)
  tavernaTable(L, [1.22, 0.55], Q, 0.2)
  const U = placed(V, [0, B - Q, 0])
  U.fine(box(vw - 0.02, 0.17, 0.42), 'cyclad', [0, 0.085, 0.31])
  barrelRoof(U, [0, 0.168, 0.31], vw, 0.44, 0.78)
  const UF = placed(U, [0, 0, 0.532])
  cycladDoor(UF, 0, 0.085, 0.155)
  for (const s of [-1, 1]) cycladWindow(UF, s * 0.155, 0.1, 0.04, 0.066)
  cycladWindow(UF, 0, 0.235, 0.036, 0.042, false)
  cycladWindow(placed(U, [-vw / 2 + 0.01, 0, 0.32], -HALF), 0, 0.1, 0.045, 0.062, false)
  cycladWindow(placed(U, [vw / 2 - 0.01, 0, 0.32], HALF), 0, 0.1, 0.045, 0.062)
  U.fine(rbox(vw + 0.02, 0.016, 0.17, 0.004), 'cyclad', [0, 0.002, 0.625])
  cycladRail(placed(U, [0, 0.01, 0.698]), vw)
  for (const s of [-1, 1]) cycladRail(placed(U, [s * vw / 2, 0.01, 0.62], HALF), 0.156)

  // ---- 第二層（D）：左邊的無邊際泳池、花棚與躺椅 ----
  const D0 = 0.34
  const poolA = [-1.27, -0.8, -0.2, 0.075]
  const inPool = ([x0, x1, z0, z1]) => (x, z) => x > x0 - 0.05 && x < x1 + 0.05 && z > z0 - 0.05 && z < z1 + 0.05
  limeTerrace(L, [-1.52, -0.74, -0.64, 0.1], D, D0, { edges: [[-1.51, -0.2, -1.51, 0.09], [-1.51, 0.09, -1.3, 0.09]], skip: inPool(poolA) })
  limeTerrace(L, [-0.74, -0.47, -0.64, -0.1], D, D0)
  limeTerrace(L, [-0.47, -0.1, -0.6, 0.1], D, D0, { edges: [[-0.46, 0.09, 0.13, 0.09], [-0.46, -0.06, -0.46, 0.09]] })
  limeTerrace(L, [-0.1, 0.14, -0.12, 0.1], D, D0, { edges: [[0.13, -0.1, 0.13, 0.09]] })
  limeTerrace(L, [-1.0, -0.5, -0.98, -0.64], D, 0.1)
  stoneFlight(retoken(L, { hillStone: 'cyclad', hillStoneLight: 'cyclad', hillStoneDeep: 'cycladShade' }), [-0.605, B, 0.42], [0, -1], 0.52, D - B, 0.2)
  limePool(L, poolA, D)
  const under = placed(L, [0, B, 0.1]) // 泳池下方的房間
  cycladDoor(under, -0.98, 0.085, 0.165, true)
  cycladWindow(under, -1.2, 0.115, 0.045, 0.06, false)
  cycladWindow(placed(L, [0, B, 0.1]), -0.28, 0.115)
  cycladDoor(placed(L, [0, B, 0.1]), -0.08, 0.075, 0.16)
  vinePergola(L, [-1.2, -0.86, -0.56, -0.38], D, 0.18, -1)

  // ---- 左後方的兩層白屋：樓下客房、樓上露台與藍欄杆 ----
  L.fine(box(0.5, 0.56, 0.66), 'cyclad', [-1.25, G - 0.28, -0.96])
  const g1 = placed(L, [0, D, -0.63])
  cycladDoor(g1, -1.04, 0.08, 0.16)
  cycladWindow(g1, -1.2, 0.11, 0.05, 0.066)
  const left = placed(L, [-1.5, D, -0.96], -HALF)
  for (const x of [-0.18, 0.12]) cycladWindow(left, x, 0.11)
  stoneFlight(retoken(L, { hillStone: 'cyclad', hillStoneLight: 'cyclad', hillStoneDeep: 'cycladShade' }), [-1.41, D, -0.24], [0, -1], 0.4, G - D, 0.13)
  limeTerrace(L, [-1.5, -1.0, -0.98, -0.63], G, 0.02)
  cycladRail(placed(L, [-1.16, G + 0.004, -0.642]), 0.31)
  cycladRail(placed(L, [-1.012, G + 0.004, -0.8], HALF), 0.3)
  L.fine(box(0.5, 0.29, 0.5), 'cyclad', [-1.25, G + 0.145, -1.23])
  L.fine(rbox(0.525, 0.03, 0.525, 0.01), 'cyclad', [-1.25, G + 0.295, -1.23])
  L.fine(box(0.45, 0.006, 0.45), 'cycladShade', [-1.25, G + 0.309, -1.23])
  const g2 = placed(L, [0, G, -0.98])
  cycladDoor(g2, -1.25, 0.085, 0.165)
  for (const x of [-1.415, -1.085]) cycladWindow(g2, x, 0.115, 0.045, 0.066)
  for (const x of [-0.12, 0.12]) cycladWindow(placed(L, [-1.5, G, -1.23], -HALF), x, 0.13)
  cycladWindow(placed(L, [-1.0, G, -1.23], HALF), 0.05, 0.25, 0.04, 0.04, false)
  const chim = placed(L, [-1.08, G + 0.3, -1.38])
  chim.fine(rbox(0.05, 0.08, 0.05, 0.008), 'cyclad', [0, 0.04, 0])
  chim.fine(cap(0.029, 12, 6), 'cyclad', [0, 0.08, 0])
  for (const a of [0, HALF]) chim.fine(archPane(0.024, 0.032, 0.054), 'aegeanBlueDeep', a ? [-0.027, 0.036, 0] : [0, 0.036, -0.027], [0, a, 0])

  // ---- 第三層（E）：右邊的無邊際泳池、花棚與躺椅 ----
  const poolB = [0.5, 1.04, -0.5, -0.225]
  limeTerrace(L, [0.16, 1.42, -0.8, -0.2], E, 0.26, { edges: [[1.41, -0.78, 1.41, -0.5], [0.17, -0.21, 0.47, -0.21], [0.17, -0.58, 0.17, -0.21]], skip: inPool(poolB) })
  limePool(L, poolB, E)
  cycladRail(placed(L, [1.24, E + 0.004, -0.212]), 0.35)
  cycladRail(placed(L, [1.41, E + 0.004, -0.35], HALF), 0.27)
  vinePergola(L, [0.86, 1.3, -0.735, -0.57], E, 0.18, 1)
  const e1 = placed(L, [0, E, -0.795])
  cycladDoor(e1, 0.47, 0.08, 0.16)
  cycladWindow(e1, 0.63, 0.11, 0.045, 0.06)
  cycladDoor(e1, 1.06, 0.08, 0.16)

  // ---- 山頂（F）：廣場、鐘塔與藍圓頂教堂 ----
  limeTerrace(L, [-1.0, 1.42, -1.54, -1.0], F, 0.24, { edges: [[-0.99, -1.53, 1.41, -1.53], [1.41, -1.53, 1.41, -1.0], [-0.99, -1.53, -0.99, -1.02]] })
  limeTerrace(L, [-1.0, 0.16, -1.0, -0.78], F, 0.24, { edges: [[-0.99, -0.79, -0.52, -0.79], [-0.99, -1.02, -0.99, -0.79]] })
  limeTerrace(L, [0.4, 1.42, -1.0, -0.8], F, 0.24, { edges: [[0.42, -0.81, 1.41, -0.81], [1.41, -1.0, 1.41, -0.81]] })
  const steps = retoken(L, { hillStone: 'cyclad', hillStoneLight: 'cyclad', hillStoneDeep: 'cycladShade' })
  stoneFlight(steps, [0.02, D, -0.12], [0, -1], 0.66, F - D, 0.2)
  stoneFlight(steps, [0.28, E, -0.66], [0, -1], 0.34, F - E, 0.19)
  aegeanChapel(placed(L, [0.86, F, -1.17]))
  L.fine(box(0.38, F - D, 0.36), 'cyclad', [-0.31, (F + D) / 2, -0.76])
  const tw = placed(L, [0, D, -0.578])
  cycladDoor(tw, -0.25, 0.085, 0.17)
  cycladWindow(tw, -0.38, 0.12, 0.036, 0.05, false)
  cycladWindow(tw, -0.38, 0.28, 0.036, 0.05, false)
  cycladWindow(tw, -0.25, 0.28, 0.045, 0.06)
  aegeanBelfry(placed(L, [-0.31, F, -0.76]))

  // ---- 桌椅、躺椅、陽傘 ----
  const cushion = retoken(L, { linen: 'rosePale' })
  for (const [x, z, a, y] of [[-1.1, -0.46, HALF, D], [-0.98, -0.46, HALF, D], [-0.3, -0.36, 0.5, D], [-0.3, -0.24, 0.5, D], [0.98, -0.65, HALF, E], [1.12, -0.65, HALF, E], [1.2, -0.42, HALF, E]]) sunbed(cushion, [x, z], -a, y)
  beachUmbrella(retoken(L, { rose: 'rosePale' }), [-0.19, -0.44], D, 1.15, 'blossom')
  beachUmbrella(retoken(L, { rose: 'rosePale' }), [1.31, -0.4], E, 1.15, 'blossom')
  beachUmbrella(retoken(L, { rose: 'rosePale' }), [-0.62, -1.32], F, 1.15, 'blossom')
  tavernaTable(L, [-0.62, -1.2], F, 0.1)
  tavernaTable(L, [-0.13, 0.24], B, 0)
  tavernaTable(L, [0.16, 0.26], B, 0.2)
  tavernaTable(L, [0.78, 0.2], B, 0.3)
  tavernaTable(L, [0.8, 0.02], B, -0.2)
  vinePergola(L, [-0.28, 0.27, 0.17, 0.36], B, 0.19, -1)

  // ---- 盆栽與橄欖樹 ----
  for (const [x, z, y, s] of [[-1.44, 0.02, D, 0.95], [-0.36, 0.52, B, 0.95], [-0.86, -1.42, F, 1.1], [0.27, -1.34, F, 0.95], [-1.28, 0.36, B, 0.75], [0.27, -0.32, E, 0.95]]) oliveTree(L, [x, z], y, s)
  const pots = (list, y) => list.forEach(([x, z, s, f]) => pottedPlant(placed(L, [0, y, 0]), [x, z], s, f))
  pots([[-0.56, 0.7, 0.9, 'bougain'], [0.03, 0.68, 0.9, null], [0.33, 0.69, 1.05, null], [0.67, 0.67, 0.9, null], [1.38, 0.8, 1, 'bougain']], Q)
  pots([[-0.86, 0.16, 0.85, null], [-1.07, 0.16, 0.85, 'bougain'], [-0.36, 0.17, 0.8, null], [0.86, 0.42, 0.85, 'bougain']], B)
  pots([[-0.13, -0.53, 0.85, null], [-0.95, -0.58, 0.8, null], [-0.42, -0.03, 0.8, 'bougain']], D)
  pots([[0.38, -0.55, 0.75, null], [0.74, -0.74, 0.85, 'bougain']], E)
  pots([[-1.05, -0.92, 0.8, 'bougain']], G)
  pots([[0.12, -0.94, 0.85, null], [-0.56, -0.86, 0.9, 'bougain'], [0.48, -0.88, 0.8, null]], F)
  for (const [x, z, y, s] of [[-1.57, -0.3, 0.545, 0.9], [-1.5, -1.45, 0.545, 1], [-1.3, 0.54, 0.305, 0.9], [-0.86, 0.6, 0.305, 0.8], [1.49, -0.1, 0.545, 0.9], [1.52, 0.2, 0.305, 0.8], [1.45, -0.62, 0.735, 0.7]]) fernBush(retoken(L, { palmLeaf: 'olive', palmLight: 'oliveLight', palmDeep: 'oliveDeep', fir: 'olive' }), [x, z], s, y)

  // ---- 旅客 ----
  traveler(L, [0.0, 0.84], Q, 0.6, ['aegeanBlue', 'linen', 'straw'])
  traveler(L, [0.33, 0.5], B, 2.6, ['linen', 'indigo', 'rose'])
  traveler(L, [0.24, -0.46], E, -0.5, ['rosePale', 'linen', 'cedar'])
  traveler(L, [-1.2, -0.76], G, 0.4, ['linen', 'aegeanBlue', 'rose'])
  people(L, [[-0.42, 0.78, Q], [0.6, 0.8, Q], [-0.25, -1.14, F]])
  gull(L, [1.12, 1.1, 0.95], 0.6)
  gull(L, [-0.95, 0.95, 0.9], -0.7)
}

// ---------- 瑞士式特色住宿（阿爾卑斯雪山木屋） ----------
// 把超出底座的點拉回底座邊緣（含圓角）
const clampInto = (M, R) => (x, z) => {
  const [cx, cz] = [Math.min(M - R, Math.max(R - M, x)), Math.min(M - R, Math.max(R - M, z))]
  const d = Math.hypot(x - cx, z - cz)
  return d <= R ? [x, z] : [cx + ((x - cx) * R) / d, cz + ((z - cz) * R) / d]
}
// 雪山：一圈圈往上收的斜切岩面，山頂與山腳積雪、中段露出岩石；inside 把山腳收在底座範圍內
function snowPeak(L, [x, z], y, r, h, seed, inside, { snow = 'snowField', rocks = ['alpRock', 'alpRockLight', 'alpRockDeep'], line = 0.56 } = {}) {
  const [N, K] = [34, 13]
  const at = (i, k) => {
    const a = ((i % N) / N) * Math.PI * 2
    const t = k / K
    const ridge = 0.17 * Math.sin(a * 3 + seed) + 0.12 * Math.sin(a * 5 + seed * 2.3 + t * 2.4) + 0.05 * Math.sin((i % N) * 12.9 + k * 7.7 + seed)
    const q = r * (1 - t) ** 1.12 * (1 + ridge * (1 - t * 0.35)) + (k === K ? 0 : 0.012)
    const [px, pz] = inside(x + Math.cos(a) * q, z + Math.sin(a) * q)
    return v3(px, y + h * t + (k && k < K ? h * 0.022 * Math.sin((i % N) * 5.3 + k * 3.1 + seed) : 0), pz)
  }
  const groups = new Map()
  const n = new Vector3()
  for (let k = 0; k < K; k += 1) for (let i = 0; i < N; i += 1) for (const tri of [[at(i, k), at(i + 1, k + 1), at(i + 1, k)], [at(i, k), at(i, k + 1), at(i + 1, k + 1)]]) {
    n.crossVectors(tri[1].clone().sub(tri[0]), tri[2].clone().sub(tri[0]))
    if (n.length() < 1e-7) continue
    n.normalize()
    const t = (k + 0.5) / K
    // 山頂的雪沿著溝谷往下延伸成一道道雪舌，山腳是連續的雪坡
    const a = (i / N) * Math.PI * 2
    const tongue = 0.2 * Math.max(0, Math.sin(a * 5 + seed * 1.7 + t * 1.5)) ** 2 + 0.03 * Math.sin(i * 2.1 + seed)
    const white = t > line + 0.06 - tongue * 1.7 || t < 0.1 + tongue * 0.35
    const token = white ? snow : rocks[n.y > 0.62 ? 1 : Math.sin(a * 7 + t * 5 + seed) > 0.35 ? 2 : 0]
    if (!groups.has(token)) groups.set(token, [])
    tri.forEach((p) => groups.get(token).push(p.x, p.y, p.z))
  }
  for (const [token, list] of groups) {
    const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(list, 3))
    g.computeVertexNormals()
    L.fine(g, token)
  }
}
// 積雪的窗台花箱：雪、綠葉與天竺葵
const alpFlowerBox = (F, x, y, w, z = 0.02) => {
  F.fine(box(w, 0.018, 0.022), 'logDeep', [x, y, z])
  const n = Math.round(w / 0.014)
  for (let i = 0; i < n; i += 1) F.fine(ball(0.0085, 6, 5), ['moss', 'berrySoft', 'snow', 'moss', 'rosePale'][(i * 3) % 5], [x - w / 2 + (w / n) * (i + 0.5), y + 0.012 + (i % 2) * 0.004, z + ((i % 3) - 1) * 0.004], [i, i, 0], [1.1, 0.8, 1])
}
// 木陽台：雕花欄板、上緣積雪、花箱
function alpBalcony(F, x, y, w, out = 0.1, { boxes = [] } = {}) {
  F.fine(box(w, 0.014, out), 'logDeep', [x, y - 0.004, out / 2])
  const n = Math.round(w / 0.022)
  for (let i = 0; i < n; i += 1) F.fine(box(0.0165, 0.056, 0.006), i % 2 ? 'logWood' : 'logLight', [x - w / 2 + (w / n) * (i + 0.5), y + 0.034, out - 0.006])
  for (const s of [-1, 1]) for (let k = 0; k < 4; k += 1) F.fine(box(0.006, 0.056, 0.0165), k % 2 ? 'logWood' : 'logLight', [x + s * (w / 2 - 0.004), y + 0.034, 0.012 + k * ((out - 0.02) / 3.5)])
  F.fine(box(w + 0.012, 0.009, 0.016), 'logLight', [x, y + 0.066, out - 0.006])
  F.fine(rbox(w + 0.008, 0.008, 0.013, 0.003), 'snow', [x, y + 0.073, out - 0.006])
  for (const s of [-1, 1]) F.fine(box(0.014, 0.009, out), 'logLight', [x + s * (w / 2 - 0.004), y + 0.066, out / 2])
  for (const s of [-1, 1]) F.strut([x + s * (w / 2 - 0.03), y - 0.07, 0.004], [x + s * (w / 2 - 0.03), y - 0.01, out - 0.02], 0.007, 'logDeep', false, 6)
  boxes.forEach((c) => alpFlowerBox(F, x + c, y + 0.05, 0.11, out + 0.008))
}
// 木屋：石基、白灰泥一樓、原木二樓、木板山牆與厚雪大屋頂；山牆正面朝自己的 +z、屋脊沿 z
function alpineChalet(L, [x, z], y, rotY, { w = 0.52, d = 0.54, h1 = 0.18, h2 = 0.18, rise = 0.17, attic = false, chimney = [0.12, -0.1], skis = true } = {}) {
  const T = placed(L, [x, y, z], rotY)
  const B = 0.035
  T.fine(box(w + 0.024, B + 0.1, d + 0.024), 'castleStoneDeep', [0, B / 2 - 0.05, 0])
  T.fine(box(w - 0.012, h1 + h2, d - 0.012), 'logDeep', [0, B + (h1 + h2) / 2, 0])
  const sides = [[0, w, 0, d / 2], [Math.PI, w, 0, -d / 2], [HALF, d, w / 2, 0], [-HALF, d, -w / 2, 0]]
  sides.forEach(([r, fw, px, pz]) => {
    const F = placed(T, [px, 0, pz], r)
    cobbleWall(placed(F, [0, -0.04, 0]), fw, B + 0.062, r)
    F.fine(box(fw, h1 - 0.022, 0.014), 'poolCoping', [0, B + 0.022 + (h1 - 0.022) / 2, -0.004])
    F.fine(box(fw + 0.02, 0.016, 0.022), 'logDeep', [0, B + h1, 0.002])
    const U = placed(F, [0, B + h1 + 0.006, 0])
    logWall(U, fw, h2 - 0.004)
    const front = r === 0
    const long = Math.abs(r) === HALF
    const cols = long ? [-d * 0.28, d * 0.02, d * 0.3] : [-w * 0.3, 0, w * 0.3]
    cols.forEach((c, i) => {
      if (front && i === 1) return
      lodgeWindow(F, c, B + 0.108, 0.062, 0.078)
      if (!front) lodgeWindow(U, c, 0.098, 0.062, 0.08)
      if (long) alpFlowerBox(U, c, 0.044, 0.09, 0.02)
    })
    if (long) return
    boardGable(placed(U, [0, h2 - 0.004, 0]), w / 2, rise, { truss: false })
    if (!front) return
    // 正面：拱花木門、二樓整排陽台、山牆小陽台
    F.fine(box(0.1, 0.152, 0.012), 'logLight', [0, B + 0.076, 0.004])
    F.fine(box(0.08, 0.142, 0.016), 'logWood', [0, B + 0.071, 0.004])
    F.fine(box(0.052, 0.045, 0.019), 'suiteLit', [0, B + 0.108, 0.004])
    F.fine(box(0.003, 0.045, 0.022), 'logDeep', [0, B + 0.108, 0.004])
    F.fine(ring(0.0165, 0.0055), 'moss', [0, B + 0.068, 0.016])
    F.fine(ball(0.005, 6, 4), 'carRed', [0, B + 0.051, 0.021])
    for (const s of [-1, 1]) F.fine(ball(0.0095, 8, 6), 'lamp', [s * 0.072, B + 0.13, 0.018])
    for (const c of [-w * 0.32, 0, w * 0.32]) {
      if (c) lodgeWindow(U, c, 0.1, 0.066, 0.088)
      else {
        U.fine(box(0.1, 0.145, 0.014), 'logDeep', [0, 0.078, 0.008])
        for (const s of [-1, 1]) U.fine(box(0.038, 0.125, 0.017), 'suiteLit', [s * 0.022, 0.076, 0.008])
        for (const s of [-1, 1]) U.fine(box(0.022, 0.14, 0.01), 'spruce', [s * 0.066, 0.078, 0.012])
      }
    }
    alpBalcony(placed(U, [0, 0.002, 0]), 0, 0, w + 0.05, 0.1, { boxes: [-w * 0.3, 0, w * 0.3] })
    const gy = B + h1 + h2
    if (attic) {
      for (const c of [-0.075, 0.075]) lodgeWindow(placed(F, [0, gy, 0]), c, 0.062, 0.062, 0.078)
      alpBalcony(placed(F, [0, gy - 0.005, 0]), 0, 0, 0.32, 0.075, { boxes: [-0.07, 0.07] })
    } else lodgeWindow(placed(F, [0, gy, 0]), 0, 0.064, 0.07, 0.066)
  })
  snowGable(placed(T, [0, B + h1 + h2 + 0.004, 0], HALF), [0, 0, 0], d, w, rise, { over: 0.105, eave: 0.095, snow: 0.05 })
  for (const s of [-1, 1]) icicles(placed(T, [s * (w / 2 + 0.094), B + h1 + h2 - 0.05, 0], s * HALF), d * 0.9, 0, 0)
  // 紅磚煙囪與炊煙
  const [cx, cz] = chimney
  const C = placed(T, [cx, B + h1 + h2 + rise * (1 - Math.abs(cx) / (w / 2)) - 0.02, cz])
  C.fine(box(0.064, 0.16, 0.064), 'hanokBrick', [0, 0.07, 0])
  for (let k = 0; k < 8; k += 1) C.fine(box(0.0665, 0.0022, 0.0665), 'jiufenBrickLight', [0, 0.004 + k * 0.018, 0])
  C.fine(box(0.078, 0.014, 0.078), 'jiufenBrick', [0, 0.154, 0])
  C.fine(rbox(0.076, 0.016, 0.076, 0.006), 'snow', [0, 0.167, 0])
  chimneySmoke(C, [0, 0.19, 0])
  if (skis) {
    // 靠在門邊牆上的滑雪板與長椅
    const S = placed(T, [w * 0.15, 0.012, d / 2 + 0.03])
    for (const [dx, t] of [[0, 'rose'], [0.017, 'rose'], [0.045, 'aegeanBlue'], [0.062, 'aegeanBlue']]) S.fine(rbox(0.0105, 0.15, 0.004, 0.0018), t, [dx, 0.075, 0], [-0.13, 0, 0.04])
  }
  withTag({ kind: 'prop' }, () => {
    const K = placed(T, [-w * 0.3, 0, d / 2 + 0.05])
    K.fine(box(0.11, 0.007, 0.034), 'logLight', [0, 0.032, 0])
    K.fine(box(0.11, 0.018, 0.006), 'logLight', [0, 0.056, -0.016])
    for (const s of [-1, 1]) K.fine(box(0.007, 0.05, 0.03), 'logDeep', [s * 0.045, 0.02, 0])
  })
  return T
}
// 纜車車廂：吊臂掛在鋼索上，圓角車廂與一圈玻璃窗；沿 curve 繞行
const alpGondola = tagged('prop', function alpGondola(L, curve, at, ms) {
  const p = curve.getPointAt(at)
  const V = L.rig([p.x, p.y, p.z], { type: 'track', curve, at, laps: 1, ms })
  V.fine(rbox(0.05, 0.012, 0.014, 0.004), 'graphite', [0, 0.002, 0])
  for (const dx of [-0.017, 0.017]) V.fine(cyl(0.007, 0.007, 0.008, 10).rotateX(HALF), 'steel', [dx, 0.007, 0])
  V.strut([0, 0, 0], [0, -0.05, 0], 0.0042, 'graphite', false, 6)
  V.fine(rbox(0.07, 0.008, 0.05, 0.003), 'graphite', [0, -0.052, 0])
  V.fine(rbox(0.112, 0.085, 0.082, 0.016), 'rosePale', [0, -0.099, 0])
  V.fine(rbox(0.104, 0.036, 0.086, 0.004), 'suiteLit', [0, -0.088, 0])
  V.fine(rbox(0.1155, 0.036, 0.068, 0.004), 'suiteLit', [0, -0.088, 0])
  for (const dx of [-0.053, -0.018, 0.018, 0.053]) V.fine(box(0.006, 0.04, 0.0885), 'rosePale', [dx, -0.088, 0])
  for (const dz of [0, -0.036, 0.036]) V.fine(box(0.1175, 0.04, 0.006), 'rosePale', [0, -0.088, dz])
  V.fine(box(0.116, 0.005, 0.0855), 'linen', [0, -0.122, 0])
  V.fine(rbox(0.1, 0.012, 0.07, 0.005), 'snow', [0, -0.055, 0])
})
// 纜車塔架：錐形鋼柱、橫臂與兩側滑輪組；top 為鋼索高度，cz 為兩條鋼索離中心的距離
function alpPylon(L, [x, z], y, top, cz) {
  const T = placed(L, [x, y, z])
  const h = top - y
  T.fine(cyl(0.03, 0.036, 0.02, 12), 'castleStone', [0, 0.004, 0])
  T.fine(cyl(0.0115, 0.0185, h - 0.02, 12), 'steel', [0, (h - 0.02) / 2, 0])
  T.fine(rbox(0.022, 0.016, cz * 2 + 0.07, 0.004), 'steel', [0, h - 0.028, 0])
  T.fine(rbox(0.03, 0.03, 0.03, 0.006), 'silver', [0, h - 0.026, 0])
  for (const s of [-1, 1]) {
    T.fine(rbox(0.09, 0.007, 0.01, 0.003), 'graphite', [0, h - 0.014, s * cz])
    for (const dx of [-0.034, 0, 0.034]) T.fine(cyl(0.0068, 0.0068, 0.01, 10).rotateX(HALF), 'steel', [dx, h - 0.0065, s * cz])
  }
  T.fine(rbox(0.026, 0.008, cz * 2 + 0.07, 0.003), 'snow', [0, h - 0.018, 0])
  for (let k = 0; k < 7; k += 1) T.fine(box(0.014, 0.003, 0.004), 'silver', [0.013, 0.05 + k * (h / 9), 0])
}
// 纜車站：架在木柱上的粉色站房，朝下坡的一面敞開讓車廂進出；車廂進出口朝自己的 −x
function alpStation(L, [x, z], y, floor, cable, { w = 0.34, d = 0.36, back = true } = {}) {
  const T = placed(L, [x, 0, z])
  T.fine(box(w, floor - y + 0.06, d), 'castleStone', [0, (floor + y - 0.06) / 2, 0])
  T.fine(box(w + 0.02, 0.014, d + 0.02), 'logWood', [0, floor, 0])
  const H = cable - floor + 0.075
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) T.fine(box(0.022, H, 0.022), 'logDeep', [sx * (w / 2 - 0.012), floor + H / 2, sz * (d / 2 - 0.012)])
  if (back) {
    // 後牆與兩側窗牆
    const wall = (F, fw) => {
      boardWall(F, fw, H, 'riadPink', 'riadRose')
      const n = Math.max(1, Math.round(fw / 0.11))
      for (let i = 0; i < n; i += 1) cottageWindow(F, -fw / 2 + (fw / n) * (i + 0.5), H * 0.55, 0.055, 0.075, 'logDeep')
    }
    wall(placed(T, [w / 2, floor, 0], HALF), d)
    wall(placed(T, [w * 0.12, floor, d / 2]), w * 0.7)
    wall(placed(T, [w * 0.12, floor, -d / 2], Math.PI), w * 0.7)
  }
  snowGable(T, [0, floor + H, 0], w, d, 0.12, { over: 0.05, eave: 0.045, snow: 0.04 })
  for (const s of [-1, 1]) T.fine(prism([[-d / 2, 0], [d / 2, 0], [0, 0.118]].map(([a, c]) => [a, -c]), 0.01).rotateX(HALF), 'riadPink', [s * (w / 2 - 0.006) - 0.004, floor + H, 0], [0, HALF, 0])
  // 迴轉大輪
  T.fine(cyl(0.062, 0.062, 0.008, 26), 'graphite', [w * 0.12, cable + 0.012, 0])
  T.fine(cyl(0.05, 0.05, 0.01, 26), 'steel', [w * 0.12, cable + 0.012, 0])
  T.fine(cyl(0.012, 0.012, 0.08, 10), 'graphite', [w * 0.12, cable + 0.045, 0])
}
// 登山路標：木柱上幾片箭頭牌，頂端積雪
const alpSign = tagged('prop', function alpSign(L, [x, z], y, turn = 0) {
  const S = placed(L, [x, y, z], turn)
  S.fine(cyl(0.0085, 0.01, 0.2, 8), 'logDeep', [0, 0.09, 0])
  for (const [dy, dir] of [[0.165, 1], [0.13, -1], [0.095, 1]]) {
    const s = new Shape().moveTo(-0.045, -0.013).lineTo(0.045, -0.013).lineTo(0.062, 0).lineTo(0.045, 0.013).lineTo(-0.045, 0.013).closePath()
    S.fine(new ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: false }), dir > 0 ? 'logLight' : 'bridgeWood', [dir * 0.014, dy, dir > 0 ? 0.008 : 0.016], [0, dir > 0 ? 0 : Math.PI, 0])
    for (let k = 0; k < 3; k += 1) S.fine(box(0.018, 0.003, 0.002), 'logDeep', [dir * 0.014 + (k - 1) * 0.024, dy, 0.0172])
  }
  S.fine(ball(0.0135, 9, 6), 'snow', [0, 0.192, 0], [0, 0, 0], [1.1, 0.7, 1.1])
})
// 腳踩滑雪板、手拿雪杖的旅人
function alpSkier(L, [x, z], y, rotY, colors) {
  winterFolk(L, [x, z], y + 0.004, rotY, colors)
  withTag({ kind: 'person' }, () => {
    const P = placed(L, [x, y, z], rotY)
    for (const s of [-1, 1]) {
      P.fine(rbox(0.0095, 0.004, 0.14, 0.0015), colors[2], [s * 0.012, 0.004, 0.012])
      P.fine(box(0.0095, 0.0035, 0.014), colors[2], [s * 0.012, 0.0085, 0.085], [-0.6, 0, 0])
      P.strut([s * 0.034, 0.002, 0.014], [s * 0.029, 0.082, 0.008], 0.0017, 'graphite', false, 5)
      P.fine(cyl(0.006, 0.006, 0.0015, 8), 'graphite', [s * 0.0335, 0.01, 0.0135])
    }
  })
}
// 插在雪地裡的一對雪鞋
const snowshoes = tagged('prop', function snowshoes(L, [x, z], y, turn = 0) {
  for (const s of [-1, 1]) {
    const S = placed(L, [x, y, z], turn)
    S.fine(new TorusGeometry(0.024, 0.0036, 6, 20), 'logWood', [s * 0.028, 0.06, 0], [-0.12, 0, s * 0.12], [1, 1.7, 1])
    for (let k = -2; k <= 2; k += 1) S.fine(box(0.04 - Math.abs(k) * 0.006, 0.0018, 0.0018), 'straw', [s * 0.028, 0.06 + k * 0.012, 0], [0, 0, s * 0.12])
    S.fine(box(0.0018, 0.066, 0.0018), 'straw', [s * 0.028, 0.06, 0], [0, 0, s * 0.12])
  }
})

// 瑞士式特色住宿：雪山、纜車、原木小屋與結冰的溪流
function alpineVillage(b) {
  const L = unlined(plinth(b, '瑞士式特色住宿', 3.6, 1.4, { ornate: 0 }))
  b.outline = 'soft'
  const [M, R, Y] = [1.74, 0.34, 0.15]
  const river = smoothLine([[0.42, 0, -0.34], [0.32, 0, -0.08], [0.24, 0, 0.18], [0.36, 0, 0.5], [0.42, 0, 0.8], [0.34, 0, 1.08], [0.24, 0, 1.36], [0.3, 0, 1.78]], 70).map((p) => [p.x, p.z])
  const roads = [
    [[-0.62, 1.8], [-0.56, 1.4], [-0.36, 1.06], [-0.14, 0.84], [0.1, 0.8]],
    [[0.72, 0.78], [0.86, 0.66], [0.84, 0.42], [0.72, 0.16], [0.66, -0.12]],
    [[-0.36, 1.06], [-0.5, 0.72], [-0.72, 0.42], [-0.86, 0.28]],
    [[0.86, 0.66], [0.84, 0.98]],
  ].map((list) => smoothLine(list.map(([x, z]) => [x, 0, z]), 26).map((p) => [p.x, p.z]))
  const dist = (list) => (x, z) => list.reduce((m, [px, pz]) => Math.min(m, Math.hypot(px - x, pz - z)), 9)
  const nearRiver = dist(river)
  const nearRoad = dist(roads.flat())
  // [x, z, 半徑, 高度]：房子、塔架與橋頭的平地
  const flats = [[-0.86, -0.42, 0.62, Y + 0.02], [0.12, -1.0, 0.44, 0.36], [1.24, 0.26, 0.36, 0.3], [1.2, 1.02, 0.42, 0.2], [1.46, -0.5, 0.25, 0.74], [-0.24, 0.44, 0.24, Y], [-0.1, -0.52, 0.17, 0.19]]
  const slope = (x, z) => {
    let y = Y + 0.02 * Math.sin(x * 2.3 + 0.4) * Math.cos(z * 2.1) + 0.01 * Math.sin(x * 5.1 - z * 4.3)
    y += 0.3 * ramp(-0.35, -1.35, z) + 0.62 * ramp(0.42, 1.5, x) * ramp(0.2, -0.36, z) * (1 - 0.75 * ramp(-0.8, -1.3, z)) + 0.12 * ramp(0.7, 1.4, x) * ramp(1.5, 0.2, z)
    return y
  }
  const towers = [0.5, 1.02].map((x) => [x, -0.52, 0.055, slope(x, -0.52)])
  const height = (x, z) => {
    let y = slope(x, z)
    for (const [fx, fz, r, level] of [...flats, ...towers]) {
      const k = 1 - ramp(r, r + 0.17, Math.hypot(x - fx, z - fz))
      y = y * (1 - k) + level * k
    }
    const d = nearRoad(x, z)
    y -= 0.01 * (1 - ramp(0.05, 0.11, d))
    const w = nearRiver(x, z)
    const bed = 0.045
    const k = 1 - ramp(0.09, 0.2, w)
    return y * (1 - k) + bed * k
  }
  const speck = (x, z) => Math.sin(x * 43 + z * 17) * 0.01 + Math.sin(z * 57 - x * 23) * 0.009
  const steep = (x, z) => Math.hypot(height(x + 0.025, z) - height(x - 0.025, z), height(x, z + 0.025) - height(x, z - 0.025)) / 0.05
  terrain(L, { M, R, N: 116, height, base: 'snowField', zones: [
    ['alpRock', (x, z) => (x > 0.75 && z < 0.7 ? steep(x, z) - 1.35 + speck(x, z) * 9 : -1)],
    ['snowTrack', (x, z) => 0.009 - Math.abs(nearRoad(x, z) - 0.035) + speck(x, z) * 0.3],
    ['snowPacked', (x, z) => 0.072 - nearRoad(x, z) + speck(x, z)],
  ] })
  terrainSides(L, { M, R, height, strata: [['snowShadow', (x, z, y, u) => y * 0.36 + Math.sin(u * 6) * 0.012], ['snowShade', (x, z, y, u) => y * 0.74 + Math.sin(u * 4 + 1) * 0.012], ['snowField', () => 9]] })
  const O = (x, z, dy = 0) => height(x, z) + dy

  // ---- 結冰的溪流：清淺溪水、岸邊浮冰與圓石 ----
  const W = 0.092
  const bank = (o) => river.map(([x, z], i) => {
    const [a, c] = [river[Math.max(0, i - 1)], river[Math.min(river.length - 1, i + 1)]]
    const len = Math.hypot(c[0] - a[0], c[1] - a[1])
    return [x + (-(c[1] - a[1]) / len) * o, Math.min(M - 0.002, z + ((c[0] - a[0]) / len) * o)]
  })
  L.fine(flatSlab([...bank(0.155), ...bank(-0.155).reverse()], W), 'basin')
  river.forEach(([x, z], i) => {
    if (i % 3 || z > 1.68 || i < 3) return
    for (const s of [-1, 1]) {
      const [px, pz] = bank(s * (0.1 + (i % 4) * 0.01))[i]
      L.fine(polyPrism(6, 0.05 + (i % 5) * 0.008, 0.006), i % 2 ? 'iceBlue' : 'snow', [px, W, pz], [0, i, 0], [1, 1, 1.5])
    }
  })
  for (const [i, o, r] of [[16, 0.07, 0.04], [19, -0.08, 0.034], [27, 0.09, 0.036], [48, -0.06, 0.046], [51, 0.05, 0.036], [55, -0.02, 0.03], [58, 0.09, 0.044]]) {
    const [x, z] = bank(o)[i]
    crag(L, [x, z], W - 0.02, r, i, ['alpRockLight', 'taihu', 'alpRock'])
    L.fine(ball(r * 0.95, 12, 6), 'snow', [x, W - 0.02 + r * 0.98, z], [0, i, 0], [1.05, 0.34, 0.95])
  }

  // ---- 雪山 ----
  const inside = clampInto(M - 0.004, R)
  snowPeak(L, [-0.42, -1.4], 0.28, 0.46, 0.8, 1.4, inside)
  snowPeak(L, [0.92, -1.36], 0.3, 0.68, 1.2, 4.2, inside)
  snowPeak(L, [1.5, -1.12], 0.4, 0.42, 0.85, 7.7, inside)
  snowPeak(L, [-1.3, -1.44], 0.3, 0.36, 0.34, 2.6, inside, { line: 0.5 })

  // ---- 木屋 ----
  const A = alpineChalet(L, [-0.84, -0.42], Y + 0.02, 0, { w: 0.68, d: 0.68, h1: 0.2, h2: 0.19, rise: 0.21, attic: true, chimney: [-0.17, -0.04] })
  // 大木屋左側的石造側屋
  const S = placed(A, [-0.44, 0, 0.1])
  S.fine(box(0.2, 0.18, 0.36), 'castleStoneDeep', [0, 0.05, 0])
  for (const [r, fw, px, pz] of [[0, 0.2, 0, 0.18], [Math.PI, 0.2, 0, -0.18], [-HALF, 0.36, -0.1, 0]]) cobbleWall(placed(S, [px, -0.03, pz], r), fw, 0.17, r + 2)
  lodgeWindow(placed(S, [-0.1, 0, 0], -HALF), 0.07, 0.075, 0.06, 0.06, false)
  lodgeDoor(placed(S, [0, 0, 0.184]), 0.0, 0.115)
  const lean = new Shape().moveTo(-0.15, -0.016).lineTo(0.12, 0.092).lineTo(0.12, 0.106).lineTo(-0.15, -0.002).closePath()
  S.fine(new ExtrudeGeometry(lean, { depth: 0.44, bevelEnabled: false }), 'logDeep', [0, 0.14, -0.22])
  const cover = new Shape().moveTo(-0.15, -0.002).quadraticCurveTo(-0.16, 0.036, -0.12, 0.046).lineTo(0.11, 0.142).lineTo(0.11, 0.1).closePath()
  S.fine(new ExtrudeGeometry(cover, { depth: 0.41, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.004, bevelSegments: 3 }), 'snow', [0, 0.14, -0.205])
  alpineChalet(L, [0.12, -1.0], 0.355, 0.12, { w: 0.5, d: 0.44, h1: 0.16, h2: 0.16, rise: 0.15, chimney: [-0.1, 0.0] })
  alpineChalet(L, [1.24, 0.26], 0.295, -0.95, { w: 0.44, d: 0.42, h1: 0.155, h2: 0.155, rise: 0.14, chimney: [0.1, -0.02] })
  const D = alpineChalet(L, [1.2, 1.02], 0.195, -0.75, { w: 0.48, d: 0.46, h1: 0.16, h2: 0.16, rise: 0.15, chimney: [0.1, 0.02] })
  // 右前木屋旁的柴房
  const K = placed(D, [0.33, 0, 0.02])
  K.fine(box(0.16, 0.16, 0.24), 'logDeep', [0, 0.05, 0])
  for (const [r, fw, px, pz] of [[0, 0.16, 0, 0.12], [Math.PI, 0.16, 0, -0.12], [HALF, 0.24, 0.08, 0]]) boardWall(placed(K, [px, -0.03, pz], r), fw, 0.165, 'logWood', 'logDeep')
  lodgeDoor(placed(K, [0, 0, 0.124]), 0, 0.105, 'logDeep')
  snowGable(placed(K, [0, 0.135, 0], HALF), [0, 0, 0], 0.24, 0.17, 0.05, { over: 0.03, eave: 0.03, snow: 0.032 })

  // ---- 纜車：兩座車站、兩座塔架、繞行的鋼索與四節車廂 ----
  const CZ = 0.072
  const cz0 = -0.52
  const low = [-0.1, 0.5]
  const high = [1.44, 1.0]
  const yOf = (x) => low[1] + ((high[1] - low[1]) * (x - low[0])) / (high[0] - low[0])
  const loop = []
  for (let i = 0; i <= 12; i += 1) loop.push(v3(low[0] + ((high[0] - low[0]) * i) / 12, yOf(low[0] + ((high[0] - low[0]) * i) / 12), cz0 + CZ))
  for (let i = 1; i < 6; i += 1) { const a = (i / 6) * Math.PI; loop.push(v3(high[0] + Math.sin(a) * CZ, high[1], cz0 + Math.cos(a) * CZ)) }
  for (let i = 12; i >= 0; i -= 1) loop.push(v3(low[0] + ((high[0] - low[0]) * i) / 12, yOf(low[0] + ((high[0] - low[0]) * i) / 12), cz0 - CZ))
  for (let i = 1; i < 6; i += 1) { const a = (i / 6) * Math.PI; loop.push(v3(low[0] - Math.sin(a) * CZ, low[1], cz0 - Math.cos(a) * CZ)) }
  const cable = new CatmullRomCurve3(loop, true, 'centripetal')
  L.fine(taperTube(cable.getSpacedPoints(110), () => 0.0032, { sides: 5 }), 'graphite')
  for (const at of [0.09, 0.34, 0.59, 0.84]) alpGondola(L, cable, at, 46000)
  for (const x of [0.5, 1.02]) alpPylon(L, [x, cz0], O(x, cz0), yOf(x), CZ)
  alpStation(L, [1.44, cz0], 0.72, 0.79, high[1], { w: 0.32, d: 0.36 })
  alpStation(L, [-0.1, cz0], 0.17, 0.27, low[1], { w: 0.28, d: 0.34, back: false })

  // ---- 木拱橋 ----
  taikoBridge(L, [0.41, 0.79], 0.52, 0.17, 0.145, 0.09)
  for (const s of [-1, 1]) for (let i = 0; i < 9; i += 1) {
    const t = (i + 0.5) / 9
    L.fine(rbox(0.05, 0.007, 0.011, 0.003), 'snow', [0.41 - 0.26 + 0.52 * t, 0.145 + 0.36 * t * (1 - t) + 0.0745, 0.79 + s * 0.081], [0, 0, Math.atan2(0.36 * (1 - 2 * t), 0.52)])
  }

  // ---- 營火與木長椅 ----
  const FY = Y
  desertFire(L, [-0.22, 0.42], FY, 0)
  for (let i = 0; i < 12; i += 1) L.fine(ball(0.018, 7, 5), i % 2 ? 'castleStone' : 'castleStoneDeep', [-0.22 + Math.cos(i * 0.5236) * 0.064, FY + 0.01, 0.42 + Math.sin(i * 0.5236) * 0.064], [i, i, 0], [1.1, 0.8, 1])
  const settle = tagged('prop', (x, z, a) => {
    const T = placed(L, [x, O(x, z, -0.002), z], a)
    T.fine(box(0.15, 0.008, 0.042), 'logLight', [0, 0.035, 0])
    for (const dy of [0.052, 0.07]) T.fine(box(0.15, 0.012, 0.007), 'logWood', [0, dy, -0.024], [-0.1, 0, 0])
    for (const s of [-1, 1]) T.fine(box(0.009, 0.076, 0.04), 'logDeep', [s * 0.066, 0.034, -0.008])
    T.fine(rbox(0.05, 0.008, 0.04, 0.003), 'rosePale', [0.02, 0.042, 0])
  })
  settle(-0.22, 0.24, 0)
  settle(-0.04, 0.44, -HALF)
  settle(-0.4, 0.46, HALF)
  settle(-0.24, 0.62, Math.PI)

  // ---- 圍欄、石矮牆、路標、滑雪客 ----
  railFence(L, [[-1.5, 0.56], [-1.3, 0.78], [-1.0, 0.92], [-0.7, 0.98]], height, { h: 0.1, gap: 0.16 })
  railFence(L, [[0.02, 0.02], [0.06, 0.3], [0.1, 0.56]], height, { h: 0.09, gap: 0.14 })
  railFence(L, [[0.02, 1.0], [0.02, 1.26]], height, { h: 0.09, gap: 0.13 })
  railFence(L, [[0.52, 0.1], [0.56, 0.34], [0.62, 0.56]], height, { h: 0.09, gap: 0.13 })
  railFence(L, [[-0.24, -0.84], [-0.2, -0.72], [0.08, -0.7]], height, { h: 0.08, gap: 0.12 })
  railFence(L, [[0.76, 1.56], [1.1, 1.62], [1.4, 1.54]], height, { h: 0.1, gap: 0.16 })
  const wall = (points, h) => points.slice(1).forEach(([x2, z2], i) => {
    const [x1, z1] = points[i]
    const w = Math.hypot(x2 - x1, z2 - z1)
    const F = placed(L, [(x1 + x2) / 2, Math.min(O(x1, z1), O(x2, z2)) - 0.02, (z1 + z2) / 2], -Math.atan2(z2 - z1, x2 - x1))
    F.fine(box(w, h, 0.05), 'castleStoneDeep', [0, h / 2, -0.03])
    cobbleWall(F, w + 0.01, h, x1 * 9)
    F.fine(rbox(w + 0.03, 0.022, 0.072, 0.009), 'snow', [0, h + 0.004, -0.024])
  })
  wall([[-1.34, 0.98], [-1.06, 1.12], [-0.76, 1.16]], 0.085)
  wall([[0.62, 0.0], [0.62, 0.2]], 0.07)
  alpSign(L, [-0.88, 1.42], O(-0.88, 1.42), 0.2)
  alpSign(L, [0.68, 1.24], O(0.68, 1.24), -0.25)
  alpSkier(L, [-1.06, 0.4], O(-1.06, 0.4), 0.3, ['kayakPink', 'indigo', 'truckTeal'])
  alpSkier(L, [-0.9, 0.52], O(-0.9, 0.52), -0.3, ['truckBlue', 'graphite', 'rose'])
  snowshoes(L, [-0.62, 0.76], O(-0.62, 0.76, -0.012), 0.2)
  winterFolk(L, [-0.3, 0.98], O(-0.3, 0.98, 0.004), 0.9, ['ginkgo', 'graphite', 'carRed'])
  winterFolk(L, [0.8, 0.72], O(0.8, 0.72, 0.004), -0.9, ['spruce', 'indigo', 'linen'])
  woodenSled(L, [-1.32, 0.36], O(-1.32, 0.36, 0.002), 0.5)
  woodPile(placed(L, [0, O(0.4, -0.72, -0.004), 0]), [0.4, -0.72], 0.1)
  for (const [x, z, h] of [[-0.42, 0.84, 0.19], [0.7, 0.62, 0.19]]) parkLamp(retoken(placed(L, [0, O(x, z), 0]), { parkIron: 'logDeep' }), [x, z], h)

  // ---- 積雪雲杉、雪岩、枯枝、雪堆 ----
  for (const [x, z, s] of [[-1.6, -0.98, 0.95], [-1.42, -1.14, 1.1], [-1.62, -0.6, 0.85], [-1.6, -0.16, 1.05], [-1.62, 0.2, 0.75], [-1.0, -0.94, 0.6], [-0.36, -0.92, 0.5], [0.58, -0.7, 0.42], [0.74, -0.62, 0.45], [0.72, -0.34, 0.45], [0.76, -0.2, 0.6], [0.92, 0.0, 0.52], [1.6, 0.6, 0.95], [1.6, 0.76, 0.7], [1.62, 1.36, 0.9], [-0.24, 1.32, 0.72], [-1.56, 1.22, 0.7]]) snowFir(L, [x, z], O(x, z, -0.01), s)
  for (const [x, z, r, k] of [[-0.96, 1.28, 0.06, 1], [-0.68, 1.3, 0.042, 2], [0.62, 1.4, 0.06, 3], [0.72, 1.44, 0.04, 4], [-1.5, 0.98, 0.05, 5], [0.9, -0.36, 0.05, 6], [1.62, -0.12, 0.07, 7], [1.5, -0.02, 0.05, 8]]) {
    crag(L, [x, z], O(x, z, -0.012), r, k, ['alpRockLight', 'taihu', 'alpRock'])
    L.fine(ball(r * 0.95, 12, 6), 'snow', [x, O(x, z, r * 0.94), z], [0, k, 0], [1.05, 0.36, 0.95])
  }
  for (const [x, z, s] of [[-1.46, 0.7, 0.9], [-0.06, 1.5, 1], [0.8, 1.38, 0.9], [-0.52, 1.52, 0.8], [0.66, 0.92, 0.7], [-1.2, 1.42, 1]]) bareShrub(L, [x, z], O(x, z, -0.004), s)
  for (const [x, z, r] of [[-1.3, 1.56, 0.09], [-0.32, 1.6, 0.08], [0.94, 1.44, 0.07], [-0.48, -0.86, 0.07], [0.5, -0.5, 0.07]]) L.fine(ball(r, 14, 8), 'snow', [x, O(x, z, -r * 0.1), z], [0, r * 90, 0], [1.35, 0.42, 1])
}

// ---------- 中南美式特色住宿（殖民風彩色莊園） ----------
// 圓拱廊：石柱撐起一排半圓拱，拱上的牆面為 wall 色；spring 為柱高、h 為牆頂
function haciendaArcade(F, w, n, h, spring, { wall = 'andeanYellow', stone = 'poolCoping', depth = 0.034 } = {}) {
  const bw = w / n
  const r = bw / 2 - 0.017
  for (let i = 0; i < n; i += 1) {
    const s = new Shape().moveTo(-bw / 2, spring).lineTo(-r, spring)
    s.absarc(0, spring, r, Math.PI, 0, true).lineTo(bw / 2, spring).lineTo(bw / 2, h).lineTo(-bw / 2, h).closePath()
    const x = -w / 2 + bw * (i + 0.5)
    F.fine(new ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 14 }), wall, [x, 0, -depth / 2])
    const rim = Array.from({ length: 13 }, (_, k) => v3(x + Math.cos((k / 12) * Math.PI) * (r + 0.004), spring + Math.sin((k / 12) * Math.PI) * (r + 0.004), depth / 2))
    F.fine(taperTube(rim, () => 0.005, { sides: 5 }), stone)
  }
  for (let i = 0; i <= n; i += 1) {
    const x = -w / 2 + bw * i
    F.fine(cyl(0.0135, 0.0155, spring - 0.012, 12), stone, [x, (spring - 0.012) / 2, 0])
    F.fine(rbox(0.04, 0.014, 0.04, 0.003), stone, [x, 0.007, 0])
    F.fine(rbox(0.04, 0.014, 0.04, 0.003), stone, [x, spring - 0.007, 0])
  }
}
// 莊園窗：石框、深木窗扇與暖光；balcony 為鐵花小陽台＋花箱、grille 為鐵窗花、awning 為布遮陽
function haciendaWindow(F, x, y, w, h, { balcony = false, grille = false, awning = null, stone = 'poolCoping' } = {}) {
  F.fine(box(w + 0.026, h + 0.022, 0.012), stone, [x, y + h / 2, 0.002])
  F.fine(box(w + 0.038, 0.009, 0.02), stone, [x, y + h + 0.013, 0.004])
  F.fine(box(w, h, 0.0145), 'cedarDeep', [x, y + h / 2, 0.002])
  for (const s of [-1, 1]) for (const [t, k] of [[0.28, 0.4], [0.74, 0.34]]) F.fine(box(w / 2 - 0.012, h * k, 0.0165), 'suiteLit', [x + s * (w / 4), y + h * t, 0.002])
  if (grille) {
    for (let i = 0; i < 5; i += 1) F.fine(box(0.0022, h + 0.004, 0.0022), 'bronzeDeep', [x - w / 2 + (w / 4) * i, y + h / 2, 0.018])
    for (const t of [0.06, 0.36, 0.66, 0.94]) F.fine(box(w + 0.004, 0.0022, 0.0022), 'bronzeDeep', [x, y + h * t, 0.018])
  }
  if (balcony) {
    const bw = w + 0.06
    F.fine(rbox(bw, 0.01, 0.05, 0.003), stone, [x, y - 0.004, 0.026])
    for (const dy of [0.012, 0.05]) {
      F.fine(box(bw, 0.003, 0.003), 'bronzeDeep', [x, y + dy, 0.048])
      for (const s of [-1, 1]) F.fine(box(0.003, 0.003, 0.046), 'bronzeDeep', [x + s * bw / 2, y + dy, 0.025])
    }
    for (let i = 0; i <= 9; i += 1) F.fine(box(0.0022, 0.048, 0.0022), 'bronzeDeep', [x - bw / 2 + (bw / 9) * i, y + 0.026, 0.048])
    for (let i = 0; i < 7; i += 1) F.fine(ball(0.0085, 6, 5), ['moss', 'bougainLight', 'palmLeaf', 'bougain'][i % 4], [x - bw / 2 + (bw / 7) * (i + 0.5), y + 0.05 + (i % 2) * 0.004, 0.054], [i, i, 0], [1.1, 0.85, 1])
  }
  if (awning) {
    const s = new Shape().moveTo(0, 0).lineTo(0.05, -0.04).lineTo(0.05, -0.05).lineTo(0.046, -0.05).lineTo(0, -0.01).closePath()
    F.fine(new ExtrudeGeometry(s, { depth: w + 0.02, bevelEnabled: false }).rotateY(-HALF), awning, [x + (w + 0.02) / 2, y + h + 0.02, 0.006])
  }
}
// 拱頂木門
function haciendaDoor(F, x, w = 0.09, h = 0.17, stone = 'poolCoping') {
  F.fine(archPane(w + 0.03, h + 0.016, 0.01), stone, [x, 0, 0])
  F.fine(archPane(w, h, 0.014), 'cedar', [x, 0, 0])
  for (let i = -2; i <= 2; i += 1) F.fine(box(0.0024, h - 0.04 - Math.abs(i) * 0.006, 0.002), 'cedarDeep', [x + i * (w / 5.4), (h - 0.04) / 2, 0.0145])
  for (const dy of [0.03, 0.09]) F.fine(box(w - 0.006, 0.006, 0.0025), 'bronzeDeep', [x, dy, 0.015])
  F.fine(ball(0.0045, 6, 4), 'gilt', [x + w * 0.28, 0.066, 0.017])
}
const haciendaLamp = (F, x, y) => {
  F.strut([x, y + 0.014, 0], [x, y + 0.018, 0.022], 0.002, 'bronzeDeep', false, 5)
  F.fine(rbox(0.013, 0.02, 0.013, 0.003), 'lamp', [x, y, 0.022])
  F.fine(cone(0.0115, 0.01, 6), 'bronzeDeep', [x, y + 0.015, 0.022])
}
// 陶瓦屋頂（兩坡）與白石簷口；wall 為山牆色
const terraRoof = (T, [x, y, z], w, d, h, wall, { over = 0.05, side = 0.025 } = {}) => {
  const drop = (h * over) / (d / 2)
  withTiles('terra', 'terraDeep', () => tiledGable(T, [x, y - drop + 0.012, z], w + side * 2, d + over * 2, h + drop, 0.036, false))
  const face = new Shape().moveTo(-d / 2, -0.01).lineTo(d / 2, -0.01).lineTo(d / 2, 0.004).lineTo(0, h).lineTo(-d / 2, 0.004).closePath()
  T.fine(new ExtrudeGeometry(face, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(HALF), wall, [x, y, z])
}
// 四面平直的陶瓦尖頂（鐘樓）：每面一排排筒瓦、四條屋脊
function terraSpire(T, [x, y, z], r, h) {
  T.fine(polyPrism(4, r, h, 0.004), 'terraDeep', [x, y + h / 2, z])
  T.fine(rbox(r * 2 + 0.006, 0.014, r * 2 + 0.006, 0.004), 'terraDeep', [x, y + 0.002, z])
  for (let k = 0; k < 4; k += 1) {
    const F = placed(T, [x, y, z], k * HALF)
    const n = Math.round((r * 2) / 0.03)
    for (let i = 0; i < n; i += 1) {
      const c = -r + ((r * 2) / n) * (i + 0.5)
      const top = 1 - Math.abs(c) / r
      for (let q = 0; q < 3; q += 1) F.strut([c, h * top * (q / 3) + 0.004, r * (1 - top * (q / 3)) + 0.004], [c, h * top * ((q + 1) / 3) + 0.001, r * (1 - top * ((q + 1) / 3)) + 0.001], 0.0105, (i + q) % 4 ? 'terra' : 'terraLight', false, 7)
    }
    F.strut([r, 0.006, r], [0, h + 0.004, 0], 0.0105, 'terraDeep', false, 7)
  }
}
// 花圃：沿折線種滿高低錯落的綠葉與花
function lushBed(L, points, y, w = 0.06, flowers = ['bougain', 'parkButter', 'jacarandaLight']) {
  const line = smoothLine(points.map(([x, z]) => [x, 0, z]), 120)
  const total = line.reduce((s, p, i) => (i ? s + p.distanceTo(line[i - 1]) : 0), 0)
  const n = Math.round(total / 0.052)
  for (let i = 0; i < n; i += 1) {
    const p = line[Math.min(119, Math.round((i / Math.max(1, n - 1)) * 119))]
    const side = ((i % 3) - 1) * w * 0.35
    foliage(L, [p.x + side * 0.7, y + 0.012 + (i % 4) * 0.008, p.z + side], [w * 0.55, 0.018, w * 0.55], 8, 0.0165, ['parkLeaf', 'moss', 'parkLeafDeep', 'palmLeaf'], i * 3 + 1)
    foliage(L, [p.x + side * 0.7, y + 0.032 + (i % 4) * 0.008, p.z + side], [w * 0.5, 0.012, w * 0.5], 4, 0.0095, [flowers[i % flowers.length], 'moss', flowers[(i + 1) % flowers.length]], i * 5 + 2)
  }
}
// 石欄杆段＋陶盆花
function terraceRail(L, p, q, y, h = 0.06) {
  stoneBalusters(retoken(L, { lutetiaLight: 'poolCoping' }), p, q, y, h)
}
// 花樹：藍花楹（紫）、橘子樹（綠葉掛滿橘子）
const orangeTree = tagged('prop', function orangeTree(L, [x, z], y, s = 1) {
  const T = placed(L, [x, y, z], x * 4)
  T.fine(taperTube(smoothLine([[0, 0, 0], [0.005 * s, 0.06 * s, 0], [0, 0.12 * s, 0]], 5), (t) => (0.0095 - 0.003 * t) * s, { sides: 6 }), 'bark')
  T.fine(ball(0.074 * s, 14, 10), 'parkLeafDeep', [0, 0.17 * s, 0], [0, 0, 0], [1, 0.95, 1])
  for (let i = 0; i < 74; i += 1) {
    const a = i * 2.39996
    const e = Math.acos(1 - (1.75 * (i + 0.5)) / 74)
    const r = 0.076 * s
    T.fine(ball((0.0145 + (i % 3) * 0.002) * s, 6, 5), ['parkLeaf', 'palmLeaf', 'parkLeafDeep'][i % 3], [Math.sin(e) * Math.cos(a) * r, 0.17 * s + Math.cos(e) * r * 0.95, Math.sin(e) * Math.sin(a) * r], [i, a, 0], [1.1, 0.75, 1.1])
    if (i % 5 === 1) T.fine(ball(0.0095 * s, 8, 6), 'kayakOrange', [Math.sin(e) * Math.cos(a + 0.2) * r * 1.13, 0.166 * s + Math.cos(e) * r * 1.05, Math.sin(e) * Math.sin(a + 0.2) * r * 1.13])
  }
})
// 銀綠色大龍舌蘭
const bigAgave = tagged('prop', function bigAgave(L, [x, z], y, s = 1) {
  for (let i = 0; i < 17; i += 1) {
    const ring2 = i < 9
    L.fine(leafBlade((ring2 ? 0.088 : 0.07) * s, 0.026 * s, { rise: ring2 ? 0.62 : 1.25, droop: ring2 ? 0.2 : 0.12, segments: 4 }), ['agaveBlue', 'agaveLight', 'agaveBlue'][i % 3], [x, y + 0.004, z], [0, i * 2.4 + x * 7, 0])
  }
})
// 吊床：兩端收束、中間下垂的布面與流蘇
function hammock(L, [x1, y, z1], [x2, , z2], token) {
  withTag({ kind: 'prop' }, () => {
    const w = Math.hypot(x2 - x1, z2 - z1)
    const F = placed(L, [(x1 + x2) / 2, y, (z1 + z2) / 2], -Math.atan2(z2 - z1, x2 - x1))
    const sag = (t) => -0.075 * (1 - (2 * t - 1) ** 2)
    for (let i = 0; i < 12; i += 1) {
      const [a, b] = [i / 12, (i + 1) / 12]
      if (a < 0.16 || b > 0.85) continue
      const m = (a + b) / 2
      const half = 0.028 * Math.sin(((m - 0.12) / 0.76) * Math.PI) ** 0.5
      F.fine(box(w / 12 + 0.003, 0.0035, half * 2), i % 3 === 1 ? 'linen' : token, [w * (m - 0.5), sag(m), 0], [0, 0, Math.atan2(sag(b) - sag(a), w / 12)])
      if (i % 2) for (const s of [-1, 1]) F.fine(box(0.012, 0.011, 0.0015), 'linen', [w * (m - 0.5), sag(m) - 0.006, s * half])
    }
    for (const s of [-1, 1]) for (const c of [-0.018, 0, 0.018]) F.strut([s * w * 0.5, 0, 0], [s * w * 0.33, sag(0.17), c], 0.0014, 'straw', false, 4)
  })
}

// 中南美式特色住宿：彩色牆面、陶瓦屋頂、拱廊中庭、噴泉與花園泳池
function andeanHacienda(b) {
  const L = unlined(plinth(b, '中南美式特色住宿', 3.6, 1.4, { ornate: 0 }))
  b.outline = 'soft'
  const [M, G, C] = [1.74, 0.03, 0.085] // 底座半寬、地面、中庭高度

  // ---- 地面：草坪、環繞兩側的卵石街道、石板人行邊 ----
  L.fine(roundedSlab(M * 2, 0.34, G), 'parkLawn')
  const roadShape = [[-M, -1.4], [-1.66, -1.66], [-0.98, -1.7], [-0.98, -0.62], [-1.18, -0.56], [-1.16, 1.02], [-1.06, 1.3], [-0.78, 1.42], [0.3, 1.42], [0.31, 1.27], [0.59, 1.27], [0.6, M], [-1.4, M], [-1.64, 1.64], [-M, 1.4]]
  const onRoad = insideOf(roadShape)
  const road = (x, z) => (onRoad(x, z) && !(x > -1.6 && x < -1.0 && z > -1.38 && z < -0.72)) || (x > -1.2 && x < -0.96 && Math.abs(z + 0.36) < 0.12)
  L.fine(flatSlab(roadShape, 0.004), 'cobbleGap', [0, G - 0.001, 0])
  L.fine(box(0.24, 0.004, 0.26), 'cobbleGap', [-1.08, G + 0.001, -0.36])
  flagstones(retoken(L, { flagstone: 'cobbleGrey', taihu: 'cobbleWarm', rockLight: 'cobbleLight' }), road, [-1.72, 0.62, -1.68, 1.72], G + 0.002, 0.054)
  // 路緣石
  const curb = (list) => {
    const line = smoothLine(list.map(([x, z]) => [x, 0, z]), 200)
    let last = line[0]
    line.forEach((p) => {
      if (p.distanceTo(last) < 0.062) return
      L.fine(rbox(0.056, 0.018, 0.022, 0.004), 'cobbleLight', [(p.x + last.x) / 2, G + 0.005, (p.z + last.z) / 2], [0, -Math.atan2(p.z - last.z, p.x - last.x), 0])
      last = p
    })
  }
  curb([[-1.17, -0.2], [-1.165, 0.5], [-1.15, 1.0], [-1.05, 1.27], [-0.78, 1.4], [-0.3, 1.42], [0.28, 1.42]])
  curb([[0.62, 1.7], [0.64, 1.46], [0.8, 1.4], [1.2, 1.4], [1.5, 1.32], [1.62, 1.1], [1.64, 0.4]])

  // ---- 中庭：紅陶磚地、台階 ----
  const paveCourt = ([x0, x1, z0, z1]) => {
    L.fine(box(x1 - x0, C, z1 - z0), 'terraRidge', [(x0 + x1) / 2, C / 2, (z0 + z1) / 2])
    stonePaving(L, [x0 + 0.004, x1 - 0.004, z0 + 0.004, z1 - 0.004], C, 0.066, ['terra', 'terraLight', 'andeanTile', 'terraLight'])
  }
  paveCourt([-0.6, 1.02, -1.02, -0.02])
  paveCourt([0.7, 1.02, -0.02, 0.72])
  villaSteps(retoken(L, { rockLight: 'poolCoping', flagstone: 'poolCoping', parkRockLight: 'limestone', parkRock: 'limestone' }), [-0.1, -0.02], 0.42, C - G + 0.02, G - 0.006, 3, 0.034)
  grandFountain(retoken(placed(L, [0, C, 0]), { lutetiaLight: 'verdigrisLight', lutetia: 'poolCoping' }), [0.2, -0.46], 0.17, false)
  L.fine(cyl(0.215, 0.22, 0.012, 8), 'poolCoping', [0.2, C + 0.004, -0.46], [0, Math.PI / 8, 0])

  // ---- 後方黃色長屋：一樓拱廊、二樓外廊與花棚 ----
  const [F1, H] = [0.225, 0.47]
  const Y = placed(L, [0.06, C, -1.22])
  const yw = 1.36
  Y.fine(box(yw, H, 0.4), 'andeanYellow', [0, H / 2, -0.02])
  Y.fine(box(yw + 0.01, 0.04, 0.41), 'andeanOchre', [0, 0.02, -0.02])
  const yf = placed(Y, [0, 0, 0.182])
  for (const x of [-0.5, -0.05, 0.38]) haciendaDoor(yf, x, 0.085, 0.16)
  for (const x of [-0.28, 0.17]) haciendaWindow(yf, x, 0.06, 0.07, 0.09, { grille: true })
  for (const x of [-0.54, -0.33, -0.12, 0.09, 0.3]) haciendaWindow(yf, x, F1 + 0.004, 0.066, 0.145)
  const yb = placed(Y, [0, 0, -0.222], Math.PI)
  for (const x of [-0.5, -0.22, 0.06, 0.34]) { haciendaWindow(yb, x, 0.07, 0.07, 0.09, { grille: true }); haciendaWindow(yb, x, F1 + 0.05, 0.07, 0.1, { balcony: true }) }
  terraRoof(Y, [0, H, -0.02], yw, 0.4, 0.17, 'andeanYellow', { over: 0.06 })
  haciendaArcade(placed(Y, [0, 0, 0.385]), 1.34, 7, F1 - 0.012, 0.115, { wall: 'andeanYellow' })
  Y.fine(box(1.36, 0.016, 0.22), 'poolCoping', [0, F1 - 0.006, 0.29])
  for (const [a, c] of [[-0.67, -0.27], [-0.23, 0.17], [0.21, 0.62]]) terraceRail(placed(Y, [0, 0, 0]), [a, 0.385], [c, 0.385], F1 + 0.002)
  for (const x of [-0.67, -0.25, 0.19, 0.64]) {
    Y.fine(rbox(0.036, 0.08, 0.036, 0.004), 'poolCoping', [x, F1 + 0.038, 0.385])
    Y.fine(ball(0.014, 8, 6), ['moss', 'bougain'][Math.abs(Math.round(x * 10)) % 2], [x, F1 + 0.09, 0.385])
  }
  // 二樓木花棚與垂下來的九重葛
  withTag({ kind: 'steps' }, () => {
    for (const x of [-0.62, -0.18, 0.24]) Y.fine(box(0.014, 0.17, 0.014), 'cedar', [x, F1 + 0.086, 0.352])
    Y.fine(box(0.94, 0.014, 0.016), 'cedar', [-0.19, F1 + 0.172, 0.352])
    for (let i = 0; i < 15; i += 1) Y.fine(box(0.012, 0.012, 0.25), 'cedarDeep', [-0.63 + i * 0.063, F1 + 0.186, 0.29])
  })
  const bloomTokens = ['bougain', 'bougainLight', 'bougain', 'bougainDeep', 'moss', 'bougain']
  for (let i = 0; i < 9; i += 1) foliage(Y, [0.02 + i * 0.05, F1 + 0.2 + (i % 3) * 0.006, 0.36], [0.036, 0.018, 0.05], 12, 0.0145, bloomTokens, i * 3 + 1)
  for (let i = 0; i < 9; i += 1) foliage(Y, [0.56 + Math.sin(i * 1.7) * 0.014, 0.09 + i * 0.037, 0.415], [0.03, 0.014, 0.016], 9, 0.0135, bloomTokens, i * 5 + 2)
  for (let i = 0; i < 7; i += 1) foliage(Y, [-0.68 + Math.sin(i * 1.9) * 0.01, 0.06 + i * 0.036, 0.415], [0.026, 0.014, 0.014], 8, 0.0125, bloomTokens, i * 7 + 3)

  // ---- 右後角的奶油色方樓：屋頂陶磚露台 ----
  const Q = placed(L, [1.08, G, -1.12])
  const qh = 0.86
  Q.fine(box(0.62, qh, 0.64), 'andeanCream', [0, qh / 2, 0])
  Q.fine(rbox(0.66, 0.05, 0.68, 0.008), 'poolCoping', [0, qh + 0.012, 0])
  stonePaving(Q, [-0.29, 0.29, -0.3, 0.3], qh + 0.036, 0.07, ['terra', 'terraLight', 'andeanTile'])
  for (const [p, q] of [[[-0.316, -0.326], [0.316, -0.326]], [[-0.316, 0.326], [0.316, 0.326]], [[-0.316, -0.326], [-0.316, 0.326]], [[0.316, -0.326], [0.316, 0.326]]]) limeParapet(retoken(Q, { cyclad: 'poolCoping' }), p, q, qh + 0.034, 0.05, 0.03)
  Q.fine(rbox(0.09, 0.1, 0.09, 0.006), 'poolCoping', [0.08, qh + 0.08, -0.16])
  Q.fine(polyPrism(4, 0.066, 0.035, 0.02), 'andeanCream', [0.08, qh + 0.148, -0.16])
  Q.fine(archPane(0.03, 0.05, 0.004), 'cedarDeep', [0.08, qh + 0.05, -0.114])
  Q.fine(rbox(0.11, 0.05, 0.07, 0.006), 'rockLight', [0.2, qh + 0.06, -0.14])
  for (const [x, z, s] of [[-0.25, 0.25, 0.9], [-0.18, 0.26, 0.8]]) pottedPlant(placed(Q, [0, qh + 0.038, 0]), [x, z], s, null)
  const qf = placed(Q, [0, 0, 0.322])
  haciendaWindow(qf, -0.2, 0.62, 0.05, 0.075, {})
  haciendaWindow(placed(Q, [-0.312, 0, 0], -HALF), 0.2, 0.62, 0.05, 0.075, {})
  for (const [r, px, pz] of [[HALF, 0.312, 0], [Math.PI, 0, -0.322]]) for (const x of [-0.18, 0.12]) for (const y of [0.12, 0.38, 0.62]) haciendaWindow(placed(Q, [px, 0, pz], r), x, y, 0.06, 0.1, y > 0.3 && y < 0.5 ? { balcony: true } : { grille: y < 0.2 })

  // ---- 右側粉色長屋：拱廊與二樓外廊朝中庭 ----
  const P = placed(L, [1.24, C, -0.36], -HALF) // 自己的 +z 朝中庭（−x）
  const pw = 0.94
  P.fine(box(pw, H, 0.4), 'andeanPink', [0, H / 2, 0])
  P.fine(box(pw + 0.01, 0.04, 0.41), 'andeanRose', [0, 0.02, 0])
  const pf = placed(P, [0, 0, 0.202])
  for (const x of [-0.32, 0.1]) haciendaDoor(pf, x, 0.085, 0.16)
  for (const x of [-0.12, 0.3]) haciendaWindow(pf, x, 0.06, 0.07, 0.09, { grille: true })
  for (const x of [-0.36, -0.12, 0.12, 0.36]) haciendaWindow(pf, x, F1 + 0.004, 0.066, 0.145)
  for (const x of [-0.24, 0, 0.24]) haciendaLamp(pf, x, F1 + 0.12)
  const pb = placed(P, [0, 0, -0.202], Math.PI)
  for (const x of [-0.32, 0, 0.32]) { haciendaWindow(pb, x, 0.07, 0.07, 0.09, { grille: true }); haciendaWindow(pb, x, F1 + 0.05, 0.07, 0.1, { balcony: true }) }
  terraRoof(P, [0, H, 0], pw, 0.4, 0.17, 'andeanPink', { over: 0.06 })
  haciendaArcade(placed(P, [0.02, 0, 0.4]), 0.86, 4, F1 - 0.012, 0.115, { wall: 'andeanPink' })
  P.fine(box(0.9, 0.016, 0.22), 'poolCoping', [0.02, F1 - 0.006, 0.305])
  for (const [a, c] of [[-0.41, -0.15], [-0.13, 0.15], [0.17, 0.45]]) terraceRail(P, [a, 0.4], [c, 0.4], F1 + 0.002)
  for (const x of [-0.42, -0.14, 0.16, 0.46]) {
    P.fine(rbox(0.036, 0.08, 0.036, 0.004), 'poolCoping', [x, F1 + 0.038, 0.4])
    P.fine(ball(0.014, 8, 6), 'moss', [x, F1 + 0.09, 0.4])
  }
  terraceRail(P, [0.465, 0.22], [0.465, 0.4], F1 + 0.002)
  const pc = placed(P, [0.36, H + 0.1, -0.09])
  pc.fine(box(0.06, 0.13, 0.06), 'andeanPink', [0, 0.05, 0])
  pc.fine(box(0.074, 0.01, 0.074), 'poolCoping', [0, 0.112, 0])
  for (const s of [-1, 1]) pc.fine(box(0.012, 0.03, 0.05), 'andeanRose', [s * 0.02, 0.13, 0])
  withTiles('terra', 'terraDeep', () => tiledGable(pc, [0, 0.146, 0], 0.085, 0.085, 0.03, 0.03))

  // ---- 右前方藍綠色方屋：屋頂露台、吊床瓦棚 ----
  const T = placed(L, [1.27, C, 0.42])
  const [th, tl] = [0.4, 0.21]
  T.fine(box(0.46, th, 0.42), 'andeanTeal', [0, th / 2, -0.06])
  T.fine(rbox(0.485, 0.028, 0.445, 0.006), 'poolCoping', [0, th + 0.004, -0.06])
  stonePaving(T, [-0.21, 0.21, -0.25, 0.13], th + 0.019, 0.066, ['terra', 'terraLight', 'andeanTile'])
  T.fine(box(0.46, tl, 0.34), 'andeanTeal', [0, tl / 2, 0.32])
  stonePaving(T, [-0.22, 0.22, 0.155, 0.485], tl + 0.002, 0.066, ['terra', 'terraLight', 'andeanTile'])
  const tealWall = retoken(T, { cyclad: 'andeanTeal' })
  for (const [p, q] of [[[-0.217, 0.16], [-0.217, 0.24]], [[0.217, 0.16], [0.217, 0.478]], [[0.1, 0.478], [0.217, 0.478]], [[-0.217, 0.478], [-0.14, 0.478]]]) limeParapet(tealWall, p, q, tl, 0.062, 0.03)
  const blueRail = retoken(T, { aegeanBlue: 'andeanTealDeep' })
  for (const [x, z, w, r] of [[-0.02, 0.478, 0.24, 0], [-0.217, 0.36, 0.22, HALF]]) {
    const F = placed(blueRail, [x, tl, z], r)
    for (const y of [0.008, 0.06]) F.fine(box(w, 0.005, 0.006), 'aegeanBlue', [0, y, 0])
    for (let i = 0; i <= Math.round(w / 0.017); i += 1) F.fine(box(0.0035, 0.055, 0.0035), 'aegeanBlue', [-w / 2 + (w / Math.round(w / 0.017)) * i, 0.033, 0])
  }
  const tf = placed(T, [0, tl, 0.152])
  haciendaDoor(tf, 0.1, 0.075, 0.14)
  haciendaWindow(tf, -0.08, 0.045, 0.06, 0.08, { awning: 'terraLight' })
  const tg = placed(T, [0, 0, 0.492])
  haciendaWindow(tg, -0.1, 0.06, 0.07, 0.09, { grille: true })
  haciendaWindow(tg, 0.1, 0.06, 0.07, 0.09, { grille: true })
  const tw = placed(T, [-0.232, 0, 0], -HALF)
  haciendaDoor(tw, -0.02, 0.085, 0.15)
  haciendaWindow(tw, 0.2, 0.05, 0.07, 0.09, {})
  haciendaWindow(placed(T, [0.232, 0, 0], HALF), 0.06, 0.24, 0.07, 0.09, { balcony: true })
  haciendaWindow(placed(T, [0.232, 0, 0], HALF), -0.24, 0.07, 0.07, 0.09, { grille: true })
  parasolTable(T, [0.03, 0.32], 0.4, tl + 0.005)
  for (const [x, z, y, s] of [[0.16, 0.42, tl, 1], [-0.16, 0.2, tl, 0.8], [-0.15, 0.05, th + 0.02, 0.9]]) pottedPlant(placed(T, [0, y + 0.004, 0]), [x, z], s, 'bougain')
  // 瓦棚：木柱、斜瓦頂，底下掛兩張吊床與餐桌
  const V = placed(L, [0.94, C, 0.44], -HALF) // 自己的 +z 朝 −x，屋簷低的一側
  withTiles('terra', 'terraDeep', () => pentRoof(V, [0.03, 0.19, -0.1], 0.6, 0.31, 0.1))
  for (const x of [-0.25, 0.03, 0.31]) {
    V.fine(box(0.018, 0.2, 0.018), 'cedar', [x, 0.1, 0.17])
    V.strut([x, 0.15, 0.17], [x, 0.215, 0.06], 0.006, 'cedarDeep', false, 5)
  }
  V.fine(box(0.6, 0.016, 0.02), 'cedar', [0.03, 0.196, 0.17])
  hammock(V, [-0.235, 0.14, 0.168], [0.02, 0.14, 0.168], 'bougainLight')
  hammock(V, [0.04, 0.14, 0.168], [0.295, 0.14, 0.168], 'aegeanBlue')
  tavernaTable(V, [0.2, 0.05], 0.004, 0.2)
  tavernaTable(V, [-0.08, 0.05], 0.004, 0)

  // ---- 左後方粉色山牆屋：波浪山牆朝街道（−x） ----
  const K = placed(L, [-1.3, G, -1.04])
  const [kw, kd, kh] = [0.56, 0.62, 0.48]
  K.fine(box(kw, kh, kd), 'andeanPink', [0, kh / 2, 0])
  K.fine(box(kw + 0.012, 0.045, kd + 0.012), 'andeanRose', [0, 0.022, 0])
  terraRoof(K, [0.02, kh, 0], kw - 0.04, kd, 0.2, 'andeanPink', { over: 0.05, side: 0.01 })
  const curl = new Shape().moveTo(-kd / 2 - 0.02, 0).lineTo(-kd / 2 - 0.02, 0.05)
  curl.quadraticCurveTo(-kd / 2 + 0.02, 0.05, -kd / 2 + 0.05, 0.09).quadraticCurveTo(-kd / 2 + 0.1, 0.17, -0.12, 0.18).lineTo(-0.12, 0.2)
  curl.absarc(0, 0.2, 0.12, Math.PI, 0, true).lineTo(0.12, 0.18)
  curl.quadraticCurveTo(kd / 2 - 0.1, 0.17, kd / 2 - 0.05, 0.09).quadraticCurveTo(kd / 2 - 0.02, 0.05, kd / 2 + 0.02, 0.05).lineTo(kd / 2 + 0.02, 0).closePath()
  const kl = placed(K, [-kw / 2 - 0.006, 0, 0], -HALF)
  kl.fine(new ExtrudeGeometry(curl, { depth: 0.045, bevelEnabled: false, curveSegments: 10 }), 'andeanPink', [0, kh - 0.01, -0.035])
  const rim = curl.getPoints(10).filter((p) => p.y > 0.03).map((p) => v3(p.x, kh - 0.01 + p.y, -0.012))
  kl.fine(taperTube(rim, () => 0.017, { sides: 7 }), 'poolCoping')
  for (const [x, y] of [[-kd / 2 - 0.02, 0.055], [kd / 2 + 0.02, 0.055], [0, 0.335]]) kl.fine(ball(0.022, 10, 8), 'poolCoping', [x, kh + y - 0.01, -0.012])
  kl.fine(cyl(0.034, 0.034, 0.016, 20).rotateX(HALF), 'poolCoping', [0, kh + 0.15, 0.008])
  kl.fine(cyl(0.024, 0.024, 0.019, 20).rotateX(HALF), 'suiteLit', [0, kh + 0.15, 0.008])
  for (const x of [-0.17, 0.17]) { haciendaWindow(kl, x, 0.07, 0.085, 0.11, { grille: true }); haciendaWindow(kl, x, 0.275, 0.08, 0.13, { balcony: true, awning: 'parkButter' }) }
  const kf = placed(K, [0, 0, kd / 2 + 0.001])
  haciendaDoor(kf, 0.12, 0.1, 0.18)
  haciendaDoor(kf, -0.12, 0.1, 0.18)
  for (const x of [-0.14, 0.12]) haciendaWindow(kf, x, 0.275, 0.08, 0.13, { balcony: true })
  for (const x of [0, 0.23]) haciendaLamp(kf, x, 0.16)
  haciendaWindow(placed(K, [0, 0, -kd / 2], Math.PI), 0, 0.27, 0.08, 0.12, { balcony: true })

  // ---- 黃色鐘樓 ----
  const B = placed(L, [-0.8, G, -1.18])
  const bh = 0.76
  B.fine(box(0.34, bh, 0.34), 'andeanYellow', [0, bh / 2, 0])
  B.fine(rbox(0.375, 0.026, 0.375, 0.005), 'poolCoping', [0, bh + 0.004, 0])
  for (const [r, px, pz] of [[0, 0, 0.171], [HALF, 0.171, 0], [-HALF, -0.171, 0], [Math.PI, 0, -0.171]]) {
    haciendaWindow(placed(B, [px, 0, pz], r), 0, 0.6, 0.045, 0.07, {})
    const F = placed(B, [px * 0.74, bh + 0.016, pz * 0.74], r)
    const s = new Shape().moveTo(-0.128, 0).lineTo(-0.056, 0).lineTo(-0.056, 0.1)
    s.absarc(0, 0.1, 0.056, Math.PI, 0, true).lineTo(0.056, 0).lineTo(0.128, 0).lineTo(0.128, 0.2).lineTo(-0.128, 0.2).closePath()
    F.fine(new ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false, curveSegments: 12 }), 'andeanYellow', [0, 0, -0.028])
    for (let i = -2; i <= 2; i += 1) F.fine(box(0.0024, 0.05, 0.0024), 'bronzeDeep', [i * 0.022, 0.026, 0])
    for (const y of [0.006, 0.05]) F.fine(box(0.11, 0.0028, 0.0028), 'bronzeDeep', [0, y, 0])
  }
  haciendaDoor(placed(B, [0, 0, 0.172]), 0, 0.1, 0.17)
  B.fine(new LatheGeometry([[0.001, 0.05], [0.014, 0.047], [0.02, 0.02], [0.032, 0], [0.001, 0.004]].map(([r, y]) => new Vector2(r, y)), 16), 'bronze', [0, bh + 0.1, 0])
  B.strut([0, bh + 0.15, 0], [0, bh + 0.21, 0], 0.003, 'cedarDeep', false, 5)
  B.fine(rbox(0.29, 0.018, 0.29, 0.004), 'poolCoping', [0, bh + 0.222, 0])
  terraSpire(B, [0, bh + 0.234, 0], 0.18, 0.12)
  B.fine(ball(0.012, 8, 6), 'terraDeep', [0, bh + 0.35, 0])
  B.fine(cone(0.005, 0.06, 6), 'bronzeDeep', [0, bh + 0.385, 0])

  // ---- 圍牆：圓弧轉角的灰泥矮牆、拱門木門、前方鐵花門 ----
  const WH = 0.17
  const wall = (list) => {
    const line = list.map(([x, z]) => v3(x, 0, z))
    for (let i = 1; i < line.length; i += 1) {
      const [p, q] = [line[i - 1], line[i]]
      const w = p.distanceTo(q)
      const F = placed(L, [(p.x + q.x) / 2, G, (p.z + q.z) / 2], -Math.atan2(q.z - p.z, q.x - p.x))
      F.fine(box(w + 0.012, WH, 0.05), 'andeanCream', [0, WH / 2, 0])
      F.fine(rbox(w + 0.02, 0.018, 0.068, 0.006), 'poolCoping', [0, WH + 0.004, 0])
    }
  }
  wall([[-1.02, -0.68], [-1.02, -0.52]])
  const corner = Array.from({ length: 9 }, (_, i) => [-0.78 - Math.cos((i / 8) * HALF) * 0.24, 1.0 + Math.sin((i / 8) * HALF) * 0.24])
  wall([[-1.02, -0.2], [-1.02, 0.4], ...corner, [-0.2, 1.24], [0.27, 1.24]])
  wall([[0.63, 1.24], [1.1, 1.24], [1.5, 1.24], [1.5, 0.95]])
  const post = ([x, z], h = 0.21) => {
    L.fine(rbox(0.074, h, 0.074, 0.005), 'andeanCream', [x, G + h / 2, z])
    L.fine(rbox(0.088, 0.016, 0.088, 0.004), 'poolCoping', [x, G + h + 0.004, z])
    L.fine(ball(0.027, 12, 9), 'poolCoping', [x, G + h + 0.034, z])
  }
  for (const p of [[0.27, 1.24], [0.63, 1.24], [1.5, 1.24], [-1.02, 0.4], [-1.02, -0.66]]) post(p)
  // 拱門：波浪頂的灰泥門樓、兩扇敞開的木門
  const gate = placed(L, [-1.02, G, -0.36], -HALF)
  const arch = new Shape().moveTo(-0.16, 0).lineTo(-0.085, 0).lineTo(-0.085, 0.16)
  arch.absarc(0, 0.16, 0.085, Math.PI, 0, true).lineTo(0.085, 0).lineTo(0.16, 0).lineTo(0.16, 0.2)
  arch.quadraticCurveTo(0.12, 0.21, 0.1, 0.27).quadraticCurveTo(0.06, 0.32, 0, 0.32).quadraticCurveTo(-0.06, 0.32, -0.1, 0.27).quadraticCurveTo(-0.12, 0.21, -0.16, 0.2).closePath()
  gate.fine(new ExtrudeGeometry(arch, { depth: 0.07, bevelEnabled: false, curveSegments: 12 }), 'andeanCream', [0, 0, -0.035])
  gate.fine(taperTube(smoothLine([[-0.165, 0.202, 0], [-0.122, 0.214, 0], [-0.1, 0.274, 0], [-0.055, 0.32, 0], [0, 0.328, 0], [0.055, 0.32, 0], [0.1, 0.274, 0], [0.122, 0.214, 0], [0.165, 0.202, 0]], 40), () => 0.02, { sides: 7 }), 'poolCoping')
  gate.fine(ball(0.022, 10, 8), 'poolCoping', [0, 0.36, 0])
  for (const s of [-1, 1]) {
    haciendaLamp(placed(gate, [0, 0, 0.036]), s * 0.122, 0.14)
    const D = placed(gate, [s * 0.082, 0, 0.02], s > 0 ? 1.15 : Math.PI - 1.15)
    D.fine(box(0.078, 0.18, 0.01), 'cedar', [s * 0 + 0.04, 0.092, 0], [0, 0, 0])
    for (const dx of [0.014, 0.04, 0.066]) D.fine(box(0.003, 0.17, 0.0125), 'cedarDeep', [dx, 0.092, 0])
    for (const dy of [0.04, 0.14]) D.fine(box(0.078, 0.008, 0.0135), 'bronzeDeep', [0.04, dy, 0])
  }
  gateLeaf(retoken(placed(L, [0, G, 0]), { euroIron: 'bronzeDeep' }), [0.3, 1.24], -0.9, 0.14)
  gateLeaf(retoken(placed(L, [0, G, 0]), { euroIron: 'bronzeDeep' }), [0.6, 1.24], Math.PI + 0.9, 0.14)

  // ---- 花園：泳池、踏石、躺椅 ----
  const pool = [0.66, 1.18, 0.86, 1.08]
  limePool(retoken(L, { cyclad: 'poolCoping' }), pool, G + 0.012)
  L.fine(box(0.64, 0.014, 0.34), 'poolCoping', [0.92, G + 0.006, 0.97])
  for (const x of [0.44, 0.54]) sunbed(L, [x, 0.72], -HALF, G + 0.004)
  const path = smoothLine([[-0.1, 0, 0.16], [0.02, 0, 0.4], [0.2, 0, 0.62], [0.32, 0, 0.88], [0.44, 0, 1.14]], 12)
  path.forEach(({ x, z }, i) => { for (const s of i % 2 ? [-1, 1] : [0]) L.fine(polyPrism(6, 0.034 + (i % 3) * 0.004, 0.01), i % 2 ? 'wallStoneLight' : 'poolCoping', [x + s * 0.042, G + 0.004, z - s * 0.012], [0, i * 1.3, 0], [1.2, 1, 0.9]) })
  const entry = smoothLine([[-0.94, 0, -0.36], [-0.7, 0, -0.26], [-0.45, 0, 0.08], [-0.2, 0, 0.2]], 40)
  flagstones(L, (x, z) => entry.some((p) => Math.hypot(p.x - x, p.z - z) < 0.12) && !(x > -0.63 && z < 0.0) , [-1.0, 0, -0.5, 0.36], G + 0.002, 0.05)

  // ---- 桌椅、盆栽 ----
  for (const [x, z, a] of [[-0.2, -0.36, 0.3], [-0.08, -0.62, 1.2], [0.56, -0.42, 0.7], [-0.44, -0.62, 0], [0.62, -0.68, 0.4]]) tavernaTable(L, [x, z], C + 0.004, a)
  const pots = (list, y) => list.forEach(([x, z, s, f]) => pottedPlant(placed(L, [0, y, 0]), [x, z], s, f))
  pots([[-0.52, -0.1, 1.1, 'bougain'], [-0.36, -0.06, 0.9, null], [0.2, -0.08, 1.05, null], [0.34, -0.07, 0.9, 'bougain'], [0.62, -0.1, 1.1, null], [-0.3, -0.76, 1, null], [0.1, -0.76, 1.1, null], [0.7, 0.05, 1, 'bougain'], [0.46, -0.78, 1.3, null], [-0.52, -0.42, 0.9, null]], C + 0.003)
  pots([[-0.8, -0.86, 1, 'bougain'], [-1.36, -0.68, 1, null], [-1.12, -0.12, 1, 'bougain'], [-1.12, -0.6, 1, null], [-0.62, 0.06, 1.05, null], [-0.44, 0.24, 0.95, 'bougain']], G + 0.003)
  onggiJar(L, [0.76, 1.36], 0.7, 'clay', G)
  onggiJar(L, [0.12, 1.34], 0.75, 'terra', G)
  // ---- 樹木與庭園植物 ----
  palmTree(L, [-1.62, -1.5], 0.5, G, 0.05, 2.6)
  palmTree(L, [-1.02, -1.56], 0.62, G, 0.05, 1.2)
  palmTree(L, [-0.72, -0.62], 0.5, G, 0.04, 0.4)
  palmTree(L, [1.6, -1.5], 0.86, G, 0.04, 2.4)
  palmTree(L, [1.62, 1.02], 0.4, G, 0.03, 1)
  const violet = ['jacaranda', 'jacarandaLight', 'jacaranda', 'jacarandaDeep']
  blossomTree(L, [-0.56, 0.88], 1.15, violet, G)
  blossomTree(L, [1.63, -0.02], 1.0, violet, G)
  orangeTree(L, [0.1, 0.24], G, 1.1)
  orangeTree(L, [0.06, 0.92], G, 1.05)
  bananaPlant(L, [-0.84, 0.0], 0.9, G, 0.5)
  bananaPlant(L, [-0.84, 0.6], 0.8, G, 2)
  bananaPlant(L, [1.36, 1.1], 0.8, G, 1)
  for (const [x, z, s] of [[-0.42, 1.34, 1], [-0.16, 1.33, 0.9], [-1.115, 0.9, 0.62], [-1.115, 0.24, 0.62], [0.92, 1.34, 1], [1.3, 1.33, 1.05], [1.6, 0.66, 1], [-1.65, -0.86, 0.7], [-1.64, -1.2, 0.8]]) bigAgave(L, [x, z], G, s)
  saguaro(retoken(L, { green: 'palmDeep' }), [0.02, 1.34], 0.55, 0.3)
  for (const [x, z, s, f] of [[-0.86, 0.3, 0.8, 'bougain'], [-0.9, 0.86, 0.9, null], [-0.3, 1.14, 0.85, 'bougainLight'], [0.2, 1.12, 0.75, null], [-0.3, 0.42, 0.7, 'jacarandaLight'], [0.34, 0.12, 0.7, 'bougainLight'], [0.52, 0.14, 0.75, null], [1.56, 0.88, 0.8, null], [1.12, 1.35, 0.7, 'bougain'], [-0.62, 1.34, 0.75, null], [-1.1, 0.56, 0.75, 'bougainLight'], [-0.86, -0.12, 0.7, null], [1.6, -0.4, 0.9, 'bougain'], [1.6, -0.75, 0.8, null], [-0.7, 0.36, 0.8, null]]) azalea(placed(L, [0, G - 0.004, 0]), [x, z], s, f)
  for (const [x, z, s] of [[-0.4, 0.62, 0.9], [-0.72, 1.14, 0.8], [0.3, 0.36, 0.8], [1.4, 1.36, 0.8], [1.62, 0.4, 0.9]]) fernBush(L, [x, z], s, G)
  // 牆頭垂下的九重葛
  for (let i = 0; i < 8; i += 1) foliage(L, [-1.045, G + WH + 0.012 - (i % 2) * 0.03, -0.12 + i * 0.045], [0.03, 0.018, 0.03], 11, 0.014, bloomTokens, i * 3 + 5)

  lushBed(L, [[-0.93, -0.12], [-0.93, 0.5], [-0.9, 0.95], [-0.72, 1.12], [-0.3, 1.16], [0.16, 1.15]], G)
  lushBed(L, [[-0.52, 0.06], [-0.4, 0.05]], G, 0.05)
  lushBed(L, [[0.2, 0.05], [0.62, 0.06], [0.64, 0.36], [0.63, 0.66]], G, 0.055, ['jacarandaLight', 'linen', 'bougainLight'])
  lushBed(L, [[1.14, 0.98], [1.42, 1.0], [1.42, 1.16], [0.72, 1.18]], G, 0.05)
  lushBed(L, [[-0.7, 1.33], [-0.3, 1.34], [0.2, 1.34]], G, 0.045, ['parkButter', 'bougainLight', 'linen'])
  lushBed(L, [[0.7, 1.33], [1.2, 1.33], [1.58, 1.2], [1.6, 0.8]], G, 0.05, ['bougain', 'jacarandaLight', 'linen'])
  lushBed(L, [[1.62, -0.2], [1.64, -0.8], [1.62, -1.3]], G, 0.06)

  // ---- 旅客與鴿子 ----
  traveler(L, [-0.72, -0.2], G + 0.006, 0.9, ['truckBlue', 'graphite', 'straw'], 'carRed')
  traveler(L, [-0.72, -0.08], G + 0.006, 0.7, ['rose', 'linen', 'cedar'])
  traveler(L, [-1.4, -0.3], G + 0.006, HALF, ['parkButter', 'indigo', 'rose'], 'carRed')
  traveler(L, [0.02, -0.22], C + 0.004, 2.4, ['linen', 'cedarDeep', 'clay'])
  people(L, [[-1.42, 0.6, G + 0.004], [-1.3, 1.36, G + 0.004]])
}

// ---------- 土耳其式特色住宿 ----------
// 卡帕多奇亞的洞穴旅館：凝灰岩丘與仙女煙囪、層層石砌平台、拱廊中庭與熱氣球
const TUFF = { hillStone: 'tuffStone', hillStoneLight: 'tuffStoneLight', hillStoneDeep: 'tuffStoneDeep', taihu: 'tuffStoneWarm', flagstone: 'tuffStoneLight', rockLight: 'tuffStone' }
// 凝灰岩丘：超橢圓的輪廓一層層往上收；holes 為朝 +z 的洞口 [x, 底部 y, 寬, 高]，把洞口範圍的岩面挖掉
function tuffRock(L, [cx, cz], y, [rx, rz], h, seed, inside, { shape = (t) => (1 - t ** 3.4) ** 0.5, ledge = 0.05, rough = 0.07, holes = [], tokens = ['tuffRock', 'tuffRockLight', 'tuffRockDeep'], strata = 1, N = 72, K = 24, square = 2.6 } = {}) {
  const at = (i, k) => {
    const n = i % N
    const a = (n / N) * Math.PI * 2
    const t = k / K
    const [c, s] = [Math.cos(a), Math.sin(a)]
    const edge = 1 / (Math.abs(c) ** square + Math.abs(s) ** square) ** (1 / square)
    const wave = rough * (0.6 * Math.sin(a * 4 + seed) + 0.5 * Math.sin(a * 9 + seed * 2.1 + t * 2.2) + 0.32 * Math.sin(n * 12.9 + k * 78.2 + seed))
    const q = k === K ? 0 : edge * shape(t) * (1 + wave + ledge * Math.sin(t * 26 + seed + Math.sin(a * 2) * 0.8))
    const [px, pz] = inside(cx + c * q * rx, cz + s * q * rz)
    return v3(px, y + h * t + (k && k < K ? h * 0.012 * Math.sin(n * 5.3 + k * 3.1) : 0), pz)
  }
  const groups = new Map()
  const n = new Vector3()
  for (let k = 0; k < K; k += 1) for (let i = 0; i < N; i += 1) for (const tri of [[at(i, k), at(i + 1, k + 1), at(i + 1, k)], [at(i, k), at(i, k + 1), at(i + 1, k + 1)]]) {
    n.crossVectors(tri[1].clone().sub(tri[0]), tri[2].clone().sub(tri[0]))
    if (n.length() < 1e-7) continue
    n.normalize()
    const [mx, my, mz] = ['x', 'y', 'z'].map((d) => (tri[0][d] + tri[1][d] + tri[2][d]) / 3)
    if (mz > cz && holes.some(([hx, hy, w, hh]) => Math.abs(mx - hx) < w / 2 && my > hy - 0.03 && my < hy + hh - w / 2 + Math.sqrt(Math.max(0, w * w / 4 - (mx - hx) ** 2)))) continue
    const band = strata * Math.sin((my - y) * 34 + seed + Math.sin(i * 0.35) * 1.2)
    const token = tokens[n.y > 0.72 ? 1 : band > 0.72 ? 2 : band < -0.35 || n.y > 0.5 ? 1 : 0]
    if (!groups.has(token)) groups.set(token, [])
    tri.forEach((p) => groups.get(token).push(p.x, p.y, p.z))
  }
  for (const [token, list] of groups) {
    const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(list, 3))
    g.computeVertexNormals()
    L.fine(g, token)
  }
}
const archLine = (w, h, n = 14) => [[-w / 2, 0], ...Array.from({ length: n + 1 }, (_, i) => {
  const a = Math.PI - (i / n) * Math.PI
  return [Math.cos(a) * (w / 2), h - w / 2 + Math.sin(a) * (w / 2)]
}), [w / 2, 0]]
// 拱形隧道：真正有深度的洞穴內部
function caveRoom(F, x, y, w, h, depth, { lip = 0.05, wall = 'tuffRockDeep', trim = 'tuffRock' } = {}) {
  const ring = (o, token, z0, len) => {
    const s = shapeOf([...archLine(w + o * 2, h + o)])
    s.holes.push(new Path(archLine(w, h).map(([a, b]) => new Vector2(a, b - 0.001))))
    F.fine(new ExtrudeGeometry(s, { depth: len, bevelEnabled: false }), token, [x, y, z0])
  }
  ring(0.03, wall, -depth, depth)
  ring(0.06, trim, -0.03, lip + 0.02)
  F.fine(archPane(w, h, 0.012), 'caveDark', [x, y, -depth])
  F.fine(box(w + 0.02, 0.012, depth + lip), 'tuffStoneLight', [x, y - 0.006, (lip - depth) / 2])
}
// 仙女煙囪：錐形岩柱頂著深色石帽，岩面上有小窗洞
function fairyChimney(L, [x, z], y, r, h, seed, inside, niches = []) {
  const shape = (t) => (1 - t) ** 1.1 * 0.8 + 0.2 * (1 - t * 0.2)
  tuffRock(L, [x, z], y, [r, r], h, seed, inside, { shape, ledge: 0.008, rough: 0.12, strata: 0.6, N: 44, K: 16, square: 2.1 })
  const cap = new SphereGeometry(r * 0.36, 16, 10)
  const p = cap.attributes.position
  for (let i = 0; i < p.count; i += 1) {
    const [a, b, c] = [p.getX(i), p.getY(i), p.getZ(i)]
    const f = 1 + 0.1 * Math.sin(a * 34 + seed) * Math.cos(c * 30 + b * 20)
    p.setXYZ(i, a * f, b * 0.44 * f, c * f)
  }
  cap.computeVertexNormals()
  L.fine(cap, 'capRock', [x, y + h * 1.03, z], [0.08, seed, -0.1])
  for (const [a, t, w, hh] of niches) {
    const q = r * shape(t) * 0.94
    const F = placed(L, [x + Math.sin(a) * (q - 0.03), y + h * t, z + Math.cos(a) * (q - 0.03)], a)
    F.fine(archPane(w + 0.03, hh + 0.018, 0.052), 'tuffRockLight', [0, -0.008, 0])
    F.fine(archPane(w, hh, 0.054), 'caveDark')
    F.fine(archPane(w * 0.6, hh * 0.72, 0.0555), 'suiteLit', [0, 0.004, 0])
  }
}
// 石砌拱廊牆（面向 +z）：拱洞穿透、拱石與壁燈
function tuffArcade(F, w, h, arches, { depth = 0.05 } = {}) {
  const s = new Shape().moveTo(-w / 2, 0).lineTo(w / 2, 0).lineTo(w / 2, h).lineTo(-w / 2, h).closePath()
  for (const [x, aw, ah] of arches) s.holes.push(new Path(archLine(aw, ah).map(([a, b]) => new Vector2(x + a, b + 0.001))))
  F.fine(new ExtrudeGeometry(s, { depth, bevelEnabled: false }), 'tuffStone', [0, 0, -depth])
  for (const [x, aw, ah] of arches) for (let i = 0; i <= 10; i += 1) {
    const a = (i / 10) * Math.PI
    F.fine(box(0.03, aw * 0.155, 0.014), TUFF_SET[i % 3], [x + Math.cos(a) * (aw / 2 + 0.013), ah - aw / 2 + Math.sin(a) * (aw / 2 + 0.013), 0.002], [0, 0, a])
  }
  const rh = 0.036
  for (let r = 0; r * rh < h - 0.01; r += 1) {
    let l = -w / 2
    for (let i = 0; l < w / 2 - 0.004; i += 1) {
      const bw = Math.min(w / 2 - l, 0.044 + ((r * 5 + i * 3) % 5) * 0.008)
      const [px, py] = [l + bw / 2, rh * (r + 0.5)]
      if (!arches.some(([x, aw, ah]) => Math.abs(px - x) < aw / 2 + bw / 2 + 0.018 && py < ah + 0.034)) F.fine(box(bw - 0.004, rh - 0.004, 0.01), TUFF_SET[(r * 3 + i * 2) % 4], [px, py, 0])
      l += bw
    }
  }
}
const TUFF_SET = ['tuffStoneLight', 'tuffStone', 'tuffStoneWarm', 'tuffStoneLight']
function tuffLamp(F, x, y) {
  F.strut([x, y + 0.05, 0], [x, y + 0.055, 0.028], 0.0024, 'bronzeDeep', false, 5)
  F.fine(ball(0.0105, 8, 6), 'lamp', [x, y + 0.026, 0.028], [0, 0, 0], [1, 1.25, 1])
  F.fine(cone(0.012, 0.012, 8), 'bronzeDeep', [x, y + 0.043, 0.028])
  F.fine(cone(0.006, 0.012, 8), 'bronzeDeep', [x, y + 0.009, 0.028], [Math.PI, 0, 0])
}
// 織毯：酒紅底、菱形圖樣與流蘇
function kilim(L, [x, z], w, d, y, angle = 0) {
  const T = placed(L, [x, y, z], angle)
  T.fine(box(w, 0.005, d), 'kilimRed', [0, 0.0025, 0])
  T.fine(box(w - 0.02, 0.006, d - 0.02), 'kilimCream', [0, 0.003, 0])
  T.fine(box(w - 0.034, 0.007, d - 0.034), 'kilimRed', [0, 0.0035, 0])
  const n = Math.max(1, Math.round((w - 0.05) / 0.062))
  for (let i = 0; i < n; i += 1) {
    const px = -w / 2 + 0.025 + ((w - 0.05) / n) * (i + 0.5)
    for (const [s, h, token] of [[1, 0.0078, 'kilimBlue'], [0.66, 0.0086, 'kilimCream'], [0.34, 0.0094, 'kilimRed']]) T.fine(polyPrism(4, 0.02 * s, h), token, [px, h / 2, 0], [0, HALF / 2, 0], [1.2, 1, ((d - 0.05) / 0.04) * 0.8])
  }
  for (const s of [-1, 1]) for (let i = 0; i < 9; i += 1) T.fine(box(0.01, 0.003, 0.003), 'kilimCream', [s * (w / 2 + 0.004), 0.002, -d / 2 + (d / 9) * (i + 0.5)])
}
// 土耳其坐墊沙發與矮桌
const divan = tagged('prop', function divan(L, [x, z], angle, y, w = 0.15) {
  const T = placed(L, [x, y, z], angle)
  T.fine(rbox(w, 0.024, 0.046, 0.006), 'kilimRed', [0, 0.014, 0])
  T.fine(rbox(w - 0.008, 0.01, 0.042, 0.004), 'kilimCream', [0, 0.03, 0.002])
  const n = Math.round(w / 0.036)
  for (let i = 0; i < n; i += 1) T.fine(rbox(0.032, 0.03, 0.013, 0.005), ['balloonRose', 'kilimBlue', 'balloonGold', 'kilimRed'][i % 4], [-w / 2 + (w / n) * (i + 0.5), 0.046, -0.017], [-0.2, 0, 0])
})
const teaTray = tagged('prop', function teaTray(L, [x, z], y) {
  const T = placed(L, [x, y, z])
  T.fine(polyPrism(8, 0.018, 0.02), 'cedar', [0, 0.01, 0])
  T.fine(cyl(0.026, 0.024, 0.004, 18), 'gilt', [0, 0.023, 0])
  T.fine(ball(0.008, 8, 6), 'bronze', [0, 0.032, 0])
  for (const [dx, dz] of [[0.015, 0.006], [-0.014, 0.008], [0, -0.016]]) T.fine(cyl(0.0032, 0.0026, 0.008, 7), 'monk', [dx, 0.029, dz])
})
// 熱氣球：16 片弧面、條紋或人字紋，下方有吊籃與繫繩
const hotBalloon = tagged('prop', function hotBalloon(L, [x, z], y, r, ground, pattern, phase) {
  const T = L.rig([x, y, z], { type: 'float', height: 0.016, phase, ms: 9000 })
  const line = smoothLine([[0.02, 1.06, 0], [0.42, 0.98, 0], [0.82, 0.62, 0], [1, 0.12, 0], [0.88, -0.38, 0], [0.54, -0.88, 0], [0.26, -1.22, 0]], 24)
  const [G, S] = [16, 4]
  const groups = new Map()
  for (let g = 0; g < G; g += 1) for (let k = 0; k < 24; k += 1) for (let q = 0; q < S; q += 1) {
    const at = (j, i) => {
      const a = ((g + j / S) / G) * Math.PI * 2
      const puff = 1 + 0.035 * Math.sin((j / S) * Math.PI)
      return [Math.cos(a) * line[i].x * r * puff, line[i].y * r, Math.sin(a) * line[i].x * r * puff]
    }
    const zig = Math.abs(((g + (q + 0.5) / S) % 2) - 1)
    const token = pattern(g, k, zig)
    if (!groups.has(token)) groups.set(token, [])
    const [a, c, d, e] = [at(q, k), at(q + 1, k), at(q + 1, k + 1), at(q, k + 1)]
    groups.get(token).push(...a, ...c, ...d, ...a, ...d, ...e)
  }
  for (const [token, list] of groups) {
    const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(list, 3))
    g.computeVertexNormals()
    T.fine(g, token)
  }
  T.fine(cyl(r * 0.265, r * 0.2, r * 0.14, 14), 'kilimRed', [0, -r * 1.26, 0])
  T.fine(ball(r * 0.09, 8, 6), 'lamp', [0, -r * 1.36, 0], [0, 0, 0], [0.8, 1.3, 0.8])
  const by = -r * 1.78
  for (const s of [-1, 1]) for (const c of [-1, 1]) T.strut([s * r * 0.17, -r * 1.3, c * r * 0.17], [s * r * 0.15, by + r * 0.14, c * r * 0.15], 0.0016, 'bronzeDeep', false, 4)
  T.fine(rbox(r * 0.36, r * 0.27, r * 0.36, 0.005), 'bark', [0, by, 0])
  for (const dy of [-0.06, 0.02]) T.fine(rbox(r * 0.375, r * 0.03, r * 0.375, 0.002), 'straw', [0, by + dy * r, 0])
  T.fine(rbox(r * 0.4, r * 0.05, r * 0.4, 0.003), 'cedar', [0, by + r * 0.14, 0])
  T.strut([0, by, 0], [0, ground - y - 0.03, 0], 0.0016, 'linen', false, 4)
})
function cappadociaCave(b) {
  const L = unlined(plinth(b, '土耳其式特色住宿', 3.6, 1.4, { ornate: 0 }))
  b.outline = 'soft'
  const S = retoken(L, TUFF)
  const [M, R] = [1.74, 0.34]
  const inside = clampInto(M - 0.004, R)
  const roads = [[[-1.16, 1.8], [-1.22, 1.5], [-1.26, 1.1], [-1.2, 0.74], [-1.2, 0.5]], [[-0.26, 1.8], [-0.26, 1.4]], [[-1.2, 1.3], [-0.8, 1.6], [-0.3, 1.62], [0.4, 1.6], [1.0, 1.62]]].map((l) => smoothLine(l.map(([x, z]) => [x, 0, z]), 30).map((p) => [p.x, p.z]))
  const nearRoad = (x, z) => roads.flat().reduce((m, [px, pz]) => Math.min(m, Math.hypot(px - x, pz - z)), 9)
  const height = (x, z) => 0.15 + 0.2 * ramp(0.5, -1.2, z) + 0.2 * ramp(1.05, 1.6, x) * ramp(1.7, 0.7, z) + 0.012 * Math.sin(x * 5.1) * Math.cos(z * 4.7) * ramp(1.5, 1.7, Math.max(Math.abs(x), Math.abs(z)))
  const speck = (x, z) => Math.sin(x * 43 + z * 17) * 0.014 + Math.sin(z * 57 - x * 23) * 0.012
  terrain(L, { M, R, N: 96, height, base: 'steppeGrass', zones: [
    ['tuffRockLight', (x, z) => 0.1 - nearRoad(x, z) + speck(x, z)],
    ['tuffRock', (x, z) => Math.sin(x * 4.1 + 1) * Math.cos(z * 3.7 + 0.4) - 0.42 + speck(x, z) * 4],
  ] })
  terrainSides(L, { M, R, height, strata: [['tuffRockDeep', (x, z, y, u) => y * 0.34 + Math.sin(u * 6) * 0.012], ['tuffRock', (x, z, y, u) => y * 0.62 + Math.sin(u * 4 + 1) * 0.014], ['tuffRockLight', (x, z, y) => y - 0.028], ['steppeGrass', () => 9]] })
  const O = (x, z, dy = 0) => height(x, z) + dy
  const G = 0.162
  const [LL, MT, PT, LU, RU, HT] = [0.36, 0.47, 0.56, 0.68, 0.74, 0.82]

  // ---- 層層相連的石砌平台 ----
  masonry(S, [-1.12, -0.62, -0.28, 0.38], LL, O)
  masonry(S, [-0.62, 0.62, -0.5, 0.1], MT, (x, z) => (x < -0.62 && z < 0.38 ? LL : O(x, z)))
  masonry(S, [-0.02, 1.16, 0.1, 0.38], MT, O)
  masonry(S, [0.22, 1.2, 0.38, 1.18], PT, O)
  masonry(S, [-1.12, -0.42, -1.02, -0.28], LU, (x, z) => (z > -0.28 ? LL : x > -0.42 ? 0.6 : O(x, z)))
  masonry(S, [-0.3, 0.62, -1.1, -0.5], HT, (x, z) => (z > -0.5 ? MT : x < -0.3 ? 0.45 : O(x, z)))
  masonry(S, [0.62, 1.34, -1.0, 0.1], RU, (x, z) => (x < 0.62 && z > -0.5 ? MT : x < 0.62 ? 9 : z > 0.1 ? MT : O(x, z)))
  // 中庭拱廊：兩面石拱圍著中庭，裡面是陰涼的石廊
  L.fine(box(0.6, 0.04, 0.29), 'tuffStone', [-0.32, MT - 0.024, 0.235])
  L.fine(box(0.24, 0.04, 0.42), 'tuffStone', [0.1, MT - 0.024, 0.59])
  stonePaving(S, [-0.616, -0.02, 0.1, 0.376], MT - 0.003, 0.1, ['flagstone', 'hillStoneLight', 'rockLight'])
  stonePaving(S, [-0.016, 0.218, 0.38, 0.796], MT - 0.003, 0.1, ['flagstone', 'hillStoneLight', 'rockLight'])
  tuffArcade(placed(L, [-0.32, G - 0.01, 0.38]), 0.6, MT - G - 0.03, [[-0.14, 0.2, 0.22], [0.14, 0.2, 0.22]])
  tuffArcade(placed(L, [-0.02, G - 0.01, 0.59], -HALF), 0.42, MT - G - 0.03, [[0, 0.24, 0.235]])
  L.fine(box(0.24, MT - 0.02, 0.03), 'tuffStone', [0.1, (MT - 0.02) / 2, 0.785])
  haciendaDoor(placed(L, [-0.46, G, 0.107]), 0, 0.085, 0.17, 'tuffStoneLight')
  haciendaDoor(placed(L, [-0.18, G, 0.107]), 0, 0.085, 0.17, 'tuffStoneLight')

  // ---- 中庭：石板、噴泉、兩座拱門與矮牆 ----
  L.fine(box(1.08, 0.03, 0.98), 'tuffStoneDeep', [-0.55, G - 0.014, 0.9])
  flagstones(S, (x, z) => x > -1.09 && x < -0.02 && z > 0.11 && z < 1.72 && (z < 1.39 || Math.abs(x + 0.26) < 0.17) && !(z < 0.4 && x < -0.62) && !(x + z < -1.09 + 1.39 - 0.14 && z > 1.2 && x < -0.95), [-1.08, 0, 0.12, 1.72], G + 0.002, 0.058)
  grandFountain(placed(retoken(L, { lutetiaLight: 'tuffStoneLight', basin: 'pool' }), [0, G, 0]), [-0.56, 0.74], 0.12, false)
  const gate = (x, z, a) => {
    const F = placed(L, [x, G - 0.01, z], a)
    tuffArcade(F, 0.3, 0.3, [[0, 0.16, 0.21]], { depth: 0.07 })
    tuffArcade(placed(F, [0, 0, -0.07], Math.PI), 0.3, 0.3, [[0, 0.16, 0.21]], { depth: 0.01 })
    F.fine(rbox(0.33, 0.022, 0.1, 0.006), 'tuffStoneLight', [0, 0.306, -0.035])
    for (const s of [-1, 1]) tuffLamp(F, s * 0.115, 0.13)
  }
  gate(-1.09, 0.62, -HALF)
  gate(-0.26, 1.4, 0)
  const wallAt = (points, h) => points.slice(1).forEach(([x2, z2], i) => {
    const [x1, z1] = points[i]
    const w = Math.hypot(x2 - x1, z2 - z1)
    const F = placed(L, [(x1 + x2) / 2, G - 0.02, (z1 + z2) / 2], -Math.atan2(z2 - z1, x2 - x1))
    F.fine(box(w + 0.012, h, 0.05), 'tuffStoneDeep', [0, h / 2, 0])
    for (const s of [-1, 1]) for (let r = 0; r < Math.round(h / 0.034); r += 1) for (let l = -w / 2, k = 0; l < w / 2 - 0.006; k += 1) {
      const bw = Math.min(w / 2 - l, 0.04 + ((r * 5 + k * 3) % 4) * 0.009)
      F.fine(rbox(bw - 0.003, 0.031, 0.012, 0.003), TUFF_SET[(r * 3 + k) % 4], [l + bw / 2, 0.034 * (r + 0.5), s * 0.026])
      l += bw
    }
    F.fine(rbox(w + 0.02, 0.016, 0.07, 0.005), 'tuffStoneLight', [0, h + 0.005, 0])
  })
  wallAt([[-1.09, 0.78], [-1.09, 1.12], [-1.02, 1.3], [-0.84, 1.4], [-0.42, 1.4]], 0.13)
  wallAt([[-1.09, 0.4], [-1.09, 0.46]], 0.2)
  wallAt([[-0.1, 1.4], [0.24, 1.4], [0.24, 1.2]], 0.16)

  // ---- 石階 ----
  stoneFlight(S, [0.1, G, 1.29], [0, -1], 0.49, MT - G, 0.17, { curbs: [-1] })
  stoneFlight(S, [0.5, MT, 0.2], [0, 1], 0.17, PT - MT, 0.18, { curbs: [] })
  stoneFlight(S, [-0.36, MT, -0.5], [0, -1], 0.4, LU - MT, 0.115, { curbs: [] })
  L.fine(box(0.12, LU, 0.24), 'tuffStone', [-0.36, LU / 2, -1.02])
  stoneFlight(S, [-1.21, O(-1.21, 0.5), 0.5], [0, -1], 0.42, LL - O(-1.21, 0.5), 0.15, { curbs: [-1] })
  L.fine(box(0.18, LL, 0.3), 'tuffStoneDeep', [-1.21, LL / 2 - 0.004, -0.06])
  stonePaving(S, [-1.3, -1.12, -0.21, 0.08], LL - 0.003, 0.09, ['flagstone', 'hillStoneLight'])
  stoneFlight(S, [-1.21, LL, -0.2], [0, -1], 0.46, LU - LL, 0.15, { curbs: [-1] })
  L.fine(box(0.18, LU, 0.24), 'tuffStoneDeep', [-1.21, LU / 2 - 0.004, -0.77])
  stonePaving(S, [-1.3, -1.12, -0.89, -0.66], LU - 0.003, 0.09, ['flagstone', 'hillStoneLight'])

  // ---- 平台邊的石欄杆與矮牆 ----
  const rail = (p, q, y) => stoneBalusters(retoken(L, { lutetiaLight: 'tuffStoneLight' }), p, q, y, 0.066)
  rail([-0.61, 0.365], [-0.02, 0.365], MT)
  rail([-0.005, 0.38], [-0.005, 0.79], MT)
  rail([-0.29, -0.515], [0.6, -0.515], HT)
  const lip = ([x0, z0], [x1, z1], y, h = 0.045) => {
    const w = Math.hypot(x1 - x0, z1 - z0)
    const F = placed(L, [(x0 + x1) / 2, y, (z0 + z1) / 2], -Math.atan2(z1 - z0, x1 - x0))
    F.fine(box(w, h, 0.034), 'tuffStone', [0, h / 2, 0])
    F.fine(rbox(w + 0.014, 0.012, 0.046, 0.004), 'tuffStoneLight', [0, h + 0.004, 0])
  }
  lip([-1.1, 0.36], [-0.64, 0.36], LL)
  lip([-1.1, 0.36], [-1.1, 0.1], LL)
  lip([-1.1, -0.3], [-0.44, -0.3], LU)
  lip([-0.44, -0.3], [-0.44, -0.84], LU)
  lip([0.64, 0.08], [1.32, 0.08], RU)
  lip([0.64, 0.08], [0.64, -0.48], RU)
  lip([0.24, 1.16], [1.18, 1.16], PT)
  lip([0.24, 0.84], [0.24, 1.16], PT)
  lip([1.18, 1.16], [1.18, 0.5], PT)

  // ---- 門窗與壁燈 ----
  const front = (x, y, z) => placed(L, [x, y, z + 0.007])
  const A = front(-0.87, LL, -0.28)
  haciendaDoor(A, 0.1, 0.09, 0.18, 'tuffStoneLight')
  for (const x of [-0.06, -0.17]) haciendaWindow(A, x, 0.08, 0.06, 0.08, { stone: 'tuffStoneLight', grille: true })
  tuffLamp(A, 0.19, 0.12)
  tuffLamp(A, 0.02, 0.15)
  const B = front(0.16, MT, -0.5)
  for (let i = 0; i <= 12; i += 1) { // 屋面上的大盲拱
    const a = (i / 12) * Math.PI
    B.fine(box(0.026, 0.04, 0.014), TUFF_SET[i % 3], [Math.cos(a) * 0.15, 0.14 + Math.sin(a) * 0.15, 0], [0, 0, a])
  }
  haciendaDoor(B, -0.05, 0.09, 0.18, 'tuffStoneLight')
  haciendaWindow(B, 0.065, 0.08, 0.06, 0.085, { stone: 'tuffStoneLight' })
  haciendaDoor(B, -0.32, 0.09, 0.19, 'tuffStoneLight')
  haciendaWindow(B, 0.32, 0.09, 0.065, 0.095, { stone: 'tuffStoneLight', grille: true })
  for (const x of [-0.2, 0.22, 0.4]) tuffLamp(B, x, 0.15)
  const C = placed(L, [0.613, MT, -0.2], -HALF)
  haciendaDoor(C, 0.02, 0.09, 0.18, 'tuffStoneLight')
  for (const x of [-0.17, 0.18]) haciendaWindow(C, x, 0.08, 0.06, 0.09, { stone: 'tuffStoneLight' })
  tuffLamp(C, 0.1, 0.13)
  const D = front(0.98, MT, 0.1)
  haciendaDoor(D, 0.05, 0.09, 0.18, 'tuffStoneLight')
  haciendaWindow(D, -0.12, 0.085, 0.07, 0.09, { stone: 'tuffStoneLight' })
  tuffLamp(D, -0.03, 0.14)
  const E = front(0.7, G + 0.02, 1.18)
  for (const x of [-0.24, 0.08]) haciendaWindow(E, x, 0.13, 0.075, 0.1, { stone: 'tuffStoneLight', grille: true })
  haciendaDoor(E, -0.09, 0.1, 0.2, 'tuffStoneLight')
  for (const x of [-0.17, 0.0]) tuffLamp(E, x, 0.17)
  haciendaWindow(placed(L, [-1.127, LL + 0.09, -0.62], -HALF), 0, 0, 0.06, 0.08, { stone: 'tuffStoneLight' })
  haciendaWindow(placed(L, [-1.127, 0.2, 0.2], -HALF), 0, 0, 0.055, 0.075, { stone: 'tuffStoneLight' })

  // ---- 岩丘與洞穴 ----
  tuffRock(L, [-0.82, -1.4], 0.25, [0.5, 0.52], 0.98, 1.3, inside, { holes: [[-0.8, LU, 0.34, 0.24]] })
  caveRoom(placed(L, [-0.8, LU, -0.9]), 0, 0, 0.32, 0.23, 0.24, { lip: 0.04 })
  tuffRock(L, [0.5, -1.5], 0.25, [0.76, 0.46], 1.1, 4.6, inside, { ledge: 0.08 })
  // 岩壁裡的客房：石砌門面嵌進岩丘
  masonry(S, [-0.12, 0.6, -1.3, -1.06], HT + 0.29, (x, z) => (z > -1.1 ? HT : 9), { pave: 0 })
  L.fine(rbox(0.76, 0.02, 0.06, 0.006), 'tuffStoneLight', [0.24, HT + 0.296, -1.06])
  const V = front(0.24, HT, -1.06)
  for (const x of [-0.2, 0.18]) haciendaDoor(V, x, 0.095, 0.19, 'tuffStoneLight')
  for (const x of [-0.01, 0.3]) haciendaWindow(V, x, 0.09, 0.06, 0.09, { stone: 'tuffStoneLight', grille: true })
  for (const x of [-0.1, 0.09]) tuffLamp(V, x, 0.13)
  tuffRock(L, [1.3, -1.36], 0.25, [0.46, 0.44], 0.76, 7.1, inside, { holes: [[1.06, RU, 0.2, 0.26]] })
  caveRoom(placed(L, [1.06, RU, -0.93]), 0, 0, 0.18, 0.24, 0.16, { lip: 0.04 })
  // 仙女煙囪
  fairyChimney(L, [-1.46, -0.82], 0.28, 0.27, 0.72, 2.2, inside, [[-0.7, 0.24, 0.08, 0.12], [0.5, 0.42, 0.05, 0.06], [-1.4, 0.45, 0.045, 0.055]])
  fairyChimney(L, [1.5, -0.42], 0.3, 0.27, 0.92, 5.4, inside, [[-0.5, 0.52, 0.06, 0.08], [0.2, 0.34, 0.07, 0.1]])
  fairyChimney(L, [1.44, 0.86], 0.24, 0.3, 0.92, 8.3, inside, [[-0.2, 0.42, 0.075, 0.11], [0.5, 0.28, 0.06, 0.08], [-1.2, 0.5, 0.045, 0.06]])
  // 右前方平台下的小岩洞
  tuffRock(L, [1.06, 1.24], 0.12, [0.24, 0.22], 0.36, 3.3, inside, { ledge: 0.03, N: 44, K: 14, holes: [[1.04, 0.15, 0.12, 0.17]] })
  caveRoom(placed(L, [1.04, 0.158, 1.42]), 0, 0, 0.11, 0.16, 0.08, { lip: 0.036 })

  // ---- 木棚架、沙發、織毯與餐桌 ----
  const wood = retoken(L, { teak: 'cedar' })
  timberPergola(wood, [0.2, -0.76], 0.56, 0.36, HT, 0.17)
  timberPergola(wood, [0.82, 0.62], 0.56, 0.34, PT, 0.18)
  kilim(L, [-0.78, -0.62], 0.42, 0.24, LU)
  kilim(L, [-0.88, 0.06], 0.32, 0.2, LL)
  kilim(L, [0.8, 0.66], 0.36, 0.18, PT)
  kilim(L, [0.2, -0.74], 0.3, 0.16, HT)
  divan(L, [-0.8, -1.04], 0, LU, 0.24)
  teaTray(L, [-0.8, -0.96], LU)
  divan(L, [0.72, 0.52], 0, PT, 0.16)
  divan(L, [0.92, 0.52], 0, PT, 0.16)
  divan(L, [1.04, 0.66], -HALF, PT, 0.14)
  teaTray(L, [0.82, 0.66], PT + 0.008)
  divan(L, [0.1, -0.84], 0, HT, 0.15)
  divan(L, [0.32, -0.84], 0, HT, 0.15)
  teaTray(L, [0.2, -0.74], HT + 0.008)
  divan(L, [-1.02, 0.06], HALF, LL, 0.14)
  teaTray(L, [-0.88, 0.06], LL + 0.008)
  for (const [x, z, y] of [[0.02, -0.76, HT], [0.36, -0.76, HT], [0.66, 0.62, PT], [0.98, 0.62, PT]]) {
    L.strut([x, y + 0.176, z], [x, y + 0.136, z], 0.0016, 'bronzeDeep', false, 4)
    L.fine(ball(0.011, 8, 6), 'lamp', [x, y + 0.126, z], [0, 0, 0], [1, 1.25, 1])
  }
  const tt = retoken(L, { linen: 'cedar', aegeanBlue: 'kilimBlue', bougain: 'balloonRose' })
  for (const [x, z, y, a] of [[0.12, -0.22, MT, 0.4], [0.94, -0.24, RU, 0.2], [0.84, -0.52, RU, 1.1], [-0.72, 1.16, G + 0.004, 0.5], [0.46, 0.98, PT, 0.3]]) tavernaTable(tt, [x, z], y, a)
  desertFire(L, [0.94, 0.98], PT, 0)

  // ---- 陶罐、盆栽與植物 ----
  const pots = (list, y) => list.forEach(([x, z, s, f]) => pottedPlant(placed(L, [0, y, 0]), [x, z], s, f))
  pots([[-1.06, -0.36, 1.1, null], [-0.5, -0.36, 1.1, 'balloonRose'], [-0.5, -0.8, 1, null], [-1.04, -0.86, 1.1, null]], LU)
  pots([[-0.68, 0.3, 1, 'balloonRose'], [-0.68, -0.21, 1.1, null], [-1.05, -0.21, 1, null]], LL)
  pots([[-0.26, -0.42, 1.1, null], [0.02, -0.43, 1.1, 'balloonRose'], [0.28, -0.42, 1, null], [0.55, -0.43, 1.2, null], [0.55, 0.06, 1, 'balloonRose'], [0.72, 0.18, 1, null], [1.1, 0.18, 1.1, 'balloonRose'], [-0.54, 0.28, 1, null]], MT)
  pots([[0.7, -0.02, 1.1, 'balloonRose'], [0.72, -0.8, 1.2, null], [1.26, -0.02, 1.1, null]], RU)
  pots([[0.32, 1.08, 1.1, null], [1.1, 1.08, 1, 'balloonRose'], [0.32, 0.46, 1.1, 'balloonRose'], [0.64, 1.09, 0.9, null]], PT)
  pots([[-0.22, -0.6, 1, 'balloonRose'], [0.54, -0.6, 1, null], [0.2, -0.99, 1.1, null]], HT)
  pots([[-0.32, 0.46, 1.2, null], [-0.94, 0.86, 1.1, 'balloonRose'], [-0.1, 0.92, 1, null], [-0.42, 1.28, 1, null], [-0.68, 0.46, 1.1, null]], G + 0.004)
  for (const [x, z, s, y, t] of [[-0.8, 0.46, 0.66, G, 'clay'], [-0.89, 0.5, 0.5, G, 'terra'], [-0.32, 0.24, 0.6, G, 'clay'], [0.1, 0.52, 0.6, G, 'terra'], [0.42, 1.27, 0.7, G, 'clay'], [0.52, 1.26, 0.55, G, 'terra'], [-0.04, 1.6, 0.6, O(-0.04, 1.6), 'clay'], [-0.98, -0.16, 0.5, LL, 'clay'], [1.12, 0.3, 0.55, MT, 'terra']]) onggiJar(L, [x, z], s, t, y)
  for (const [x, z, s] of [[-1.5, 0.12, 1.25], [-0.88, 1.24, 1.15], [0.06, 1.52, 1.1], [0.74, 1.46, 1.05], [1.54, 0.3, 1.1], [-1.5, 1.24, 0.9]]) oliveTree(L, [x, z], O(x, z, -0.004), s, false)
  for (const [x, z, s] of [[-1.44, 0.6, 0.6], [-1.58, 0.36, 0.7], [-1.02, 1.54, 0.7], [0.36, 1.56, 0.65], [1.36, 1.4, 0.7]]) bigAgave(L, [x, z], O(x, z), s)
  for (const [x, z, s] of [[-1.56, -0.2, 0.6], [-1.4, 0.36, 0.5], [-1.56, 0.86, 0.6], [-0.72, 1.54, 0.55], [0.56, 1.6, 0.6], [1.2, 1.56, 0.55], [1.6, 0.56, 0.6], [1.46, 0.1, 0.55], [-1.42, 1.44, 0.5]]) azalea(retoken(placed(L, [0, O(x, z, -0.006), 0]), { sage: 'olive', moss: 'oliveDeep' }), [x, z], s)
  for (const [x, z, r, k] of [[-0.56, 1.58, 0.04, 1], [-1.52, 0.98, 0.05, 2], [1.02, 1.58, 0.045, 3], [1.56, 1.3, 0.05, 4], [-1.6, 0.6, 0.04, 5]]) crag(L, [x, z], O(x, z, -0.012), r, k, ['tuffRockLight', 'tuffRock', 'tuffRockDeep'])
  // 沿牆攀爬的葡萄藤
  const ivy = ['moss', 'parkLeaf', 'olive', 'oliveLight']
  for (const [x, y, z, n] of [[-1.02, LL, -0.262, 8], [-0.62, G, 0.398, 7], [-0.04, G, 0.394, 7]]) for (let i = 0; i < n; i += 1) foliage(L, [x + Math.sin(i * 1.3) * 0.014, y + 0.02 + i * 0.036, z], [0.022, 0.014, 0.01], 7, 0.0125, ivy, i * 3 + x)
  for (let i = 0; i < 9; i += 1) foliage(L, [-0.58 + i * 0.066, MT - 0.012 - (i % 3) * 0.012, 0.396], [0.034, 0.012, 0.01], 6, 0.0115, ivy, i * 5)
  railFence(L, [[-1.36, -0.22], [-1.38, 0.2], [-1.38, 0.56], [-1.42, 0.92], [-1.4, 1.3]], height, { h: 0.09, gap: 0.13 })

  // ---- 旅客 ----
  traveler(L, [-0.8, 0.98], G + 0.006, 2.2, ['balloonRose', 'linen', 'cedar'], 'kilimRed')
  traveler(L, [-0.36, 0.64], G + 0.006, -2.4, ['kilimBlue', 'graphite', 'straw'], 'cedar')
  traveler(L, [0.36, -0.06], MT, 0.4, ['linen', 'indigo', 'clay'])
  traveler(L, [0.58, 0.98], PT, 2.6, ['parkButter', 'cedarDeep', 'rose'])
  traveler(L, [-0.26, 1.62], O(-0.26, 1.62, 0.004), Math.PI, ['spruce', 'linen', 'rose'], 'indigo')

  // ---- 熱氣球 ----
  const stripes = (list) => (g, k) => (k > 7 && k < 13 && g % 2 ? 'balloonCream' : list[g % list.length])
  const zigzag = (list) => (g, k, zig) => list[(Math.floor((k + zig * 3.2) / 3.1)) % list.length]
  hotBalloon(L, [-1.52, -1.4], 1.3, 0.15, O(-1.5, -1.4), stripes(['balloonRose', 'balloonCream', 'balloonMint', 'balloonCream']), 0)
  hotBalloon(L, [-0.32, -1.5], 1.3, 0.15, 0.86, stripes(['balloonRose', 'balloonGold', 'balloonRose', 'balloonMint']), 0.3)
  hotBalloon(L, [1.42, -1.34], 1.32, 0.14, 1.04, zigzag(['balloonRose', 'balloonCream', 'balloonMint', 'balloonGold']), 0.55)
  hotBalloon(L, [1.6, 0.44], 1.28, 0.16, O(1.6, 0.44), zigzag(['balloonGold', 'balloonRose', 'balloonCream', 'balloonMint']), 0.8)
}

// ---------- 荷蘭特色住宿 ----------
// 阿姆斯特丹運河街屋：鐘形與頸形山牆的紅磚樓、磚拱橋、船屋、風車與鬱金香花田
const DUTCH_BRICKS = { red: ['dutchBrick', 'dutchBrickLight', 'dutchBrick', 'dutchBrickDeep'], brown: ['dutchBrickBrown', 'dutchBrickDeep', 'dutchBrickBrown', 'dutchBrickPlum'], plum: ['dutchBrickPlum', 'dutchBrick', 'dutchBrickPlum', 'dutchBrickLight'] }
// 一塊塊交錯砌的紅磚面（面向 +z）；keep(x, y) 為 false 的地方不砌（門窗、山牆外）
function brickFace(F, x0, x1, y0, y1, tokens, keep = () => true, bw = 0.036, bh = 0.0148) {
  const rows = Math.round((y1 - y0) / bh)
  for (let r = 0; r < rows; r += 1) for (let i = -1, l = x0 - (r % 2) * bw * 0.5; l < x1 - 0.004; i += 1, l += bw) {
    const [a, c] = [Math.max(x0, l), Math.min(x1, l + bw)]
    const y = y0 + bh * (r + 0.5)
    if (c - a < 0.006 || !keep((a + c) / 2, y)) continue
    F.fine(box(c - a - 0.003, bh - 0.003, 0.006), tokens[Math.abs(r * 7 + i * 5 + ((r * i) % 3)) % tokens.length], [(a + c) / 2, y, 0.001])
  }
}
// 白框直立窗：石窗楣、窗台、十字窗格；shutters 為兩側墨綠百葉
function dutchWindow(F, x, y, w, h, { shutters = false, flowers = false } = {}) {
  F.fine(box(w + 0.02, 0.014, 0.012), 'lutetiaLight', [x, y + h + 0.009, 0.004])
  F.fine(box(w + 0.024, 0.008, 0.018), 'lutetiaLight', [x, y - 0.004, 0.006])
  F.fine(box(w, h, 0.009), 'tulipWhite', [x, y + h / 2, 0.002])
  for (const s of [-1, 1]) {
    F.fine(box(w / 2 - 0.009, h * 0.3, 0.0105), 'suiteLit', [x + s * (w / 4 - 0.001), y + h * 0.78, 0.002])
    F.fine(box(w / 2 - 0.009, h * 0.52, 0.0105), 'suiteLit', [x + s * (w / 4 - 0.001), y + h * 0.32, 0.002])
    F.fine(box(w / 2 - 0.009, 0.0025, 0.0125), 'tulipWhite', [x + s * (w / 4 - 0.001), y + h * 0.32, 0.002])
  }
  if (shutters) for (const s of [-1, 1]) {
    F.fine(box(w * 0.5, h, 0.008), 'dutchGreen', [x + s * (w * 0.78 + 0.004), y + h / 2, 0.006])
    for (let i = 0; i < 5; i += 1) F.fine(box(w * 0.38, 0.003, 0.0095), 'pine', [x + s * (w * 0.78 + 0.004), y + h * (0.16 + i * 0.17), 0.006])
  }
  if (flowers) {
    F.fine(box(w + 0.02, 0.016, 0.02), 'dutchGreen', [x, y - 0.004, 0.02])
    foliage(F, [x, y + 0.01, 0.022], [w * 0.55, 0.008, 0.01], 13, 0.0095, ['moss', 'tulipRose', 'parkLeaf', 'tulipPink', 'moss'], x * 9 + y)
  }
}
// 大門：墨綠門板、上亮窗、兩側石階與鐵扶手
function dutchDoor(F, x, { w = 0.075, h = 0.165, steps = 2 } = {}) {
  const base = steps * 0.018
  F.fine(box(w + 0.03, h + 0.052, 0.012), 'tulipWhite', [x, base + (h + 0.046) / 2, 0.004])
  F.fine(box(w + 0.046, 0.012, 0.024), 'lutetiaLight', [x, base + h + 0.054, 0.008])
  F.fine(box(w, h, 0.016), 'dutchGreen', [x, base + h / 2, 0.004])
  F.fine(box(w - 0.006, 0.03, 0.016), 'suiteLit', [x, base + h + 0.022, 0.004])
  for (const s of [-1, 1]) for (const [t, k] of [[0.27, 0.36], [0.72, 0.36]]) F.fine(box(w / 2 - 0.016, h * k, 0.018), 'pine', [x + s * (w / 4 - 0.002), base + h * t, 0.004])
  F.fine(ball(0.004, 6, 4), 'gilt', [x + w * 0.34, base + h * 0.48, 0.015])
  withTag({ kind: 'steps' }, () => {
    for (let i = 0; i < steps; i += 1) F.fine(box(w + 0.05, 0.018 * (steps - i), 0.028), i % 2 ? 'taihu' : 'lutetia', [x, 0.009 * (steps - i), 0.022 + i * 0.026])
    if (steps < 3) return
    for (const s of [-1, 1]) {
      const px = x + s * (w / 2 + 0.02)
      F.strut([px, base + 0.05, 0.012], [px, 0.075, 0.012 + steps * 0.026], 0.0024, 'dutchIron', false, 5)
      for (let i = 0; i <= steps; i += 1) F.strut([px, 0.018 * (steps - Math.min(i, steps - 1)) - 0.004, 0.014 + i * 0.024], [px, base + 0.05 - ((base - 0.025) * i) / steps, 0.014 + i * 0.024], 0.0018, 'dutchIron', false, 4)
    }
  })
}
// 店面：奶油色木框大櫥窗、墨綠大門、上方招牌橫楣
function dutchShop(F, w, h, door, awning = null) {
  F.fine(box(w - 0.012, h, 0.014), 'tulipWhite', [0, h / 2, 0.002])
  F.fine(box(w + 0.006, 0.014, 0.036), 'lutetiaLight', [0, h + 0.006, 0.012])
  F.fine(box(w - 0.04, 0.03, 0.018), 'creamDeep', [0, h - 0.024, 0.002])
  const left = -w / 2 + 0.02
  const dw = 0.074
  const dx = door < 0 ? left + dw / 2 : door > 0 ? -left - dw / 2 : 0
  F.fine(box(dw, h - 0.05, 0.02), 'dutchGreen', [dx, (h - 0.05) / 2, 0.002])
  F.fine(box(dw - 0.022, (h - 0.05) * 0.5, 0.022), 'suiteLit', [dx, (h - 0.05) * 0.64, 0.002])
  F.fine(ball(0.004, 6, 4), 'gilt', [dx + 0.024, (h - 0.05) * 0.42, 0.014])
  const panes = door < 0 ? [[dx + dw / 2 + 0.012, -left]] : door > 0 ? [[left, dx - dw / 2 - 0.012]] : [[left, dx - dw / 2 - 0.01], [dx + dw / 2 + 0.01, -left]]
  for (const [a, c] of panes) {
    F.fine(box(c - a, 0.04, 0.02), 'dutchGreen', [(a + c) / 2, 0.022, 0.002])
    F.fine(box(c - a - 0.006, h - 0.1, 0.018), 'suiteLit', [(a + c) / 2, 0.046 + (h - 0.1) / 2, 0.002])
    const n = Math.max(1, Math.round((c - a) / 0.07))
    for (let i = 0; i <= n; i += 1) F.fine(box(0.005, h - 0.1, 0.022), 'tulipWhite', [a + ((c - a) / n) * i, 0.046 + (h - 0.1) / 2, 0.002])
    F.fine(box(c - a, 0.005, 0.022), 'tulipWhite', [(a + c) / 2, h - 0.088, 0.002])
    for (let i = 0; i < Math.round((c - a) / 0.024); i += 1) F.fine(rbox(0.015, 0.012, 0.01, 0.004), ['straw', 'tulipOrange', 'tulipPink', 'cedar'][i % 4], [a + 0.014 + i * 0.024, 0.052, 0.012])
  }
  if (!awning) return
  const n = Math.round(w / 0.03)
  for (let i = 0; i < n; i += 1) {
    const s = new Shape().moveTo(0.008, 0).lineTo(0.09, -0.044).lineTo(0.09, -0.06).lineTo(0.084, -0.06).lineTo(0.004, -0.012).closePath()
    F.fine(new ExtrudeGeometry(s, { depth: w / n, bevelEnabled: false }).rotateY(-HALF), i % 2 ? 'linen' : awning, [-w / 2 + (w / n) * (i + 1), h + 0.002, 0.004])
  }
}
// 山牆輪廓（右半邊由下往上，x 為半寬的比例、y 為高度的比例）
const DUTCH_GABLES = {
  bell: [[1, 0], [0.99, 0.1], [0.9, 0.17], [0.76, 0.26], [0.65, 0.4], [0.56, 0.58], [0.45, 0.72], [0.4, 0.8], [0.4, 0.88], [0.26, 0.97], [0, 1.02]],
  neck: [[1, 0], [1, 0.08], [0.88, 0.1], [0.7, 0.18], [0.54, 0.32], [0.44, 0.48], [0.42, 0.52], [0.42, 0.84], [0.48, 0.86], [0.24, 0.98], [0, 1.02]],
  crown: [[1, 0], [1, 0.14], [0.86, 0.2], [0.78, 0.36], [0.72, 0.5], [0.6, 0.6], [0.52, 0.72], [0.5, 0.82], [0.4, 0.95], [0.2, 1.05], [0, 1.09]],
}
function dutchGable(F, w, y, h, kind, tokens) {
  const right = DUTCH_GABLES[kind].map(([a, t]) => [a * (w / 2), y + t * h])
  const line = [...right.map(([a, t]) => [-a, t]), ...right.slice(0, -1).reverse()]
  F.fine(new ExtrudeGeometry(shapeOf(line), { depth: 0.05, bevelEnabled: false }), 'dutchMortar', [0, 0, -0.052])
  const half = (py) => {
    for (let i = 1; i < right.length; i += 1) if (py <= right[i][1]) {
      const [[a0, t0], [a1, t1]] = [right[i - 1], right[i]]
      return a0 + ((a1 - a0) * (py - t0)) / Math.max(1e-4, t1 - t0)
    }
    return 0
  }
  const [ww, wh] = [Math.min(0.075, w * 0.18), h * 0.3]
  brickFace(F, -w / 2, w / 2, y, y + h, tokens, (px, py) => Math.abs(px) < half(py) - 0.014 && !(Math.abs(px) < ww * 1.25 && py > y + h * 0.2 && py < y + h * 0.2 + wh + 0.016), 0.034)
  brickFace(placed(F, [0, 0, -0.053], Math.PI), -w / 2, w / 2, y, y + h, tokens, (px, py) => Math.abs(px) < half(py) - 0.014, 0.05, 0.022)
  dutchWindow(F, 0, y + h * 0.2, ww, wh, { shutters: w > 0.4 })
  // 白石收邊、兩肩的渦卷與頂上的弧形石冠
  for (let i = 1; i < line.length; i += 1) for (const z of [-0.004, -0.046]) F.strut([...line[i - 1], z], [...line[i], z], 0.0098, 'lutetiaLight', false, 8)
  for (let i = 1; i < line.length; i += 1) {
    const [[a0, t0], [a1, t1]] = [line[i - 1], line[i]]
    F.fine(box(Math.hypot(a1 - a0, t1 - t0) + 0.006, 0.0165, 0.048), 'lutetiaLight', [(a0 + a1) / 2, (t0 + t1) / 2, -0.025], [0, 0, Math.atan2(t1 - t0, a1 - a0)])
  }
  for (const s of [-1, 1]) {
    F.fine(new TorusGeometry(0.0145, 0.0055, 7, 18), 'lutetiaLight', [s * (w / 2 - 0.018), y + h * 0.1, 0.004])
    F.fine(ball(0.007, 8, 6), 'lutetiaLight', [s * (w / 2 - 0.018), y + h * 0.1, 0.004])
  }
  F.fine(rbox(w * 0.24, 0.014, 0.07, 0.005), 'lutetiaLight', [0, y + h * (kind === 'crown' ? 1.09 : 1.03), -0.024])
  F.strut([0, y + h * 0.7, -0.01], [0, y + h * 0.7, 0.07], 0.0052, 'cedarDeep', false, 6) // 吊貨樑
  F.strut([0, y + h * 0.7, 0.062], [0, y + h * 0.62, 0.062], 0.0016, 'dutchIron', false, 4)
}
function dutchChimney(L, [x, y, z], h = 0.11) {
  L.fine(box(0.05, h, 0.06), 'dutchBrick', [x, y + h / 2, z])
  for (let i = 0; i < Math.round(h / 0.017); i += 1) L.fine(box(0.052, 0.003, 0.062), 'dutchMortar', [x, y + 0.017 * (i + 0.5), z])
  L.fine(box(0.062, 0.012, 0.072), 'lutetiaLight', [x, y + h, z])
  for (const s of [-1, 1]) L.fine(cyl(0.008, 0.01, 0.028, 8), 'terra', [x, y + h + 0.018, z + s * 0.017])
}
// 一棟運河屋：front 為山牆形式或 'cornice'（平簷＋老虎窗）
function canalHouse(L, x, w, { z = -1.0, d = 0.6, y = 0.2, ground = 0.24, floors = 2, fh = 0.235, gable = 'bell', gh = 0.36, bricks = 'red', bays = 3, slate = false, shop = 0, door = 0, awning = null, sides = [], flowers = [] }) {
  const tokens = DUTCH_BRICKS[bricks]
  const h = ground + floors * fh + 0.02
  const top = y + h
  L.fine(box(w - 0.008, h, d - 0.008), 'dutchMortar', [x, y + h / 2, z - d / 2])
  const F = placed(L, [x, y, z - 0.002])
  const openings = []
  const ww = Math.min(0.076, (w - 0.05) / bays - 0.03)
  const cols = Array.from({ length: bays }, (_, i) => -w / 2 + (w / bays) * (i + 0.5))
  for (let f = 0; f < floors; f += 1) for (const cx of cols) {
    const [wy, wh] = [ground + 0.035 + f * fh, 0.15 - f * 0.012]
    openings.push([cx, wy, ww, wh])
    dutchWindow(F, cx, wy, ww, wh, { flowers: flowers.includes(f) })
  }
  if (shop) {
    dutchShop(F, w, ground - 0.012, shop === 2 ? 0 : shop, awning)
    openings.push([0, 0, w, ground])
  } else {
    const k = door < 0 ? 0 : bays - 1
    dutchDoor(F, cols[k], { w: 0.075, steps: 3 })
    openings.push([cols[k], 0, 0.13, ground])
    cols.forEach((cx, i) => {
      if (i === k) return
      dutchWindow(F, cx, 0.055, ww, 0.145)
      openings.push([cx, 0.055, ww, 0.145])
    })
  }
  brickFace(F, -w / 2, w / 2, 0, h, tokens, (px, py) => !openings.some(([ox, oy, ow, oh]) => Math.abs(px - ox) < ow / 2 + 0.016 && py > oy - 0.01 && py < oy + oh + 0.02))
  for (const f of [0, floors]) F.fine(box(w + 0.004, 0.009, 0.014), 'lutetiaLight', [0, ground + f * fh + (f ? 0.014 : 0.002), 0.003])
  for (const s of sides) {
    const S = placed(L, [x + s * (w / 2 - 0.002), y, z - d / 2], s * HALF)
    const list = [[-0.14, 0], [0.14, 0], [-0.14, 1], [0.14, 1]].filter(([, f]) => f < floors).map(([cx, f]) => [cx, ground + 0.035 + f * fh, 0.066, 0.14])
    list.forEach(([cx, cy, cw, ch]) => dutchWindow(S, cx, cy, cw, ch))
    brickFace(S, -d / 2, d / 2, 0, h, tokens, (px, py) => !list.some(([ox, oy, ow, oh]) => Math.abs(px - ox) < ow / 2 + 0.014 && py > oy - 0.01 && py < oy + oh + 0.02), 0.042, 0.017)
  }
  brickFace(placed(L, [x, y, z - d + 0.002], Math.PI), -w / 2, w / 2, 0, h, tokens, () => true, 0.06, 0.024)
  const roof = (fn) => (slate ? withTiles('slateRoof', 'slateRoofDeep', fn) : withTiles('terra', 'terraDeep', fn))
  if (gable !== 'cornice') {
    const rise = gh * 0.74
    const R = placed(L, [x, top, z - d / 2 - 0.012], HALF)
    roof(() => tiledGable(R, [0, 0, 0], d - 0.05, w - 0.012, rise, 0.034, false))
    const face = new Shape().moveTo(-w / 2 + 0.01, -0.01).lineTo(w / 2 - 0.01, -0.01).lineTo(0, rise - 0.006).closePath()
    L.fine(new ExtrudeGeometry(face, { depth: d - 0.06, bevelEnabled: false }), 'dutchMortar', [x, top, z - d + 0.03])
    dutchGable(placed(L, [x, 0, z]), w, top, gh, gable, tokens)
    dutchGable(placed(L, [x, 0, z - d], Math.PI), w, top, gh * 0.94, gable === 'crown' ? 'bell' : gable, tokens)
    if (sides.includes(-1)) { // 側面斜屋頂上的老虎窗
      const D = placed(L, [x - w * 0.3, top + rise * 0.3, z - d / 2], -HALF)
      dutchDormer(D)
    }
  } else {
    L.fine(box(w + 0.014, 0.026, 0.05), 'lutetiaLight', [x, top + 0.004, z - 0.008])
    L.fine(box(w + 0.022, 0.01, 0.062), 'lutetiaLight', [x, top + 0.02, z - 0.004])
    for (let i = 0; i < Math.round(w / 0.03); i += 1) L.fine(box(0.012, 0.018, 0.016), 'lutetiaLight', [x - w / 2 + 0.02 + i * 0.03, top - 0.008, z + 0.014])
    roof(() => tiledGable(L, [x, top + 0.012, z - d / 2], w - 0.012, d - 0.03, gh, 0.034))
    dutchDormer(placed(L, [x, top + gh * 0.24, z - 0.1]))
  }
  return top
}
function dutchDormer(D) {
  D.fine(box(0.1, 0.12, 0.16), 'dutchMortar', [0, 0.06, -0.06])
  D.fine(box(0.108, 0.124, 0.008), 'tulipWhite', [0, 0.062, 0.022])
  D.fine(box(0.076, 0.084, 0.012), 'suiteLit', [0, 0.062, 0.022])
  for (const [bw, bh] of [[0.005, 0.084], [0.076, 0.005]]) D.fine(box(bw, bh, 0.016), 'tulipWhite', [0, 0.066, 0.022])
  const roofShape = new Shape().moveTo(-0.068, 0).lineTo(0.068, 0).lineTo(0, 0.044).closePath()
  D.fine(new ExtrudeGeometry(roofShape, { depth: 0.18, bevelEnabled: false }), 'slateRoof', [0, 0.124, -0.145])
  D.fine(new ExtrudeGeometry(new Shape().moveTo(-0.054, 0.004).lineTo(0.054, 0.004).lineTo(0, 0.036).closePath(), { depth: 0.004, bevelEnabled: false }), 'tulipWhite', [0, 0.124, 0.034])
  for (const s of [-1, 1]) D.strut([s * 0.07, 0.124, 0.034], [0, 0.17, 0.034], 0.0042, 'lutetiaLight', false, 5)
}
// 腳踏車
const dutchBike = tagged('prop', function dutchBike(L, [x, z], y, angle, token) {
  const B = placed(L, [x, y, z], angle)
  for (const s of [-1, 1]) {
    B.fine(new TorusGeometry(0.029, 0.0026, 6, 24), 'dutchIron', [s * 0.043, 0.031, 0])
    for (let i = 0; i < 4; i += 1) B.fine(box(0.056, 0.0011, 0.0011), 'taihu', [s * 0.043, 0.031, 0], [0, 0, i * 0.785])
  }
  for (const [p, q] of [[[-0.043, 0.031], [-0.018, 0.068]], [[-0.018, 0.068], [0.026, 0.068]], [[-0.043, 0.031], [-0.004, 0.028]], [[-0.004, 0.028], [-0.022, 0.078]], [[-0.004, 0.028], [0.03, 0.064]], [[0.043, 0.031], [0.024, 0.09]]]) B.strut([...p, 0], [...q, 0], 0.0026, token, false, 5)
  B.fine(rbox(0.022, 0.006, 0.012, 0.002), 'cedar', [-0.024, 0.081, 0])
  B.strut([0.024, 0.09, -0.017], [0.024, 0.09, 0.017], 0.0022, 'dutchIron', false, 5)
  B.fine(rbox(0.018, 0.016, 0.022, 0.004), 'straw', [0.042, 0.078, 0])
  B.fine(box(0.03, 0.003, 0.012), 'dutchIron', [-0.047, 0.066, 0])
  B.strut([-0.004, 0.028, 0.004], [0.002, 0.001, 0.014], 0.0016, 'dutchIron', false, 4)
})
// 運河欄杆：鐵柱、上下兩道橫桿與圓球柱頭
function canalRail(L, points, gap = 0.1, h = 0.075) {
  points.forEach(([x, y, z], i) => {
    if (i) {
      const [a, b, c] = points[i - 1]
      const n = Math.max(1, Math.round(Math.hypot(x - a, z - c) / gap))
      for (let k = i > 1 ? 1 : 0; k <= n; k += 1) {
        const [px, py, pz] = [a + ((x - a) * k) / n, b + ((y - b) * k) / n, c + ((z - c) * k) / n]
        L.fine(cyl(0.004, 0.005, h, 7), 'dutchIron', [px, py + h / 2, pz])
        L.fine(ball(0.006, 7, 5), 'dutchIron', [px, py + h + 0.003, pz])
      }
      for (const t of [0.5, 0.9]) L.strut([a, b + h * t, c], [x, y + h * t, z], 0.0026, 'dutchIron', false, 5)
    }
  })
}
// 停泊的船屋：深色船殼、奶油色艙房、圓窗、甲板花盆與躺椅
const houseboat = tagged('vehicle', function houseboat(L, [x, y, z], angle) {
  const V = L.rig([x, y, z], { type: 'bob', times: 1, height: 0.0045, ms: 5200 })
  const T = placed(V, [0, 0, 0], angle)
  const hull = (k, len) => {
    const s = new Shape().moveTo(-len, -0.055 * k).quadraticCurveTo(-len - 0.05, 0, -len, 0.055 * k)
    s.quadraticCurveTo(-len * 0.72, 0.1 * k, -len * 0.4, 0.1 * k).lineTo(len * 0.5, 0.1 * k).quadraticCurveTo(len * 0.95, 0.09 * k, len + 0.06, 0).quadraticCurveTo(len * 0.95, -0.09 * k, len * 0.5, -0.1 * k).lineTo(-len * 0.4, -0.1 * k).quadraticCurveTo(-len * 0.72, -0.1 * k, -len, -0.055 * k)
    return s
  }
  const deck = (k, len, h, token, py) => T.fine(new ExtrudeGeometry(hull(k, len), { depth: h, bevelEnabled: false }).rotateX(-HALF), token, [0, py, 0])
  deck(0.9, 0.33, 0.026, 'kilimRed', -0.012)
  deck(1, 0.345, 0.03, 'dutchBrickBrown', 0.014)
  deck(1.06, 0.355, 0.007, 'lutetiaLight', 0.044)
  deck(0.94, 0.335, 0.006, 'bridgeWood', 0.049)
  T.fine(box(0.38, 0.082, 0.14), 'creamDeep', [0.01, 0.096, 0])
  for (let i = 0; i < 5; i += 1) for (const s of [-1, 1]) T.fine(box(0.384, 0.002, 0.002), 'dutchMortar', [0.01, 0.066 + i * 0.015, s * 0.0705])
  T.fine(rbox(0.42, 0.012, 0.176, 0.005), 'slate', [0.01, 0.142, 0])
  T.fine(rbox(0.41, 0.006, 0.166, 0.003), 'taihu', [0.01, 0.15, 0])
  T.fine(box(0.07, 0.014, 0.06), 'bridgeWood', [0.09, 0.158, 0])
  for (const s of [-1, 1]) {
    for (const dx of [-0.12, -0.05, 0.02]) {
      T.fine(box(0.05, 0.044, 0.004), 'tulipWhite', [dx, 0.103, s * 0.071])
      T.fine(box(0.04, 0.034, 0.006), 'suiteLit', [dx, 0.103, s * 0.071])
      T.fine(box(0.003, 0.036, 0.0075), 'tulipWhite', [dx, 0.103, s * 0.071])
    }
    for (const dx of [0.09, 0.15]) {
      T.fine(cyl(0.017, 0.017, 0.006, 16).rotateX(HALF), 'bronze', [dx, 0.103, s * 0.071])
      T.fine(cyl(0.0125, 0.0125, 0.008, 16).rotateX(HALF), 'suiteLit', [dx, 0.103, s * 0.071])
    }
  }
  T.fine(box(0.004, 0.07, 0.044), 'dutchGreen', [-0.182, 0.09, 0])
  T.fine(cyl(0.007, 0.007, 0.05, 8), 'dutchIron', [-0.1, 0.176, 0.035])
  T.fine(cone(0.012, 0.01, 8), 'dutchIron', [-0.1, 0.205, 0.035])
  for (const [dx, dz] of [[-0.31, 0.03], [-0.3, -0.035], [0.25, 0.05], [0.25, -0.05], [0.3, 0]]) {
    T.fine(cyl(0.014, 0.011, 0.018, 10), 'clay', [dx, 0.064, dz])
    foliage(T, [dx, 0.08, dz], [0.014, 0.01, 0.014], 8, 0.0088, ['moss', 'tulipRose', 'parkLeaf', 'tulipYellow'], dx * 20 + dz)
  }
  for (const s of [-1, 1]) {
    T.fine(box(0.034, 0.004, 0.026), 'linen', [-0.236, 0.074, s * 0.034])
    T.fine(box(0.004, 0.036, 0.026), 'linen', [-0.252, 0.09, s * 0.034], [0, 0, 0.35])
    for (const dx of [-0.248, -0.224]) T.fine(box(0.003, 0.02, 0.024), 'teak', [dx, 0.063, s * 0.034])
  }
  T.strut([0.36, 0.05, 0], [0.36, 0.13, 0], 0.0022, 'dutchIron', false, 5)
  for (const [k, token] of [[0, 'kilimRed'], [1, 'tulipWhite'], [2, 'truckBlue']]) T.fine(box(0.042, 0.009, 0.002), token, [0.382, 0.124 - k * 0.009, 0])
})
// 觀光小艇：載著兩位客人慢慢划過橋洞
const canalLaunch = tagged('vehicle', function canalLaunch(L, [x, y, z], drive) {
  const V = L.rig([x, y, z], { type: 'drive', dir: [1, 0], min: drive[0], max: drive[1], ms: 30000 })
  const s = new Shape().moveTo(-0.13, -0.03).quadraticCurveTo(-0.15, 0, -0.13, 0.03).lineTo(0.05, 0.04).quadraticCurveTo(0.13, 0.03, 0.16, 0).quadraticCurveTo(0.13, -0.03, 0.05, -0.04).closePath()
  V.fine(new ExtrudeGeometry(s, { depth: 0.034, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 }).rotateX(-HALF), 'cedar', [0, 0.002, 0])
  V.fine(new ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: false }).rotateX(-HALF), 'straw', [0, 0.04, 0], [0, 0, 0], [0.9, 1, 0.82])
  for (const [dx, token, hat] of [[-0.07, 'truckBlue', 'straw'], [0, 'tulipRose', 'linen'], [0.05, 'tulipYellow', 'bark']]) {
    V.fine(box(0.018, 0.006, 0.062), 'cedarDeep', [dx, 0.05, 0])
    V.fine(capsule(0.011, 0.018), token, [dx, 0.072, 0])
    V.fine(ball(0.0095, 8, 6), 'cream', [dx, 0.098, 0])
    V.fine(ball(0.0102, 8, 5), hat, [dx, 0.102, 0], [0, 0, 0], [1, 0.7, 1])
  }
})
// 一朵鬱金香：杯形花苞、細莖與兩片葉
function tulip(L, x, y, z, token, k) {
  const h = 0.036 + (k % 3) * 0.004
  L.fine(cyl(0.0014, 0.0018, h, 4), 'parkLeaf', [x, y + h / 2, z])
  L.fine(new LatheGeometry([[0.001, 0], [0.0104, 0.005], [0.012, 0.014], [0.0094, 0.025], [0.002, 0.021]].map(([a, b]) => new Vector2(a, b)), 6), token, [x, y + h - 0.002, z], [((k % 5) - 2) * 0.05, k, 0])
  for (const s of [0, 1]) L.fine(leafBlade(0.034, 0.0095, { rise: 1.25, droop: 0.3, segments: 2 }), k % 2 ? 'parkLeaf' : 'moss', [x, y, z], [0, k * 1.9 + s * 3, 0])
}
function tulipBed(L, [x0, x1, z0, z1], y, token, inside = null) {
  if (!inside) L.fine(rbox(x1 - x0, 0.02, z1 - z0, 0.006), 'soil', [(x0 + x1) / 2, y + 0.004, (z0 + z1) / 2])
  const cols = Math.round((x1 - x0) / 0.034)
  const rows = Math.round((z1 - z0) / 0.032)
  for (let i = 0; i < cols; i += 1) for (let j = 0; j < rows; j += 1) {
    const k = i * 7 + j * 3
    const [x, z] = [x0 + ((x1 - x0) / cols) * (i + 0.5) + Math.sin(k * 2.1) * 0.004, z0 + ((z1 - z0) / rows) * (j + 0.5) + Math.cos(k * 1.7) * 0.004]
    if (!inside || inside(x, z)) tulip(L, x, y + 0.013, z, k % 11 ? token : 'tulipLilac', k)
  }
}
// 風車：磚造八角底座、木製迴廊、茅草塔身與緩緩轉動的格子扇葉
function dutchMill(L, [x, z], y, yaw) {
  const T = placed(L, [x, y, z], 0.3927)
  const base = 0.24
  T.fine(polyPrism(8, 0.215, base, 0.2), 'dutchBrickDeep', [0, base / 2, 0])
  for (let k = 0; k < 8; k += 1) {
    const F = placed(T, [Math.sin(k * 0.7854 + 0.3927) * 0.1925, 0, Math.cos(k * 0.7854 + 0.3927) * 0.1925], k * 0.7854 + 0.3927)
    brickFace(F, -0.079, 0.079, 0.03, base - 0.01, DUTCH_BRICKS.red, (px, py) => !(k % 2 === 1 && Math.abs(px) < 0.05 && py < 0.2))
    F.fine(box(0.17, 0.03, 0.016), 'taihu', [0, 0.015, 0.004])
    if (k === 7) dutchDoor(F, 0, { w: 0.06, h: 0.13, steps: 1 })
    else if (k % 2) dutchWindow(F, 0, 0.075, 0.055, 0.09)
  }
  // 迴廊與斜撐
  T.fine(polyPrism(8, 0.33, 0.014), 'bridgeWood', [0, base + 0.007, 0])
  for (let k = 0; k < 8; k += 1) {
    const [a, c] = [k * 0.7854, (k + 1) * 0.7854]
    const at = (t, r) => [Math.sin(t) * r, Math.cos(t) * r]
    const [p, q] = [at(a, 0.315), at(c, 0.315)]
    for (const t of [0, 0.5]) {
      const [px, pz] = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
      T.fine(box(0.01, 0.075, 0.01), 'logLight', [px, base + 0.05, pz])
    }
    for (const dy of [0.045, 0.085]) T.strut([p[0], base + dy, p[1]], [q[0], base + dy, q[1]], 0.0052, 'logLight', false, 5)
    const [i0, o0] = [at(a, 0.205), at(a, 0.3)]
    T.strut([i0[0], base - 0.1, i0[1]], [o0[0], base, o0[1]], 0.0075, 'cedar', false, 6)
    for (let i = 0; i < 4; i += 1) {
      const [m, n] = [at(a, 0.21 + i * 0.032), at(c, 0.21 + i * 0.032)]
      T.strut([m[0], base + 0.0145, m[1]], [n[0], base + 0.0145, n[1]], 0.0012, 'cedar', false, 4)
    }
  }
  // 茅草塔身：一圈圈往上收的草束
  const [b0, bh] = [base + 0.014, 0.46]
  const rad = (t) => 0.195 - 0.082 * t - 0.012 * Math.sin(t * Math.PI)
  T.fine(polyPrism(8, rad(0) + 0.006, 0.03), 'lutetia', [0, b0 + 0.02, 0])
  const rows = 15
  for (let r = 0; r < rows; r += 1) {
    const t = r / rows
    T.fine(polyPrism(8, rad(t) + 0.008, bh / rows + 0.006, rad(t + 1 / rows)), ['millThatch', 'millThatchLight', 'millThatch', 'millThatchDeep'][r % 4], [0, b0 + bh * (t + 0.5 / rows), 0])
  }
  for (let k = 0; k < 8; k += 1) T.strut([Math.sin(k * 0.7854) * (rad(0) + 0.004), b0 + 0.03, Math.cos(k * 0.7854) * (rad(0) + 0.004)], [Math.sin(k * 0.7854) * (rad(1) + 0.004), b0 + bh, Math.cos(k * 0.7854) * (rad(1) + 0.004)], 0.007, 'millThatchDeep', false, 6)
  for (const [k, t] of [[7, 0.28], [1, 0.3], [6, 0.62], [0, 0.62], [3, 0.4], [4, 0.6]]) {
    const a = k * 0.7854 + 0.3927
    const q = rad(t) * 0.924 + 0.004
    dutchWindow(placed(T, [Math.sin(a) * q, b0 + bh * t, Math.cos(a) * q], a), 0, 0, 0.042, 0.058)
  }
  // 可轉動的茅草帽：船形圓頂、尾桿
  const C = placed(L, [x, y + b0 + bh, z], yaw)
  C.fine(cyl(0.128, 0.122, 0.022, 24), 'dutchGreen', [0, 0.006, 0])
  const cap = new SphereGeometry(0.128, 22, 10, 0, Math.PI * 2, 0, HALF)
  C.fine(cap, 'millThatch', [0, 0.014, -0.012], [0, 0, 0], [0.94, 1.02, 1.16])
  for (let i = 0; i < 6; i += 1) C.fine(new TorusGeometry(0.12 * Math.cos(i * 0.2), 0.004, 5, 28).rotateX(HALF), i % 2 ? 'millThatchDeep' : 'millThatchLight', [0, 0.018 + Math.sin(i * 0.2) * 0.13, -0.012], [0, 0, 0], [0.96, 1, 1.17])
  C.fine(box(0.11, 0.09, 0.012), 'dutchGreen', [0, 0.05, 0.118])
  C.fine(box(0.096, 0.076, 0.014), 'tulipWhite', [0, 0.05, 0.119])
  C.fine(box(0.08, 0.06, 0.016), 'dutchGreen', [0, 0.05, 0.119])
  for (const s of [-1, 1]) C.strut([s * 0.08, 0.04, -0.1], [s * 0.016, -bh + 0.05, -0.31], 0.0058, 'logLight', false, 6)
  C.strut([0, 0.06, -0.12], [0, -bh + 0.03, -0.31], 0.0075, 'logLight', false, 6)
  C.strut([-0.12, 0.02, -0.1], [0.12, 0.02, -0.1], 0.0058, 'logLight', false, 6)
  C.strut([0, 0.055, 0.1], [0, 0.055, 0.19], 0.013, 'dutchIron', false, 10)
  // 扇葉
  const hub = [x + Math.sin(yaw) * 0.196, y + b0 + bh + 0.055, z + Math.cos(yaw) * 0.196]
  const S = placed(L.rig(hub, { type: 'spin', yaw, turns: -1, ms: 26000 }), [0, 0, 0], yaw)
  S.fine(cyl(0.024, 0.024, 0.034, 14).rotateX(HALF), 'dutchGreen', [0, 0, 0.004])
  S.fine(ball(0.014, 10, 8), 'kilimRed', [0, 0, 0.024])
  const R = 0.47
  for (let k = 0; k < 4; k += 1) {
    const a = k * HALF + 0.42
    const [c, s] = [Math.cos(a), Math.sin(a)]
    const p = (r, o, dz = 0) => [c * r - s * o, s * r + c * o, dz]
    S.strut(p(0.0, 0), p(R, 0), 0.0068, 'cedarDeep', false, 6)
    for (const o of [0.03, 0.058, 0.086]) S.strut(p(0.09, o, 0.002 + o * 0.12), p(R, o, 0.002 + o * 0.12), o > 0.08 ? 0.0034 : 0.0021, 'tulipWhite', false, 4)
    for (let i = 0; i <= 13; i += 1) S.strut(p(0.09 + (i * (R - 0.09)) / 13, -0.012), p(0.09 + (i * (R - 0.09)) / 13, 0.087, 0.0125), 0.0023, 'tulipWhite', false, 4)
    S.fine(box(R - 0.1, 0.022, 0.004), 'dutchGreen', p(0.285, -0.016, 0), [0, 0, a])
  }
}
function dutchCanal(b) {
  const L = unlined(plinth(b, '荷蘭特色住宿', 3.6, 1.4, { ornate: 0 }))
  b.outline = 'soft'
  const [M, R] = [1.74, 0.34]
  const Y = 0.2
  const WATER = 0.085
  const [N, F] = [-0.5, 0.45] // 運河兩岸
  const outline = roundedShape(M * 2, R).getSpacedPoints(260).map((p) => [p.x, p.y])
  const cut = (side, at, inset = 0) => {
    const list = []
    outline.forEach(([x, z], i) => {
      const [x2, z2] = outline[(i + 1) % outline.length]
      const [a, c] = [side * (z - at), side * (z2 - at)]
      const k = 1 - inset / M
      if (a >= 0) list.push([x * k, z * k])
      if (a >= 0 !== c >= 0) list.push([(x + ((x2 - x) * a) / (a - c)) * k, at])
    })
    return list
  }
  // 水面、河床與兩岸：外緣看得到一層層磚
  L.fine(box(M * 2 - 0.004, WATER, F - N + 0.08), 'canal', [0, WATER / 2, (N + F) / 2])
  for (const [side, at] of [[-1, N], [1, F]]) {
    const list = cut(side, at)
    const rows = 9
    for (let r = 0; r < rows; r += 1) L.fine(flatSlab(cut(side, at, 0.002 + (r % 2) * 0.003), (Y - 0.018) / rows), ['dutchBrick', 'dutchBrickDeep', 'dutchBrickLight'][(r * 2) % 3], [0, ((Y - 0.018) / rows) * r, 0])
    L.fine(flatSlab(list, 0.018), 'lutetia', [0, Y - 0.018, 0])
    // 駁岸磚面與石壓頂
    const W = placed(L, [0, 0, at - side * 0.002], side > 0 ? Math.PI : 0)
    brickFace(W, -M + 0.01, M - 0.01, WATER - 0.02, Y - 0.02, DUTCH_BRICKS.red, () => true, 0.05, 0.02)
    for (let i = 0; i < 24; i += 1) L.fine(rbox(0.139, 0.016, 0.05, 0.004), i % 3 ? 'lutetiaLight' : 'lutetia', [-M + 0.075 + i * 0.1444, Y + 0.002, at + side * 0.02])
  }
  // 磚鋪路面：人字交錯的紅磚
  const inside = insetOf(M, R)
  const pave = (test, [x0, x1, z0, z1]) => {
    const [bw, bd] = [0.052, 0.026]
    let k = 0
    for (let r = 0, z = z0; z < z1; r += 1, z += bd) for (let x = x0 + (r % 2) * bw * 0.5; x < x1; x += bw) {
      k += 1
      if (test(x, z) && inside(x, z) > 0.04) L.fine(box(bw - 0.004, 0.006, bd - 0.004), ['dutchBrickLight', 'dutchBrick', 'dutchBrickPlum', 'dutchBrickLight', 'dutchMortar'][Math.floor(Math.abs(Math.sin(k * 12.9898 + r * 78.233) * 43758.5)) % 5], [x, Y + 0.002, z])
    }
  }
  const onPath = (x, z) => (z < 0.73 && x < 0.95) || (x > 0.24 && x < 0.62 && z < 1.72)
  pave((x, z) => z > -1.0 && x > -1.22, [-1.7, 1.72, -0.99, N - 0.02])
  pave(onPath, [-1.72, 1.2, F + 0.06, 1.72])
  // 草地：左後方的小公園與右側風車庭園
  const lawnL = outline.filter(([x, z]) => x < -1.24 && z < -0.6).map(([x, z]) => [x * 0.985, z * 0.985])
  L.fine(flatSlab([...lawnL, [-1.26, -1.7], [-1.24, -1.0], [-1.3, -0.62]].sort((a, c) => Math.atan2(a[1] + 1.15, a[0] + 1.48) - Math.atan2(c[1] + 1.15, c[0] + 1.48)), 0.012), 'dutchLawn', [0, Y, 0])
  const lawnR = outline.filter(([x, z]) => x > 0.66 && z > 0.54).map(([x, z]) => [x * 0.985, z * 0.985])
  L.fine(flatSlab([...lawnR, [0.7, 1.7], [0.66, 0.9], [0.98, 0.56]].sort((a, c) => Math.atan2(a[1] - 1.1, a[0] - 1.2) - Math.atan2(c[1] - 1.1, c[0] - 1.2)), 0.012), 'dutchLawn', [0, Y, 0])
  const lawnB = outline.filter(([x, z]) => x > 1.12 && z < -1.02).map(([x, z]) => [x * 0.985, z * 0.985])
  L.fine(flatSlab([...lawnB, [1.12, -1.7], [1.12, -1.02], [1.7, -1.02]].sort((a, c) => Math.atan2(a[1] + 1.35, a[0] - 1.4) - Math.atan2(c[1] + 1.35, c[0] - 1.4)), 0.012), 'dutchLawn', [0, Y, 0])

  // ---- 五棟運河街屋 ----
  canalHouse(L, -0.92, 0.5, { gable: 'bell', gh: 0.38, bricks: 'red', shop: 1, sides: [-1], flowers: [0], floors: 2 })
  canalHouse(L, -0.475, 0.39, { gable: 'cornice', gh: 0.24, bricks: 'brown', slate: true, shop: -1, bays: 3, ground: 0.25, fh: 0.24 })
  canalHouse(L, -0.09, 0.38, { gable: 'neck', gh: 0.36, bricks: 'plum', bays: 2, door: -1, fh: 0.232 })
  canalHouse(L, 0.33, 0.46, { gable: 'cornice', gh: 0.25, bricks: 'red', bays: 3, door: -1, fh: 0.26, flowers: [0] })
  canalHouse(L, 0.82, 0.52, { gable: 'crown', gh: 0.4, bricks: 'brown', shop: 2, sides: [1], fh: 0.25, flowers: [0], ground: 0.25, awning: 'tulipRose' })
  dutchChimney(L, [-0.76, 1.03, -1.34], 0.2)
  dutchChimney(L, [-0.32, 1.0, -1.32], 0.2)
  dutchChimney(L, [0.14, 1.06, -1.3], 0.22)
  dutchChimney(L, [0.66, 1.08, -1.38], 0.2)

  // ---- 磚拱橋 ----
  const [BX, BW] = [0.44, 0.36]
  const zc = (N + F) / 2
  archBridge(retoken(L, { stone: 'dutchBrick', white: 'lutetiaLight', creamDeep: 'dutchMortar' }), [BX, zc], 1.36, BW, HALF, Y - 0.026, 0.115, 0.4)
  const span = 0.68
  const deckY = (z) => Y - 0.006 + 2 * 0.115 * 0.5 * 2 * (1 - ((z - zc) / span) ** 2) * 0.5
  for (const s of [-1, 1]) {
    const S = placed(L, [BX + s * (BW / 2 + 0.001), 0, zc], s * HALF)
    brickFace(S, -span, span, 0.02, 0.33, DUTCH_BRICKS.red, (px, py) => py < deckY(zc + px) - 0.008 && !((px / 0.425) ** 2 + (py / 0.275) ** 2 < 1), 0.046, 0.018)
    for (let i = 0; i <= 26; i += 1) {
      const a = (i / 26) * Math.PI
      S.fine(box(0.03, 0.036, 0.012), i % 2 ? 'dutchBrickLight' : 'lutetiaLight', [Math.cos(a) * 0.412, 0.004 + Math.sin(a) * 0.262, 0.002], [0, 0, a])
    }
    canalRail(L, Array.from({ length: 13 }, (_, i) => zc - span + 0.03 + ((span * 2 - 0.06) * i) / 12).map((z) => [BX + s * (BW / 2 - 0.008), deckY(z) + 0.03, z]), 0.11)
  }
  for (let r = 0; r < 50; r += 1) {
    const z = zc - span + 0.014 + r * 0.0272
    for (let i = 0; i < 6; i += 1) L.fine(box(0.048, 0.006, 0.0235), ['dutchBrickLight', 'dutchBrick', 'dutchBrickPlum', 'dutchMortar'][Math.floor(Math.abs(Math.sin(r * 12.9 + i * 78.2) * 4375.8)) % 4], [BX - 0.13 + i * 0.0505 + (r % 2) * 0.012 - 0.006, deckY(z) + 0.0015, z], [Math.atan(((z - zc) / span) * 0.338), 0, 0])
  }

  // ---- 河岸欄杆、船 ----
  canalRail(L, [[0.66, Y, N - 0.04], [1.68, Y, N - 0.04]], 0.13)
  canalRail(L, [[-1.68, Y, N - 0.04], [-1.36, Y, N - 0.04]], 0.11)
  canalRail(L, [[1.68, Y, N - 0.04], [1.7, Y, -0.8]], 0.12)
  houseboat(L, [-0.86, WATER + 0.006, -0.32], 0)
  canalLaunch(L, [0, WATER - 0.004, 0.18], [-1.54, 1.54])
  for (const x of [-1.32, -0.42]) withTag({ kind: 'prop' }, () => {
    L.fine(cyl(0.018, 0.02, 0.17, 10), 'cedarDeep', [x, WATER + 0.075, -0.16 - (x > -1 ? 0 : 0.16)])
    L.fine(cyl(0.021, 0.021, 0.014, 10), 'tulipWhite', [x, WATER + 0.166, -0.16 - (x > -1 ? 0 : 0.16)])
  })
  const gang = placed(L, [-1.1, 0, -0.475])
  withTag({ kind: 'steps' }, () => {
    gang.fine(box(0.07, 0.008, 0.09), 'bridgeWood', [0, Y + 0.012, -0.0])
    for (const s of [-1, 1]) gang.strut([s * 0.034, Y + 0.06, -0.044], [s * 0.034, Y + 0.05, 0.042], 0.0026, 'dutchIron', false, 5)
  })

  // ---- 鬱金香花田 ----
  const colors = ['tulipRose', 'tulipPink', 'tulipLilac', 'tulipYellow', 'tulipRose', 'tulipOrange', 'tulipPink', 'tulipWhite', 'tulipRose']
  const [T0, TW] = [-1.665, 0.202]
  const field = [...cut(1, 0.76).filter(([x]) => x < 0.18), [0.18, 1.69], [0.18, 0.76]].map(([x, z]) => [Math.max(x, -M + 0.05), Math.min(z, M - 0.05)])
  L.fine(flatSlab(field, 0.012), 'soil', [0, Y, 0])
  colors.forEach((token, i) => {
    const x0 = T0 + i * TW
    tulipBed(L, [x0, x0 + TW - 0.03, 0.8, 1.66], Y, token, (x, z) => inside(x, z) > 0.085)
  })
  for (let i = 0; i < 20; i += 1) L.fine(rbox(0.084, 0.02, 0.026, 0.004), i % 3 ? 'lutetiaLight' : 'lutetia', [-1.46 + i * 0.0855, Y + 0.012, 0.765])

  // ---- 風車與庭園 ----
  dutchMill(L, [1.24, 1.12], Y + 0.01, -0.42)
  tulipBed(L, [0.72, 0.9, 0.66, 0.84], Y + 0.008, 'tulipPink')
  tulipBed(L, [0.72, 0.94, 1.38, 1.62], Y + 0.008, 'tulipYellow')
  tulipBed(L, [1.02, 1.36, 1.52, 1.66], Y + 0.008, 'tulipOrange')
  for (let i = 0; i < 6; i += 1) L.fine(polyPrism(6, 0.036, 0.01), i % 2 ? 'taihu' : 'lutetia', [0.66 + i * 0.062, Y + 0.014, 1.12 + (i % 2) * 0.03], [0, i, 0])
  const bush = (list) => list.forEach(([x, z, s, f]) => azalea(placed(L, [0, Y + 0.004, 0]), [x, z], s, f))
  bush([[1.6, 0.66, 1, null], [1.62, 1.3, 1.05, null], [1.48, 1.56, 0.9, 'tulipPink'], [1.4, 0.66, 0.85, 'tulipRose'], [1.02, 0.66, 0.8, null], [1.64, 0.96, 0.8, null]])

  // ---- 街道：樹、長椅、街燈、腳踏車、咖啡座、盆栽 ----
  weepingWillow(placed(L, [0, Y + 0.008, 0]), [-1.52, -1.02], 1.35)
  cityTree(L, [-1.27, -0.78], 1.35, Y + 0.004)
  cityTree(L, [1.36, -1.22], 1.7, Y)
  bush([[-1.64, -0.84, 0.6, 'tulipPink'], [-1.4, -1.36, 0.9, null], [-1.36, -1.52, 0.8, null], [1.24, -1.46, 0.9, null], [1.5, -1.46, 1, 'tulipRose'], [1.62, -1.2, 0.8, null]])
  const bench = (x, z, a) => slatBench(retoken(placed(L, [0, Y + 0.004, 0]), { hanokDark: 'dutchIron' }), [x, z], a)
  bench(-1.5, -0.66, 0)
  bench(-0.6, -0.6, 0)
  bench(-0.9, 0.62, Math.PI)
  bench(-0.34, 0.62, Math.PI)
  const lampAt = (x, z) => parisLamp(retoken(placed(L, [0, Y + 0.003, 0]), { euroIron: 'dutchIron' }), [x, z], 0.24)
  ;[[-1.14, -0.6], [-0.26, -0.6], [1.0, -0.6], [-1.4, 0.56], [0.18, 0.62], [0.68, 0.6]].forEach(([x, z]) => lampAt(x, z))
  ;[[0.7, 'truckBlue'], [0.76, 'kilimRed'], [0.82, 'dutchGreen'], [0.88, 'tulipOrange']].forEach(([x, t], i) => dutchBike(L, [x + i * 0.012, -0.61], Y + 0.006, HALF + 0.25, t))
  dutchBike(L, [1.24, -0.6], Y + 0.006, 0.1, 'truckBlue')
  dutchBike(L, [0.02, 0.7], Y + 0.006, 0.05, 'dutchGreen')
  for (const [x, z, a] of [[0.7, -0.84, 0.3], [0.94, -0.84, -0.4], [1.16, -0.86, 0.6]]) cafeTable(L, [x, z], a, Y + 0.006)
  withTag({ kind: 'prop' }, () => {
    const A = placed(L, [0.56, Y + 0.006, -0.82], 0.3)
    for (const s of [-1, 1]) A.fine(box(0.052, 0.085, 0.005), 'cedarDeep', [0, 0.042, s * 0.012], [s * -0.22, 0, 0])
    A.fine(box(0.042, 0.066, 0.006), 'dutchIron', [0, 0.046, 0.0135], [-0.22, 0, 0])
    for (let i = 0; i < 4; i += 1) A.fine(box(0.024 - (i % 2) * 0.008, 0.003, 0.007), 'tulipWhite', [0, 0.062 - i * 0.011, 0.0135 - i * 0.0024 + 0.004], [-0.22, 0, 0])
  })
  const pots = (list) => list.forEach(([x, z, s, f]) => pottedPlant(placed(L, [0, Y + 0.004, 0]), [x, z], s, f))
  pots([[-1.13, -0.95, 1, 'tulipRose'], [-0.66, -0.95, 1.1, 'tulipPink'], [-0.29, -0.95, 1.1, null], [0.08, -0.95, 1.2, null], [0.5, -0.95, 1, 'tulipYellow'], [1.12, -0.96, 1.1, 'tulipRose'], [-1.13, -0.86, 0.8, 'tulipYellow']])
  for (const [x, z] of [[-0.84, -0.56], [-0.02, -0.56], [0.14, -0.56]]) withTag({ kind: 'prop' }, () => L.fine(cyl(0.009, 0.013, 0.05, 9), 'dutchIron', [x, Y + 0.03, z]))

  // ---- 旅客 ----
  traveler(L, [-0.4, -0.76], Y + 0.006, 1.4, ['kilimRed', 'indigo', 'straw'], 'truckBlue')
  traveler(L, [0.46, -0.1], deckY(-0.1) + 0.006, 0, ['truckBlue', 'graphite', 'straw'], 'kilimRed')
  traveler(L, [-0.06, 0.6], Y + 0.006, Math.PI, ['tulipOrange', 'cedarDeep', 'rose'])
  traveler(L, [0.06, 0.6], Y + 0.006, 2.9, ['tulipRose', 'linen', 'cedar'], 'indigo')
  traveler(L, [0.44, 1.2], Y + 0.006, 0.3, ['tulipYellow', 'indigo', 'rose'])
  traveler(L, [-0.98, -0.78], Y + 0.006, 2.7, ['dutchGreen', 'linen', 'clay'])
}

// ---------- 英式特色住宿 ----------
// 英國鄉間：石造城堡莊園、茅草屋頂農舍、碎石小路、池塘石橋與羊群
const BRIT_STONES = ['britStone', 'britStoneLight', 'britStone', 'britStoneDeep', 'britStoneGray', 'britStoneLight']
const hash2 = (a, b) => Math.abs(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453) % 1
// 大小不一的石塊牆（面向 +z）：keep(x, y) 為 false 的地方不砌
function rubbleFace(F, x0, x1, y0, y1, keep = () => true, bh = 0.024, seed = 0) {
  const rows = Math.max(1, Math.round((y1 - y0) / bh))
  const rh = (y1 - y0) / rows
  for (let r = 0; r < rows; r += 1) for (let i = 0, l = x0; l < x1 - 0.004; i += 1) {
    const n = hash2(r + seed, i * 3.7)
    const w = Math.min(x1 - l, (0.026 + n * 0.034) * (i || r % 2 ? 1 : 0.6))
    const [px, py] = [l + w / 2, y0 + rh * (r + 0.5)]
    l += w
    if (w > 0.008 && keep(px, py)) F.fine(box(w - 0.003, rh - 0.003, 0.009 + n * 0.004), BRIT_STONES[Math.floor(hash2(i + seed, r * 5.1) * 6)], [px, py, 0.001])
  }
}
// 石框豎格窗
function mullionWindow(F, x, y, w, h, { cols = 2, arch = false } = {}) {
  F.fine(box(w + 0.024, h + 0.02, 0.012), 'britTrim', [x, y + h / 2, 0.004])
  F.fine(box(w + 0.034, 0.008, 0.02), 'britTrim', [x, y - 0.012, 0.007])
  if (arch) F.fine(box(w + 0.038, 0.009, 0.02), 'britTrim', [x, y + h + 0.013, 0.007])
  F.fine(box(w, h, 0.0145), 'suiteLit', [x, y + h / 2, 0.004])
  for (let i = 1; i < cols; i += 1) F.fine(box(0.006, h, 0.018), 'britTrim', [x - w / 2 + (w / cols) * i, y + h / 2, 0.004])
  F.fine(box(w, 0.005, 0.018), 'britTrim', [x, y + h * 0.62, 0.004])
  for (let i = 0; i < cols; i += 1) for (const t of [0.22, 0.42, 0.82]) F.fine(box(w / cols, 0.0016, 0.0155), 'dutchIron', [x - w / 2 + (w / cols) * (i + 0.5), y + h * t, 0.004])
}
function britDoor(F, x, w, h) {
  F.fine(archPane(w + 0.034, h + 0.02, 0.014), 'britTrim', [x, 0, 0])
  F.fine(archPane(w, h, 0.018), 'cedar', [x, 0, 0])
  for (let i = -2; i <= 2; i += 1) F.fine(box(0.0022, h - w * 0.34, 0.002), 'cedarDeep', [x + i * (w / 5.4), (h - w * 0.34) / 2, 0.0185])
  for (const dy of [0.03, 0.09]) F.fine(box(w - 0.01, 0.005, 0.003), 'bronzeDeep', [x, dy, 0.0185])
  F.fine(ball(0.004, 6, 4), 'gilt', [x + w * 0.3, 0.06, 0.021])
}
const SLATE = { shake: 'britSlate', shakeLight: 'britSlateLight', shakeDeep: 'britSlateDeep', logDeep: 'britSlateDeep' }
// 階梯狀山牆的石屋：屋脊沿自己的 x；fronts 為要砌石塊與開窗的牆
function manorBlock(L, [x, z], y, rot, { w, d, h, rise, front = [], back = [], left = [], right = [], doors = [], gables = [1, 1], dormers = [], seed = 1 }) {
  const T = placed(L, [x, y, z], rot)
  T.fine(box(w - 0.008, h, d - 0.008), 'britStoneDeep', [0, h / 2, 0])
  const wall = (F, len, list, ends = null) => {
    const holes = [...list.map(([a, b, c, e]) => [a, b, c, e]), ...(ends ? [] : [])]
    const inHole = (px, py) => holes.some(([a, b, c, e]) => Math.abs(px - a) < c / 2 + 0.016 && py > b - 0.014 && py < b + e + 0.018)
    rubbleFace(F, -len / 2, len / 2, 0, h, (px, py) => !inHole(px, py) && !(ends === null && F.doors?.some(([a, dw, dh]) => Math.abs(px - a) < dw / 2 + 0.014 && py < dh + 0.016)), 0.0245, seed + len)
    list.forEach(([a, b, c, e, cols = 2]) => mullionWindow(F, a, b, c, e, { cols, arch: b < 0.2 }))
  }
  const face = (px, pz, r, len, list, door = []) => {
    const F = placed(T, [px, 0, pz], r)
    F.doors = door
    wall(F, len, list)
    door.forEach(([a, dw, dh]) => britDoor(F, a, dw, dh))
    for (const s of [-1, 1]) for (let i = 0; i < Math.round(h / 0.036); i += 1) F.fine(box(i % 2 ? 0.034 : 0.024, 0.032, 0.013), 'britTrim', [s * (len / 2 - (i % 2 ? 0.016 : 0.011)), 0.018 + i * 0.036, 0.0015])
    return F
  }
  face(0, d / 2, 0, w, front, doors)
  face(0, -d / 2, Math.PI, w, back)
  const L1 = face(-w / 2, 0, -HALF, d, left)
  const R1 = face(w / 2, 0, HALF, d, right)
  // 石板屋頂
  const S = retoken(placed(T, [0, h + rise, 0]), SLATE)
  for (const s of [-1, 1]) shakeSlope(S, 0, s, d / 2 + 0.018, rise + 0.012, [-w / 2 + 0.02, w / 2 - 0.02], [-w / 2 + 0.02, w / 2 - 0.02], seed)
  T.fine(rbox(w - 0.03, 0.016, 0.026, 0.006), 'britSlateDeep', [0, h + rise + 0.006, 0])
  // 階梯山牆
  ;[L1, R1].forEach((F, i) => {
    if (!gables[i]) return
    const n = 7
    for (let k = 0; k < n; k += 1) {
      const half = (d / 2 + 0.012) * (1 - k / n)
      const y0 = h + (rise * k) / n - 0.004
      F.fine(box(half * 2, rise / n + 0.024, 0.044), 'britStoneDeep', [0, y0 + rise / n / 2 + 0.006, -0.02])
      rubbleFace(F, -half, half, y0, y0 + rise / n + 0.004, () => true, 0.022, seed + k)
      for (const s of [-1, 1]) F.fine(box(d / 2 / n + 0.014, 0.01, 0.056), 'britTrim', [s * (half - d / 4 / n), y0 + rise / n + 0.022, -0.02])
    }
    F.fine(box(0.05, 0.03, 0.05), 'britTrim', [0, h + rise + 0.03, -0.02])
  })
  dormers.forEach(([dx, side]) => {
    const D = placed(T, [dx, h + rise * 0.16, side * (d / 2) * 0.86], side > 0 ? 0 : Math.PI)
    D.fine(box(0.094, 0.11, 0.14), 'britStone', [0, 0.05, -0.06])
    mullionWindow(D, 0, 0.022, 0.05, 0.062)
    D.fine(new ExtrudeGeometry(new Shape().moveTo(-0.047, 0).lineTo(0.047, 0).lineTo(0, 0.05).closePath(), { depth: 0.13, bevelEnabled: false }), 'britStoneLight', [0, 0.105, -0.122])
    const Q = retoken(placed(D, [0, 0.163, -0.052], HALF), SLATE)
    for (const s of [-1, 1]) shakeSlope(Q, 0, s, 0.062, 0.062, [-0.08, 0.08], [-0.08, 0.08], seed + dx)
  })
  return T
}
function britChimney(L, [x, y, z], h, pots = 2, token = null) {
  const T = placed(L, [x, y, z])
  T.fine(box(0.075, h, 0.06), token ?? 'britStoneDeep', [0, h / 2, 0])
  for (const [r, w, off] of [[0, 0.075, 0.03], [Math.PI, 0.075, 0.03], [HALF, 0.06, 0.0375], [-HALF, 0.06, 0.0375]]) {
    const F = placed(T, [Math.sin(r) * off, 0, Math.cos(r) * off], r)
    if (token) brickFace(F, -w / 2, w / 2, 0, h, DUTCH_BRICKS.red, () => true, 0.024, 0.012)
    else rubbleFace(F, -w / 2, w / 2, 0, h, () => true, 0.02, x * 9 + r)
  }
  T.fine(box(0.092, 0.012, 0.076), 'britTrim', [0, h + 0.004, 0])
  for (let i = 0; i < pots; i += 1) T.fine(cyl(0.0095, 0.012, 0.036, 10), 'terra', [(i - (pots - 1) / 2) * 0.034, h + 0.026, 0])
}
// 圓塔：一圈圈石塊、狹窗、挑出的垛口
function keepTower(L, [x, y, z], r, h, { crown = true, windows = [], spire = 0, corbel = 0 } = {}) {
  const T = placed(L, [x, y, z])
  T.fine(cyl(r - 0.003, r - 0.001, h, 28), 'britStoneDeep', [0, h / 2, 0])
  if (corbel) T.fine(new LatheGeometry([[0.001, -corbel], [r * 0.3, -corbel * 0.8], [r * 0.7, -corbel * 0.35], [r + 0.004, 0], [0.001, 0]].map(([a, b]) => new Vector2(a, b)), 20), 'britStone')
  const rows = Math.round(h / 0.0245)
  const count = Math.round((r * Math.PI * 2) / 0.044)
  for (let i = 0; i < rows; i += 1) for (let k = 0; k < count; k += 1) {
    const a = ((k + (i % 2) * 0.5) / count) * Math.PI * 2
    const cy = (h / rows) * (i + 0.5)
    if (windows.some(([wa, wy, ww, wh]) => Math.abs(Math.atan2(Math.sin(a - wa), Math.cos(a - wa))) * r < ww / 2 + 0.024 && cy > wy - 0.016 && cy < wy + wh + 0.02)) continue
    T.fine(box(((r * Math.PI * 2) / count) * (0.86 + hash2(i, k) * 0.1), h / rows - 0.003, 0.01), BRIT_STONES[Math.floor(hash2(k * 1.7, i) * 6)], [Math.sin(a) * r, cy, Math.cos(a) * r], [0, a, 0])
  }
  windows.forEach(([a, wy, ww, wh, door]) => {
    const F = placed(T, [Math.sin(a) * (r - 0.004), wy, Math.cos(a) * (r - 0.004)], a)
    if (door) britDoor(F, 0, ww, wh)
    else mullionWindow(F, 0, 0, ww, wh, { cols: ww > 0.05 ? 2 : 1 })
  })
  if (crown) {
    T.fine(new LatheGeometry([[r - 0.01, -0.03], [r + 0.022, 0.004], [r + 0.024, 0.04], [r + 0.004, 0.04], [r + 0.004, 0.012], [0.001, 0.012]].map(([a, b]) => new Vector2(a, b)), 28), 'britStoneLight', [0, h, 0])
    const n = 12
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2
      T.fine(box(0.034, 0.036, 0.022), 'britStone', [Math.sin(a) * (r + 0.014), h + 0.056, Math.cos(a) * (r + 0.014)], [0, a, 0])
      T.fine(box(0.038, 0.007, 0.028), 'britTrim', [Math.sin(a) * (r + 0.014), h + 0.077, Math.cos(a) * (r + 0.014)], [0, a, 0])
      T.fine(box(0.014, 0.026, 0.018), 'britTrim', [Math.sin(a + 0.26) * (r + 0.006), h - 0.012, Math.cos(a + 0.26) * (r + 0.006)], [0, a + 0.26, 0])
    }
  }
  if (!spire) return
  T.fine(cyl(r + 0.012, r + 0.004, 0.014, 24), 'britTrim', [0, h + 0.004, 0])
  const rings = Math.round(spire / 0.022)
  for (let i = 0; i < rings; i += 1) {
    const t = i / rings
    const q = (r + 0.022) * (1 - t) + 0.003
    T.fine(cyl(q - (r + 0.022) / rings - 0.001, q, spire / rings + 0.003, 18), ['britSlate', 'britSlateLight', 'britSlateDeep'][i % 3], [0, h + 0.012 + spire * (t + 0.5 / rings), 0])
  }
  T.fine(ball(0.006, 8, 6), 'gilt', [0, h + spire + 0.016, 0])
  T.fine(cyl(0.001, 0.002, 0.034, 5), 'gilt', [0, h + spire + 0.034, 0])
}
// 茅草屋頂：厚實圓潤的草面，屋簷在窗戶上方拱起，屋脊有扇貝形壓邊
function cottageThatch(T, w, d, y, rise, { brows = [], over = 0.07, trim = true } = {}) {
  const N = Math.round(w / 0.0085)
  const run = d / 2 + over
  const drop = (rise * over) / (d / 2)
  const brow = (x, t, s) => (s > 0 ? brows.reduce((m, [bx, bw, bh]) => Math.max(m, bh * Math.exp(-(((x - bx) / bw) ** 4))), 0) : 0) * t ** 2.4
  const at = (i, k, s) => {
    const x = -w / 2 + (w * i) / N
    const wob = 0.004 * Math.sin(i * 0.9) + 0.003 * Math.sin(i * 2.7 + 1)
    const end = 1 - 0.05 * Math.max(0, 1 - Math.min(i, N - i) / 7) ** 2
    if (k <= 10) {
      const t = k / 10
      return [x, y + rise + 0.035 - (rise + drop) * t ** 1.08 * end + brow(x, t, s) + wob * t, s * run * (t + 0.05 * Math.sin(t * Math.PI))]
    }
    const [dy, dz] = [[-0.022, 0.0], [-0.04, -0.02], [-0.044, -0.06]][k - 11]
    return [x, y + 0.035 - drop + brow(x, 1, s) + dy + wob, s * (run + dz)]
  }
  const groups = new Map()
  for (const s of [-1, 1]) for (let i = 0; i < N; i += 1) for (let k = 0; k < 13; k += 1) {
    const n = hash2(i, s + Math.floor(k / 4) * 0.7)
    const token = k > 9 ? 'britThatchDeep' : n < 0.42 ? 'britThatch' : n < 0.76 ? 'britThatchLight' : 'britThatchDeep'
    if (!groups.has(token)) groups.set(token, [])
    const [a, b, c, e] = [at(i, k, s), at(i + 1, k, s), at(i + 1, k + 1, s), at(i, k + 1, s)]
    groups.get(token).push(...(s > 0 ? [...a, ...e, ...c, ...a, ...c, ...b] : [...a, ...c, ...e, ...a, ...b, ...c]))
  }
  for (const [token, list] of groups) {
    const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(list, 3))
    g.computeVertexNormals()
    T.fine(g, token)
  }
  // 兩端的草束斷面
  for (const e of [0, N]) {
    const pts = []
    for (let k = 13; k >= 0; k -= 1) pts.push(at(e, k, -1))
    for (let k = 1; k <= 13; k += 1) pts.push(at(e, k, 1))
    // 只畫草的厚度，下方露出山牆
    const inner = Array.from({ length: 21 }, (_, i) => at(e, Math.abs(i - 10), i < 10 ? 1 : -1)).map(([px, py, pz]) => [px, py - 0.05, pz * 0.96])
    const shape = new Shape([...pts, ...inner].map(([, py, pz]) => new Vector2(e ? -pz : pz, py)))
    T.fine(new ExtrudeGeometry(shape, { depth: 0.004, bevelEnabled: false }).rotateY(e ? HALF : -HALF), 'britThatchDeep', [e ? w / 2 - 0.003 : -w / 2 + 0.003, 0, 0])
  }
  if (!trim) return
  // 屋脊壓邊：扇貝形下緣、交叉的榛木條
  for (const s of [-1, 1]) {
    const tilt = Math.atan2(rise, run)
    const n = Math.round(w / 0.07)
    for (let i = 0; i < n; i += 1) {
      const cx = -w / 2 + (w / n) * (i + 0.5)
      const C = (o, lift) => [cx, y + rise + 0.035 - o * Math.sin(tilt) + lift * Math.cos(tilt), s * (o * Math.cos(tilt) + lift * Math.sin(tilt) + 0.012)]
      T.fine(box(w / n - 0.001, 0.012, 0.085), 'britThatchLight', C(0.042, 0.008), [s * tilt, 0, 0])
      T.fine(cyl(w / n / 2, w / n / 2, 0.012, 14), 'britThatchLight', C(0.084, 0.008), [s * tilt, 0, 0])
      for (const a of [-1, 1]) T.fine(box(0.05, 0.003, 0.004), 'britThatchDeep', C(0.052, 0.0155), [s * tilt, a * 0.7, 0])
      T.fine(box(w / n, 0.003, 0.004), 'britThatchDeep', C(0.074, 0.0155), [s * tilt, 0, 0])
    }
  }
  T.fine(capsule(0.021, w - 0.05).rotateZ(HALF), 'britThatchLight', [0, y + rise + 0.036, 0])
}
// 毛地黃、羽扇豆：高高一串的鐘形花
const foxgloves = tagged('prop', function foxgloves(L, [x, z], y, n = 4, token = 'foxglove', s = 1) {
  for (let i = 0; i < n; i += 1) {
    const [px, pz, h] = [x + Math.cos(i * 2.4) * 0.024 * s, z + Math.sin(i * 2.4) * 0.024 * s, (0.1 + (i % 3) * 0.018) * s]
    L.fine(cyl(0.0014, 0.002, h, 4), 'parkLeaf', [px, y + h / 2, pz])
    for (let k = 0; k < 7; k += 1) L.fine(ball((0.0088 - k * 0.0009) * s, 6, 4), k % 3 === 2 ? 'petal' : token, [px + Math.cos(k * 2.1) * 0.0045, y + h * (0.42 + k * 0.095), pz + Math.sin(k * 2.1) * 0.0045])
  }
  foliage(L, [x, y + 0.014, z], [0.036 * s, 0.012, 0.036 * s], 9, 0.014 * s, ['moss', 'parkLeaf', 'parkLeafDeep'], x * 9)
})
const sheep = tagged('prop', function sheep(L, [x, z], y, angle, graze = true) {
  const T = placed(L, [x, y, z], angle)
  T.fine(ball(0.03, 10, 8), 'linen', [0, 0.042, 0], [0, 0, 0], [1.3, 0.92, 0.9])
  for (let i = 0; i < 22; i += 1) {
    const [a, b] = [i * 2.4, Math.acos(1 - (i + 0.5) / 13)]
    T.fine(ball(0.0095, 6, 4), i % 3 ? 'linen' : 'cream', [Math.cos(a) * Math.sin(b) * 0.036, 0.042 + Math.cos(b) * 0.025, Math.sin(a) * Math.sin(b) * 0.026])
  }
  for (const [lx, lz] of [[-0.022, -0.012], [-0.022, 0.012], [0.022, -0.012], [0.022, 0.012]]) T.fine(cyl(0.0036, 0.003, 0.026, 6), 'jiufenWood', [lx, 0.012, lz])
  const hy = graze ? 0.022 : 0.058
  T.strut([0.03, 0.046, 0], [0.05, hy + 0.004, 0], 0.0095, 'linen', false, 7)
  T.fine(ball(0.0105, 8, 6), 'jiufenWood', [0.056, hy, 0], [0, 0, graze ? -0.9 : -0.3], [1.35, 0.85, 0.85])
  for (const s of [-1, 1]) T.fine(ball(0.005, 6, 4), 'jiufenWood', [0.049, hy + 0.008, s * 0.012], [0, 0, 0], [0.7, 0.6, 1.4])
})
const mallard = tagged('prop', function mallard(L, [x, y, z], angle, white = false) {
  const T = placed(L, [x, y, z], angle)
  T.fine(ball(0.013, 8, 6), white ? 'tulipWhite' : 'bark', [0, 0.007, 0], [0, 0, 0], [1.5, 0.75, 0.95])
  T.fine(cone(0.006, 0.014, 6), white ? 'tulipWhite' : 'cedarDeep', [-0.02, 0.011, 0], [0, 0, 1])
  T.fine(cyl(0.004, 0.005, 0.014, 6), 'tulipWhite', [0.013, 0.017, 0])
  T.fine(ball(0.0066, 8, 6), white ? 'tulipWhite' : 'pine', [0.015, 0.027, 0])
  T.fine(box(0.008, 0.0025, 0.005), 'gilt', [0.023, 0.026, 0])
})
// 乾砌石牆：沿折線，頂上一排立石
function dryWall(L, points, height, h = 0.07) {
  points.slice(1).forEach(([x2, z2], i) => {
    const [x1, z1] = points[i]
    const w = Math.hypot(x2 - x1, z2 - z1)
    const y = Math.min(height(x1, z1), height(x2, z2)) - 0.012
    const F = placed(L, [(x1 + x2) / 2, y, (z1 + z2) / 2], -Math.atan2(z2 - z1, x2 - x1))
    const hh = h + Math.abs(height(x1, z1) - height(x2, z2)) + 0.012
    F.fine(box(w + 0.006, hh, 0.032), 'britStoneDeep', [0, hh / 2, 0])
    for (const s of [0, Math.PI]) rubbleFace(placed(F, [0, 0, s ? -0.016 : 0.016], s), -w / 2, w / 2, 0, hh, () => true, 0.019, i * 7 + s)
    const n = Math.max(1, Math.round(w / 0.022))
    for (let k = 0; k < n; k += 1) F.fine(rbox(w / n - 0.002, 0.02 + (k % 3) * 0.003, 0.042, 0.004), BRIT_STONES[(k * 5 + i) % 6], [-w / 2 + (w / n) * (k + 0.5), hh + 0.008, 0], [0, 0, 0.1])
  })
}
function britishManor(b) {
  const L = unlined(plinth(b, '英式特色住宿', 3.6, 1.4, { ornate: 0 }))
  b.outline = 'soft'
  const [M, R, Y] = [1.74, 0.34, 0.16]
  const CY = 0.34 // 城堡平台
  const W = 0.095 // 池塘水面
  const RZ = 0.5 // 橫過中間的碎石路
  const lines = (list) => list.map((l) => smoothLine(l.map(([x, z]) => [x, 0, z]), 30).map((p) => [p.x, p.z]))
  const lane = lines([[[-1.8, RZ], [0, RZ], [1.8, RZ]]])[0]
  const drive = lines([[[0.02, 0.5], [0.0, 0.22], [0.04, -0.02], [0.16, -0.2]], [[0.0, 0.2], [-0.12, -0.2], [-0.16, -0.6], [-0.1, -0.86]]]).flat()
  const path = lines([[[0.52, 0.6], [0.52, 0.9]], [[0.52, 1.42], [0.56, 1.62], [0.6, 1.8]]]).flat()
  const stream = lines([[[-0.3, 1.2], [0.0, 1.16], [0.3, 1.17], [0.6, 1.17], [0.86, 1.24], [1.0, 1.46], [1.04, 1.82]]])[0]
  const dist = (list) => (x, z) => list.reduce((m, [px, pz]) => Math.min(m, Math.hypot(px - x, pz - z)), 9)
  const [nearLane, nearDrive, nearPath, nearStream] = [lane, drive, path, stream].map(dist)
  const pond = (x, z) => Math.hypot((x + 0.22) / 0.42, (z - 1.2) / 0.25) - 1
  const water = (x, z) => Math.min(pond(x, z) * 0.28, nearStream(x, z) - 0.075)
  const height = (x, z) => {
    let y = Y + 0.014 * Math.sin(x * 2.7 + 0.5) * Math.cos(z * 2.3)
    y += (CY - Y) * ramp(-0.44, -0.24, x) * ramp(0.3, 0.02, z)
    y += 0.2 * ramp(-0.92, -1.5, z) * ramp(-0.1, -0.7, x) + 0.05 * ramp(1.1, 1.6, x) * ramp(0.7, 1.0, z)
    const k = 1 - ramp(0.12, 0.26, nearLane(x, z))
    y = y * (1 - k) + (Y - 0.006) * k
    const c = 1 - ramp(0.4, 0.5, Math.hypot((x + 0.9) / 1.25, z + 0.62)) // 農舍的平地
    y = y * (1 - c) + Y * c
    const d = ramp(-0.05, 0.075, water(x, z))
    return 0.05 + (y - 0.05) * d
  }
  const speck = (x, z) => Math.sin(x * 43 + z * 17) * 0.012 + Math.sin(z * 57 - x * 23) * 0.01
  terrain(L, { M, R, N: 128, height, base: 'britGrass', zones: [
    ['britLaneDeep', (x, z) => 0.012 - Math.min(Math.abs(nearLane(x, z) - 0.055), 9) + speck(x, z) * 0.4],
    ['britLane', (x, z) => 0.125 - nearLane(x, z) + speck(x, z)],
    ['britLane', (x, z) => 0.05 - nearPath(x, z) + speck(x, z) * 0.6],
    ['britGrassDeep', (x, z) => Math.sin(x * 3.7 + 1) * Math.cos(z * 4.1 + 0.4) - 0.45 + speck(x, z) * 5],
  ] })
  terrainSides(L, { M, R, height, strata: [['cedarDeep', (x, z, y, u) => y * 0.4 + Math.sin(u * 6) * 0.01], ['bark', (x, z, y) => y - 0.03], ['britGrass', () => 9]] })
  const O = (x, z, dy = 0) => height(x, z) + dy
  // 池塘與小溪
  const edge = Array.from({ length: 48 }, (_, i) => [-0.22 + Math.cos((i / 48) * Math.PI * 2) * 0.45, 1.2 + Math.sin((i / 48) * Math.PI * 2) * 0.28])
  L.fine(flatSlab(edge, W), 'jadePond')
  const bank = (o) => stream.map(([x, z], i) => {
    const [a, c] = [stream[Math.max(0, i - 1)], stream[Math.min(stream.length - 1, i + 1)]]
    const len = Math.hypot(c[0] - a[0], c[1] - a[1])
    return [x - ((c[1] - a[1]) / len) * o, Math.min(M - 0.002, z + ((c[0] - a[0]) / len) * o)]
  })
  L.fine(flatSlab([...bank(0.11), ...bank(-0.11).reverse()], W + 0.0006), 'jadePond')

  // ---- 城堡：石板庭院、L 形主屋、圓塔、角樓 ----
  const cobble = (test, [x0, x1, z0, z1], y) => flagstones(retoken(L, { flagstone: 'britStoneLight', taihu: 'britStoneGray', rockLight: 'britTrim' }), test, [x0, x1, z0, z1], y, 0.05)
  const yard = [[0.12, -1.0], [1.02, -1.0], [1.02, 0.02], [0.84, 0.1], [0.6, 0.1], [0.42, 0.02], [0.26, -0.18], [0.12, -0.36]]
  L.fine(flatSlab(yard, 0.02), 'britStoneDeep', [0, CY - 0.012, 0])
  cobble(insideOf(yard), [0.08, 1.04, -1.0, 0.14], CY + 0.008)
  for (let r = 0; r < 46; r += 1) for (let c = 0; c < 22; c += 1) {
    const [x, z] = [-0.3 + c * 0.032 + (r % 2) * 0.016, -0.92 + r * 0.029]
    if (nearDrive(x, z) > 0.1 || nearLane(x, z) < 0.13 || insideOf(yard)(x, z)) continue
    L.fine(polyPrism(6, 0.0165, 0.008), BRIT_STONES[Math.floor(hash2(r, c) * 6)], [x, O(x, z, 0.001), z + (c % 2) * 0.012], [0, r + c, 0])
  }
  manorBlock(L, [0.8, -1.28], CY - 0.02, 0, { w: 1.44, d: 0.5, h: 0.5, rise: 0.26, seed: 2, dormers: [[-0.4, 1], [-0.22, 1]],
    front: [[-0.58, 0.1, 0.07, 0.11], [-0.42, 0.1, 0.07, 0.11], [-0.24, 0.1, 0.07, 0.11], [-0.58, 0.31, 0.066, 0.1], [-0.42, 0.31, 0.066, 0.1], [-0.24, 0.31, 0.066, 0.1]],
    back: [[-0.5, 0.31, 0.066, 0.1], [-0.2, 0.31, 0.066, 0.1], [0.2, 0.31, 0.066, 0.1], [0.5, 0.31, 0.066, 0.1]],
    left: [[-0.1, 0.31, 0.066, 0.1], [0.1, 0.31, 0.066, 0.1]], right: [[-0.1, 0.31, 0.066, 0.1], [0.1, 0.31, 0.066, 0.1], [0, 0.1, 0.08, 0.11]] })
  // 右翼：正面朝庭院（−x）、山牆朝前（+z）
  manorBlock(L, [1.28, -0.54], CY - 0.02, -HALF, { w: 1.0, d: 0.5, h: 0.48, rise: 0.26, seed: 5, gables: [0, 1], dormers: [[0.0, 1], [0.2, 1], [0.4, 1]],
    front: [[0.02, 0.31, 0.066, 0.1], [0.2, 0.31, 0.066, 0.1], [0.4, 0.31, 0.066, 0.1], [0.36, 0.1, 0.07, 0.11], [-0.02, 0.1, 0.066, 0.11]], doors: [[0.18, 0.09, 0.18]],
    back: [[-0.3, 0.31, 0.066, 0.1], [0, 0.31, 0.066, 0.1], [0.3, 0.31, 0.066, 0.1], [-0.3, 0.1, 0.066, 0.1], [0.3, 0.1, 0.066, 0.1]],
    right: [[-0.12, 0.33, 0.066, 0.1], [0.1, 0.33, 0.066, 0.1]] })
  // 山牆前的石砌凸窗
  const bay = placed(L, [1.28, CY - 0.02, -0.02])
  bay.fine(polyPrism(8, 0.13, 0.25), 'britStoneDeep', [0, 0.125, 0])
  for (const k of [-1, 0, 1]) {
    const F = placed(bay, [Math.sin(k * 0.7854) * 0.129, 0, Math.cos(k * 0.7854) * 0.129], k * 0.7854)
    rubbleFace(F, -0.054, 0.054, 0, 0.09, () => true, 0.022, k + 4)
    mullionWindow(F, 0, 0.1, 0.074, 0.12)
  }
  bay.fine(polyPrism(8, 0.146, 0.016), 'britTrim', [0, 0.254, 0])
  for (let k = -2; k <= 2; k += 1) bay.fine(box(0.03, 0.026, 0.02), 'britStoneLight', [Math.sin(k * 0.6) * 0.132, 0.274, Math.cos(k * 0.6) * 0.132], [0, k * 0.6, 0])
  // 圓塔與螺旋梯塔
  keepTower(L, [0.96, CY - 0.02, -0.98], 0.165, 0.86, { windows: [[-0.55, 0.02, 0.1, 0.2, 1], [-0.55, 0.36, 0.045, 0.09], [-0.55, 0.62, 0.05, 0.09], [0.1, 0.72, 0.03, 0.07], [-1.3, 0.5, 0.03, 0.08]] })
  keepTower(L, [1.13, CY + 0.4, -1.1], 0.075, 0.58, { crown: false, spire: 0.2, windows: [[-0.3, 0.42, 0.03, 0.07]] })
  // 角樓
  keepTower(L, [1.03, CY + 0.24, -0.05], 0.062, 0.3, { crown: false, spire: 0.17, corbel: 0.09, windows: [[-0.7, 0.15, 0.03, 0.07]] })
  keepTower(L, [1.53, CY + 0.24, -0.05], 0.062, 0.3, { crown: false, spire: 0.17, corbel: 0.09, windows: [[0.4, 0.15, 0.03, 0.07]] })
  britChimney(L, [0.14, CY + 0.66, -1.28], 0.18)
  britChimney(L, [0.62, CY + 0.7, -1.28], 0.14, 3)
  britChimney(L, [1.28, CY + 0.68, -0.13], 0.16)
  // 左側的石造馬房
  manorBlock(L, [-0.08, -1.06], CY - 0.1, 0, { w: 0.34, d: 0.32, h: 0.24, rise: 0.15, seed: 8, gables: [0, 0], doors: [[-0.075, 0.09, 0.15], [0.075, 0.09, 0.15]], left: [[0, 0.1, 0.06, 0.08]] })
  for (const s of [-1, 1]) L.fine(new ExtrudeGeometry(new Shape().moveTo(-0.16, 0).lineTo(0.16, 0).lineTo(0, 0.146).closePath(), { depth: 0.012, bevelEnabled: false }).rotateY(HALF), 'britStoneLight', [-0.08 + s * 0.158 - 0.006, CY + 0.138, -1.06])

  // 庭院圍牆與拱門
  const top = () => CY - 0.1
  const wallPts = [[0.44, 0.03], [0.52, 0.1], [0.64, 0.14], [0.78, 0.14], [0.9, 0.1]]
  dryWall(L, wallPts, top, 0.2)
  dryWall(L, [[0.12, -0.92], [0.09, -0.62], [0.09, -0.4]], top, 0.2)
  const G = placed(L, [0.25, CY - 0.04, -0.16], -0.72)
  tuffArcade(retoken(G, { tuffStone: 'britStone', tuffStoneLight: 'britStoneLight', tuffStoneWarm: 'britStoneGray', tuffStoneDeep: 'britStoneDeep' }), 0.34, 0.33, [[0, 0.17, 0.24]], { depth: 0.07 })
  for (let i = 0; i < 5; i += 1) G.fine(box(0.042, 0.04, 0.076), 'britStoneLight', [-0.15 + i * 0.075, 0.352, -0.035])
  G.fine(box(0.36, 0.012, 0.084), 'britTrim', [0, 0.332, -0.035])
  const iron = { euroIron: 'dutchIron' }
  gateLeaf(retoken(placed(G, [0, 0.03, -0.06]), iron), [-0.09, 0], -1.9, 0.075)
  gateLeaf(retoken(placed(G, [0, 0.03, -0.06]), iron), [0.09, 0], -1.24, 0.075)

  // ---- 茅草農舍 ----
  const [HX, HZ] = [-0.92, -0.62]
  const H = placed(L, [HX, Y - 0.01, HZ])
  const [hw, hd, hh, rise] = [0.86, 0.46, 0.27, 0.34]
  H.fine(box(hw, hh, hd), 'britStoneDeep', [0, hh / 2, 0])
  for (const s of [-1, 1]) {
    const face = new Shape().moveTo(-hd / 2, 0).lineTo(hd / 2, 0).lineTo(0, rise).closePath()
    H.fine(new ExtrudeGeometry(face, { depth: 0.02, bevelEnabled: false }).rotateY(HALF), 'britStoneDeep', [s * (hw / 2 - 0.01) - 0.01, hh, 0])
    const F = placed(H, [s * hw / 2, 0, 0], s * HALF)
    const list = s > 0 ? [[-0.1, 0.09, 0.07, 0.1], [0.1, 0.09, 0.07, 0.1], [0, 0.31, 0.07, 0.09]] : [[0, 0.33, 0.06, 0.08]]
    rubbleFace(F, -hd / 2, hd / 2, 0, hh + rise - 0.02, (px, py) => Math.abs(px) < (hd / 2) * Math.min(1, (hh + rise - py) / rise) - 0.02 && !list.some(([a, c, e, g]) => Math.abs(px - a) < e / 2 + 0.016 && py > c - 0.012 && py < c + g + 0.014), 0.024, 3 + s)
    list.forEach(([a, c, e, g]) => mullionWindow(F, a, c, e, g))
  }
  const HF = placed(H, [0, 0, hd / 2])
  const cw = [[-0.27, 0.07, 0.1, 0.11, 3], [0.3, 0.07, 0.1, 0.11, 3], [-0.27, 0.245, 0.08, 0.085, 2], [0.3, 0.245, 0.08, 0.085, 2]]
  rubbleFace(HF, -hw / 2, hw / 2, 0, hh, (px, py) => !cw.some(([a, c, e, g]) => Math.abs(px - a) < e / 2 + 0.016 && py > c - 0.012 && py < c + g + 0.014) && !(Math.abs(px - 0.02) < 0.066 && py < 0.19), 0.024, 9)
  for (const cx of [-0.27, 0.3]) {
    HF.fine(box(0.15, 0.11, 0.03), 'britStone', [cx, hh + 0.05, -0.014])
    rubbleFace(placed(HF, [cx, 0, 0.001]), -0.075, 0.075, hh, hh + 0.1, (px) => Math.abs(px) > 0.05, 0.022, cx)
  }
  cw.forEach(([a, c, e, g, n]) => mullionWindow(HF, a, c, e, g, { cols: n }))
  for (const [cx, w] of [[-0.27, 0.1], [0.3, 0.1]]) for (const s of [-1, 1]) HF.fine(box(0.034, 0.12, 0.009), 'dutchLawn', [cx + s * (w / 2 + 0.03), 0.125, 0.012])
  britDoor(HF, 0.02, 0.085, 0.17)
  rubbleFace(placed(H, [0, 0, -hd / 2], Math.PI), -hw / 2, hw / 2, 0, hh, () => true, 0.026, 12)
  cottageThatch(H, hw + 0.14, hd, hh, rise, { brows: [[-0.27, 0.085, 0.16], [0.3, 0.085, 0.16]] })
  // 門廊
  const porch = placed(HF, [0.02, 0, 0.075], HALF)
  const pr = new Shape().moveTo(-0.1, 0).quadraticCurveTo(-0.05, 0.05, 0, 0.085).quadraticCurveTo(0.05, 0.05, 0.1, 0).lineTo(0.092, -0.024).lineTo(0, 0.052).lineTo(-0.092, -0.024).closePath()
  porch.fine(new ExtrudeGeometry(pr, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 2 }).rotateY(-HALF), 'britThatch', [0.075, 0.205, 0])
  for (let i = 0; i < 13; i += 1) for (const s of [-1, 1]) HF.fine(box(0.108, 0.003, 0.003), 'britThatchDeep', [0.02 + s * 0.05, 0.249, 0.0 + i * 0.0125], [0, 0, -s * 0.72])
  for (const s of [-1, 1]) HF.fine(box(0.012, 0.19, 0.012), 'cedar', [0.02 + s * 0.076, 0.095, 0.135])
  // 左側的矮棚
  const K = placed(L, [-1.46, Y - 0.01, -0.58])
  K.fine(box(0.24, 0.19, 0.34), 'britStoneDeep', [0, 0.095, 0])
  rubbleFace(placed(K, [0, 0, 0.17]), -0.12, 0.12, 0, 0.19, (px, py) => !(Math.abs(px + 0.02) < 0.05 && py > 0.06 && py < 0.15), 0.024, 21)
  mullionWindow(placed(K, [0, 0, 0.17]), -0.02, 0.075, 0.066, 0.066)
  rubbleFace(placed(K, [-0.12, 0, 0], -HALF), -0.17, 0.17, 0, 0.17, (px, py) => !(Math.abs(px) < 0.05 && py > 0.06 && py < 0.15), 0.024, 22)
  mullionWindow(placed(K, [-0.12, 0, 0], -HALF), 0, 0.075, 0.066, 0.066)
  rubbleFace(placed(K, [0, 0, -0.17], Math.PI), -0.12, 0.12, 0, 0.19, () => true, 0.024, 23)
  const slab = new Shape().moveTo(-0.17, 0).lineTo(0.13, 0.13).lineTo(0.13, 0.18).quadraticCurveTo(-0.02, 0.12, -0.18, 0.034).closePath()
  K.fine(new ExtrudeGeometry(slab, { depth: 0.4, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.006, bevelSegments: 2 }), 'britThatch', [0, 0.17, -0.2])
  for (let i = 0; i < 30; i += 1) K.strut([-0.182, 0.206, -0.2 + i * 0.0138], [0.128, 0.352, -0.2 + i * 0.0138], 0.0042, i % 3 ? 'britThatchLight' : 'britThatchDeep', false, 4)
  britChimney(L, [-1.27, Y + 0.44, -0.62], 0.34, 1, 'dutchMortar')
  chimneySmoke(L, [-1.27, Y + 0.84, -0.62], 0.9)

  // ---- 前院：樹籬、石牆、木柵門、步道 ----
  const hedge = (p, q, h = 0.075) => hedgeRow(retoken(L, { limestone: 'soil' }), p, q, Math.max(O(...p), O(...q), O((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)) + 0.002, h, 0.056)
  hedge([-1.52, 0.2], [-1.24, 0.2])
  hedge([-1.06, 0.2], [-0.6, 0.2])
  hedge([-0.36, 0.14], [-0.32, -0.08])
  hedge([-0.32, -0.1], [-0.36, -0.3])
  dryWall(L, [[-1.6, 0.28], [-1.24, 0.29]], height, 0.055)
  dryWall(L, [[-1.06, 0.29], [-0.62, 0.29]], height, 0.055)
  dryWall(L, [[-0.44, 0.28], [-0.32, 0.23], [-0.25, 0.1], [-0.25, -0.1], [-0.29, -0.3]], height, 0.055)
  const wicket = (x, z, w) => {
    const F = placed(L, [x, O(x, z), z])
    for (const s of [-1, 1]) F.fine(rbox(0.014, 0.12, 0.014, 0.003), 'logLight', [s * (w / 2 + 0.004), 0.06, 0])
    const n = Math.round(w / 0.022)
    for (let i = 0; i < n; i += 1) F.fine(box(0.013, 0.07 + 0.02 * Math.sin(((i + 0.5) / n) * Math.PI), 0.006), 'straw', [-w / 2 + (w / n) * (i + 0.5), 0.052, 0])
    for (const dy of [0.034, 0.07]) F.fine(box(w, 0.008, 0.009), 'logLight', [0, dy, -0.004])
  }
  wicket(-1.15, 0.27, 0.14)
  wicket(-0.53, 0.29, 0.14)
  const walk = lines([[[-0.9, -0.32], [-0.9, -0.12], [-0.7, 0.04], [-0.53, 0.18], [-0.53, 0.4]], [[-0.9, -0.12], [-1.1, 0.02], [-1.15, 0.22], [-1.15, 0.4]]]).flat()
  cobble((x, z) => walk.some(([a, c]) => Math.hypot(a - x, c - z) < 0.075), [-1.3, -0.4, -0.34, 0.42], O(-0.8, 0) + 0.003)

  // ---- 石橋、碎石路旁 ----
  const bridge = retoken(L, { stone: 'britStone', white: 'britStoneLight', creamDeep: 'britStoneDeep' })
  archBridge(bridge, [0.52, 1.17], 0.6, 0.2, HALF, Y - 0.04, 0.13, 0.17)
  for (const s of [-1, 1]) {
    const F = placed(L, [0.52 + s * 0.101, 0, 1.17], s * HALF)
    const deck = (l) => Y - 0.02 + 0.13 * (1 - (l / 0.3) ** 2)
    rubbleFace(F, -0.3, 0.3, 0.06, 0.34, (px, py) => py < deck(px) + 0.05 && (px / 0.185) ** 2 + (py / 0.245) ** 2 > 1, 0.021, s + 30)
    for (let i = 0; i <= 12; i += 1) {
      const a = (i / 12) * Math.PI
      F.fine(box(0.03, 0.036, 0.013), i % 2 ? 'britTrim' : 'britStoneLight', [Math.cos(a) * 0.182, Math.sin(a) * 0.238, 0.002], [0, 0, a])
    }
    for (let i = 0; i < 14; i += 1) {
      const l = -0.29 + i * 0.0446
      F.fine(rbox(0.042, 0.014, 0.03, 0.004), 'britTrim', [l, deck(l) + 0.056, -0.009], [0, 0, Math.atan((-0.26 * l) / 0.09)])
    }
  }
  for (let i = 0; i < 12; i += 1) for (let k = 0; k < 4; k += 1) {
    const l = -0.28 + i * 0.05
    L.fine(rbox(0.036, 0.007, 0.043, 0.003), BRIT_STONES[(i * 5 + k * 3) % 6], [0.52 + (k - 1.5) * 0.04, Y - 0.017 + 0.13 * (1 - (l / 0.3) ** 2), 1.17 + l], [Math.atan((0.26 * l) / 0.09), 0, 0])
  }
  mallard(L, [-0.3, W, 1.14], 0.5)
  mallard(L, [-0.2, W, 1.22], 0.2)
  mallard(L, [-0.06, W, 1.12], 2.6, true)
  for (const [x, z, r, k] of [[-0.62, 1.12, 0.04, 1], [-0.58, 1.34, 0.034, 2], [0.16, 1.0, 0.036, 3], [0.12, 1.36, 0.036, 4], [-0.36, 0.95, 0.03, 5], [0.74, 1.36, 0.036, 6], [1.08, 1.22, 0.03, 7]]) crag(L, [x, z], O(x, z, -0.012), r, k, ['britStoneGray', 'britStoneLight', 'britStone'])

  // ---- 左前花園與右側羊群牧場 ----
  dryWall(L, [[-1.3, 1.08], [-1.24, 1.28], [-1.08, 1.42], [-0.84, 1.48], [-0.6, 1.5]], height, 0.065)
  dryWall(L, [[0.72, 0.76], [1.0, 0.78], [1.3, 0.78], [1.68, 0.76]], height, 0.055)
  railFence(L, [[1.12, 1.62], [1.4, 1.58], [1.6, 1.42], [1.67, 1.16], [1.67, 0.86]], height, { h: 0.075, gap: 0.13 })
  sheep(L, [1.16, 0.96], O(1.16, 0.96), 0.4)
  sheep(L, [1.36, 1.1], O(1.36, 1.1), 2.6)
  sheep(L, [1.28, 1.36], O(1.28, 1.36), -0.5, false)
  sheep(L, [1.5, 0.94], O(1.5, 0.94), 3.6)
  sheep(L, [1.48, 1.32], O(1.48, 1.32), 1.4)
  parisLamp(retoken(placed(L, [0, O(-0.76, 0.86), 0]), iron), [-0.76, 0.86], 0.25)
  parisLamp(retoken(placed(L, [0, O(0.3, 0.72), 0]), iron), [0.3, 0.74], 0.25)

  // ---- 車、旅客 ----
  const car = tagged('vehicle', (x, z, a, token, drive) => {
    const base = drive ? L.rig([x, O(x, z, 0.004), z], driving(a, drive)) : placed(L, [x, O(x, z, 0.004), z])
    drawAntiqueCar(retoken(placed(base, [0, 0, 0], a), { bronzeDeep: 'dutchIron', autoGlass: 'slateRoofDeep' }), token)
  })
  car(0, 0.43, 0, 'taihu', [-1.5, 1.5])
  car(-0.14, -0.62, -1.4, 'britStoneGray')
  traveler(L, [0.34, 0.66], O(0.34, 0.66, 0.003), 0.7, ['truckBlue', 'cedarDeep', 'straw'], 'cedar')
  traveler(L, [-0.3, 0.66], O(-0.3, 0.66, 0.003), -1.2, ['kilimRed', 'indigo', 'straw'], 'bark')
  traveler(L, [0.06, 0.12], O(0.06, 0.12, 0.004), 2.8, ['tulipYellow', 'linen', 'rose'])
  traveler(L, [0.6, -0.46], CY + 0.014, 2.6, ['britRose', 'linen', 'cedar'])
  traveler(L, [0.68, -0.4], CY + 0.014, 2.2, ['truckBlue', 'graphite', 'cedar'])
  traveler(L, [-0.98, 0.06], O(-0.98, 0.06, 0.006), 0.4, ['foxglove', 'indigo', 'straw'])
  const seat = (x, z, a, y) => slatBench(retoken(placed(L, [0, y, 0]), { hanokDark: 'cedarDeep' }), [x, z], a)
  seat(-0.52, -0.1, -1.0, O(-0.52, -0.1, 0.004))
  seat(0.92, -0.34, -HALF, CY + 0.012)

  // ---- 樹與花 ----
  broadTree(placed(L, [0, O(-1.5, -1.12), 0]), [-1.5, -1.12], 1.05)
  broadTree(placed(L, [0, O(-0.96, -1.36), 0]), [-0.96, -1.36], 1.1)
  spruce(placed(L, [0, O(-0.5, -1.3), 0]), [-0.5, -1.3], 2.1)
  ponderosa(placed(L, [0, O(-0.34, -1.56), 0]), [-0.34, -1.56], 1.1)
  ponderosa(placed(L, [0, O(1.64, 0.26), 0]), [1.62, 0.26], 0.9)
  cityTree(retoken(L, { limestone: 'britGrass' }), [-1.52, 1.12], 1.4, O(-1.52, 1.12, 0.006))
  const shrubs = (list) => list.forEach(([x, z, s, f, y]) => azalea(placed(L, [0, (y ?? O(x, z)) - 0.004, 0]), [x, z], s, f))
  shrubs([[-1.28, -0.27, 0.7, 'britRose'], [-1.12, -0.29, 0.62, null], [-0.76, -0.28, 0.6, 'britRose'], [-1.5, -0.32, 0.6, 'foxglove'], [-0.7, 0.12, 0.5, 'tulipYellow'], 
    [0.2, -0.8, 0.7, null, CY + 0.012], [0.4, -0.94, 0.66, 'britRose', CY + 0.012], [0.74, -0.86, 0.5, null, CY + 0.012], 
    [-1.16, 1.12, 0.7, 'britRose'], [-1.0, 1.26, 0.7, 'tulipWhite'], [-0.8, 1.34, 0.66, 'britRose'], [-0.6, 1.0, 0.6, null], [-1.0, 1.6, 0.66, 'britRose'], [-0.72, 1.62, 0.6, 'tulipYellow'], [-0.4, 1.6, 0.66, null], [0.3, 1.5, 0.6, 'tulipWhite'], [0.78, 0.92, 0.6, null], [0.3, 0.94, 0.55, 'britRose'], [-0.44, -0.62, 0.6, 'foxglove']])
  for (const [x, z, n, t, s] of [[-1.62, -0.24, 4, 'foxglove', 1], [-1.18, 1.58, 5, 'foxglove', 1.1], [-1.42, 1.36, 5, 'foxglove', 1.2], [-1.0, 1.1, 4, 'tulipLilac', 1], [-1.36, 0.94, 4, 'foxglove', 1.1], [0.86, 1.62, 4, 'foxglove', 1], [-1.02, -0.29, 3, 'tulipLilac', 0.9], [-0.66, -0.29, 3, 'foxglove', 0.9]]) foxgloves(L, [x, z], O(x, z), n, t, s)
  for (const [x, z, s] of [[0.24, 1.36, 0.7], [-0.74, 1.2, 0.7], [0.86, 1.1, 0.6], [-0.14, 1.5, 0.7]]) tussock(L, [x, z], O(x, z), s)
  // 沿牆的花境：順著地面起伏種滿
  const clump = ([x, y, z], [rx, ry, rz], count, r0, tokens, seed) => { // 面數較少的葉叢，成片種也不拖慢手機
    for (let i = 0; i < count; i += 1) {
      const [a, t] = [i * 2.4 + seed, Math.sqrt((i + 0.5) / count)]
      L.fine(ball(r0 * (0.8 + ((i * 7 + seed * 5) % 5) * 0.11), 5, 3), tokens[(i * 3 + seed) % tokens.length], [x + Math.cos(a) * rx * t, y + ry * (1 - t * t), z + Math.sin(a) * rz * t], [i, a, 0], [1.1, 0.85, 1.1])
    }
  }
  const border = (points, w = 0.05, flowers) => {
    const curve = new CatmullRomCurve3(points.map(([x, z]) => v3(x, 0, z)), false, 'centripetal')
    const n = Math.max(1, Math.round(curve.getLength() / 0.044))
    curve.getSpacedPoints(n).forEach((p, i) => {
      const [x, z] = [p.x + Math.sin(i * 2.7) * w * 0.25, p.z + Math.cos(i * 1.9) * w * 0.25]
      const y = O(x, z, 0.012 + (i % 3) * 0.007)
      clump([x, y, z], [w * 0.6, 0.018, w * 0.6], 9, 0.018, ['parkLeaf', 'moss', 'parkLeafDeep', 'palmLeaf'], i * 3 + 1)
      clump([x, y + 0.02, z], [w * 0.55, 0.012, w * 0.55], 6, 0.0105, [flowers[i % flowers.length], 'moss', flowers[(i * 3 + 1) % flowers.length], flowers[i % flowers.length]], i * 5 + 2)
    })
  }
  const mix = ['britRose', 'tulipWhite', 'foxglove', 'tulipYellow', 'tulipLilac']
  border([[0.36, 0.16], [0.5, 0.2], [0.66, 0.23], [0.82, 0.22], [0.98, 0.16]], 0.07, mix)
  border([[0.4, 0.25], [0.66, 0.31], [0.94, 0.27]], 0.06, mix)
  border([[1.06, 0.14], [1.2, 0.2], [1.36, 0.2], [1.5, 0.12]], 0.07, mix)
  border([[-1.28, -0.31], [-1.06, -0.33]], 0.05, mix)
  border([[-0.76, -0.33], [-0.5, -0.33]], 0.05, mix)
  border([[-1.5, 0.13], [-1.24, 0.13]], 0.05, mix)
  border([[-1.02, 0.12], [-0.66, 0.12]], 0.05, mix)
  border([[-1.24, 1.02], [-1.16, 1.24], [-1.02, 1.34], [-0.82, 1.4], [-0.62, 1.42]], 0.07, mix)
  border([[-1.36, 1.24], [-1.24, 1.42], [-1.06, 1.52], [-0.82, 1.57], [-0.58, 1.58]], 0.06, mix)
  border([[-0.7, 0.9], [-0.5, 0.92], [-0.1, 0.88], [0.16, 0.9]], 0.05, ['tulipWhite', 'moss', 'tulipYellow'])
  border([[0.78, 0.7], [1.1, 0.71], [1.6, 0.7]], 0.035, ['tulipWhite', 'moss', 'foxglove'])
  border([[-0.18, 0.06], [-0.19, -0.14], [-0.22, -0.32]], 0.04, mix)
  border([[1.62, -0.2], [1.66, -0.7], [1.64, -1.2]], 0.06, ['moss', 'tulipWhite', 'britRose'])
  border([[-1.66, -0.7], [-1.64, -0.3], [-1.62, 0.1]], 0.05, mix)
  // 草地上的小野花
  for (let i = 0; i < 190; i += 1) {
    const [x, z] = [-1.66 + hash2(i, 1) * 3.32, -1.66 + hash2(i, 2) * 3.32]
    if (insetOf(M, R)(x, z) < 0.05 || (x > -0.4 && z < 0.12) || (x < -0.3 && z > -1 && z < 0.32) || nearLane(x, z) < 0.17 || nearPath(x, z) < 0.09 || nearDrive(x, z) < 0.12 || water(x, z) < 0.08) continue
    L.fine(ball(0.0058, 5, 4), ['tulipWhite', 'tulipYellow', 'tulipWhite', 'britRose'][i % 4], [x, O(x, z, 0.012), z])
    L.fine(cone(0.007, 0.018, 4), 'britGrassDeep', [x + 0.006, O(x, z, 0.006), z])
  }
  // 爬滿牆面的玫瑰與常春藤
  const rose = ['moss', 'parkLeaf', 'britRose', 'moss', 'tulipWhite', 'parkLeafDeep']
  const ivy = ['moss', 'parkLeaf', 'parkLeafDeep', 'moss']
  for (let i = 0; i < 12; i += 1) foliage(L, [HX - 0.13 + Math.sin(i) * 0.012, Y + 0.02 + i * 0.022, HZ + hd / 2 + 0.014], [0.026, 0.014, 0.008], 8, 0.0115, rose, i * 3)
  for (let i = 0; i < 9; i += 1) foliage(L, [HX - 0.36 + i * 0.03, Y + 0.225, HZ + hd / 2 + 0.014], [0.024, 0.012, 0.008], 7, 0.0105, rose, i * 5)
  for (let i = 0; i < 9; i += 1) foliage(L, [HX + 0.18 + Math.sin(i * 1.4) * 0.01, Y + 0.02 + i * 0.024, HZ + hd / 2 + 0.014], [0.022, 0.014, 0.008], 7, 0.011, rose, i * 7 + 1)
  for (let i = 0; i < 14; i += 1) foliage(L, [1.018, CY + 0.03 + i * 0.026, -0.2 + Math.sin(i * 0.8) * 0.02], [0.01, 0.016, 0.034], 8, 0.0125, ivy, i * 3)
  for (let i = 0; i < 9; i += 1) foliage(L, [0.3 + Math.sin(i) * 0.012, CY + 0.02 + i * 0.03, -1.018], [0.03, 0.016, 0.008], 8, 0.0125, ivy, i * 5)
  for (let i = 0; i < 5; i += 1) foliage(L, [0.52 + i * 0.09, CY + 0.098, 0.125 + (i % 3) * 0.01], [0.036, 0.018, 0.022], 9, 0.0125, rose, i * 4)
}

// ---------- 秘魯式特色住宿 ----------
// 馬丘比丘：雲霧中的山峰、層層梯田、無頂的石造遺跡、茅草石屋與羊駝
const INCA_STONES = ['incaStone', 'incaStoneLight', 'incaStone', 'incaStoneDeep', 'incaStoneLight']
// 沿曲線砌的梯田擋土牆：一塊塊石頭，頂上是壓邊石
function incaWall(L, points, y0, y1, seed = 0, both = false) {
  const curve = new CatmullRomCurve3(points.map(([x, z]) => v3(x, 0, z)), false, 'centripetal')
  const len = curve.getLength()
  const rows = Math.max(1, Math.round((y1 - y0) / 0.027))
  const rh = (y1 - y0) / rows
  const n = Math.max(1, Math.round(len / 0.044))
  for (let r = 0; r < rows; r += 1) for (let i = 0; i < n + (r % 2); i += 1) {
    const u = Math.min(1, Math.max(0, (i + 0.5 - (r % 2) / 2) / n))
    const [p, t] = [curve.getPointAt(u), curve.getTangentAt(u)]
    const k = hash2(i + seed, r * 3.1)
    L.fine(box((len / n) * (0.9 + k * 0.08), rh - 0.003, both ? 0.04 : 0.02 + k * 0.01), INCA_STONES[Math.floor(hash2(r + seed, i * 1.7) * 5)], [p.x, y0 + rh * (r + 0.5), p.z], [0, -Math.atan2(t.z, t.x), 0])
  }
}
// 一階梯田：土石台體、草皮、外露面的石牆（faces 為要砌石的邊）
function andenes(L, [x0, x1, z0, z1], top, faces, grass = 'incaGrass', from = 0.12) {
  L.fine(box(x1 - x0, top - 0.006, z1 - z0), 'incaEarth', [(x0 + x1) / 2, (top - 0.006) / 2, (z0 + z1) / 2])
  L.fine(rbox(x1 - x0 - 0.02, 0.014, z1 - z0 - 0.02, 0.005), grass, [(x0 + x1) / 2, top - 0.003, (z0 + z1) / 2])
  const line = { s: [[x0, z1], [x1, z1]], n: [[x0, z0], [x1, z0]], w: [[x0, z0], [x0, z1]], e: [[x1, z0], [x1, z1]] }
  for (const [side, low] of Object.entries(faces)) incaWall(L, line[side], low ?? from, top + 0.006, x0 * 7 + z0 * 3 + top)
}
// 無頂的石屋遺跡：四面石牆、梯形門洞與壁龕；gable 為兩端留著三角山牆
function ruinRoom(L, [x, z], y, w, d, h, { door = 's', gable = false, seed = 0, broken = true } = {}) {
  const T = placed(L, [x, y, z])
  const th = 0.032
  const wall = (px, pz, rot, len, side) => {
    const F = placed(T, [px, 0, pz], rot)
    const tall = (l) => {
      const base = h * (broken ? 0.78 + 0.22 * hash2(Math.round(l * 24) + seed, side) : 1)
      return gable && (side === 0 || side === 1) ? base + (len / 2 - Math.abs(l)) * 0.62 : base
    }
    const n = Math.max(2, Math.round(len / 0.036))
    const open = (l, py) => (side === { s: 0, n: 1, e: 2, w: 3 }[door] && Math.abs(l) < 0.034 - py * 0.05 && py < h * 0.8)
    for (let i = 0; i < n; i += 1) {
      const l = -len / 2 + (len / n) * (i + 0.5)
      const H = tall(l)
      const rows = Math.max(1, Math.round(H / 0.026))
      for (let r = 0; r < rows; r += 1) {
        const py = (H / rows) * (r + 0.5)
        if (open(l, py)) continue
        const niche = !open(l, py) && len > 0.18 && i % 3 === 1 && r === Math.floor(rows * 0.55)
        F.fine(box(len / n - 0.0025, H / rows - 0.0025, niche ? th * 0.45 : th + hash2(i, r + seed) * 0.006), niche ? 'incaStoneDeep' : INCA_STONES[Math.floor(hash2(i + seed * 3, r + side) * 5)], [l, py, 0])
      }
    }
    if (side === { s: 0, n: 1, e: 2, w: 3 }[door]) F.fine(rbox(0.09, 0.016, th + 0.008, 0.003), 'incaStoneLight', [0, h * 0.84, 0])
  }
  wall(0, d / 2 - th / 2, 0, w, 0)
  wall(0, -d / 2 + th / 2, Math.PI, w, 1)
  wall(w / 2 - th / 2, 0, HALF, d - th * 2, 2)
  wall(-w / 2 + th / 2, 0, -HALF, d - th * 2, 3)
  T.fine(box(w - th, 0.005, d - th), hash2(seed, 3) > 0.5 ? 'incaGrassLight' : 'incaEarth', [0, 0.003, 0])
}
// 陡峭山峰：直立的岩壁溝谷，凹處與緩坡長滿雲霧林
function andesPeak(L, [x, z], y, [rx, rz], h, seed, inside, { N = 84, K = 26, power = 0.72 } = {}) {
  const at = (i, k) => {
    const n = i % N
    const a = (n / N) * Math.PI * 2
    const t = k / K
    const b1 = a + 0.35 * Math.sin(t * 3 + seed) // 山稜往上慢慢扭轉，不會像錐子一樣筆直
    const flute = 0.17 * Math.sin(b1 * 3 + seed) + 0.1 * Math.sin(b1 * 5 + seed * 2.1 + t * 2) + 0.055 * Math.sin(b1 * 11 + seed + t * 4) + 0.03 * Math.sin(n * 12.9 + k * 7.7)
    const ledge = 1 + 0.07 * Math.sin(t * 13 + Math.sin(a * 2 + seed) * 2)
    const q = k === K ? 0 : ((1 - t) ** power * ledge + 0.03 * (1 - t)) * (1 + flute * (1 - t * 0.35))
    const lean = [Math.sin(seed * 1.7) * 0.12 * t * rx, Math.cos(seed * 2.3) * 0.08 * t * rz]
    const [px, pz] = inside(x + lean[0] + Math.cos(a) * q * rx, z + lean[1] + Math.sin(a) * q * rz)
    return v3(px, y + h * t + (k && k < K ? h * 0.012 * Math.sin(n * 5.3 + k * 3.1 + seed) : 0), pz)
  }
  const groups = new Map()
  const m = new Vector3()
  for (let k = 0; k < K; k += 1) for (let i = 0; i < N; i += 1) for (const tri of [[at(i, k), at(i + 1, k + 1), at(i + 1, k)], [at(i, k), at(i, k + 1), at(i + 1, k + 1)]]) {
    m.crossVectors(tri[1].clone().sub(tri[0]), tri[2].clone().sub(tri[0]))
    if (m.length() < 1e-7) continue
    m.normalize()
    const a = (i / N) * Math.PI * 2
    const t = (k + 0.5) / K
    const b1 = a + 0.35 * Math.sin(t * 3 + seed)
    const cover = Math.sin(b1 * 5 + seed * 2.1 + t * 2) + 0.8 * Math.sin(b1 * 9 - t * 7 + seed) + 0.6 * Math.sin(t * 15 + a * 3) + (hash2(i, k) - 0.5) * 0.9
    const green = m.y > 0.5 || t > 0.9 || t < 0.16 || cover > -0.25
    const token = green ? (cover > 1 || hash2(i, Math.floor(k / 2)) > 0.6 ? 'andesGreenDeep' : 'andesGreen') : cover < -1.3 ? 'andesRockLight' : hash2(Math.floor(i / 2), 3) > 0.5 ? 'andesRock' : 'andesRockDeep'
    if (green && t < 0.93 && hash2(i * 1.3, k * 2.7) > 0.88) {
      const c = tri[0]
      L.fine(ball(0.026 * (0.7 + hash2(k, i) * 0.6), 5, 3), hash2(i, k * 3) > 0.5 ? 'andesGreenDeep' : 'andesGreen', [c.x, c.y, c.z], [i, k, 0], [1.1, 0.85, 1.1])
    }
    if (!groups.has(token)) groups.set(token, [])
    tri.forEach((p) => groups.get(token).push(p.x, p.y, p.z))
  }
  for (const [token, list] of groups) {
    const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(list, 3))
    g.computeVertexNormals()
    L.fine(g, token)
  }
}
// 印加石屋：不規則石牆、梯形門窗、厚茅草屋頂（山牆朝 +z）
function incaHut(L, [x, z], y, { w = 0.38, d = 0.5, h = 0.19, rise = 0.17, side = -1 }) {
  const H = placed(L, [x, y, z])
  H.fine(box(w - 0.006, h, d - 0.006), 'incaStoneDeep', [0, h / 2, 0])
  const stones = retoken(H, { britStone: 'incaStone', britStoneLight: 'incaStoneLight', britStoneDeep: 'incaStoneDeep', britStoneGray: 'incaStone' })
  for (const s of [1, -1]) {
    H.fine(new ExtrudeGeometry(new Shape().moveTo(-w / 2, 0).lineTo(w / 2, 0).lineTo(0, rise).closePath(), { depth: 0.02, bevelEnabled: false }), 'incaStoneDeep', [0, h, s * (d / 2 - 0.012) - 0.01])
    const F = placed(stones, [0, 0, s * d / 2], s > 0 ? 0 : Math.PI)
    rubbleFace(F, -w / 2, w / 2, 0, h + rise - 0.015, (px, py) => Math.abs(px) < (w / 2) * Math.min(1, (h + rise - py) / rise) - 0.012 && !(s > 0 && Math.abs(px) < 0.052 && py < 0.165) && !(Math.abs(px) < 0.026 && py > h + 0.02 && py < h + 0.075), 0.026, x * 9 + s)
    F.fine(box(0.034, 0.042, 0.012), 'cedarDeep', [0, h + 0.046, 0])
    F.fine(box(0.05, 0.01, 0.018), 'incaStoneLight', [0, h + 0.072, 0.002])
    if (s < 0) continue
    F.fine(new ExtrudeGeometry(new Shape().moveTo(-0.046, 0).lineTo(0.046, 0).lineTo(0.037, 0.14).lineTo(-0.037, 0.14).closePath(), { depth: 0.012, bevelEnabled: false }), 'cedarDeep', [0, 0, -0.004])
    F.fine(new ExtrudeGeometry(new Shape().moveTo(-0.034, 0).lineTo(0.034, 0).lineTo(0.027, 0.126).lineTo(-0.027, 0.126).closePath(), { depth: 0.012, bevelEnabled: false }), 'suiteLit', [0, 0.004, -0.0025])
    F.fine(rbox(0.12, 0.018, 0.024, 0.004), 'incaStoneLight', [0, 0.152, 0.002])
  }
  for (const s of [-1, 1]) {
    const F = placed(stones, [s * w / 2, 0, 0], s * HALF)
    const holes = [-0.13, 0.03, 0.17].map((a) => a * (d / 0.5))
    rubbleFace(F, -d / 2, d / 2, 0, h, (px, py) => !holes.some((a) => Math.abs(px - a) < 0.034 && py > 0.066 && py < 0.142), 0.026, x * 5 + s + side)
    for (const a of holes) {
      F.fine(box(0.05, 0.062, 0.012), 'cedarDeep', [a, 0.1, 0.001])
      F.fine(box(0.038, 0.05, 0.0135), 'suiteLit', [a, 0.1, 0.001])
      F.fine(rbox(0.07, 0.012, 0.018, 0.003), 'incaStoneLight', [a, 0.138, 0.002])
    }
  }
  const T = retoken(placed(L, [x, y, z], HALF), { britThatch: 'incaThatch', britThatchLight: 'incaThatchLight', britThatchDeep: 'incaThatchDeep' })
  cottageThatch(T, d + 0.13, w, h - 0.004, rise, { over: 0.06, trim: false })
  T.fine(capsule(0.024, d + 0.04).rotateZ(HALF), 'incaThatchDeep', [0, h + rise + 0.03, 0])
  for (let i = 0; i < 7; i += 1) T.fine(new TorusGeometry(0.0255, 0.0034, 5, 14).rotateY(HALF), 'incaThatchLight', [-d / 2 + (d / 6) * i, h + rise + 0.03, 0])
}
// 羊駝：蓬鬆的身體、長脖子、豎耳朵；pose 為 'graze' 低頭吃草、'lie' 趴著
const alpaca = tagged('prop', function alpaca(L, [x, z], y, angle, wool = 'linen', pose = 'stand') {
  const T = placed(L, [x, y, z], angle)
  const lift = pose === 'lie' ? 0.026 : 0.066
  T.fine(ball(0.034, 10, 8), wool, [0, lift, 0], [0, 0, 0], [1.42, 0.92, 0.88])
  for (let i = 0; i < 24; i += 1) {
    const [a, b] = [i * 2.4, Math.acos(1 - (i + 0.5) / 14)]
    T.fine(ball(0.0105, 5, 4), i % 4 ? wool : wool === 'linen' ? 'cream' : 'incaThatchLight', [Math.cos(a) * Math.sin(b) * 0.044, lift + Math.cos(b) * 0.028, Math.sin(a) * Math.sin(b) * 0.028])
  }
  if (pose !== 'lie') for (const [lx, lz] of [[-0.03, -0.014], [-0.03, 0.014], [0.03, -0.014], [0.03, 0.014]]) {
    T.fine(cyl(0.0085, 0.0058, 0.034, 7), wool, [lx, 0.036, lz])
    T.fine(cyl(0.0046, 0.0052, 0.022, 6), wool, [lx, 0.011, lz])
  }
  const head = pose === 'graze' ? [0.082, 0.022] : [0.06, lift + 0.082]
  T.fine(taperTube(smoothLine([[0.034, lift + 0.008, 0], pose === 'graze' ? [0.07, lift + 0.004, 0] : [0.056, lift + 0.036, 0], [head[0], head[1], 0]], 6), (t) => 0.0165 - 0.005 * t, { sides: 8 }), wool)
  T.fine(ball(0.0135, 9, 7), wool, [head[0] + 0.002, head[1] + 0.004, 0], [0, 0, 0], [1.15, 1, 1])
  T.fine(ball(0.0078, 7, 5), 'cream', [head[0] + (pose === 'graze' ? 0.008 : 0.015), head[1] - (pose === 'graze' ? 0.01 : 0.001), 0], [0, 0, 0], [1.2, 0.85, 0.9])
  for (const s of [-1, 1]) {
    T.fine(cone(0.0042, 0.017, 5), wool, [head[0] - 0.003, head[1] + 0.02, s * 0.0075], [s * 0.2, 0, 0])
    T.fine(ball(0.0018, 5, 4), 'cedarDeep', [head[0] + 0.0125, head[1] + 0.006, s * 0.0085])
  }
  T.fine(ball(0.0115, 6, 5), wool, [-0.05, lift + 0.008, 0])
})
function incaTerraces(b) {
  const L = unlined(plinth(b, '秘魯式特色住宿', 3.6, 1.4, { ornate: 0 }))
  b.outline = 'soft'
  const [M, R] = [1.74, 0.34]
  const inside = clampInto(M - 0.004, R)
  const G = 0.17
  const height = (x, z) => G + 0.2 * ramp(1.2, 1.7, x) * ramp(1.2, 0.2, z) + 0.12 * ramp(-0.8, -1.5, z) + 0.05 * ramp(-1.3, -1.7, x) * ramp(0.4, -0.6, z) + 0.008 * Math.sin(x * 4.1) * Math.cos(z * 3.7)
  const speck = (x, z) => Math.sin(x * 43 + z * 17) * 0.014 + Math.sin(z * 57 - x * 23) * 0.012
  terrain(L, { M, R, N: 90, height, base: 'incaGrass', zones: [
    ['incaGrassDeep', (x, z) => Math.sin(x * 3.9 + 1) * Math.cos(z * 4.3 + 0.4) - 0.3 + speck(x, z) * 5 + 0.7 * ramp(1.1, 1.5, x)],
    ['incaGrassLight', (x, z) => Math.sin(x * 5.1 - 1) * Math.cos(z * 3.1 + 1.4) - 0.55 + speck(x, z) * 4],
  ] })
  terrainSides(L, { M, R, height, strata: [['incaEarthDeep', (x, z, y, u) => y * 0.42 + Math.sin(u * 6) * 0.012], ['incaEarth', (x, z, y) => y - 0.028], ['incaGrassDeep', () => 9]] })
  const O = (x, z, dy = 0) => height(x, z) + dy

  // ---- 左前方的弧形梯田：以石屋平台為中心，一階階往下 ----
  const P = 0.66
  const TIERS = 5
  const step = (P - G) / TIERS
  const [CX, CZ, XR] = [-0.62, -0.28, 0.03]
  const arc = (k) => {
    const r = 0.62 + 0.185 * k
    const list = []
    for (let i = 0; i <= 44; i += 1) {
      const a = Math.PI * 1.04 - (i / 44) * Math.PI * 1.04 // 從左側（−x）繞過前方到右側（+x）
      const [x, z] = inside(CX + Math.cos(a) * r * (k ? 1.02 : 1.05), CZ + Math.sin(a) * r * (k ? 1.02 : 1.05))
      list.push([Math.min(x, XR), z])
    }
    return list
  }
  for (let k = TIERS - 1; k >= 0; k -= 1) {
    const top = P - step * k
    const line = arc(k)
    const [first, last] = [line[0], line[line.length - 1]]
    L.fine(flatSlab([...line, [last[0], -1.0], [first[0], -1.0]], top - 0.004), 'incaEarth')
    L.fine(flatSlab([...line.map(([x, z]) => [CX + (x - CX) * 0.985, CZ + (z - CZ) * 0.985]), [last[0], -1.0], [first[0], -1.0]], 0.006), k % 2 ? 'incaGrassLight' : 'incaGrass', [0, top - 0.004, 0])
    // 靠底座邊緣被切平的地方是土層，不砌石
    const wallPts = line.filter(([x, z]) => insetOf(M, R)(x, z) > 0.02 && x < XR - 0.001)
    incaWall(L, wallPts, k === TIERS - 1 ? 0.14 : top - step - 0.004, top + 0.012, k * 5)
    for (let i = 0; i < 26; i += 1) { // 牆頭的草叢與小花
      const [x, z] = wallPts[Math.floor(hash2(i, k) * wallPts.length)]
      const q = 1 + 0.05 + hash2(k, i) * 0.06
      const [gx, gz] = [CX + (x - CX) * q, CZ + (z - CZ) * q]
      if (insetOf(M, R)(gx, gz) < 0.05 || gx > XR - 0.03) continue
      L.fine(cone(0.0085, 0.026, 4), i % 3 ? 'incaGrassDeep' : 'andesGreen', [gx, top - step + 0.01, gz], [0, i, 0.15])
      if (i % 4 === 0) L.fine(ball(0.0055, 5, 4), i % 8 ? 'tulipYellow' : 'britRose', [gx + 0.012, top - step + 0.014, gz])
    }
  }
  // 平台鋪石與木欄杆
  const patio = arc(0).map(([x, z]) => [CX + (x - CX) * 0.95, CZ + (z - CZ) * 0.95])
  flagstones(retoken(L, { flagstone: 'incaStoneLight', taihu: 'incaStone', rockLight: 'britTrim' }), (x, z) => insideOf([...patio, [patio[44][0], -0.9], [patio[0][0], -0.9]])(x, z) && z > -0.34 && x > -0.98, [-1, 0.02, -0.34, 0.4], P + 0.006, 0.055)
  const flat = (y) => () => y
  railFence(L, [[-0.78, 0.29], [-0.6, 0.31], [-0.38, 0.28], [-0.18, 0.17], [-0.06, 0.03]], flat(P), { h: 0.085, gap: 0.12 })
  // 左側較低的石屋平台
  const LP = 0.52
  andenes(L, [-1.62, -1.06, -0.86, 0.12], LP, { s: 0.3, w: 0.2 }, 'incaGrassLight')
  incaHut(L, [-1.35, -0.32], LP, { w: 0.36, d: 0.5, h: 0.18, rise: 0.17 })
  incaHut(L, [-0.62, -0.5], P, { w: 0.42, d: 0.56, h: 0.21, rise: 0.19 })
  // 石階：左側一路往下、兩座小屋之間、右前方
  const S = retoken(L, { hillStone: 'incaStone', hillStoneLight: 'incaStoneLight', hillStoneDeep: 'incaStoneDeep' })
  for (let k = 0; k < TIERS; k += 1) {
    const z = CZ + Math.sin(Math.acos(Math.max(-1, (-1.0 - CX) / (0.632 + 0.189 * k)))) * (0.632 + 0.189 * k)
    stoneFlight(S, [-1.0, P - step * (k + 1), z + 0.13], [0, -1], 0.15, step, 0.13, { curbs: [-1, 1], curb: 0.02 })
    if (k < 1) continue
    const zr = CZ + Math.sin(Math.acos(Math.min(1, (-0.12 - CX) / (0.632 + 0.189 * k)))) * (0.632 + 0.189 * k)
    stoneFlight(S, [-0.1, P - step * (k + 1), zr + 0.13], [0, -1], 0.15, step, 0.11, { curbs: [-1, 1], curb: 0.02 })
  }
  // ---- 中央廣場與往上的梯田 ----
  const Q = 0.52
  andenes(L, [XR, 0.62, -0.62, 0.7], Q, { s: 0.38, w: null }, 'incaGrassLight')
  andenes(L, [XR, 0.62, -0.86, -0.62], Q + 0.06, { s: Q })
  andenes(L, [XR - 0.3, 0.62, -1.08, -0.84], Q + 0.12, { s: Q + 0.05 }, 'incaGrassLight')
  andenes(L, [XR + 0.1, 0.7, 0.68, 1.02], 0.4, { s: 0.28, w: 0.16 })
  andenes(L, [XR + 0.1, 0.8, 1.0, 1.32], 0.29, { s: 0.16, w: 0.16 }, 'incaGrassLight')
  // ---- 右側遺跡區：一階階平台與無頂石屋 ----
  andenes(L, [0.62, 1.14, -1.0, -0.42], 0.72, { s: 0.62, w: 0.5, e: 0.6 })
  andenes(L, [0.6, 1.18, -0.42, 0.14], 0.64, { s: 0.52, w: 0.5, e: 0.54 }, 'incaGrassLight')
  andenes(L, [0.62, 1.2, 0.14, 0.66], 0.54, { s: 0.42, w: 0.46, e: 0.42 })
  andenes(L, [0.7, 1.22, 0.64, 1.06], 0.42, { s: 0.3, w: 0.3, e: 0.32 }, 'incaGrassLight')
  andenes(L, [0.8, 1.24, 1.04, 1.36], 0.3, { s: 0.16, w: 0.2, e: 0.2 })
  ;[0.54, 0.44, 0.34].forEach((top, i) => andenes(L, [1.14 + i * 0.11, 1.27 + i * 0.11, -0.9 + i * 0.12, 0.9 - i * 0.14], top, { e: top - 0.11, s: top - 0.14 }, i % 2 ? 'incaGrass' : 'incaGrassLight'))
  const rooms = [
    [0.74, -0.86, 0.72, 0.2, 0.2, 0.13, { gable: true }], [0.98, -0.86, 0.72, 0.22, 0.2, 0.12, { door: 'w' }], [0.76, -0.58, 0.72, 0.24, 0.22, 0.12, { door: 's' }], [1.02, -0.58, 0.72, 0.18, 0.24, 0.13, { gable: true }],
    [0.74, -0.27, 0.64, 0.22, 0.24, 0.12, { gable: true }], [1.0, -0.28, 0.64, 0.24, 0.2, 0.11, { door: 'e' }], [0.76, 0.01, 0.64, 0.24, 0.2, 0.1, { door: 's' }], [1.03, 0.0, 0.64, 0.2, 0.22, 0.13, { gable: true }],
    [0.76, 0.29, 0.54, 0.22, 0.2, 0.11, { door: 'w' }], [1.02, 0.29, 0.54, 0.24, 0.22, 0.12, { gable: true }], [0.8, 0.53, 0.54, 0.26, 0.18, 0.1, { door: 'n' }], [1.08, 0.54, 0.54, 0.18, 0.18, 0.1, {}],
    [0.84, 0.8, 0.42, 0.2, 0.22, 0.11, { gable: true }], [1.09, 0.82, 0.42, 0.2, 0.2, 0.1, { door: 'w' }], [0.96, 1.2, 0.3, 0.2, 0.18, 0.09, { door: 'n' }],
    [0.24, 0.55, 0.52, 0.24, 0.2, 0.12, { gable: true }], [0.5, 0.56, 0.52, 0.18, 0.18, 0.1, { door: 'w' }], [0.3, 0.86, 0.4, 0.22, 0.2, 0.11, { door: 's' }], [0.56, 0.85, 0.4, 0.2, 0.2, 0.12, { gable: true }], [0.42, 1.16, 0.29, 0.24, 0.18, 0.1, {}],
    [0.16, -0.97, 0.64, 0.2, 0.16, 0.1, {}], [0.44, -0.97, 0.64, 0.18, 0.16, 0.11, { gable: true }],
  ]
  rooms.forEach(([x, z, y, w, d, h, opt], i) => ruinRoom(L, [x, z], y + 0.004, w, d, h, { ...opt, seed: i + 1 }))
  // 太陽神廟的弧形石牆與拴日石
  incaWall(L, Array.from({ length: 9 }, (_, i) => [0.3 + Math.cos(Math.PI * (0.05 + i * 0.113)) * 0.11, -0.7 - Math.sin(Math.PI * (0.05 + i * 0.113)) * 0.09]), Q + 0.06, Q + 0.19, 3, true)
  L.fine(polyPrism(6, 0.05, 0.026), 'incaStoneDeep', [0.5, Q + 0.075, -0.74])
  L.fine(polyPrism(4, 0.018, 0.07, 0.012), 'incaStoneLight', [0.5, Q + 0.12, -0.74], [0, 0.4, 0])
  // 廣場間的步道、階梯
  stoneFlight(S, [0.52, Q, -0.52], [0, -1], 0.1, 0.06, 0.1, { curbs: [] })
  stoneFlight(S, [0.52, Q + 0.06, -0.76], [0, -1], 0.08, 0.06, 0.1, { curbs: [] })
  stoneFlight(S, [0.44, Q, 0.02], [1, 0], 0.17, 0.12, 0.1, { curbs: [] })
  // 引水道：從廣場旁一路流到前緣
  for (const [z0, z1, y] of [[0.7, 0.98, 0.42], [0.98, 1.3, 0.31], [1.3, 1.735, 0.205]]) {
    L.fine(box(0.13, y, z1 - z0), 'incaEarth', [0.085, y / 2, (z0 + z1) / 2])
    for (const s of [-1, 1]) for (let i = 0; i < Math.round((z1 - z0) / 0.05); i += 1) L.fine(box(0.028, 0.034, 0.047), INCA_STONES[(i * 3 + (s > 0 ? 1 : 0)) % 5], [0.085 + s * 0.052, y + 0.008, z0 + 0.025 + i * 0.05])
    L.fine(box(0.078, 0.006, z1 - z0), 'canal', [0.085, y + 0.006, (z0 + z1) / 2])
    L.fine(box(0.076, 0.11, 0.01), 'basin', [0.085, y - 0.05, z1 + 0.002])
  }

  // ---- 後方的梯田小丘與守望者小屋 ----
  for (let k = 0; k < 6; k += 1) {
    const [r, top] = [0.52 - k * 0.07, 0.5 + k * 0.066]
    const line = Array.from({ length: 25 }, (_, i) => { const a = Math.PI * (1.12 - (i / 24) * 1.2); return inside(-0.7 + Math.cos(a) * r * 1.15, -1.2 + Math.sin(a) * r * 0.8) })
    L.fine(flatSlab([...line, inside(-0.7 + r, -1.6), inside(-0.7 - r, -1.6)], top - 0.004), k % 2 ? 'incaGrassLight' : 'incaGrass')
    incaWall(L, line, top - 0.075, top + 0.008, k * 9)
  }
  incaHut(L, [-0.7, -1.24], 0.83, { w: 0.15, d: 0.17, h: 0.11, rise: 0.08 })

  // ---- 山峰 ----
  andesPeak(L, [0.72, -1.36], 0.2, [0.66, 0.42], 1.36, 1.1, inside)
  andesPeak(L, [1.5, -0.86], 0.2, [0.34, 0.6], 1.0, 4.3, inside, { power: 0.5 })
  andesPeak(L, [1.24, -1.36], 0.2, [0.46, 0.4], 1.12, 6.2, inside, { power: 0.6 })
  andesPeak(L, [-1.38, -1.3], 0.2, [0.36, 0.42], 1.0, 2.6, inside)
  andesPeak(L, [-0.1, -1.5], 0.2, [0.36, 0.26], 0.82, 7.4, inside, { power: 0.62, N: 60, K: 18 })

  // ---- 雲霧林 ----
  const leafs = ['andesGreen', 'andesGreenDeep', 'moss', 'incaGrassDeep', 'parkLeafDeep']
  const forest = (x, z, y, r, seed) => {
    for (let i = 0; i < 9; i += 1) {
      const [a, t] = [i * 2.4 + seed, Math.sqrt((i + 0.5) / 9)]
      const [px, pz] = inside(x + Math.cos(a) * r * t, z + Math.sin(a) * r * t)
      L.fine(ball(r * (0.42 + hash2(i, seed) * 0.16), 6, 4), leafs[Math.floor(hash2(seed, i) * 5)], [px, y + r * 0.5 * (1.1 - t * t), pz], [i, a, 0], [1.1, 0.9, 1.1])
    }
  }
  for (let i = 0; i < 460; i += 1) {
    const [x, z] = [-1.68 + hash2(i, 11) * 3.36, -1.62 + hash2(i, 12) * 3.2]
    const right = x > 1.46 - Math.max(0, z - 0.7) * 0.2 && z > -0.5 && z < 1.42
    const left = x < -1.6 && z < 0.1 && z > -1.0
    const back = x > -1.15 && x < 0.3 && z < -1.44
    if ((!right && !left && !back) || insetOf(M, R)(x, z) < 0.045) continue
    forest(x, z, O(x, z) + (back ? 0.32 : 0), 0.055 + hash2(i, 13) * 0.03, i)
  }
  for (const [x, z, y, r] of [[-1.08, -0.98, 0.42, 0.1], [-1.2, -0.92, 0.44, 0.08], [-0.24, -1.16, 0.62, 0.09], [-0.12, -1.24, 0.62, 0.1], [0.08, -1.2, 0.62, 0.08], [0.5, -1.16, 0.6, 0.08], [1.28, -0.5, 0.5, 0.09], [1.34, -0.3, 0.46, 0.08], [1.36, 0.6, 0.32, 0.09], [1.3, 0.98, 0.28, 0.09], [1.34, 1.16, 0.22, 0.08], [0.58, -0.44, Q, 0.04], [0.57, 0.34, Q, 0.035], [0.08, -0.5, Q, 0.036], [0.62, 1.24, 0.29, 0.034], [-0.1, -0.7, P, 0.05], [-0.92, -0.74, P, 0.05]]) forest(x, z, y, r, x * 13 + z * 7)
  // 山腰的雲霧
  for (const [x, y, z, s, t] of [[-1.5, 0.52, -0.66, 0.8, 0], [-1.6, 0.44, -0.9, 0.7, 1], [1.62, 0.58, -0.2, 0.8, 0], [1.56, 0.5, 0.06, 0.7, 1], [0.16, 0.98, -1.4, 0.7, 2]]) for (let i = 0; i < 4; i += 1) L.rig([x + (i - 1.5) * 0.06 * s, y + (i % 2) * 0.026, z + Math.sin(i * 2 + t) * 0.05], { type: 'float', height: 0.012, phase: i * 0.25 + t * 0.2, ms: 12000 }).fine(ball((0.055 + (i % 2) * 0.016) * s, 10, 7), 'steam', [0, 0, 0], [0, 0, 0], [1.5, 0.62, 1])

  // ---- 羊駝、旅客、長椅與花草 ----
  alpaca(L, [-1.32, 1.24], G + 0.006, 0.4, 'alpacaTan', 'graze')
  alpaca(L, [-0.92, 1.42], G + 0.006, 2.7, 'linen')
  alpaca(L, [-0.46, 0.7], P - step * 2 + 0.004, 0.2, 'linen', 'lie')
  alpaca(L, [-0.36, 0.5], P - step + 0.004, 2.8, 'alpacaTan')
  alpaca(L, [-1.5, 0.03], LP + 0.004, 0.5, 'linen', 'graze')
  alpaca(L, [0.62, 1.52], O(0.62, 1.52, 0.004), 2.9, 'alpacaTan', 'lie')
  alpaca(L, [0.3, 0.12], Q + 0.004, -0.6, 'linen', 'graze')
  traveler(L, [-0.42, 0.02], P + 0.01, 0.3, ['kilimRed', 'indigo', 'straw'])
  traveler(L, [-0.92, 0.06], P + 0.01, -1.2, ['truckBlue', 'cedarDeep', 'tulipOrange'])
  traveler(L, [0.32, -0.2], Q + 0.004, 0.6, ['tulipYellow', 'graphite', 'kilimBlue'])
  traveler(L, [0.44, 0.3], Q + 0.004, -0.8, ['spruce', 'indigo', 'rose'])
  traveler(L, [-0.62, 1.5], G + 0.008, 2.9, ['tulipRose', 'linen', 'cedar'])
  const seat = tagged('prop', (x, z, y, a) => {
    const T = placed(L, [x, y, z], a)
    for (const dz of [-0.012, 0.004]) T.fine(box(0.13, 0.007, 0.013), 'logLight', [0, 0.034, dz])
    for (const dy of [0.05, 0.064]) T.fine(box(0.13, 0.01, 0.005), 'logLight', [0, dy, -0.022], [-0.15, 0, 0])
    for (const s of [-1, 1]) T.fine(box(0.008, 0.066, 0.03), 'cedarDeep', [s * 0.052, 0.033, -0.008])
  })
  seat(-0.28, 0.14, P + 0.008, 2.6)
  seat(-0.62, 0.23, P + 0.008, Math.PI)
  const pots = (list, y) => list.forEach(([x, z, s, f]) => pottedPlant(placed(L, [0, y, 0]), [x, z], s, f))
  pots([[-0.47, -0.17, 1, 'tulipRose'], [-0.77, -0.17, 1, 'tulipYellow']], P + 0.008)
  onggiJar(L, [-0.38, -0.26], 0.5, 'clay', P + 0.008)
  for (const [x, z, s, y] of [[-1.5, 0.9, 0.7, G], [-0.28, 1.6, 0.6, G], [0.3, 1.5, 0.6, G], [1.1, 1.52, 0.6, G]]) bigAgave(L, [x, z], O(x, z, 0.002), s)
  for (const [x, z, r, k] of [[-1.12, 1.52, 0.03, 1], [-1.46, 1.32, 0.026, 2], [0.82, 1.6, 0.034, 3], [1.28, 1.44, 0.036, 4], [0.24, 1.62, 0.026, 5]]) crag(L, [x, z], O(x, z, -0.008), r, k, ['incaStoneLight', 'incaStone', 'incaStoneDeep'])
  railFence(L, [[0.96, 1.5], [1.16, 1.46], [1.32, 1.34]], height, { h: 0.075, gap: 0.1 })
}

export const DIORAMAS = {
  airport: airportScene('機場'),
  airport_pvg: airportScene('PVG 機場'),
  garden: yuGarden,
  tower: pearl,
  skyline,
  cat_hotel: hotel,
  hotel_chinese: chineseHotel,
  hotel_european: europeanHotel,
  hotel_american_city: americanCityHotel,
  hotel_lodge: lodgeHotel,
  hotel_chateau: chateauHotel,
  hotel_tropical: tropicalHotel, hotel_korean: koreanHotel, hotel_overwater: overwaterHotel, hotel_moorish: moorishHotel, hotel_tasman: tasmanHotel, hotel_rajasthan: rajasthanHotel, hotel_mongolian: mongolianCamp, hotel_savanna: savannaCamp,
  hotel_taiwan: taiwanInn,
  hotel_nordic: nordicCamp,
  hotel_aegean: aegeanVillage,
  hotel_alpine: alpineVillage,
  hotel_andean: andeanHacienda,
  hotel_cappadocia: cappadociaCave,
  hotel_dutch: dutchCanal,
  hotel_british: britishManor,
  hotel_inca: incaTerraces,
  hotel_american: americanHotel,
  hotel_japanese: japaneseHotel,
  cat_park: amusementPark,
  disneyland,
  cat_transit: trainStation,
  cat_transit_modern: (b) => trainStation(b, modernHouse),
  cat_food: cafe,
  shantang,
  xiyuan,
  hanshan,
  wukang,
}
