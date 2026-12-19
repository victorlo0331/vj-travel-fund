// 微縮導覽的車站連線：相鄰兩站都是火車站（cat_transit 微縮場景）時，兩座車站之間拉開約一個微縮場景的距離（RAIL_GAP），
// 用鐵路把兩座車站的兩條股道接起來：出站高架 → 緩坡下到草原平地 → 緩坡回高架進站，沿途彎來彎去（坡道與彎道依兩站的 id 產生，同一個行程的同一天每次打開都一樣）；
// 鏡頭從一站移到相鄰的車站時，一列小火車從出發站月台開出、沿鐵路（上下坡）開到下一站月台停好
import { BoxGeometry, CatmullRomCurve3, CurvePath, Group, LineCurve3, Mesh, Object3D, Quaternion, TubeGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ball, cone, cyl, rbox } from './modelParts.js'
import { PLINTH_TOP } from './dioramas.js'
import { randomOf, seedOf } from './scenery.js'

// 車站微縮場景（dioramas.js 的 trainStation）兩條股道：z = 0（第一股道，列車行駛這條）與 z = 0.6，鐵軌從 x = -1.06 到 1.06，列車停在 x = 0.12
const TRACK_END = 1.06
const TRACKS = [0, 0.6]
const PLATFORM_X = 0.12
const RAIL_Y = PLINTH_TOP + 0.016 // 車站與高架段的軌面高度
const LOW_Y = 0.034 // 平地段的軌面高度（道床貼著底板）
const CAR_LIFT = 0.069 // 車廂中心離軌面的高度
export const RIDE_MS = 4200
export const RAIL_SHIFT = -1.2 // 鐵路抵達站往後方（離鏡頭遠的一側）挪的距離，鐵路斜斜彎進站，看起來比較自然
export const RAIL_GAP = 4.0 // 相連車站比一般站點多拉開的距離（兩座車站底座之間約兩個微縮場景寬）
const box = (w, h, d) => new BoxGeometry(w, h, d)
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

// 相鄰而且都是車站微縮場景的站點組合：回傳較前面那站的 index
export function railPairs(keys) {
  const pairs = []
  for (let index = 0; index < keys.length - 1; index += 1) if (keys[index] === 'cat_transit' && keys[index + 1] === 'cat_transit') pairs.push(index)
  return pairs
}

// 這段鐵路的高低起伏與彎道（純計算）：出站高架 → 緩坡下到草原平地 → 緩坡回高架進站，水平方向隨機彎來彎去；種子相同就一樣
export function railProfile(seed) {
  const random = randomOf(seed)
  const between = (low, high) => low + (high - low) * random()
  const ramp = 0.3 // 坡道佔整段的比例（長而緩）
  const down = between(0.04, 0.1) // 開始下坡
  const up = between(0.56, 0.64) // 開始上坡
  const heightAt = (u) => LOW_Y + (RAIL_Y - LOW_Y) * (1 - smooth((u - down) / ramp) + smooth((u - up) / ramp))
  // 彎道：兩個柔和的轉折（大弧線或 S 形），像真的鐵路繞過地形，但不急轉彎
  const side = random() < 0.5 ? -1 : 1
  const turn = random() < 0.55 ? -1 : 1 // -1：S 形，1：同一側的大弧線
  const sway = [
    { at: between(0.28, 0.36), off: side * between(0.4, 0.7) },
    { at: between(0.64, 0.72), off: side * turn * between(0.3, 0.6) },
  ]
  return { heightAt, flat: [down + ramp, up], sway, seed }
}

// 兩站之間的鐵路中心線（兩條股道中間）：從出發站股道末端直直出站，彎過幾個轉折，再直直進站
function centerOf(a, b, profile) {
  const mid = TRACKS[1] / 2
  const exit = new Vector3(a.x + TRACK_END, 0, a.z + mid)
  const entry = new Vector3(b.x - TRACK_END, 0, b.z + mid)
  const lead = 0.4
  const at = (f, off) => {
    const x = exit.x + lead + (entry.x - exit.x - 2 * lead) * f
    return new Vector3(x, 0, exit.z + (entry.z - exit.z) * smooth(f) + off)
  }
  const points = [exit, exit.clone().add(new Vector3(lead, 0, 0)), ...profile.sway.map(({ at: f, off }) => at(f, off)), entry.clone().add(new Vector3(-lead, 0, 0)), entry]
  return new CatmullRomCurve3(points, false, 'centripetal')
}

// 一條股道：中心線往左右平移（兩條股道永遠平行），高度依 profile 起伏
function bridgeOf(center, track, profile) {
  const offset = track - TRACKS[1] / 2
  const count = 140
  const points = center.getSpacedPoints(count).map((point, i) => {
    const tangent = center.getTangentAt(i / count)
    const normal = new Vector3(-tangent.z, 0, tangent.x).normalize()
    return point.clone().add(normal.multiplyScalar(offset)).setY(profile.heightAt(i / count))
  })
  return new CatmullRomCurve3(points, false, 'centripetal')
}

// 一段完整路線：出發站整條股道 → 兩站之間的鐵路 → 抵達站整條股道（列車停在兩端的月台中間）
function routeOf(a, b, track, profile, center) {
  const bridge = bridgeOf(center, track, profile)
  const path = new CurvePath()
  path.add(new LineCurve3(new Vector3(a.x - TRACK_END, RAIL_Y, a.z + track), bridge.points[0].clone()))
  path.add(bridge)
  path.add(new LineCurve3(bridge.points[bridge.points.length - 1].clone(), new Vector3(b.x + TRACK_END, RAIL_Y, b.z + track)))
  return { path, bridge }
}

// 每段相連車站的鐵路（純計算，不建立網格）：兩條股道的曲線、草原平地的位置，以及給風景避開用的取樣點
export function railPlans(points, pairs, ids) {
  return pairs.map((index) => {
    const profile = railProfile(seedOf(`${ids[index]}|${ids[index + 1]}|rail`))
    const center = centerOf(points[index], points[index + 1], profile)
    const tracks = TRACKS.map((track) => routeOf(points[index], points[index + 1], track, profile, center))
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

// 草原：平地段底下鋪一片柔和的草地（幾塊扁圓片疊成），點綴小草叢與小花
function buildMeadow(kit, group, plan) {
  const random = randomOf(plan.profile.seed)
  const [from, to] = plan.profile.flat
  const [first, second] = plan.tracks.map(({ bridge }) => bridge)
  const mid = (u) => first.getPointAt(u).add(second.getPointAt(u)).multiplyScalar(0.5)
  const patches = []
  const tufts = []
  const flowers = []
  const steps = 7
  for (let i = 0; i <= steps; i += 1) {
    const u = from - 0.02 + ((to - from + 0.04) * i) / steps
    const point = mid(u)
    const edge = i === 0 || i === steps ? 0.72 : 1
    const radius = (0.62 + random() * 0.14) * edge
    patches.push(cyl(radius, radius, 0.008, 28).translate(point.x + (random() - 0.5) * 0.1, 0.004, point.z + (random() - 0.5) * 0.16))
    // 草叢與小花放在兩條股道外側
    for (const side of [-1, 1]) {
      if (random() < 0.35) continue
      const tangent = first.getTangentAt(u)
      const normal = new Vector3(-tangent.z, 0, tangent.x).normalize()
      const reach = 0.3 + 0.2 + random() * 0.16
      const at = point.clone().add(normal.multiplyScalar(side * reach))
      if (random() < 0.6) tufts.push([at.x, at.z])
      else flowers.push([at.x, at.z, random() < 0.5 ? 'blossom' : 'cream'])
    }
  }
  const meadow = new Mesh(kit.own(mergeGeometries(patches)), kit.material('grass'))
  patches.forEach((geometry) => geometry.dispose())
  meadow.receiveShadow = true
  group.add(meadow)
  const blade = kit.own(cone(0.035, 0.09, 5))
  for (const [x, z] of tufts)
    for (const [dx, dz, scale] of [[0, 0, 1], [0.035, 0.02, 0.75], [-0.03, 0.025, 0.8]]) {
      const mesh = new Mesh(blade, kit.material('green'))
      mesh.position.set(x + dx, 0.008 + 0.045 * scale, z + dz)
      mesh.scale.setScalar(scale)
      group.add(mesh)
    }
  const petal = kit.own(ball(0.028, 8, 6))
  for (const [x, z, token] of flowers)
    for (const [dx, dz] of [[0, 0], [0.05, 0.03], [-0.04, 0.035]]) {
      const mesh = new Mesh(petal, kit.material(token))
      mesh.position.set(x + dx, 0.03, z + dz)
      group.add(mesh)
    }
}

// 鐵路網格：道床、枕木、兩條鋼軌，高架段加橋墩；平地段底下鋪草原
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
    buildMeadow(kit, group, plan)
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
