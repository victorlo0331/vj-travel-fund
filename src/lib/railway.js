// 微縮導覽的車站連線：相鄰兩站都是火車站（cat_transit 微縮場景）時，兩座車站之間拉開約兩個微縮場景的距離（RAIL_GAP），
// 主線（第一股道）全程高架、彎彎地接到抵達站，靠近抵達站時分出一條高架支線接進抵達站的第二股道；
// 出發站的第二股道是另一條支線：出站後緩坡下到地面、從主線高架底下穿過去，往底板後方開走（彎道依兩站的 id 產生，同一個行程的同一天每次打開都一樣）；
// 鏡頭從一站移到相鄰的車站時，一列小火車從出發站月台開出、沿高架主線開到下一站月台停好
import { BoxGeometry, CatmullRomCurve3, CurvePath, Group, LineCurve3, Mesh, Object3D, Quaternion, TubeGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ball, cone, cyl, rbox } from './modelParts.js'
import { PLINTH_TOP } from './dioramas.js'
import { boardBounds } from './miniature.js'
import { randomOf, seedOf } from './scenery.js'

// 車站微縮場景（dioramas.js 的 trainStation）兩條股道：z = 0（第一股道，列車行駛這條）與 z = 0.6，鐵軌從 x = -1.06 到 1.06，列車停在 x = 0.12
const TRACK_END = 1.06
const TRACKS = [0, 0.6]
const PLATFORM_X = 0.12
const RAIL_Y = PLINTH_TOP + 0.016 // 車站與高架段的軌面高度
const LOW_Y = 0.034 // 平地段的軌面高度（道床貼著底板）
const CAR_LIFT = 0.069 // 車廂中心離軌面的高度
export const RIDE_MS = 4200
export const RAIL_SHIFT = -2.2 // 鐵路抵達站往後方（離鏡頭遠的一側）挪的距離，鐵路斜斜彎進站，看起來比較自然
export const RAIL_GAP = 4.0 // 相連車站比一般站點多拉開的距離（兩座車站底座之間約兩個微縮場景寬）
const box = (w, h, d) => new BoxGeometry(w, h, d)
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))
const smoother = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10))

// 相鄰而且都是車站微縮場景的站點組合：回傳較前面那站的 index
export function railPairs(keys) {
  const pairs = []
  for (let index = 0; index < keys.length - 1; index += 1) if (keys[index] === 'cat_transit' && keys[index + 1] === 'cat_transit') pairs.push(index)
  return pairs
}

// 這段鐵路的彎道與分岔位置（純計算）：種子相同就一樣
export function railProfile(seed) {
  const random = randomOf(seed)
  const between = (low, high) => low + (high - low) * random()
  const side = random() < 0.5 ? -1 : 1
  return {
    seed,
    sway: { arc: side * between(0.3, 0.55), wave: (random() < 0.5 ? -1 : 1) * between(0.05, 0.15) },
    fork: between(0.55, 0.65), // 主線在這裡分出接到抵達站第二股道的支線
    cross: between(0.42, 0.5), // 下到地面的支線在主線這個位置底下穿過
  }
}

// 主線（第一股道）的水平走向：x 等速前進，z 由「平滑過渡＋弧線＋S 形」相加，兩端斜率為 0，直直出站、直直進站
function mainOf(a, b, profile) {
  const x0 = a.x + TRACK_END
  const x1 = b.x - TRACK_END
  const { arc, wave } = profile.sway
  const zAt = (f) => {
    const bump = Math.sin(Math.PI * f) ** 2
    return a.z + (b.z - a.z) * smoother(f) + arc * bump + wave * bump * Math.sin(2 * Math.PI * f)
  }
  return { x0, x1, zAt, xAt: (f) => x0 + (x1 - x0) * f }
}

// 依 f（0～1）取樣成平滑曲線
function sampled(xAt, zAt, yAt, count = 80) {
  const points = []
  for (let i = 0; i <= count; i += 1) points.push(new Vector3(xAt(i / count), yAt(i / count), zAt(i / count)))
  return new CatmullRomCurve3(points, false, 'centripetal')
}

// 往地面的支線（使用者畫的平面路線）：出發站第二股道高架出站，以一道從出站就慢慢轉的弧線在主線前方（靠鏡頭）緩坡下到地面、
// 從主線高架底下穿過 → 穿過後順著原本的彎度往後方開一小段 → 平順地反彎向右邊，以固定彎度一路彎到底板後緣（沒有直線段，曲率連續變化，沒有急轉）
const FREIGHT_BEND = [0.15, 0.9] // 穿過後往右彎的曲率範圍（每單位長度轉幾弧度）；挑最彎、又能在抵達站左側碰到底板後緣的
function freightTrack(a, main, lead, turn, backZ, bend) {
  const step = 0.02
  const points = []
  let x = main.x0
  let z = a.z + TRACKS[1]
  let s = 0
  let cross = null
  let heading = 0
  let clear = true
  const mainZ = (px) => main.zAt((px - main.x0) / (main.x1 - main.x0))
  let curvature = 0
  while (z > backZ && points.length < 3000) {
    points.push(new Vector3(x, 0, z))
    if (!cross) {
      const next = (Math.PI / 2) * smoother((s - lead) / turn)
      curvature = (next - heading) / step
      heading = next
    } else {
      // 曲率從穿過時的彎度平順地換成往右的固定彎度（0 = 往 +x，π/2 = 往後方 −z）
      const mix = smooth((s - cross.s) / 0.7)
      heading += (cross.curvature * (1 - mix) - bend * mix) * step
      if (heading < 0.3) return { points, cross, clear: false, length: s, endX: Infinity }
    }
    x += Math.cos(heading) * step
    z -= Math.sin(heading) * step
    s += step
    if (!cross && x < main.x1 && z < mainZ(x)) cross = { s, heading, curvature, f: (x - main.x0) / (main.x1 - main.x0) }
    // 穿過後要一直留在主線後方，不再碰到高架
    if (cross && s - cross.s > 0.4 && x < main.x1 && z > mainZ(x) - 0.25) clear = false
  }
  points.push(new Vector3(x, 0, backZ))
  return { points, cross, clear, length: s, endX: x }
}

function freightOf(a, b, main, profile, backZ) {
  const random = randomOf(`${profile.seed}|freight`)
  const lead = 0.3 + random() * 0.3
  // 找一個轉彎長度：穿過主線的位置接近 profile.cross、在分岔之前，下到地面的坡道夠長，穿過後不再碰到主線，盡頭不碰到抵達站
  let best = null
  for (let bend = FREIGHT_BEND[0]; bend <= FREIGHT_BEND[1] + 1e-6; bend += 0.05)
  for (let turn = 1.5; turn <= 7; turn += 0.1) {
    const track = freightTrack(a, main, lead, turn, backZ, bend)
    if (!track.cross || !track.clear || track.cross.s < 1.6 || track.cross.f > profile.fork - 0.08 || track.endX > b.x - 1.4) continue
    const score = Math.abs(track.cross.f - profile.cross) + (FREIGHT_BEND[1] - bend) * 0.15
    if (!best || score < best.score) best = { ...track, score }
  }
  best ??= freightTrack(a, main, lead, 3, backZ, FREIGHT_BEND[0])
  const crossD = best.cross?.s ?? best.length / 2
  const rampFrom = Math.min(0.45, crossD * 0.15)
  const rampTo = Math.max(rampFrom + 0.6, crossD - 0.35)
  const heightAt = (d) => LOW_Y + (RAIL_Y - LOW_Y) * (1 - smooth((d - rampFrom) / (rampTo - rampFrom)))
  const flat = new CatmullRomCurve3(best.points.filter((_, i, all) => i % 5 === 0 || i === all.length - 1), false, 'centripetal')
  const count = 160
  const length = flat.getLength()
  const curve = new CatmullRomCurve3(flat.getSpacedPoints(count).map((point, i) => point.setY(heightAt((i / count) * length))), false, 'centripetal')
  return { curve, ground: rampTo / length }
}

// 每段相連車站的鐵路（純計算，不建立網格）：主線、接第二股道的高架支線、下到地面的支線，以及給風景避開用的取樣點
// 同一組兩座車站（依站名）的鐵路：種子用兩站名稱排序後的組合，flip 為「這段是回程」（站名順序與排序相反），
// 回程時整段鐵路以兩站中線左右鏡像，去程與回程看起來是同一條鐵路、車站互換位置
export function railRoute(fromName, toName) {
  const a = String(fromName ?? '').trim().toLowerCase()
  const b = String(toName ?? '').trim().toLowerCase()
  const flip = a > b
  return { key: flip ? `${b}|${a}` : `${a}|${b}`, flip }
}

// 鏡像：x → sum − x（長度不變，曲線已算好的弧長快取照樣有效）
const mirrorX = (curve, sum) => curve.points.forEach((point) => (point.x = sum - point.x))

// routes：與 pairs 對應的 { key, flip }（railRoute）
export function railPlans(points, pairs, routes) {
  const backZ = boardBounds(points).minZ // 底板後緣
  return pairs.map((index, n) => {
    const { key, flip } = routes[n]
    const sum = points[index].x + points[index + 1].x
    // 回程：先以「去程」的方向算（兩站左右互換），最後整段鏡像回來
    const a = flip ? { x: points[index].x, z: points[index + 1].z } : points[index]
    const b = flip ? { x: points[index + 1].x, z: points[index].z } : points[index + 1]
    const profile = railProfile(seedOf(`${key}|rail`))
    const main = mainOf(a, b, profile)
    const mainLine = sampled(main.xAt, main.zAt, () => RAIL_Y)
    // 高架支線：從分岔點起慢慢往前方（靠鏡頭）偏出去，最後平行接進抵達站的第二股道
    const { fork } = profile
    const branchAt = (t) => fork + (1 - fork) * t
    const branch = sampled(
      (t) => main.xAt(branchAt(t)),
      (t) => main.zAt(branchAt(t)) + TRACKS[1] * smoother(t),
      () => RAIL_Y,
      40,
    )
    const freight = freightOf(a, b, main, profile, backZ)
    if (flip) [mainLine, branch, freight.curve].forEach((curve) => mirrorX(curve, sum))
    // 列車路線一律從前面那站開往後面那站（回程鏡像後主線方向相反，倒過來接）
    const ride = flip ? new CatmullRomCurve3(mainLine.points.slice().reverse(), false, 'centripetal') : mainLine
    const start = points[index]
    const end = points[index + 1]
    const path = new CurvePath()
    path.add(new LineCurve3(new Vector3(start.x - TRACK_END, RAIL_Y, start.z), ride.points[0].clone()))
    path.add(ride)
    path.add(new LineCurve3(ride.points[ride.points.length - 1].clone(), new Vector3(end.x + TRACK_END, RAIL_Y, end.z)))
    const lines = [
      { curve: mainLine, elevated: true },
      { curve: branch, elevated: true },
      { curve: freight.curve, elevated: false },
    ]
    // 連外支線的列車路線：從車站內側的第二股道起，列車停在月台正中間（和主線列車同一個位置），沿支線到底板後緣（回程的支線接在後面那座車站，往左出站）
    const home = flip ? index + 1 : index
    const out = flip ? -1 : 1
    const station = points[home]
    const outbound = new CurvePath()
    outbound.add(new LineCurve3(new Vector3(station.x - out * TRACK_END, RAIL_Y, station.z + TRACKS[1]), freight.curve.points[0].clone()))
    outbound.add(freight.curve)
    outbound.arcLengthDivisions = 600
    const service = { station: home, path: outbound, stop: TRACK_END + out * PLATFORM_X, decks: [mainLine, branch] }
    const samples = lines.flatMap(({ curve }) => curve.getSpacedPoints(50).map(({ x, z }) => ({ x, z })))
    return { index, flip, profile, path, lines, freight: freight.curve, ground: freight.ground, service, samples }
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

// 草原：下到地面的支線底下鋪一片柔和的草地（幾塊扁圓片疊成），點綴小草叢與小花
function buildMeadow(kit, group, plan) {
  const random = randomOf(plan.profile.seed)
  const curve = plan.freight
  const from = Math.max(0, plan.ground - 0.08)
  const patches = []
  const tufts = []
  const flowers = []
  const steps = 7
  for (let i = 0; i <= steps; i += 1) {
    const u = from + ((0.82 - from) * i) / steps
    const point = curve.getPointAt(u)
    const edge = i === 0 || i === steps ? 0.72 : 1
    const radius = (0.5 + random() * 0.14) * edge
    patches.push(cyl(radius, radius, 0.008, 28).translate(point.x + (random() - 0.5) * 0.1, 0.004, point.z + (random() - 0.5) * 0.1))
    // 草叢與小花放在鐵軌兩側
    for (const side of [-1, 1]) {
      if (random() < 0.35) continue
      const tangent = curve.getTangentAt(u)
      const normal = new Vector3(-tangent.z, 0, tangent.x).normalize()
      const at = point.clone().add(normal.multiplyScalar(side * (0.22 + random() * 0.14)))
      if (plan.lines[0].curve.getSpacedPoints(60).some(({ x, z }) => Math.hypot(x - at.x, z - at.z) < 0.18)) continue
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

// 鐵路網格：道床、枕木、兩條鋼軌，高架段加橋墩（地面支線穿過的地方不放）；地面段底下鋪草原
export function buildRailway(kit, plans) {
  const group = new Group()
  const routes = new Map()
  for (const plan of plans) {
    routes.set(plan.index, plan.path)
    const below = plan.freight.getSpacedPoints(80).filter(({ y }) => y < 0.12)
    for (const { curve } of plan.lines) {
      const length = curve.getLength()
      const deck = kit.own(along(curve, Math.max(8, Math.ceil(length / 0.06)), () => box(0.08, 0.03, 0.2).translate(0, -0.03, 0)))
      const sleepers = kit.own(along(curve, Math.max(6, Math.ceil(length / 0.09)), () => box(0.03, 0.01, 0.13).translate(0, -0.008, 0)))
      // 橋墩只放在高架的地方（離地夠高），從道床底一路到地面；地面支線經過的地方讓開
      const piers = along(
        curve,
        Math.max(2, Math.round(length / 0.42)),
        (i, u, point) => {
          const height = point.y - 0.045
          if (i === 0 || u === 1 || height < 0.07) return null
          if (below.some(({ x, z }) => Math.hypot(x - point.x, z - point.z) < 0.3)) return null
          return rbox(0.07, height, 0.12, 0.02).translate(0, -0.045 - height / 2, 0)
        },
        false,
      )
      const parts = [
        [deck, 'road'],
        [sleepers, 'creamDeep'],
        [piers && kit.own(piers), 'dusty'],
        ...[-1, 1].map((side) => [kit.own(railTube(curve, side * 0.045)), 'roofDeep']),
      ]
      for (const [geometry, token] of parts) {
        if (!geometry) continue
        const mesh = new Mesh(geometry, kit.material(token))
        mesh.castShadow = token !== 'creamDeep'
        mesh.receiveShadow = true
        group.add(mesh)
      }
    }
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
