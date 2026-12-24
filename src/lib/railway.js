// 微縮導覽的車站連線：相鄰兩站都是火車站（cat_transit 微縮場景）時，兩座車站之間拉開約兩個微縮場景的距離（RAIL_GAP），
// 主線（第一股道）全程高架、彎彎地接到抵達站，靠近抵達站時分出一條高架支線接進抵達站的第二股道；
// 出發站的第二股道是另一條支線：出站後緩坡下到地面、從主線高架底下穿過去，往底板後方開走（彎道依兩站的 id 產生，同一個行程的同一天每次打開都一樣）；
// 鏡頭從一站移到相鄰的車站時，一列小火車從出發站月台開出、沿高架主線開到下一站月台停好
import { BoxGeometry, CatmullRomCurve3, CurvePath, Group, LineCurve3, Mesh, Object3D, Quaternion, TubeGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bake, ball, builder, cone, cyl, rbox } from './modelParts.js'
import { boardBounds } from './miniature.js'
import { randomOf, seedOf } from './scenery.js'
import { portOf } from './stationPorts.js'
import { CARS, CAR_GAP, localCar, noseOf } from './trains.js'

// 兩座車站的股道位置、鐵軌盡頭與軌面高度都來自 stationPorts.js（小火車站在地面、現代火車站在路堤上），任意兩款都接得起來
const LOW_Y = 0.034 // 平地段的軌面高度（道床貼著底板）
export const RIDE_MS = 4200
export const RAIL_SHIFT = -2.2 // 鐵路抵達站往後方（離鏡頭遠的一側）挪的距離，鐵路斜斜彎進站，看起來比較自然
export const RAIL_GAP = 4.0 // 相連車站比一般站點多拉開的距離（兩座車站底座之間約兩個微縮場景寬）
const box = (w, h, d) => new BoxGeometry(w, h, d)
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))
const smoother = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10))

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
  const x0 = a.x + a.port.end
  const x1 = b.x - b.port.end
  const { arc, wave } = profile.sway
  const zAt = (f) => {
    const bump = Math.sin(Math.PI * f) ** 2
    return a.z + (b.z - a.z) * smoother(f) + arc * bump + wave * bump * Math.sin(2 * Math.PI * f)
  }
  // 兩站軌面高度不同時，全程緩緩升降
  const yAt = (f) => a.port.height + (b.port.height - a.port.height) * smoother(f)
  return { x0, x1, zAt, yAt, xAt: (f) => x0 + (x1 - x0) * f }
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
  let z = a.z + a.port.gap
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
    if (!track.cross || !track.clear || track.cross.s < 1.6 || track.cross.f > profile.fork - 0.08 || track.endX > b.x - b.port.end - 0.34) continue
    const score = Math.abs(track.cross.f - profile.cross) + (FREIGHT_BEND[1] - bend) * 0.15
    if (!best || score < best.score) best = { ...track, score }
  }
  best ??= freightTrack(a, main, lead, 3, backZ, FREIGHT_BEND[0])
  const crossD = best.cross?.s ?? best.length / 2
  const rampFrom = Math.min(0.45, crossD * 0.15)
  const rampTo = Math.max(rampFrom + 0.6, crossD - 0.35)
  const heightAt = (d) => LOW_Y + (a.port.height - LOW_Y) * (1 - smooth((d - rampFrom) / (rampTo - rampFrom)))
  const flat = new CatmullRomCurve3(best.points.filter((_, i, all) => i % 5 === 0 || i === all.length - 1), false, 'centripetal')
  const count = 160
  const length = flat.getLength()
  const curve = new CatmullRomCurve3(flat.getSpacedPoints(count).map((point, i) => point.setY(heightAt((i / count) * length))), false, 'centripetal')
  return { curve, ground: rampTo / length }
}

// 每段相連車站的鐵路（純計算，不建立網格）：主線、接第二股道的高架支線、下到地面的支線，以及給風景避開用的取樣點

// 鏡像：x → sum − x（長度不變，曲線已算好的弧長快取照樣有效）
const mirrorX = (curve, sum) => curve.points.forEach((point) => (point.x = sum - point.x))

// routes：與 pairs 對應的 { key, flip }（railRoute）；keys：每一站的模型 key，決定鐵路接口（portOf）
export function railPlans(points, pairs, routes, keys) {
  const backZ = boardBounds(points).minZ // 底板後緣
  return pairs.map((index, n) => {
    const { key, flip } = routes[n]
    const sum = points[index].x + points[index + 1].x
    // 回程：先以「去程」的方向算（兩站左右互換），最後整段鏡像回來
    const [start, end] = [index, index + 1].map((at) => {
      const port = portOf(keys[at])
      return { x: points[at].x, z: points[at].z + port.z, port }
    })
    const a = flip ? { ...end, x: start.x } : start
    const b = flip ? { ...start, x: end.x } : end
    const profile = railProfile(seedOf(`${key}|rail`))
    const main = mainOf(a, b, profile)
    const mainLine = sampled(main.xAt, main.zAt, main.yAt)
    // 高架支線：從分岔點起慢慢往前方（靠鏡頭）偏出去，最後平行接進抵達站的第二股道
    const { fork } = profile
    const branchAt = (t) => fork + (1 - fork) * t
    const branch = sampled(
      (t) => main.xAt(branchAt(t)),
      (t) => main.zAt(branchAt(t)) + b.port.gap * smoother(t),
      (t) => main.yAt(branchAt(t)),
      40,
    )
    const freight = freightOf(a, b, main, profile, backZ)
    if (flip) [mainLine, branch, freight.curve].forEach((curve) => mirrorX(curve, sum))
    // 列車路線一律從前面那站開往後面那站（回程鏡像後主線方向相反，倒過來接）
    const ride = flip ? new CatmullRomCurve3(mainLine.points.slice().reverse(), false, 'centripetal') : mainLine
    const path = new CurvePath()
    path.add(new LineCurve3(new Vector3(start.x - start.port.end, start.port.height, start.z), ride.points[0].clone()))
    path.add(ride)
    path.add(new LineCurve3(ride.points[ride.points.length - 1].clone(), new Vector3(end.x + end.port.end, end.port.height, end.z)))
    // 列車中心在兩座月台停靠的位置（沿路線的弧長）
    path.stops = [start.port.end + start.port.stop, path.getLength() - (end.port.end - end.port.stop)]
    const lines = [
      { curve: mainLine, elevated: true },
      { curve: branch, elevated: true },
      { curve: freight.curve, elevated: false },
    ]
    // 連外支線的列車路線：從車站內側的第二股道起，列車停在月台正中間（和主線列車同一個位置），沿支線到底板後緣（回程的支線接在後面那座車站，往左出站）
    const home = flip ? index + 1 : index
    const out = flip ? -1 : 1
    const station = flip ? end : start
    const outbound = new CurvePath()
    outbound.add(new LineCurve3(new Vector3(station.x - out * station.port.end, station.port.height, station.z + station.port.gap), freight.curve.points[0].clone()))
    outbound.add(freight.curve)
    outbound.arcLengthDivisions = 600
    const service = { station: home, path: outbound, stop: station.port.end + out * station.port.stop, decks: [mainLine, branch] }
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

// 行駛中的列車（四節、和月台一樣長，和車站裡停著的區間列車同一款，trains.js 的 localCar）：每節車廂沿路線各自轉向，過彎時像真的火車
export function buildRideTrain(kit) {
  const group = new Group()
  group.visible = false
  const cars = CARS.map((slot) => {
    const car = new Object3D()
    const T = builder()
    localCar({ fine: (geometry, token, position, rotation) => T.add(geometry, token, position, rotation, 1, false) }, noseOf(slot))
    for (const { geometry, material } of bake(kit, T.parts).meshes) {
      const mesh = new Mesh(geometry, material)
      mesh.castShadow = true
      car.add(mesh)
    }
    group.add(car)
    return { car, slot }
  })

  // u：列車中心在路線上的位置 0～1；reverse 為從後面那站開回前面那站
  function place(path, u, reverse) {
    const length = path.getLength()
    // 列車中心從出發站月台中間開到抵達站月台中間（以弧長計），每節依車距排在前後，過彎也貼著鐵軌
    const [from, to] = path.stops
    const middle = from + (to - from) * (reverse ? 1 - u : u)
    for (const { car, slot } of cars) {
      const along = middle + slot * CAR_GAP
      const t = Math.min(Math.max(along / length, 0), 1)
      const point = path.getPointAt(t)
      const tangent = path.getTangentAt(t)
      car.position.set(point.x, point.y, point.z)
      // 先轉向、再依坡度抬頭或低頭（上下坡時車廂貼著鐵軌）
      car.rotation.set(0, Math.atan2(-tangent.z, tangent.x), Math.atan2(tangent.y, Math.hypot(tangent.x, tangent.z)), 'YZX')
    }
  }
  return { group, place }
}
