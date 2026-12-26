// 微縮模型的小動畫：微縮導覽一直循環播放（使用者指定，不用點一下才動），每個動作一輪 motionMs，循環時頭尾接得起來
// 每個動作是純函式 applyMotion(node, motion, p, loop)：p 為 0～1 的一輪進度，node 為 rig 的群組（位置原點 = 支點）；
// loop 為 true 時轉動與行駛改成等速（循環時不會每輪停一下）
// - spin：繞軸旋轉 turns 圈（摩天輪、旋轉木馬），轉的圈數要符合模型的對稱，播完看起來和原本一樣
// - orbit：跟著 spin 一起繞圓心公轉、自己不轉（摩天輪座艙保持直立）
// - track：沿著封閉曲線跑 laps 圈（雲霄飛車）；open 為不封閉的路線，兩端淡出淡入（高架車道的車）
// - float：緩緩上下漂浮（熱氣球）
// - train：開出月台、在底座邊緣一節節淡出，再從另一側淡入滑進來停好（列車進站離站）
// - plane：依關鍵影格移動的機場飛機。node.userData.leg 由微縮導覽依站點決定：
//   入境的起點機場為 'arrive'（從跑道降落、滑回停機位），回程的機場站為 'depart'（滑出停機位、起飛離開）
// - drive：沿著道路往前開，開到盡頭淡出、從另一頭淡入（車、公車、小船）
// 離開與進入畫面一律用透明度漸變（fade），不縮放：第一次變透明時才替這個 rig 複製材質，回到不透明就換回共用材質
// - walk：來回散步並上下輕晃（小人）
// - bob：上下彈跳（噴水池的水花）
// - swim：沿著橢圓繞圈游（池塘的錦鯉），頭朝前進方向；cx、cz 為橢圓中心（場景座標），rx、rz 為半徑，phase 為起始角度
// - drift：循環上升或落下並淡出淡入（溫泉蒸氣往上飄、雪花往下飄），height 正為上升、負為落下；播完回到原位
// - groove：跟著節拍左右搖擺、彈跳並微微轉身（DJ 與跳舞的客人）；dir、amp 為左右搖擺的方向與幅度，beats 為一輪幾拍（4 的倍數，頭尾才接得起來）
// - pulse：隨節拍微微脹大（喇叭的單體）
// - still：不動；和 night 一起用在只在晚上出現的靜態零件
// night 為 true 的 rig 只在天黑後出現（placeholders.js 的 nightShow 依天色淡入淡出），白天完全不畫
export const PLAY_MS = 6000

const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10) // 頭尾速度都是 0
const easeIn = (t) => t * t
const easeOut = (t) => 1 - (1 - t) * (1 - t)
const clamp = (t) => Math.min(Math.max(t, 0), 1)
// flare：起始斜率和直線一樣、結尾速度為 0（飛機落地前拉平，接在等速下降後面不會有折角）
const EASES = { linear: (t) => t, in: easeInQuad, out: easeOutQuad, inout: (t) => t * t * (3 - 2 * t), flare: (t) => t + t * t - t * t * t }
function easeInQuad(t) {
  return t * t
}
function easeOutQuad(t) {
  return 1 - (1 - t) * (1 - t)
}

// 平滑路線（xz 平面）：折線的每個轉角以圓弧（二次貝茲）修圓，依弧長取樣，機頭方向跟著切線，不會原地急轉
const routes = new WeakMap()
function routeOf(corners, radius) {
  const cached = routes.get(corners)
  if (cached) return cached
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]]
  const len = (v) => Math.hypot(v[0], v[1])
  const points = [corners[0]]
  const bends = [] // 每個轉角修圓的那一段：{ from, to }（points 的序號）與半徑，paceOf 用來在轉彎前放慢
  for (let i = 1; i < corners.length - 1; i += 1) {
    const [a, b, c] = [corners[i - 1], corners[i], corners[i + 1]]
    const ab = sub(b, a)
    const bc = sub(c, b)
    const u = [ab[0] / len(ab), ab[1] / len(ab)]
    const v = [bc[0] / len(bc), bc[1] / len(bc)]
    const theta = Math.acos(Math.min(Math.max(u[0] * v[0] + u[1] * v[1], -1), 1))
    const r = Array.isArray(radius) ? radius[i - 1] : radius
    const cut = Math.min(r * Math.tan(theta / 2), len(ab), len(bc)) // 轉角之間要留夠長度，由呼叫端保證
    const p0 = [b[0] - u[0] * cut, b[1] - u[1] * cut]
    const p2 = [b[0] + v[0] * cut, b[1] + v[1] * cut]
    bends.push({ from: points.length, to: points.length + 16, r })
    for (let k = 0; k <= 16; k += 1) {
      const t = k / 16
      const w = [(1 - t) * (1 - t), 2 * t * (1 - t), t * t]
      points.push([w[0] * p0[0] + w[1] * b[0] + w[2] * p2[0], w[0] * p0[1] + w[1] * b[1] + w[2] * p2[1]])
    }
  }
  points.push(corners[corners.length - 1])
  const dist = [0]
  for (let i = 1; i < points.length; i += 1) dist.push(dist[i - 1] + len(sub(points[i], points[i - 1])))
  const route = { points, dist, length: dist[dist.length - 1], bends: bends.map(({ from, to, r }) => ({ from: dist[from], to: dist[to], r })) }
  routes.set(corners, route)
  return route
}
function pointOn(route, d) {
  const { points, dist, length } = route
  const at = Math.min(Math.max(d, 0), length)
  let i = 1
  while (i < dist.length - 1 && dist[i] < at) i += 1
  const span = dist[i] - dist[i - 1] || 1
  const u = (at - dist[i - 1]) / span
  return [points[i - 1][0] + (points[i][0] - points[i - 1][0]) * u, points[i - 1][1] + (points[i][1] - points[i - 1][1]) * u]
}
// 沿路線 d 處的位置與機頭方向（yaw：0 機頭朝 −z、−π/2 朝 +x），方向取前後一小段的連線，轉彎時連續變化
function travel(route, d) {
  const [x, z] = pointOn(route, d)
  const h = 0.03
  const ahead = pointOn(route, Math.min(d + h, route.length))
  const behind = pointOn(route, Math.max(d - h, 0))
  return { x, z, yaw: Math.atan2(-(ahead[0] - behind[0]), -(ahead[1] - behind[1])) }
}

// 速度曲線 [[t, v]]（分段線性）積分成走過的比例 0～1：速度連續，不會在中途急停
function distanceShare(speed, p) {
  let total = 0
  let done = 0
  for (let i = 1; i < speed.length; i += 1) {
    const [t0, v0] = speed[i - 1]
    const [t1, v1] = speed[i]
    total += ((v0 + v1) / 2) * (t1 - t0)
    if (p > t0) {
      const t = Math.min(p, t1)
      const vt = v0 + ((v1 - v0) * (t - t0)) / (t1 - t0 || 1)
      done += ((v0 + vt) / 2) * (t - t0)
    }
  }
  return total ? done / total : p
}

// 地面滑行的配速（使用者指定：落地先在跑道上減速，轉彎前再放慢、轉完才平順加速）：
// pace: { taxi, land?: { speed, touch } }，速度單位為「場景長度／秒」
// - 直線最快 taxi；轉彎最快 taxi 的 TURN_SHARE，彎越急越慢（每秒最多轉 TURN_RATE 弧度）；加減速不超過 TAXI_ACCEL
// - land：以 speed 等速進場，走到 touch（觸地）之後等減速，到第一個彎剛好降到轉彎速度
// - 沒有 land 時從靜止起步；終點一律平順停下
// 回傳每個取樣點的距離、速度與時間（秒），需要的總時間由 flightMs 取得，寫進動作的 ms／departMs
const TURN_RATE = 0.75
const TURN_SHARE = 0.6
const TAXI_ACCEL = 0.06
const paces = new WeakMap()
function paceOf(spec) {
  const cached = paces.get(spec)
  if (cached) return cached
  const { taxi, land } = spec.pace
  const { length, bends } = routeOf(spec.corners, spec.radius)
  const turnSpeed = (r) => Math.min(taxi * TURN_SHARE, TURN_RATE * r)
  const count = Math.ceil(length / 0.005)
  const step = length / count
  const v2 = Array.from({ length: count + 1 }, (_, i) => {
    const d = i * step
    const bend = bends.find(({ from, to }) => d >= from && d <= to)
    if (land && d < bends[0].from) {
      const u = clamp((d - land.touch) / (bends[0].from - land.touch))
      return land.speed ** 2 + (turnSpeed(bends[0].r) ** 2 - land.speed ** 2) * u
    }
    return (bend ? turnSpeed(bend.r) : taxi) ** 2
  })
  v2[count] = 0
  if (!land) v2[0] = 0
  const gain = 2 * TAXI_ACCEL * step
  const first = land ? Math.ceil(bends[0].from / step) : 0 // 跑道上的減速另外算好了，不套用滑行的加減速上限
  for (let i = first + 1; i <= count; i += 1) v2[i] = Math.min(v2[i], v2[i - 1] + gain)
  for (let i = count - 1; i >= first; i -= 1) v2[i] = Math.min(v2[i], v2[i + 1] + gain)
  const v = v2.map(Math.sqrt)
  const time = [0]
  for (let i = 1; i <= count; i += 1) time.push(time[i - 1] + (2 * step) / (v[i - 1] + v[i]))
  const pace = { step, v, time, total: time[count] }
  paces.set(spec, pace)
  return pace
}
// 照 pace 走完整段航線需要的毫秒數
export const flightMs = (spec) => paceOf(spec).total * 1000
// 第 p（0～1）段時間走到的距離：每一小段等加速
function pacedDistance(spec, p) {
  const { step, v, time, total } = paceOf(spec)
  const t = clamp(p) * total
  let low = 0
  let high = time.length - 1
  while (high - low > 1) {
    const mid = (low + high) >> 1
    if (time[mid] <= t) low = mid
    else high = mid
  }
  const [dt, span] = [t - time[low], time[high] - time[low]]
  return low * step + v[low] * dt + ((v[high] - v[low]) / span / 2) * dt * dt
}

// 依 key 的位置（t 或 d）分段內插 y、pitch、alpha，ease 決定「前一格到這一格」的曲線
function between(keys, field, value) {
  let index = 1
  while (index < keys.length - 1 && keys[index][field] < value) index += 1
  const a = keys[index - 1]
  const b = keys[index]
  const u = (EASES[b.ease] ?? EASES.inout)(clamp((value - a[field]) / (b[field] - a[field] || 1)))
  return { a, b, u }
}

// 整段航線（降落、滑行）：{ corners, radius, pace 或 speed, lift: [{ d, y, pitch, alpha, ease }] }
// 位置沿平滑路線走、速度依 pace（地面滑行）或 speed（起飛滑跑）連續變化，高度、俯仰與透明度依走過的距離（d）內插，一氣呵成
function flight(spec, p) {
  const route = routeOf(spec.corners, spec.radius)
  const d = spec.pace ? pacedDistance(spec, p) : distanceShare(spec.speed, p) * route.length
  const { x, z, yaw } = travel(route, d)
  // lift 的 d 為負數時從路線終點往回算（起飛：最後一段爬升的距離）
  const lift = (spec.resolved ??= spec.lift.map((key) => ({ ...key, d: key.d < 0 ? route.length + key.d : key.d })))
  const { a, b, u } = between(lift, 'd', d)
  const mix = (key) => a[key] + (b[key] - a[key]) * u
  return { at: [x, mix('y'), z], yaw, pitch: mix('pitch'), alpha: mix('alpha') }
}

// 關鍵影格：[{ t, at: [x, y, z], yaw, pitch, alpha, ease, via? }]（alpha 為不透明度），ease 決定「前一格到這一格」的速度曲線
// flight：前一格到這一格整段照 flight() 的航線走
// via：前一格到這一格沿著經過這些轉角的平滑路線走（轉角修圓），機頭跟著切線；reverse 時機尾在前（後推）
function keyframe(keys, p) {
  if (!Array.isArray(keys)) return flight(keys, p)
  const { a, b, u } = between(keys, 't', p)
  if (b.flight) return flight(b.flight, u) // 這一段整段走平滑航線（ease 用 linear，速度由航線的 speed 決定）
  const mix = (from, to) => from + (to - from) * u
  const frame = { at: a.at.map((value, i) => mix(value, b.at[i])), yaw: mix(a.yaw, b.yaw), pitch: mix(a.pitch, b.pitch), alpha: mix(a.alpha, b.alpha) }
  if (b.via) {
    const corners = (b.corners ??= [[a.at[0], a.at[2]], ...b.via, [b.at[0], b.at[2]]])
    const route = routeOf(corners, b.radius ?? 0.1)
    const { x, z, yaw } = travel(route, u * route.length)
    frame.at[0] = x
    frame.at[2] = z
    frame.yaw = b.reverse ? yaw + Math.PI : yaw // reverse：倒車（後推），機頭朝行進方向的反方向
  }
  return frame
}

// 整個 rig 的不透明度：描邊在半透明時隱藏（背面外擴描邊透明後會露出一圈色塊），太透明時不投影
export function fade(node, alpha) {
  const list = (node.userData.fadeList ??= collect(node))
  const solid = alpha >= 0.999
  for (const entry of list) {
    const { mesh, base } = entry
    mesh.visible = alpha > 0.01 && (solid || !entry.outline)
    mesh.castShadow = alpha > 0.5
    if (entry.outline) continue
    if (solid) {
      mesh.material = base
      continue
    }
    if (!entry.clone) {
      entry.clone = base.clone()
      entry.clone.transparent = true
      ;(node.userData.owned ??= []).push(entry.clone)
    }
    // 天色會改共用材質的自發光（夜裡開燈），複製的材質跟著更新
    if (base.emissive) {
      entry.clone.emissive.copy(base.emissive)
      entry.clone.emissiveIntensity = base.emissiveIntensity
    }
    entry.clone.opacity = alpha * (base.opacity ?? 1)
    mesh.material = entry.clone
  }
}
function collect(node) {
  const list = []
  node.traverse((child) => {
    if (child.isMesh) list.push({ mesh: child, base: child.material, outline: Boolean(child.userData.outline), clone: null })
  })
  return list
}

// 列車一輪的位移（以 distance 為 1）：0～0.42 開出、0.42～0.55 不在畫面、0.55～1 從另一側進站
export function trainOffset(p) {
  if (p < 0.55) return easeIn(Math.min(p / 0.42, 1))
  return -(1 - easeOut((p - 0.55) / 0.45))
}

// 還沒開始動時的方向：沿軌道走的車順著路線、停機位的飛機朝向航廈（rest）
export function restYaw(motion) {
  if (motion.type === 'plane') return motion.rest ?? 0
  if (motion.type !== 'track') return 0
  const ahead = motion.curve.getTangentAt(motion.at)
  return Math.atan2(-ahead.z, ahead.x)
}

export const motionMs = (motion) => motion.ms ?? PLAY_MS
const TAU = Math.PI * 2

// 在 [min, max] 之間循環，回傳位移與邊緣的不透明度（接近盡頭時淡出，看不出瞬移）
function travelLoop(p, laps, min, max) {
  const span = max - min
  const travel = (((p * laps * span - min) % span) + span) % span
  const offset = travel + min
  const edge = Math.min(travel, span - travel)
  return { offset, alpha: clamp(edge / 0.2) }
}

// 錦鯉沿橢圓游動：u 為圈數（0～laps），回傳位置與頭的朝向（魚身沿 +x）
export function swimPose(motion, u) {
  const angle = motion.phase + TAU * u * (motion.dir ?? 1)
  const [dx, dz] = [-Math.sin(angle) * motion.rx * (motion.dir ?? 1), Math.cos(angle) * motion.rz * (motion.dir ?? 1)]
  return { x: motion.cx + Math.cos(angle) * motion.rx, z: motion.cz + Math.sin(angle) * motion.rz, yaw: Math.atan2(-dz, dx) }
}

export function applyMotion(node, motion, p, loop = false) {
  const [px, py, pz] = node.userData.pivot
  const ease = loop ? (t) => t : smoother
  switch (motion.type) {
    case 'spin': {
      const angle = ease(p) * TAU * motion.turns * (motion.dir ?? 1)
      // yaw：轉軸是水平的、朝向 yaw 這個方位（風車的扇葉）
      if (motion.yaw === undefined) node.rotation[motion.axis ?? 'y'] = angle
      else node.quaternion.set(Math.sin(motion.yaw) * Math.sin(angle / 2), 0, Math.cos(motion.yaw) * Math.sin(angle / 2), Math.cos(angle / 2))
      break
    }
    case 'swim': {
      const { x, z, yaw } = swimPose(motion, p * (motion.laps ?? 1))
      node.position.set(x, py, z)
      node.rotation.y = yaw
      break
    }
    case 'orbit': {
      const [cx, cy] = motion.center
      const angle = motion.angle + ease(p) * TAU * motion.turns * (motion.dir ?? 1)
      node.position.set(cx + Math.cos(angle) * motion.radius, cy + Math.sin(angle) * motion.radius, pz)
      break
    }
    case 'track': {
      const u = (((motion.at + ease(p) * motion.laps) % 1) + 1) % 1
      const point = motion.curve.getPointAt(u)
      const rest = motion.curve.getPointAt(motion.at)
      node.position.set(px + point.x - rest.x, py + point.y - rest.y, pz + point.z - rest.z)
      const ahead = motion.curve.getTangentAt(u)
      // tilt：車身跟著軌道上下坡抬頭低頭（先繞自己的 z 軸俯仰，再轉向）
      if (motion.tilt) {
        node.rotation.order = 'YZX'
        node.rotation.z = Math.asin(clamp(Math.abs(ahead.y)) * Math.sign(ahead.y))
      }
      node.rotation.y = Math.atan2(-ahead.z, ahead.x)
      // open：路線不封閉（橫越底座的車道），開到盡頭淡出、再從起點淡入
      if (motion.open) fade(node, clamp(Math.min(u, 1 - u) / 0.05))
      break
    }
    case 'train': {
      // edge：底座半邊長。這節車廂（半長 half）超出底座邊緣多少就淡出多少，長列車開出時一節節消失，不會懸在底座外
      const [dx, dz] = motion.dir
      const offset = trainOffset(p) * motion.distance
      node.position.set(px + dx * offset, py, pz + dz * offset)
      fade(node, 1 - clamp((Math.abs(px + dx * offset) + motion.half - motion.edge) / 0.3))
      break
    }
    case 'drive': {
      const [dx, dz] = motion.dir
      const { offset, alpha } = travelLoop(ease(p), motion.laps ?? 1, motion.min, motion.max)
      node.position.set(px + dx * offset, py, pz + dz * offset)
      fade(node, alpha)
      break
    }
    case 'walk': {
      const [dx, dz] = motion.dir
      const offset = Math.sin(TAU * motion.laps * p) * motion.amp
      const hop = Math.abs(Math.sin(TAU * motion.steps * p)) * 0.012
      node.position.set(px + dx * offset, py + hop, pz + dz * offset)
      break
    }
    case 'plane': {
      // 重播時先接住上一次播完的樣子：降落過的飛機先在停機位淡出、起飛走了的飛機先在停機位淡入，不會憑空瞬移
      const data = node.userData
      const leg = data.leg === 'arrive' ? 'arrive' : 'depart'
      const keys = motion[leg]
      if (p < (data.lastP ?? Infinity)) data.preroll = data.ended === leg
      data.lastP = p
      const PRE = 0.08
      let frame
      if (data.preroll && p < PRE) {
        frame = keyframe(keys, leg === 'arrive' ? 1 : 0)
        frame.alpha = leg === 'arrive' ? 1 - p / PRE : p / PRE
      } else frame = keyframe(keys, data.preroll ? (p - PRE) / (1 - PRE) : p)
      if (p >= 1) data.ended = leg
      node.position.set(px + frame.at[0], py + frame.at[1], pz + frame.at[2])
      node.rotation.order = 'YXZ'
      node.rotation.set(-frame.pitch * (motion.nose ?? 1), frame.yaw, 0) // 機頭朝 ±z（nose）：繞自己的 x 軸抬頭，再轉向
      fade(node, frame.alpha)
      break
    }
    case 'bob': {
      node.position.y = py + Math.abs(Math.sin(TAU * motion.times * p)) * motion.height
      break
    }
    case 'groove': {
      const [dx, dz] = motion.dir
      const u = Math.PI * motion.beats * (p + (motion.phase ?? 0))
      const sway = Math.sin(u)
      node.position.set(px + dx * sway * motion.amp, py + Math.abs(sway) * (motion.height ?? 0.012), pz + dz * sway * motion.amp)
      node.rotation.y = Math.sin(u / 2) * (motion.twist ?? 0.2)
      break
    }
    case 'pulse': {
      node.scale.setScalar(1 + Math.exp(-3 * ((p * motion.beats) % 1)) * motion.grow)
      break
    }
    case 'float': {
      // 熱氣球：緩緩上下漂浮、微微左右晃動（一輪頭尾相接）
      const u = TAU * (p + (motion.phase ?? 0))
      node.position.set(px + Math.cos(u) * motion.height * 0.35, py + Math.sin(u) * motion.height, pz)
      break
    }
    case 'drift': {
      // 每一輪：0～0.85 從原位飄到 height 並在後段淡出，0.85～1 回到原位淡入
      const u = (p * motion.laps) % 1
      const travel = u < 0.85 ? u / 0.85 : 0
      node.position.y = py + travel * motion.height
      node.scale.setScalar(1 + travel * (motion.grow ?? 0))
      fade(node, u < 0.85 ? 1 - clamp((travel - 0.55) / 0.45) : (u - 0.85) / 0.15)
      break
    }
  }
}

// ---------- 一直循環播放（微縮導覽與收藏櫃的 3D 預覽共用） ----------
export const PLANE_HOLD = 2500 // 飛機降落後在停機位停多久再起飛
export const PLANE_GAP = 2000 // 起飛後隔多久下一架降落

// 機場的飛機從哪裡開始（lag 為整輪往前挪的毫秒數，同一座機場兩架飛機錯開起降）：'arrive' 從降落開始（停機位一開始是空的）、'depart' 從停在停機位開始
export function startPlane(node, motion, leg) {
  node.userData.leg = leg
  node.userData.cycleAt = (leg === 'arrive' ? 0 : motionMs(motion) + PLANE_HOLD) + (motion.lag ?? 0)
  if (leg === 'arrive') applyMotion(node, motion, 0)
}

// 飛機一輪：降落（ms）→ 停在停機位 PLANE_HOLD → 起飛（departMs，含慢慢的後推）→ 空中空檔 PLANE_GAP
function planeCycle(node, motion, now) {
  const ms = motionMs(motion)
  const departMs = motion.departMs ?? ms
  const t = (now + node.userData.cycleAt) % (motion.cycle ?? ms + departMs + PLANE_HOLD + PLANE_GAP) // cycle：同一座機場兩架飛機的一輪要一樣長，才會一直錯開
  const landing = t < ms + PLANE_HOLD
  node.userData.leg = landing ? 'arrive' : 'depart'
  applyMotion(node, motion, Math.min(landing ? t / ms : (t - ms - PLANE_HOLD) / departMs, 1))
}

// 每幀呼叫一次；now 為毫秒
export function loopMotion(node, motion, now) {
  const ms = motionMs(motion)
  if (motion.type === 'plane') planeCycle(node, motion, now)
  // 列車開出、進站後在月台停一下再出發
  else if (motion.type === 'train') applyMotion(node, motion, Math.min((now % (ms * 1.6)) / ms, 1), true)
  else applyMotion(node, motion, (now % ms) / ms, true)
}
