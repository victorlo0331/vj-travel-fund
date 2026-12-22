// 連外支線（railway.js 的 freight）的列車：一班接一班從底板後緣開進車站、在第二股道的月台停一下，再沿支線開走
// 支線是單線，同一時間只有一列車；一班開出底板，隔 GAP_MS 後下一班（換另一款車頭）才開進來
// 每列固定三節、和主線列車一樣長，停站時整列對齊月台正中間：高速與電力列車為「車頭＋客車＋車頭」；
// 蒸汽與柴油列車只有一個車頭（使用者指定）拉兩節客車，單線沒有地方迴轉，所以停站時車頭與尾端的客車原地互換（淡出再淡入），
// 列車不必移動、一直停在月台正中間，進站與離站都是車頭在前
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh } from 'three'
import { bake, ball, builder, cone, cyl, rbox } from './modelParts.js'
import { fade } from './motions.js'

const CAR_GAP = 0.52 // 相鄰兩節中心的距離
const CAR_HALF = 0.26 // 半節車的長度
const SLOTS = [-1, 0, 1] // 三節車離列車中心幾個 CAR_GAP；整列約 1.6，停得進 1.7 長的月台
const BOGIE = 0.16 // 前後轉向架離車廂中心的距離：車廂兩端都貼著鐵軌，過彎不會甩出去
const SPEED = 0.95 // 行駛速度（每秒幾單位）
const BRAKE_MS = 2600 // 進站減速、離站加速各花多久
const DWELL_MS = 15000 // 停在月台多久（使用者指定至少 15 秒才駛離）
const GAP_MS = 15000 // 上一班離開底板後，隔多久下一班才從邊界進來（使用者指定至少 15 秒）
const SWAP = [5000, 6200, 7400] // 停站幾毫秒時：單車頭列車的兩端開始淡出、完全淡出並互換、完全淡入
const SMOKE_COLOR = '#B7A6B0' // 灰紫色的煙，奶油色底板上才看得清楚
const PUFFS = 30 // 蒸汽火車的煙最多幾團
const PUFF_EVERY = 80 // 每隔幾毫秒冒一團
const CHIMNEY = [0.226, 0.163] // 煙囪離車頭中心的距離與離軌面的高度
const EDGE_FADE = 0.55 // 離底板後緣這個距離內逐節淡入淡出
// 車頭與車廂離軌面不可高過 0.165：支線從主線高架底下穿過，淨高只有約 0.17

const box = (w, h, d) => new BoxGeometry(w, h, d)
const lying = (r, length, segments = 18) => cyl(r, r, length, segments).rotateZ(Math.PI / 2) // 沿 x 橫躺的圓柱
// 使用者指定支線列車和主線列車（railway.js 的 buildRideTrain）一樣大：每節長約 0.5、寬 0.15、車頂離軌面約 0.145、間距 0.52。
// 下面的零件以設計尺寸畫（長 0.44、寬 0.094、高 0.12），烘焙時一起乘上 SIZE 換成主線的尺寸
const SIZE = [1.12, 1.15, 1.6]
const HALF_W = 0.047 // 設計尺寸的車身半寬
const ROUND = [1, 1, SIZE[0] / SIZE[2]] // 圓形零件（鍋爐、煙囪、車燈）抵銷左右方向多出來的放大，放大後仍是圓的
const RAIL_Z = 0.045 / SIZE[2] // 車輪對齊鋼軌
const SIDE = HALF_W * 2 + 0.002 // 貼在車身兩側的窗戶與飾條寬度

// 車身外殼：沿 x 給一串斷面 [x, 半寬, 底, 頂]，以圓角方形斷面連成平滑曲面（車鼻漸漸收窄、收低），兩端封口
function loft(stations, power = 4, around = 28) {
  const positions = []
  const index = []
  for (const [x, w, low, high] of stations)
    for (let i = 0; i < around; i += 1) {
      const angle = (i / around) * Math.PI * 2
      const round = (v) => Math.sign(v) * Math.abs(v) ** (2 / power)
      positions.push(x, (low + high) / 2 + (round(Math.sin(angle)) * (high - low)) / 2, round(Math.cos(angle)) * w)
    }
  for (let s = 0; s < stations.length - 1; s += 1)
    for (let i = 0; i < around; i += 1) {
      const next = (i + 1) % around
      const [a, b, c, d] = [s * around + i, s * around + next, (s + 1) * around + i, (s + 1) * around + next]
      index.push(a, c, b, b, c, d)
    }
  // 兩端封口各用一圈新的頂點，邊緣才有清楚的稜線
  for (const end of [0, stations.length - 1]) {
    const [x, , low, high] = stations[end]
    const base = positions.length / 3
    for (let i = 0; i < around; i += 1) positions.push(...positions.slice((end * around + i) * 3, (end * around + i) * 3 + 3))
    positions.push(x, (low + high) / 2, 0)
    for (let i = 0; i < around; i += 1) {
      const pair = [base + i, base + ((i + 1) % around)]
      index.push(base + around, ...(end ? pair : pair.reverse()))
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

// 車輪：每節左右各一排（原點在軌面、車頭朝 +x）
function wheels(b, xs, r = 0.013) {
  for (const x of xs) for (const side of [-1, 1]) b.add(cyl(r, r, 0.01, 14).rotateX(Math.PI / 2), 'roofDeep', [x, r, side * RAIL_Z])
}
// 兩組轉向架：各兩對小車輪＋側架，中間是車底設備箱
function bogies(b, at = 0.145) {
  for (const x of [-at, at]) {
    wheels(b, [x - 0.024, x + 0.024])
    b.add(box(0.075, 0.01, 0.07), 'tile', [x, 0.019, 0])
  }
  b.add(box(0.13, 0.014, 0.07), 'tile', [0, 0.024, 0])
}
// 客車：車身、圓弧車頂、一排車窗、兩端車門與腰線
function coach(b, body, stripe, roof) {
  bogies(b)
  b.add(loft([[-0.22, HALF_W, 0.028, 0.112], [0.22, HALF_W, 0.028, 0.112]], 7), body)
  b.add(loft([[-0.222, HALF_W, 0.094, 0.122], [0.222, HALF_W, 0.094, 0.122]], 2.6), roof)
  for (let i = 0; i < 7; i += 1) b.add(box(0.034, 0.026, SIDE), 'window', [-0.135 + i * 0.045, 0.084, 0])
  for (const x of [-0.19, 0.19]) b.add(box(0.022, 0.054, SIDE), roof, [x, 0.068, 0])
  b.add(box(0.436, 0.008, SIDE), stripe, [0, 0.056, 0])
  for (const x of [-0.225, 0.225]) b.add(box(0.03, 0.05, 0.05), 'tile', [x, 0.062, 0]) // 車廂間的風擋
}

// 四款車頭，外形與配色都不同，也和主線的白色圓頭列車不同；每款都是長 0.44 左右，各部位依真實車輛的比例
const DESIGNS = [
  {
    key: 'steam',
    single: true,
    smoke: true, // 蒸汽火車頭：細長鍋爐、大動輪與連桿、駕駛室，後面拖一節煤水車
    head(b) {
      // 動輪（直徑約為車高的四成）、導輪與連桿
      wheels(b, [0.022, 0.076, 0.13], 0.025)
      wheels(b, [0.18, 0.207], 0.012)
      for (const side of [-1, 1]) {
        b.add(box(0.13, 0.006, 0.003), 'gold', [0.076, 0.022, side * 0.036])
        b.add(lying(0.013, 0.04, 14), 'berry', [0.192, 0.034, side * 0.037], [0, 0, 0], ROUND)
        b.add(box(0.235, 0.004, 0.018), 'roofDeep', [0.1, 0.054, side * 0.037])
      }
      b.add(box(0.27, 0.014, 0.05), 'roofDeep', [0.09, 0.04, 0])
      b.add(lying(0.034, 0.185), 'berry', [0.098, 0.08, 0], [0, 0, 0], ROUND)
      for (const x of [0.045, 0.095, 0.145]) b.add(lying(0.0348, 0.005), 'gold', [x, 0.08, 0], [0, 0, 0], ROUND)
      b.add(lying(0.036, 0.045), 'roofDeep', [0.2, 0.08, 0], [0, 0, 0], ROUND)
      b.add(lying(0.026, 0.006), 'tile', [0.225, 0.08, 0], [0, 0, 0], ROUND)
      b.add(cyl(0.015, 0.011, 0.028, 16), 'roofDeep', [0.202, 0.125, 0], [0, 0, 0], ROUND)
      b.add(cyl(0.017, 0.017, 0.006, 16), 'gold', [0.202, 0.138, 0], [0, 0, 0], ROUND)
      b.add(ball(0.016, 14, 10), 'gold', [0.13, 0.115, 0], [0, 0, 0], ROUND)
      b.add(ball(0.013, 14, 10), 'berry', [0.075, 0.115, 0], [0, 0, 0], ROUND)
      b.add(ball(0.009, 10, 8), 'lamp', [0.226, 0.118, 0], [0, 0, 0], ROUND)
      b.add(box(0.008, 0.014, 0.086), 'rose', [0.227, 0.036, 0])
      b.add(cone(0.034, 0.024, 4), 'roofDeep', [0.226, 0.018, 0], [0, 0, 0], [0.6, 1, 1.2])
      // 駕駛室：比鍋爐高一點，屋簷微微蓋過鍋爐與煤水車
      b.add(rbox(0.066, 0.076, 0.09, 0.006), 'berry', [-0.022, 0.085, 0])
      b.add(box(0.03, 0.026, 0.092), 'window', [-0.022, 0.1, 0])
      b.add(loft([[-0.068, 0.05, 0.116, 0.13], [0.018, 0.05, 0.116, 0.13]], 2.6), 'roofDeep')
      // 煤水車
      wheels(b, [-0.092, -0.128, -0.175, -0.208])
      b.add(box(0.155, 0.01, 0.08), 'roofDeep', [-0.146, 0.03, 0])
      b.add(rbox(0.15, 0.056, 0.088, 0.008), 'berry', [-0.146, 0.063, 0])
      b.add(box(0.146, 0.005, 0.0895), 'gold', [-0.146, 0.076, 0])
      b.add(ball(1, 16, 10), 'tile', [-0.14, 0.088, 0], [0, 0, 0], [0.062, 0.016, 0.036])
    },
    coach: (b) => coach(b, 'berry', 'gold', 'roofDeep'),
  },
  {
    key: 'diesel',
    single: true, // 復古柴油車頭：流線車身、低一階的圓鼻與後傾的擋風玻璃
    head(b) {
      bogies(b)
      const shell = [
        [-0.22, 0.047, 0.026, 0.121], [0.1, 0.047, 0.026, 0.121], [0.112, 0.047, 0.026, 0.119], [0.14, 0.0465, 0.026, 0.091],
        [0.17, 0.0455, 0.026, 0.087], [0.195, 0.042, 0.026, 0.08], [0.212, 0.034, 0.027, 0.069], [0.221, 0.02, 0.03, 0.056],
      ]
      b.add(loft(shell, 4.5), 'green')
      // 奶油色腰帶沿車身包到車鼻
      b.add(loft(shell.map(([x, w]) => [x + (w < 0.045 ? 0.0015 : 0), w + 0.0016, 0.043, 0.058]), 8), 'cream')
      // 擋風玻璃分左右兩片，貼著斜面
      for (const side of [-1, 1]) b.add(box(0.026, 0.004, 0.033), 'window', [0.127, 0.1065, side * 0.0195], [0, 0, -0.786])
      b.add(box(0.03, 0.022, SIDE), 'window', [0.083, 0.094, 0])
      for (let i = 0; i < 4; i += 1) b.add(cyl(0.009, 0.009, SIDE, 16).rotateX(Math.PI / 2), 'window', [-0.17 + i * 0.062, 0.09, 0])
      for (const x of [-0.16, -0.09, -0.02]) b.add(cyl(0.021, 0.021, 0.007, 20), 'roofDeep', [x, 0.123, 0], [0, 0, 0], ROUND)
      b.add(ball(0.0085, 12, 8), 'lamp', [0.203, 0.076, 0], [0, 0, 0], ROUND)
    },
    coach: (b) => coach(b, 'green', 'cream', 'creamDeep'),
  },
  {
    key: 'bullet', // 高速列車頭：車鼻約占車長一半，寬度與高度一起平順收尖
    head(b) {
      bogies(b, 0.135)
      const shell = [
        [-0.22, 0.047, 0.018, 0.12], [-0.02, 0.047, 0.018, 0.12], [0.03, 0.047, 0.018, 0.118], [0.075, 0.0455, 0.018, 0.109],
        [0.115, 0.042, 0.018, 0.092], [0.15, 0.036, 0.019, 0.073], [0.182, 0.028, 0.02, 0.057], [0.206, 0.018, 0.022, 0.045], [0.219, 0.007, 0.026, 0.037],
      ]
      b.add(loft(shell, 3.4), 'white')
      b.add(loft(shell.slice(0, 7).map(([x, w]) => [x, w + 0.0014, 0.042, 0.052]), 8), 'jade')
      b.add(ball(1, 20, 14), 'window', [0.08, 0.099, 0], [0, 0, -0.36], [0.031, 0.0115, 0.026])
      for (let i = 0; i < 5; i += 1) b.add(box(0.022, 0.018, SIDE), 'window', [-0.165 + i * 0.034, 0.084, 0])
      b.add(box(0.022, 0.056, SIDE), 'jade', [0.02, 0.07, 0])
      for (const side of [-1, 1]) b.add(ball(0.005, 8, 6), 'lamp', [0.178, 0.05, side * 0.024], [0, 0, 0], ROUND)
    },
    // 客車與車頭同一個斷面、同高的車窗與腰線，整列連成一條流線
    coach(b) {
      bogies(b, 0.135)
      b.add(loft([[-0.225, 0.047, 0.018, 0.12], [0.225, 0.047, 0.018, 0.12]], 3.4), 'white')
      b.add(box(0.45, 0.01, 0.0968), 'jade', [0, 0.047, 0])
      for (let i = 0; i < 9; i += 1) b.add(box(0.022, 0.018, SIDE), 'window', [-0.136 + i * 0.034, 0.084, 0])
      for (const x of [-0.19, 0.19]) b.add(box(0.022, 0.056, SIDE), 'jade', [x, 0.07, 0])
      for (const x of [-0.232, 0.232]) b.add(box(0.03, 0.07, 0.07), 'tile', [x, 0.066, 0])
    },
  },
  {
    key: 'electric', // 電力機車頭：方正車身、微微後傾的駕駛室正面、車頂兩具集電弓
    head(b) {
      bogies(b)
      b.add(loft([[-0.212, 0.045, 0.027, 0.1], [-0.196, 0.047, 0.027, 0.112], [0.18, 0.047, 0.027, 0.112], [0.212, 0.0445, 0.027, 0.072], [0.217, 0.043, 0.029, 0.058]], 7), 'ochre')
      b.add(box(0.4, 0.012, SIDE), 'rose', [-0.004, 0.046, 0])
      b.add(box(0.36, 0.008, 0.07), 'dusty', [-0.012, 0.114, 0])
      // 正面兩片擋風玻璃，貼著斜面（斜面由 (0.18, 0.112) 到 (0.212, 0.072)）
      for (const side of [-1, 1]) {
        b.add(box(0.03, 0.004, 0.034), 'window', [0.1965, 0.0925, side * 0.0205], [0, 0, -0.896])
        b.add(ball(0.0055, 10, 8), 'lamp', [0.217, 0.05, side * 0.028], [0, 0, 0], ROUND)
        b.add(lying(0.007, 0.012, 12), 'roofDeep', [0.22, 0.033, side * 0.028], [0, 0, 0], ROUND)
      }
      b.add(box(0.026, 0.024, SIDE), 'window', [0.158, 0.088, 0])
      for (let i = 0; i < 4; i += 1) b.add(box(0.044, 0.02, SIDE), 'dusty', [-0.115 + i * 0.062, 0.085, 0])
      // 集電弓：菱形支架撐起橫桿
      for (const x of [-0.12, 0.09]) {
        for (const side of [-1, 1])
          for (const dir of [-1, 1]) {
            b.strut([x, 0.118, side * 0.022], [x + dir * 0.028, 0.129, side * 0.02], 0.002, 'roofDeep', false, 6)
            b.strut([x + dir * 0.028, 0.129, side * 0.02], [x, 0.14, side * 0.016], 0.002, 'roofDeep', false, 6)
          }
        b.add(box(0.008, 0.004, 0.076), 'gold', [x, 0.141, 0])
      }
    },
    coach: (b) => coach(b, 'ochre', 'rose', 'dusty'),
  },
]

// 每一種車廂只烘焙一次，放在共用 kit，換天時沿用
function vehicle(kit, name, make) {
  const scale = new Matrix4().makeScale(...SIZE)
  const { meshes } = kit.keep(`branch-train|${name}`, (shared) => {
    const b = builder()
    make(b)
    // 不加描邊：零件細小，描邊會把比例畫胖
    return bake(shared, b.parts.map((part) => ({ ...part, matrix: part.matrix.clone().premultiply(scale), outline: false })))
  })
  const group = new Group()
  for (const { geometry, material } of meshes) {
    const mesh = new Mesh(geometry, material)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}

const clamp = (t) => Math.min(Math.max(t, 0), 1)
const edgeAlpha = (length, d) => clamp((length - d - CAR_HALF) / EDGE_FADE) // 接近底板後緣時的不透明度

function buildTrain(kit, { key, single, smoke, head, coach: middle }) {
  const group = new Group()
  group.visible = false
  // 兩端放車頭、中間放客車；單車頭列車的兩端另外各備一節客車，和車頭輪流出現
  const cars = SLOTS.flatMap((slot) =>
    (slot === 0 ? ['coach'] : single ? ['head', 'coach'] : ['head']).map((kind) => {
      const node = vehicle(kit, `${key}|${kind}`, kind === 'head' ? head : middle)
      group.add(node)
      return { node, slot, kind }
    }),
  )
  // 單車頭列車：進站時車頭在內側、離站時在外側，停站中間兩端互換
  function endAlpha({ slot, kind }, { phase, ms }) {
    if (!single || slot === 0) return 1
    const swapped = phase === 'out' || (phase === 'dwell' && ms >= SWAP[1])
    const headSlot = swapped ? 1 : -1
    if ((kind === 'head') !== (slot === headSlot)) return 0
    if (phase !== 'dwell') return 1
    return swapped ? clamp((ms - SWAP[1]) / (SWAP[2] - SWAP[1])) : 1 - clamp((ms - SWAP[0]) / (SWAP[1] - SWAP[0]))
  }
  // at：列車中心離路線起點（車站內側）的弧長；路線終點為底板後緣
  function place(path, at, state) {
    const length = path.getLength()
    const point = (d) => path.getPointAt(Math.min(Math.max(d / length, 0), 1))
    for (const car of cars) {
      const { node, slot } = car
      const d = at + slot * CAR_GAP
      const front = point(d + BOGIE)
      const back = point(d - BOGIE)
      const alpha = edgeAlpha(length, d) * endAlpha(car, state)
      node.position.copy(front).add(back).multiplyScalar(0.5)
      const [dx, dy, dz] = [front.x - back.x, front.y - back.y, front.z - back.z]
      const flat = Math.hypot(dx, dz)
      if (flat > 1e-6) {
        // 靠車站那端的車頭轉 180 度，朝外
        const turn = slot < 0 ? Math.PI : 0
        node.rotation.set(0, Math.atan2(-dz, dx) + turn, Math.atan2(dy, flat) * (slot < 0 ? -1 : 1), 'YZX')
      }
      node.visible = alpha > 0
      if (node.visible) fade(node, alpha)
    }
  }
  return { group, place, smoke }
}

// 離站 ms 毫秒後走了多遠：先等加速、再等速；進站為同一條曲線倒著走
const departed = (ms) => (SPEED / 1000) * (ms < BRAKE_MS ? (ms * ms) / (2 * BRAKE_MS) : ms - BRAKE_MS / 2)

// 班表（純計算）：t 為場景開始後的毫秒數，從第 0 班停在月台開始；trips 為每條支線從月台到完全離開底板的距離
// 回傳這時是第幾班（visit）、走哪條支線（route）與離月台多遠（away）、階段（phase：in 進站、dwell 停靠、out 離站與空檔）與這個階段過了幾毫秒（ms）
export function branchTimetable(trips, t) {
  const travel = trips.map((trip) => (trip / SPEED) * 1000 + BRAKE_MS / 2)
  const slot = (ms) => ms * 2 + DWELL_MS + GAP_MS // 一班：進站、停靠、離站、空檔
  const cycle = travel.reduce((sum, ms) => sum + slot(ms), 0)
  let rest = t + travel[0]
  let visit = Math.floor(rest / cycle) * trips.length
  rest %= cycle
  let route = 0
  while (route < trips.length - 1 && rest >= slot(travel[route])) {
    rest -= slot(travel[route])
    route += 1
  }
  visit += route
  const ms = travel[route]
  if (rest < ms) return { visit, route, phase: 'in', ms: rest, away: departed(ms - rest) }
  if (rest < ms + DWELL_MS) return { visit, route, phase: 'dwell', ms: rest - ms, away: 0 }
  // 空檔期間列車已在底板外（每節都淡出），繼續往外走不會出現在畫面上
  const gone = rest - ms - DWELL_MS
  return { visit, route, phase: 'out', ms: gone, away: departed(gone) }
}

// 蒸汽火車的煙：每團煙的位置由「冒出來的那一刻煙囪在哪裡」推算，之後往上飄、變大、變淡；停站時不冒
// 列車在高架底下時不冒煙，煙才不會穿過橋面
function buildSmoke(kit, services, timetable) {
  const group = new Group()
  const geometry = kit.keep('branch-smoke', (shared) => shared.own(ball(1, 12, 8)))
  const puffs = Array.from({ length: PUFFS }, () => {
    const material = kit.own(kit.material('steam').clone())
    material.color.set(SMOKE_COLOR)
    const puff = new Mesh(geometry, material)
    puff.visible = false
    group.add(puff)
    return puff
  })
  const decks = services.map(({ decks: curves }) => curves.flatMap((curve) => curve.getSpacedPoints(60)))
  function update(t, smoky) {
    const latest = Math.floor(t / PUFF_EVERY)
    puffs.forEach((puff, i) => {
      // 第 n 團固定用第 n % PUFFS 個網格，換下一團時不會跳動
      const n = latest - ((((latest - i) % PUFFS) + PUFFS) % PUFFS)
      const born = n * PUFF_EVERY
      const age = (t - born) / (PUFFS * PUFF_EVERY)
      puff.visible = false
      if (born < 0) return
      const { visit, route, phase, away } = timetable(born)
      if (phase === 'dwell' || !smoky(visit)) return
      const { path, stop } = services[route]
      const length = path.getLength()
      const forward = phase === 'out' ? 1 : -1
      const head = stop + away + forward * CAR_GAP
      const alpha = edgeAlpha(length, head)
      if (!alpha) return
      const at = path.getPointAt(clamp((head + forward * CHIMNEY[0]) / length))
      if (decks[route].some(({ x, y, z }) => y > at.y + 0.08 && Math.hypot(x - at.x, z - at.z) < 0.24)) return
      const wobble = Math.sin(n * 2.4)
      puff.visible = true
      puff.position.set(at.x + wobble * 0.02 * age, at.y + CHIMNEY[1] + 0.012 + age * 0.22, at.z + Math.cos(n * 1.7) * 0.02 * age)
      puff.scale.setScalar(0.016 + (0.056 + wobble * 0.008) * Math.sqrt(age))
      puff.material.opacity = 0.6 * alpha * (1 - age) ** 1.3
    })
  }
  return { group, update }
}

// services：[{ path, stop, decks }]（decks 為上方的高架路線），同一座車站的所有連外支線（共用第二股道，輪流發車）
export function buildBranchTrains(kit, services) {
  const group = new Group()
  const trains = DESIGNS.map((design) => buildTrain(kit, design))
  group.add(...trains.map((train) => train.group))
  // 最後一節也淡出後才算離開底板
  const trips = services.map(({ path, stop }) => path.getLength() - stop - SLOTS[0] * CAR_GAP - CAR_HALF)
  const timetable = (t) => branchTimetable(trips, t)
  const smoke = buildSmoke(kit, services, timetable)
  group.add(smoke.group)
  function show(t) {
    const state = timetable(t)
    const { visit, route, away } = state
    const current = trains[visit % trains.length]
    for (const train of trains) train.group.visible = train === current
    current.place(services[route].path, services[route].stop + away, state)
    smoke.update(t, (at) => trains[at % trains.length].smoke)
  }
  let start = null
  function update(now) {
    start ??= now
    show(now - start)
  }
  show(0) // 一開始停在月台；減少動態效果時就一直停著
  return { group, update }
}
