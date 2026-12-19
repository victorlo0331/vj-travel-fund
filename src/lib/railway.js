// 微縮導覽的車站連線：相鄰兩站都是火車站（cat_transit 微縮場景）時，用高架鐵軌把兩座車站的第一股道接起來，
// 鏡頭從一站移到相鄰的車站時，一列小火車從出發站月台開出、沿鐵軌開到下一站月台停好（到站效果）
import { BoxGeometry, CatmullRomCurve3, CubicBezierCurve3, CurvePath, Group, LineCurve3, Mesh, Object3D, Quaternion, TubeGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { rbox } from './modelParts.js'
import { PLINTH_TOP } from './dioramas.js'

// 車站微縮場景（dioramas.js 的 trainStation）兩條股道：z = 0（第一股道，列車行駛這條）與 z = 0.6，鐵軌從 x = -1.06 到 1.06，列車停在 x = 0.12
const TRACK_END = 1.06
const TRACKS = [0, 0.6]
const PLATFORM_X = 0.12
const RAIL_Y = PLINTH_TOP + 0.016
const CAR_Y = PLINTH_TOP + 0.085
export const RIDE_MS = 2800
const box = (w, h, d) => new BoxGeometry(w, h, d)

// 相鄰而且都是車站微縮場景的站點組合：回傳較前面那站的 index
export function railPairs(keys) {
  const pairs = []
  for (let index = 0; index < keys.length - 1; index += 1) if (keys[index] === 'cat_transit' && keys[index + 1] === 'cat_transit') pairs.push(index)
  return pairs
}

// 一段完整路線：出發站整條第一股道 → 高架鐵軌（S 形）→ 抵達站整條第一股道（列車停在兩端的月台中間）
function routeOf(a, b, track = 0) {
  const y = RAIL_Y
  const start = new Vector3(a.x - TRACK_END, y, a.z + track)
  const exit = new Vector3(a.x + TRACK_END, y, a.z + track)
  const entry = new Vector3(b.x - TRACK_END, y, b.z + track)
  const stop = new Vector3(b.x + TRACK_END, y, b.z + track)
  const reach = Math.max(entry.x - exit.x, 0.3) * 0.5 + Math.abs(b.z - a.z) * 0.25
  const path = new CurvePath()
  path.add(new LineCurve3(start, exit))
  const bridge = new CubicBezierCurve3(exit, exit.clone().add(new Vector3(reach, 0, 0)), entry.clone().add(new Vector3(-reach, 0, 0)), entry)
  path.add(bridge)
  path.add(new LineCurve3(entry, stop))
  return { path, bridge }
}

// 沿曲線排一串小方塊（枕木、道床、橋墩用），合併成一個幾何
function along(curve, count, make) {
  const list = []
  const up = new Vector3(0, 1, 0)
  for (let i = 0; i <= count; i += 1) {
    const u = i / count
    const point = curve.getPointAt(u)
    const tangent = curve.getTangentAt(u)
    const geometry = make(i, u)
    if (!geometry) continue
    const angle = Math.atan2(-tangent.z, tangent.x)
    geometry.applyQuaternion(new Quaternion().setFromAxisAngle(up, angle))
    geometry.translate(point.x, point.y, point.z)
    list.push(geometry)
  }
  const merged = mergeGeometries(list)
  list.forEach((geometry) => geometry.dispose())
  return merged
}

// 與曲線平行、往左右偏移的鐵軌
function railTube(curve, offset) {
  const points = curve.getSpacedPoints(48).map((point, i, all) => {
    const tangent = curve.getTangentAt(i / (all.length - 1))
    return point.clone().add(new Vector3(-tangent.z, 0, tangent.x).normalize().multiplyScalar(offset))
  })
  return new TubeGeometry(new CatmullRomCurve3(points), 64, 0.009, 6, false)
}

// 高架鐵軌：道床、枕木、兩條鋼軌與橋墩（只畫兩座車站底座之間的那一段，兩條股道各一座）
export function buildRailway(kit, points, pairs) {
  const group = new Group()
  const routes = new Map()
  // 兩條股道都接到下一站（列車走第一股道）
  for (const index of pairs) for (const track of TRACKS) {
    const { path, bridge } = routeOf(points[index], points[index + 1], track)
    if (track === 0) routes.set(index, path)
    const length = bridge.getLength()
    const deck = kit.own(along(bridge, Math.max(8, Math.ceil(length / 0.06)), () => box(0.08, 0.03, 0.2).translate(0, -0.03, 0)))
    const sleepers = kit.own(along(bridge, Math.max(6, Math.ceil(length / 0.09)), () => box(0.03, 0.01, 0.13).translate(0, -0.008, 0)))
    const piers = kit.own(
      along(bridge, Math.max(2, Math.round(length / 0.5)), (i, u) => (i === 0 || u === 1 ? null : rbox(0.07, RAIL_Y - 0.03, 0.12, 0.02).translate(0, -(RAIL_Y - 0.03) / 2 - 0.045, 0))),
    )
    const parts = [
      [deck, 'road'],
      [sleepers, 'creamDeep'],
      [piers, 'dusty'],
      ...[-1, 1].map((side) => [kit.own(railTube(bridge, side * 0.045)), 'roofDeep']),
    ]
    for (const [geometry, token] of parts) {
      const mesh = new Mesh(geometry, kit.material(token))
      mesh.castShadow = token !== 'creamDeep'
      mesh.receiveShadow = true
      group.add(mesh)
    }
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
      car.position.set(point.x, CAR_Y, point.z)
      car.rotation.y = Math.atan2(-tangent.z, tangent.x)
    }
  }
  return { group, place }
}
