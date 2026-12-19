// 微縮導覽的車站連線：相鄰兩站都是火車站（cat_transit 微縮場景）時，兩座車站之間拉開約一個微縮場景的距離（RAIL_GAP），
// 用鐵路把兩座車站的兩條股道接起來：高架、平地、偶爾穿過山洞，組合依兩站的 id 隨機產生，同一個行程的同一天每次打開都一樣；
// 鏡頭從一站移到相鄰的車站時，一列小火車從出發站月台開出、沿鐵路（上下坡、穿山洞）開到下一站月台停好
import { BoxGeometry, CatmullRomCurve3, CubicBezierCurve3, CurvePath, ExtrudeGeometry, Group, LineCurve3, Mesh, Object3D, Quaternion, Shape, TubeGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ball, cyl, rbox } from './modelParts.js'
import { PLINTH_TOP } from './dioramas.js'
import { randomOf, seedOf } from './scenery.js'

// 車站微縮場景（dioramas.js 的 trainStation）兩條股道：z = 0（第一股道，列車行駛這條）與 z = 0.6，鐵軌從 x = -1.06 到 1.06，列車停在 x = 0.12
const TRACK_END = 1.06
const TRACKS = [0, 0.6]
const PLATFORM_X = 0.12
const RAIL_Y = PLINTH_TOP + 0.016 // 車站與高架段的軌面高度
const LOW_Y = 0.034 // 平地段的軌面高度（道床貼著底板）
const CAR_LIFT = 0.069 // 車廂中心離軌面的高度
export const RIDE_MS = 3600
export const RAIL_GAP = 2.4 // 相連車站比一般站點多拉開的距離（兩座車站底座之間約一個微縮場景寬）
const box = (w, h, d) => new BoxGeometry(w, h, d)
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

// 相鄰而且都是車站微縮場景的站點組合：回傳較前面那站的 index
export function railPairs(keys) {
  const pairs = []
  for (let index = 0; index < keys.length - 1; index += 1) if (keys[index] === 'cat_transit' && keys[index + 1] === 'cat_transit') pairs.push(index)
  return pairs
}

// 這段鐵路的高低起伏（純計算）：出站高架 → 下坡到平地 →（偶爾）山洞 → 上坡回高架進站；種子相同就一樣
export function railProfile(seed) {
  const random = randomOf(seed)
  const between = (low, high) => low + (high - low) * random()
  const ramp = 0.15
  const down = between(0.05, 0.3) // 開始下坡
  const up = between(0.7, 0.95) - ramp // 開始上坡
  const flat = up - (down + ramp)
  const tunnel = flat >= 0.3 && random() < 0.65 ? { center: between(down + ramp + 0.13, up - 0.13), half: 0.11 } : null
  const heightAt = (u) => LOW_Y + (RAIL_Y - LOW_Y) * (1 - smooth((u - down) / ramp) + smooth((u - up) / ramp))
  return { heightAt, tunnel }
}

// 兩站之間一條股道的曲線：水平方向是 S 形，高度依 profile 起伏
function bridgeOf(a, b, track, profile) {
  const exit = new Vector3(a.x + TRACK_END, RAIL_Y, a.z + track)
  const entry = new Vector3(b.x - TRACK_END, RAIL_Y, b.z + track)
  const reach = Math.max(entry.x - exit.x, 0.3) * 0.5 + Math.abs(b.z - a.z) * 0.25
  const flat = new CubicBezierCurve3(exit, exit.clone().add(new Vector3(reach, 0, 0)), entry.clone().add(new Vector3(-reach, 0, 0)), entry)
  const points = flat.getSpacedPoints(96).map((point, i, all) => point.setY(profile.heightAt(i / (all.length - 1))))
  return new CatmullRomCurve3(points, false, 'centripetal')
}

// 一段完整路線：出發站整條股道 → 兩站之間的鐵路 → 抵達站整條股道（列車停在兩端的月台中間）
function routeOf(a, b, track, profile) {
  const bridge = bridgeOf(a, b, track, profile)
  const path = new CurvePath()
  path.add(new LineCurve3(new Vector3(a.x - TRACK_END, RAIL_Y, a.z + track), bridge.points[0].clone()))
  path.add(bridge)
  path.add(new LineCurve3(bridge.points[bridge.points.length - 1].clone(), new Vector3(b.x + TRACK_END, RAIL_Y, b.z + track)))
  return { path, bridge }
}

// 每段相連車站的鐵路（純計算，不建立網格）：兩條股道的曲線、山洞位置，以及給風景避開用的取樣點
export function railPlans(points, pairs, ids) {
  return pairs.map((index) => {
    const profile = railProfile(seedOf(`${ids[index]}|${ids[index + 1]}|rail`))
    const tracks = TRACKS.map((track) => routeOf(points[index], points[index + 1], track, profile))
    const samples = tracks.flatMap(({ bridge }) => bridge.getSpacedPoints(40).map(({ x, z }) => ({ x, z })))
    return { index, profile, tracks, samples }
  })
}

// 沿曲線排一串小方塊（枕木、道床、橋墩用），合併成一個幾何；tilt 時跟著坡度傾斜
function along(curve, count, make, tilt = true) {
  const list = []
  const up = new Vector3(0, 1, 0)
  const side = new Vector3(0, 0, 1)
  for (let i = 0; i <= count; i += 1) {
    const u = i / count
    const point = curve.getPointAt(u)
    const tangent = curve.getTangentAt(u)
    const geometry = make(i, u, point)
    if (!geometry) continue
    if (tilt) geometry.applyQuaternion(new Quaternion().setFromAxisAngle(side, Math.atan2(tangent.y, Math.hypot(tangent.x, tangent.z))))
    geometry.applyQuaternion(new Quaternion().setFromAxisAngle(up, Math.atan2(-tangent.z, tangent.x)))
    geometry.translate(point.x, point.y, point.z)
    list.push(geometry)
  }
  if (!list.length) return null
  const merged = mergeGeometries(list)
  list.forEach((geometry) => geometry.dispose())
  return merged
}

// 與曲線平行、往左右偏移的鐵軌
function railTube(curve, offset) {
  const points = curve.getSpacedPoints(80).map((point, i, all) => {
    const tangent = curve.getTangentAt(i / (all.length - 1))
    return point.clone().add(new Vector3(-tangent.z, 0, tangent.x).normalize().multiplyScalar(offset))
  })
  return new TubeGeometry(new CatmullRomCurve3(points), 120, 0.009, 6, false)
}

// 山洞：橫跨兩條股道的長條小山（兩端切平當洞口），洞口有深色拱門與石砌拱圈，山頂幾棵小樹
const HILL_W = 0.88 // 小山半寬（兩條股道中心線往外）
const HILL_H = 0.4
const BEVEL = 0.08 // 小山兩端的倒角（洞口貼在倒角外面）
function archShape(width, height) {
  const shape = new Shape()
  const r = width / 2
  shape.moveTo(-r, 0)
  shape.lineTo(-r, height - r)
  shape.absarc(0, height - r, r, Math.PI, 0, true)
  shape.lineTo(r, 0)
  shape.lineTo(-r, 0)
  return shape
}
function buildTunnel(kit, group, plan) {
  const { center, half } = plan.profile.tunnel
  const [first, second] = plan.tracks.map(({ bridge }) => bridge)
  const mid = (u) => first.getPointAt(u).add(second.getPointAt(u)).multiplyScalar(0.5)
  const from = mid(center - half)
  const to = mid(center + half)
  const length = from.distanceTo(to)
  const dir = to.clone().sub(from).normalize()
  // 橫剖面：中間平、往兩側柔和落到地面，洞內高度足夠讓列車通過
  const shape = new Shape()
  const steps = 24
  for (let i = 0; i <= steps; i += 1) {
    const l = -HILL_W + (2 * HILL_W * i) / steps
    const y = HILL_H * (1 - Math.abs(l / HILL_W) ** 2.6)
    if (i === 0) shape.moveTo(l, 0)
    shape.lineTo(l, Math.max(y, 0))
  }
  shape.lineTo(HILL_W, 0)
  // 兩端以倒角收圓，看起來像一座小山而不是切開的長條
  const hill = kit.own(new ExtrudeGeometry(shape, { depth: length, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: 0.06, bevelSegments: 4, curveSegments: 4 }))
  hill.translate(0, 0, -length / 2)
  const holder = new Group()
  holder.position.set((from.x + to.x) / 2, 0, (from.z + to.z) / 2)
  holder.rotation.y = Math.atan2(dir.x, dir.z)
  const mesh = new Mesh(hill, kit.material('pinkSoft'))
  mesh.castShadow = true
  mesh.receiveShadow = true
  holder.add(mesh)
  // 兩端洞口（每條股道一個）：深色拱門＋石砌拱圈
  const mouth = kit.own(new ExtrudeGeometry(archShape(0.25, 0.25), { depth: 0.004, bevelEnabled: false, curveSegments: 10 }))
  const ringShape = archShape(0.36, 0.31)
  ringShape.holes.push(archShape(0.25, 0.25))
  const ring = kit.own(new ExtrudeGeometry(ringShape, { depth: 0.03, bevelEnabled: false, curveSegments: 10 }))
  // 兩條股道在小山局部座標的橫向位置（local x 與世界的左側法線方向相反）
  const lateral = TRACKS.map((track) => -(track - TRACKS[1] / 2))
  for (const end of [-1, 1]) {
    for (const x of lateral) {
      const z = end * (length / 2 + BEVEL + 0.002)
      const dark = new Mesh(mouth, kit.material('tile'))
      dark.position.set(x, LOW_Y - 0.02, z + (end < 0 ? -0.004 : 0))
      const stone = new Mesh(ring, kit.material('stone'))
      stone.position.set(x, LOW_Y - 0.02, z + (end < 0 ? -0.03 : 0))
      stone.castShadow = true
      holder.add(dark, stone)
    }
  }
  // 山頂小樹
  const trunk = kit.own(cyl(0.018, 0.018, 0.09, 6))
  const crown = kit.own(ball(0.075, 10, 8))
  ;[[-0.22, -0.18, 'green'], [0.12, 0.05, 'blossom'], [0.3, length / 2 - 0.12, 'green'], [-0.05, -length / 2 + 0.1, 'blossom']].forEach(([x, z, token]) => {
    const l = Math.min(Math.abs(x), HILL_W)
    const y = HILL_H * (1 - (l / HILL_W) ** 2.6) - 0.01
    const t = new Mesh(trunk, kit.material('wood'))
    t.position.set(x, y + 0.045, z)
    const c = new Mesh(crown, kit.material(token))
    c.position.set(x, y + 0.12, z)
    c.castShadow = true
    holder.add(t, c)
  })
  group.add(holder)
}

// 鐵路網格：道床、枕木、兩條鋼軌，高架段加橋墩；有山洞的路段加上小山
export function buildRailway(kit, plans) {
  const group = new Group()
  const routes = new Map()
  for (const plan of plans) {
    plan.tracks.forEach(({ path, bridge }, trackIndex) => {
      if (trackIndex === 0) routes.set(plan.index, path)
      const length = bridge.getLength()
      const deck = kit.own(along(bridge, Math.max(8, Math.ceil(length / 0.06)), () => box(0.08, 0.03, 0.2).translate(0, -0.03, 0)))
      const sleepers = kit.own(along(bridge, Math.max(6, Math.ceil(length / 0.09)), () => box(0.03, 0.01, 0.13).translate(0, -0.008, 0)))
      // 橋墩只放在高架的地方（離地夠高），從道床底一路到地面
      const piers = along(
        bridge,
        Math.max(2, Math.round(length / 0.42)),
        (i, u, point) => {
          const height = point.y - 0.045
          if (i === 0 || u === 1 || height < 0.07) return null
          return rbox(0.07, height, 0.12, 0.02).translate(0, -0.045 - height / 2, 0)
        },
        false,
      )
      const parts = [
        [deck, 'road'],
        [sleepers, 'creamDeep'],
        [piers && kit.own(piers), 'dusty'],
        ...[-1, 1].map((side) => [kit.own(railTube(bridge, side * 0.045)), 'roofDeep']),
      ]
      for (const [geometry, token] of parts) {
        if (!geometry) continue
        const mesh = new Mesh(geometry, kit.material(token))
        mesh.castShadow = token !== 'creamDeep'
        mesh.receiveShadow = true
        group.add(mesh)
      }
    })
    if (plan.profile.tunnel) buildTunnel(kit, group, plan)
  }
  return { group, routes }
}

// 行駛中的列車（三節，外觀與車站裡的列車相同）：每節車廂沿路線各自轉向，過彎時像真的火車
const CAR_GAP = 0.52
export function buildRideTrain(kit) {
  const group = new Group()
  group.visible = false
  const geometries = {
    body: kit.own(rbox(0.5, 0.13, 0.15, 0.045)),
    window: kit.own(box(0.46, 0.035, 0.152)),
    stripe: kit.own(box(0.5, 0.018, 0.153)),
    roof: kit.own(box(0.5, 0.012, 0.12)),
    nose: kit.own(rbox(0.12, 0.1, 0.14, 0.05)),
  }
  const cars = [-1, 0, 1].map((nose) => {
    const car = new Object3D()
    const add = (geometry, token, x, y) => {
      const mesh = new Mesh(geometry, kit.material(token))
      mesh.position.set(x, y, 0)
      mesh.castShadow = true
      car.add(mesh)
    }
    add(geometries.body, 'white', 0, 0)
    add(geometries.window, 'window', 0, 0.02)
    add(geometries.stripe, 'pinkDeep', 0, -0.025)
    add(geometries.roof, 'roofDeep', 0, 0.07)
    if (nose) add(geometries.nose, 'pinkSoft', nose * 0.27, -0.01)
    group.add(car)
    return { car, nose }
  })

  // u：車頭（中間那節）在路線上的位置 0～1；reverse 為從後面那站開回前面那站
  function place(path, u, reverse) {
    const length = path.getLength()
    // 中間那節從出發站月台中間開到抵達站月台中間（以弧長計），前後兩節各隔一節，過彎也貼著鐵軌
    const from = TRACK_END + PLATFORM_X
    const to = length - (TRACK_END - PLATFORM_X)
    const middle = from + (to - from) * (reverse ? 1 - u : u)
    for (const { car, nose } of cars) {
      const along = middle + nose * CAR_GAP
      const t = Math.min(Math.max(along / length, 0), 1)
      const point = path.getPointAt(t)
      const tangent = path.getTangentAt(t)
      car.position.set(point.x, point.y + CAR_LIFT, point.z)
      // 先轉向、再依坡度抬頭或低頭（上下坡時車廂貼著鐵軌）
      car.rotation.set(0, Math.atan2(-tangent.z, tangent.x), Math.atan2(tangent.y, Math.hypot(tangent.x, tangent.z)), 'YZX')
    }
  }
  return { group, place }
}
