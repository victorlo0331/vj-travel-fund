// 微縮模型穿模檢查：npm run check:models（npm run build 會先跑這支，有穿模就中止建置）
// 逐一組裝 modelShapes.js 的每個模型（含 dioramas.js 的微縮場景），用每個零件的方向包圍盒（OBB）互相比對：
// 1. 會動的小人與車船（walk／groove／drive）沿整段移動路徑取樣，不可碰到建築、立體地面（抬高的廣場、草地、水池）、固定小物件與其他小人車船
// 2. 停著的車（標記 vehicle、沒有動作）同上，只檢查原地
// 3. 固定小物件（路燈、樹、盆栽，標記 prop）、獨立大樓（building）與天橋高架（bridge）不可插進建築或彼此；比自己底部高不到 PROP_GROUND 的地面不算（標記 steps 的階梯與低平台一律要算）
// 列車、飛機、摩天輪、雲霄飛車等有自己軌道的動作不檢查，只當作障礙物（停在原位的姿勢）
// 零件標記與規則說明見 dioramas.js 的 tagged()；有意的接觸（例如人坐在椅子上）以 ALLOW 列出例外
import { Box3, DoubleSide, Matrix4, Ray, Vector3 } from 'three'
import { OBB } from 'three/examples/jsm/math/OBB.js'
import { MeshBVH } from 'three-mesh-bvh'
import { PLACEHOLDERS } from '../src/lib/modelShapes.js'
import { FOOTPRINTS } from '../src/lib/footprints.js'
import { builder } from '../src/lib/modelParts.js'
import { restYaw, swimPose } from '../src/lib/motions.js'

const SHRINK = 0.006 // 粗篩：每個包圍盒四周先內縮，容許貼齊、相切與些微的圓角誤差
const LIFT = 0.012 // 細篩：小人車船、小物件先抬高這麼多再比對（腳底陷進薄薄的路面不算）
const SLIM = 0.85 // 細篩：小人車船、小物件以自己的中心縮成 85% 再比對（擦邊不算）
const STEP = 0.02 // 路徑取樣間距
const PROP_GROUND = 0.09 // 小物件只忽略頂面比自己底部高不到這個值的地面（樹幹種在草地上）
const ALLOW = {} // { 模型 key: [說明, ...] }，目前沒有例外
const SOLID = new Set(['prop', 'building', 'bridge']) // 各自獨立的物件：不可插進建築、地面以上的任何零件或彼此
const MARKINGS = new Set(['lane', 'zebra', 'runway']) // 路面標線（dioramas.js 的 dashes／zebra／跑道頭標線）
const LANE_NEAR = 0.12 // 斑馬線的中心線和同方向車道線的距離上限

const obbOf = (geometry, matrix) => {
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  const box = geometry.boundingBox.clone()
  box.min.addScalar(0)
  const obb = new OBB().fromBox3(box)
  obb.applyMatrix4(matrix)
  obb.halfSize.subScalar(SHRINK).max(new Vector3(0.0005, 0.0005, 0.0005))
  const aabb = new Box3()
  const corner = new Vector3()
  for (let i = 0; i < 8; i += 1) {
    corner.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1).multiply(obb.halfSize).applyMatrix3(obb.rotation).add(obb.center)
    aabb.expandByPoint(corner)
  }
  return { obb, aabb, geometry, matrix }
}
const near = (a, b) => a.aabb.intersectsBox(b.aabb) && a.obb.intersectsOBB(b.obb)
// 細篩：真的三角面相交，或小零件整個在障礙物裡面（三個方向的射線都穿過奇數次）
const IDENTITY = new Matrix4()
const DIRS = [new Vector3(1, 0.0137, 0.0071), new Vector3(0.0093, 1, 0.0121), new Vector3(0.0117, 0.0061, 1)]
function exactOf(item) {
  if (!item.exact) {
    const geometry = item.geometry.clone().applyMatrix4(item.matrix)
    item.exact = { geometry, bvh: new MeshBVH(geometry) }
  }
  return item.exact
}
function slimOf(item) {
  if (!item.slim) {
    const geometry = item.geometry.clone().applyMatrix4(item.matrix)
    geometry.computeBoundingBox()
    const center = geometry.boundingBox.getCenter(new Vector3())
    geometry.translate(-center.x, -center.y, -center.z).scale(SLIM, SLIM, SLIM).translate(center.x, center.y + LIFT, center.z)
    geometry.computeBoundingBox()
    item.slim = { geometry, center: geometry.boundingBox.getCenter(new Vector3()) }
  }
  return item.slim
}
function inside(bvh, point) {
  return DIRS.every((direction) => bvh.raycast(new Ray(point, direction.clone().normalize()), DoubleSide).length % 2 === 1)
}
function hit(a, b) {
  if (!near(a, b)) return false
  const small = slimOf(a)
  const { bvh } = exactOf(b)
  return bvh.intersectsGeometry(small.geometry, IDENTITY) || inside(bvh, small.center)
}
const fmt = (v) => `(${v.x.toFixed(2)}, ${v.z.toFixed(2)})`

function positionsOf(motion) {
  if (!motion) return [0]
  if (motion.type === 'walk' || motion.type === 'groove') {
    const list = []
    for (let t = -motion.amp; t <= motion.amp + 1e-9; t += STEP) list.push(t)
    return list.concat(motion.amp)
  }
  if (motion.type === 'drive') {
    const list = [0]
    for (let t = motion.min; t <= motion.max + 1e-9; t += STEP) list.push(t)
    return list.concat(motion.max)
  }
  return [0]
}

function check(key) {
  const b = builder()
  PLACEHOLDERS[key](b)
  const obstacles = [] // { obb, aabb, top, label, tag }
  const actors = [] // { parts: [{ geometry, matrix }], motion, pivot, label }
  const describe = (tag, part) => (tag ? `${tag.kind}#${tag.id}` : `${part.token}`)
  for (const part of b.parts) {
    if (part.tag?.kind === 'vehicle' || part.tag?.kind === 'person') continue
    const shape = obbOf(part.geometry, part.matrix)
    const tag = MARKINGS.has(part.tag?.kind) ? null : part.tag // 路面標線當作地面
    obstacles.push({ ...shape, top: shape.aabb.max.y, bottom: shape.aabb.min.y, tag, label: describe(tag, part) })
  }
  // 停著的車：同一個標記的零件合成一台
  const parked = new Map()
  for (const part of b.parts) {
    if (part.tag?.kind !== 'vehicle' && part.tag?.kind !== 'person') continue
    if (!parked.has(part.tag.id)) parked.set(part.tag.id, { parts: [], motion: null, pivot: [0, 0, 0], label: describe(part.tag, part), tag: part.tag })
    parked.get(part.tag.id).parts.push(part)
  }
  actors.push(...parked.values())
  b.rigs.forEach((rig, index) => {
    const moving = rig.motion && (rig.motion.type === 'walk' || rig.motion.type === 'groove' || rig.motion.type === 'drive' || rig.motion.type === 'swim')
    const toWorld = new Matrix4().makeTranslation(...rig.pivot)
    if (moving) {
      actors.push({ parts: rig.parts, motion: rig.motion, pivot: rig.pivot, label: `${rig.tag?.kind ?? rig.motion.type}#rig${index}`, tag: rig.tag })
      return
    }
    if (rig.motion) toWorld.multiply(new Matrix4().makeRotationY(restYaw(rig.motion)))
    for (const part of rig.parts) {
      const shape = obbOf(part.geometry, toWorld.clone().multiply(part.matrix))
      obstacles.push({ ...shape, top: shape.aabb.max.y, bottom: shape.aabb.min.y, tag: rig.tag, label: `${rig.motion?.type ?? 'rig'}#rig${index}` })
    }
  })

  const problems = []
  const sweeps = actors.map((actor) => {
    // 游動的錦鯉：沿整圈橢圓取樣，含頭的轉向
    if (actor.motion?.type === 'swim') {
      return Array.from({ length: 64 }, (_, i) => {
        const { x, z, yaw } = swimPose(actor.motion, i / 64)
        const pose = new Matrix4().makeTranslation(x, actor.pivot[1], z).multiply(new Matrix4().makeRotationY(yaw))
        return { t: i / 64, shapes: actor.parts.map((part) => obbOf(part.geometry, pose.clone().multiply(part.matrix))) }
      })
    }
    const [dx, dz] = actor.motion?.dir ?? [0, 0]
    return positionsOf(actor.motion).map((t) => {
      const shift = new Matrix4().makeTranslation(actor.pivot[0] + dx * t, actor.pivot[1], actor.pivot[2] + dz * t)
      return { t, shapes: actor.parts.map((part) => obbOf(part.geometry, shift.clone().multiply(part.matrix))) }
    })
  })
  actors.forEach((actor, index) => {
    const seen = new Set()
    for (const { t, shapes } of sweeps[index]) {
      for (const shape of shapes) {
        for (const other of obstacles) {
          if (seen.has(other.label)) continue
          if (hit(shape, other)) {
            seen.add(other.label)
            problems.push(`${actor.label} ${actor.motion ? `移動到 ${t.toFixed(2)} 時` : '停放時'}在 ${fmt(shape.obb.center)} 碰到 ${other.label}（${fmt(other.obb.center)}）`)
          }
        }
      }
    }
    // 小人車船彼此：只比停放位置（同時移動的碰撞不檢查）
    for (let j = index + 1; j < actors.length; j += 1) {
      const a = sweeps[index].find((s) => Math.abs(s.t) < 1e-9) ?? sweeps[index][0]
      const c = sweeps[j].find((s) => Math.abs(s.t) < 1e-9) ?? sweeps[j][0]
      if (a.shapes.some((x) => c.shapes.some((y) => hit(x, y)))) problems.push(`${actor.label} 與 ${actors[j].label} 停放位置重疊（${fmt(a.shapes[0].obb.center)}）`)
    }
  })
  // 固定小物件
  const props = obstacles.filter((o) => SOLID.has(o.tag?.kind))
  const reported = new Set()
  for (const prop of props) {
    for (const other of obstacles) {
      if (other.tag && other.tag.id === prop.tag.id) continue
      if (other.top <= prop.bottom + PROP_GROUND && !other.tag) continue
      if (SOLID.has(other.tag?.kind) && other.tag.id < prop.tag.id) continue
      const pair = `${prop.tag.id}|${other.label}`
      if (reported.has(pair)) continue
      if (hit(prop, other)) {
        reported.add(pair)
        problems.push(`${prop.label} 在 ${fmt(prop.obb.center)} 插進 ${other.label}（${fmt(other.obb.center)}）`)
      }
    }
  }
  problems.push(...markingProblems(b.parts))
  if (b.ownBase) problems.push(...strayProblems(b))
  return problems.filter((line) => !(ALLOW[key] ?? []).some((allowed) => line.includes(allowed)))
}

// 自帶底座的場景：任何零件都不可掉到底座下方（收藏櫃可以從側面看到，也會讓模型在預覽中變小、偏掉）
function strayProblems(b) {
  const below = (part, matrix) => {
    if (!part.geometry.boundingBox) part.geometry.computeBoundingBox()
    const box = part.geometry.boundingBox.clone().applyMatrix4(matrix)
    return box.min.y < -0.02 ? [`${part.token} 在 ${fmt(box.getCenter(new Vector3()))} 掉到底座下方（y = ${box.min.y.toFixed(2)}）`] : []
  }
  return [
    ...b.parts.flatMap((part) => below(part, part.matrix)),
    ...b.rigs.flatMap((rig) => rig.parts.flatMap((part) => below(part, new Matrix4().makeTranslation(...rig.pivot).multiply(part.matrix)))),
  ]
}

// 斑馬線：條紋要與車流方向平行（zebra() 保證），而 zebra() 的方向要和它所在的馬路（同方向、經過斑馬線中心的車道線）一致；
// 另外找出沒有用 zebra() 畫的條紋組（三條以上同尺寸、白色、扁平、等距排列的方塊），一律視為錯誤
function markingProblems(parts) {
  const problems = []
  const lanes = new Map()
  const zebras = new Map()
  for (const part of parts) {
    if (part.tag?.kind === 'lane') lanes.set(part.tag.id, part.tag)
    if (part.tag?.kind === 'zebra') zebras.set(part.tag.id, part.tag)
  }
  for (const zebra of zebras.values()) {
    const [x, z] = zebra.at
    const across = zebra.alongX ? z : x
    const along = zebra.alongX ? x : z
    const same = [...lanes.values()].filter((lane) => lane.alongX === zebra.alongX && Math.abs(lane.fixed - across) <= LANE_NEAR)
    const crossing = [...lanes.values()].filter((lane) => lane.alongX !== zebra.alongX && Math.abs(lane.fixed - along) <= LANE_NEAR && across >= lane.from - 0.1 && across <= lane.to + 0.1)
    if (crossing.length) problems.push(`斑馬線（${x.toFixed(2)}, ${z.toFixed(2)}）的方向和經過它的車道線垂直，條紋要與車流方向平行`)
    else if (!same.length && lanes.size) problems.push(`斑馬線（${x.toFixed(2)}, ${z.toFixed(2)}）附近找不到同方向的車道線，請確認 alongX 與馬路方向一致`)
    for (const lane of same) {
      if (along > lane.from - 0.02 && along < lane.to + 0.02) {
        const step = 0.2
        const nearest = lane.from + Math.round((along - lane.from) / step) * step
        if (nearest >= lane.from - 1e-6 && nearest <= lane.to + 1e-6 && Math.abs(nearest - along) < 0.12) problems.push(`斑馬線（${x.toFixed(2)}, ${z.toFixed(2)}）上畫了車道虛線，請把虛線斷開`)
      }
    }
  }
  const stripes = new Map()
  const position = new Vector3()
  for (const part of parts) {
    if (part.tag || part.token !== 'white' || part.geometry.type !== 'BoxGeometry') continue
    const { width, height, depth } = part.geometry.parameters
    if (height > 0.006 || Math.max(width, depth) < Math.min(width, depth) * 2.5) continue
    position.setFromMatrixPosition(part.matrix)
    const key = `${width.toFixed(3)}|${depth.toFixed(3)}|${position.y.toFixed(3)}`
    if (!stripes.has(key)) stripes.set(key, [])
    stripes.get(key).push({ x: position.x, z: position.z })
  }
  for (const list of stripes.values()) {
    for (const axis of ['x', 'z']) {
      const other = axis === 'x' ? 'z' : 'x'
      const rows = new Map()
      for (const p of list) {
        const key = p[other].toFixed(2)
        if (!rows.has(key)) rows.set(key, [])
        rows.get(key).push(p[axis])
      }
      for (const [key, values] of rows) {
        values.sort((a, b) => a - b)
        let run = 1
        for (let i = 1; i < values.length; i += 1) {
          const gap = values[i] - values[i - 1]
          run = gap > 0.01 && gap <= 0.1 ? run + 1 : 1
          if (run === 3) problems.push(`在 ${other} = ${key} 附近有沒有用 zebra() 畫的條紋組（像斑馬線），請改用 zebra()`)
        }
      }
    }
  }
  return problems
}

// 底座邊長另外列在 footprints.js（微縮導覽在模型組裝好之前就要排站點）：兩邊要一致
function checkFootprint(key) {
  const b = builder()
  PLACEHOLDERS[key](b)
  const size = b.ownBase ? b.size : undefined
  return size === FOOTPRINTS[key] || Math.abs(size - FOOTPRINTS[key]) < 0.001 ? [] : [`底座邊長是 ${size}，src/lib/footprints.js 寫的是 ${FOOTPRINTS[key]}，請更新`]
}

// 不帶參數時檢查全部（建置時一律全部）；開發時可指定：node scripts/check-clipping.mjs hotel_irish
const only = process.argv.slice(2)
let total = 0
for (const key of Object.keys(PLACEHOLDERS).filter((k) => !only.length || only.includes(k))) {
  const problems = [...check(key), ...checkFootprint(key)]
  total += problems.length
  if (problems.length) {
    console.log(`\n✗ ${key}：${problems.length} 處問題`)
    for (const line of problems) console.log(`  - ${line}`)
  } else console.log(`✓ ${key}`)
}
if (total) {
  console.log(`\n共 ${total} 處問題（穿模或斑馬線），請調整位置、路徑或方向後再建置（說明見 scripts/check-clipping.mjs）`)
  process.exit(1)
}
