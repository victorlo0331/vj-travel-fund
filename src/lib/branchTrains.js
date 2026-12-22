// 連外支線（railway.js 的 freight）的列車：一班接一班從底板後緣開進車站、在第二股道的月台停一下，再沿支線開走
// 支線是單線，同一時間只有一列車；一班開出底板，隔 GAP_MS 後下一班（換另一款車頭）才開進來
// 每列都是「車頭＋客車＋車頭」，兩端車頭朝外，進站與離站都是車頭在前，不必在站內掉頭
import { BoxGeometry, Group, Mesh } from 'three'
import { bake, ball, builder, cone, cyl, rbox } from './modelParts.js'
import { fade } from './motions.js'

const CAR_GAP = 0.52 // 相鄰兩節中心的距離
const CAR_HALF = 0.26 // 半節車的長度
const BOGIE = 0.15 // 前後轉向架離車廂中心的距離：車廂兩端都貼著鐵軌，過彎不會甩出去
const SPEED = 0.95 // 行駛速度（每秒幾單位）
const BRAKE_MS = 2600 // 進站減速、離站加速各花多久
const DWELL_MS = 15000 // 停在月台多久（使用者指定至少 15 秒才駛離）
const GAP_MS = 15000 // 上一班離開底板後，隔多久下一班才從邊界進來（使用者指定至少 15 秒）
const EDGE_FADE = 0.55 // 離底板後緣這個距離內逐節淡入淡出
// 車頭與車廂離軌面不可高過 0.165：支線從主線高架底下穿過，淨高只有約 0.17

const box = (w, h, d) => new BoxGeometry(w, h, d)
const lying = (r, length, segments = 16) => cyl(r, r, length, segments).rotateZ(Math.PI / 2) // 沿 x 橫躺的圓柱

// 車輪：每節左右各一排（原點在軌面、車頭朝 +x）
function wheels(b, xs, r = 0.02) {
  for (const x of xs) for (const side of [-1, 1]) b.add(cyl(r, r, 0.014, 12).rotateX(Math.PI / 2), 'roofDeep', [x, r, side * 0.05], [0, 0, 0], 1, false)
}
function coach(b, body, stripe, roof) {
  const fine = (geometry, token, at) => b.add(geometry, token, at, [0, 0, 0], 1, false)
  wheels(b, [-0.17, -0.11, 0.11, 0.17])
  b.add(rbox(0.48, 0.115, 0.15, 0.025), body, [0, 0.085, 0])
  for (let i = 0; i < 5; i += 1) fine(box(0.06, 0.036, 0.153), 'window', [-0.17 + i * 0.085, 0.102, 0])
  fine(box(0.48, 0.014, 0.153), stripe, [0, 0.062, 0])
  fine(box(0.46, 0.012, 0.12), roof, [0, 0.146, 0])
}

// 四款車頭，外形與配色都不同，也和主線的白色圓頭列車不同
const DESIGNS = [
  {
    key: 'steam', // 蒸汽火車頭：圓鍋爐、煙囪、駕駛室與排障器
    head(b) {
      const fine = (geometry, token, at, turn = [0, 0, 0]) => b.add(geometry, token, at, turn, 1, false)
      wheels(b, [-0.15, -0.04, 0.05, 0.14], 0.027)
      b.add(box(0.46, 0.014, 0.13), 'roofDeep', [0, 0.052, 0])
      b.add(lying(0.043, 0.28), 'berry', [0.06, 0.1, 0])
      b.add(lying(0.046, 0.05), 'roofDeep', [0.205, 0.1, 0])
      for (const x of [-0.02, 0.09]) fine(lying(0.0445, 0.01), 'gold', [x, 0.1, 0])
      b.add(cyl(0.02, 0.013, 0.035, 12), 'roofDeep', [0.195, 0.147, 0])
      fine(ball(0.019, 12, 8), 'gold', [0.035, 0.141, 0])
      fine(ball(0.013, 10, 8), 'lamp', [0.235, 0.112, 0])
      b.add(cone(0.055, 0.05, 4), 'dusty', [0.225, 0.03, 0], [0, Math.PI / 4, 0])
      b.add(rbox(0.13, 0.095, 0.14, 0.012), 'berry', [-0.155, 0.1, 0])
      fine(box(0.07, 0.036, 0.143), 'window', [-0.155, 0.115, 0])
      b.add(rbox(0.16, 0.014, 0.155, 0.005), 'roofDeep', [-0.155, 0.153, 0])
    },
    coach: (b) => coach(b, 'berry', 'gold', 'roofDeep'),
  },
  {
    key: 'diesel', // 復古柴油車頭：鼠尾草綠、低矮圓鼻與高起的駕駛窗
    head(b) {
      const fine = (geometry, token, at, turn = [0, 0, 0]) => b.add(geometry, token, at, turn, 1, false)
      wheels(b, [-0.17, -0.11, 0.09, 0.15])
      b.add(rbox(0.36, 0.12, 0.15, 0.025), 'green', [-0.06, 0.09, 0])
      b.add(rbox(0.17, 0.075, 0.145, 0.034), 'green', [0.165, 0.068, 0])
      fine(box(0.016, 0.034, 0.12), 'window', [0.119, 0.123, 0], [0, 0, 0.3])
      for (let i = 0; i < 3; i += 1) fine(lying(0.014, 0.153, 12).rotateY(Math.PI / 2), 'window', [-0.18 + i * 0.075, 0.107, 0])
      fine(box(0.05, 0.034, 0.153), 'window', [0.07, 0.117, 0])
      fine(box(0.36, 0.018, 0.153), 'cream', [-0.06, 0.068, 0])
      fine(ball(0.016, 10, 8), 'lamp', [0.243, 0.08, 0])
      for (const x of [-0.16, -0.07]) fine(rbox(0.06, 0.012, 0.07, 0.004), 'roofDeep', [x, 0.153, 0])
    },
    coach: (b) => coach(b, 'green', 'cream', 'creamDeep'),
  },
  {
    key: 'bullet', // 高速列車頭：又長又尖的流線車鼻、湖水綠腰線
    head(b) {
      const fine = (geometry, token, at, turn = [0, 0, 0], scale = 1) => b.add(geometry, token, at, turn, scale, false)
      wheels(b, [-0.17, -0.11, 0.05, 0.11])
      b.add(rbox(0.27, 0.12, 0.15, 0.03), 'white', [-0.105, 0.088, 0])
      b.add(ball(1, 24, 16), 'white', [0.005, 0.076, 0], [0, 0, 0], [0.262, 0.066, 0.074])
      fine(ball(1, 16, 10), 'window', [0.07, 0.105, 0], [0, 0, -0.17], [0.075, 0.032, 0.05])
      for (let i = 0; i < 3; i += 1) fine(box(0.04, 0.03, 0.153), 'window', [-0.2 + i * 0.065, 0.107, 0])
      fine(box(0.27, 0.022, 0.153), 'jade', [-0.105, 0.062, 0])
      fine(ball(1, 24, 10), 'jade', [0.005, 0.058, 0], [0, 0, 0], [0.258, 0.02, 0.0755])
      fine(box(0.24, 0.01, 0.1), 'jade', [-0.11, 0.149, 0])
    },
    coach: (b) => coach(b, 'white', 'jade', 'jade'),
  },
  {
    key: 'electric', // 電力機車頭：方正的奶油黃車身、兩扇前窗與車頂集電弓
    head(b) {
      const fine = (geometry, token, at, turn = [0, 0, 0]) => b.add(geometry, token, at, turn, 1, false)
      wheels(b, [-0.17, -0.1, 0.1, 0.17])
      b.add(rbox(0.46, 0.1, 0.15, 0.014), 'ochre', [0, 0.078, 0])
      fine(box(0.462, 0.024, 0.153), 'rose', [0, 0.056, 0])
      for (const side of [-1, 1]) {
        fine(box(0.006, 0.034, 0.05), 'window', [0.231, 0.1, side * 0.034])
        fine(ball(0.01, 8, 6), 'lamp', [0.232, 0.056, side * 0.05])
      }
      for (const x of [-0.12, 0, 0.12]) fine(box(0.07, 0.03, 0.153), 'window', [x, 0.1, 0])
      fine(box(0.4, 0.01, 0.11), 'roofDeep', [0, 0.131, 0])
      b.strut([0.06, 0.134, 0], [0.0, 0.155, 0], 0.004, 'roofDeep', false, 6)
      b.strut([-0.06, 0.134, 0], [0.0, 0.155, 0], 0.004, 'roofDeep', false, 6)
      fine(box(0.012, 0.006, 0.12), 'gold', [0, 0.158, 0])
    },
    coach: (b) => coach(b, 'ochre', 'rose', 'dusty'),
  },
]

// 每一種車廂只烘焙一次，放在共用 kit，換天時沿用
function vehicle(kit, name, make) {
  const { meshes, outline } = kit.keep(`branch-train|${name}`, (shared) => {
    const b = builder()
    make(b)
    return bake(shared, b.parts)
  })
  const group = new Group()
  for (const { geometry, material } of meshes) {
    const mesh = new Mesh(geometry, material)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  if (outline) {
    const edge = new Mesh(outline, kit.outline())
    edge.userData.outline = true
    group.add(edge)
  }
  return group
}

function buildTrain(kit, { key, head, coach: middle }) {
  const group = new Group()
  group.visible = false
  const cars = [-1, 0, 1].map((slot) => {
    const node = vehicle(kit, slot ? `${key}|head` : `${key}|coach`, slot ? head : middle)
    group.add(node)
    return { node, slot }
  })
  // middle：中間那節離路線起點（車站內側）的弧長；路線終點為底板後緣
  function place(path, at) {
    const length = path.getLength()
    const point = (d) => path.getPointAt(Math.min(Math.max(d / length, 0), 1))
    for (const { node, slot } of cars) {
      const d = at + slot * CAR_GAP
      const front = point(d + BOGIE)
      const back = point(d - BOGIE)
      const alpha = Math.min(Math.max((length - d - CAR_HALF) / EDGE_FADE, 0), 1)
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
  return { group, place }
}

// 離站 ms 毫秒後走了多遠：先等加速、再等速；進站為同一條曲線倒著走
const departed = (ms) => (SPEED / 1000) * (ms < BRAKE_MS ? (ms * ms) / (2 * BRAKE_MS) : ms - BRAKE_MS / 2)

// 班表（純計算）：t 為場景開始後的毫秒數，從第 0 班停在月台開始；trips 為每條支線從月台到完全離開底板的距離
// 回傳這時是第幾班（visit）、走哪條支線（route）與離月台多遠（away）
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
  if (rest < ms) return { visit, route, away: departed(ms - rest) }
  if (rest < ms + DWELL_MS) return { visit, route, away: 0 }
  // 空檔期間列車已在底板外（每節都淡出），繼續往外走不會出現在畫面上
  return { visit, route, away: departed(rest - ms - DWELL_MS) }
}

// services：[{ path, stop }]，同一座車站的所有連外支線（共用第二股道，輪流發車）
export function buildBranchTrains(kit, services) {
  const group = new Group()
  const trains = DESIGNS.map((design) => buildTrain(kit, design))
  group.add(...trains.map((train) => train.group))
  // 最後一節也淡出後才算離開底板
  const trips = services.map(({ path, stop }) => path.getLength() - stop + CAR_GAP - CAR_HALF)
  function show(t) {
    const { visit, route, away } = branchTimetable(trips, t)
    const current = trains[visit % trains.length]
    for (const train of trains) train.group.visible = train === current
    current.place(services[route].path, services[route].stop + away)
  }
  let start = null
  function update(now) {
    start ??= now
    show(now - start)
  }
  show(0) // 一開始停在月台；減少動態效果時就一直停著
  return { group, update }
}
