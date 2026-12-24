// 主線列車：在相連車站之間行駛、停在第一股道的那一列，以及單獨一座車站指定款式後進出站的列車
// 款式由車站卡片選擇（trainStyles.js）；每種款式都是四節、和月台一樣長，車廂造型共用 trains.js 與 branchTrains.js
import { Group, LineCurve3, Mesh, Vector3 } from 'three'
import { CHIMNEY, DESIGNS, isMiddle, PUFF, poseCar, vehicle } from './branchTrains.js'
import { bake, ball, builder } from './modelParts.js'
import { fade, motionMs, trainOffset } from './motions.js'
import { CARS, CAR_GAP, expressCar, localCar } from './trains.js'

const EXPRESS_FIT = 1.04 // 高速列車跑主線時的拉長倍率：車距和其他款式相同，停得進小火車站的月台
const clamp = (t) => Math.min(Math.max(t, 0), 1)
const DRAW = {
  local: (T, head) => localCar(T, head ? 1 : 0),
  express: (T, head) => expressCar(T, head ? 1 : 0, EXPRESS_FIT),
}

// 車廂（車頭朝 +x），每一種只烘焙一次
function carOf(kit, style, kind) {
  const design = DESIGNS.find(({ key }) => key === style)
  if (design) return vehicle(kit, `${style}|${kind}`, kind === 'head' ? design.head : design.coach)
  const { meshes } = kit.keep(`main-train|${style}|${kind}`, (shared) => {
    const T = builder()
    DRAW[style]({ fine: (geometry, token, position, rotation) => T.add(geometry, token, position, rotation, 1, false) }, kind === 'head')
    return bake(shared, T.parts)
  })
  const group = new Group()
  for (const { geometry, material } of meshes) {
    const mesh = new Mesh(geometry, material)
    mesh.castShadow = true
    group.add(mesh)
  }
  return group
}

// 蒸汽火車行駛時的煙：每隔一小段時間在煙囪冒一團，往上飄、變大、變淡
function buildPuffs(kit, group) {
  const geometry = kit.keep('branch-smoke', (shared) => shared.own(ball(1, 12, 8)))
  const puffs = Array.from({ length: PUFF.count }, () => {
    const material = kit.own(kit.material('steam').clone())
    material.color.set(PUFF.color)
    const mesh = new Mesh(geometry, material)
    mesh.visible = false
    group.add(mesh)
    return { mesh, born: -Infinity, at: new Vector3() }
  })
  const life = PUFF.count * PUFF.every
  let next = 0
  let last = -Infinity
  return {
    emit(now, at) {
      if (now - last < PUFF.every) return
      last = now
      const puff = puffs[next % puffs.length]
      puff.born = now
      puff.at.copy(at)
      next += 1
    },
    update(now) {
      puffs.forEach(({ mesh, born, at }, i) => {
        const age = (now - born) / life
        mesh.visible = age >= 0 && age < 1
        if (!mesh.visible) return
        const wobble = Math.sin(i * 2.4)
        mesh.position.set(at.x + wobble * 0.02 * age, at.y + 0.012 + age * 0.22, at.z + Math.cos(i * 1.7) * 0.02 * age)
        mesh.scale.setScalar(0.016 + (0.056 + wobble * 0.008) * Math.sqrt(age))
        mesh.material.opacity = 0.6 * (1 - age) ** 1.3
      })
    },
  }
}

export function buildMainTrain(kit, style = 'local') {
  const { single = false, smoke = false } = DESIGNS.find(({ key }) => key === style) ?? {}
  const group = new Group()
  const body = new Group()
  group.add(body)
  // 兩端放車頭、中間放客車；單車頭的款式兩端各備一節客車，換方向時和車頭互換（branchTrains.js 同樣的做法）
  const cars = CARS.flatMap((slot) =>
    (isMiddle(slot) ? ['coach'] : single ? ['head', 'coach'] : ['head']).map((kind) => {
      const node = carOf(kit, style, kind)
      body.add(node)
      return { node, slot, kind }
    }),
  )
  const puffs = smoke ? buildPuffs(kit, group) : null
  // head：車頭在哪一端，1 為路線前方、0 為後方，中間值為淡出淡入互換
  const endAlpha = ({ slot, kind }, head) => {
    if (!single || isMiddle(slot)) return 1
    const front = slot > 0 ? clamp(head * 2 - 1) : clamp(1 - head * 2) // 這一端顯示車頭的程度
    const rear = slot > 0 ? clamp(1 - head * 2) : clamp(head * 2 - 1)
    return kind === 'head' ? front : rear
  }
  // middle：列車中心在路線上的弧長；alpha(弧長) 為那節車廂的不透明度
  function place(path, middle, head = 1, alpha = () => 1) {
    for (const car of cars) {
      const d = middle + car.slot * CAR_GAP
      const shown = alpha(d) * endAlpha(car, head)
      poseCar(car.node, path, d, car.slot < 0)
      car.node.visible = shown > 0
      if (car.node.visible) fade(car.node, shown)
    }
  }
  // 行駛中冒煙：forward 為 1／−1
  function puff(now, path, middle, forward) {
    if (!puffs) return
    const at = path.getPointAt(clamp((middle + forward * (CARS.at(-1) * CAR_GAP + CHIMNEY[0])) / path.getLength()))
    at.y += CHIMNEY[1]
    puffs.emit(now, at)
  }
  return { group, body, place, puff, update: (now) => puffs?.update(now) }
}

// 單獨一座車站指定款式後的列車（車站自己的座標）：和場景原本的列車一樣開出、進站，一節節在底座邊緣淡出淡入
export function buildStationTrain(kit, style, { z, y, dir, edge }) {
  const train = buildMainTrain(kit, style)
  const reach = 5
  const path = new LineCurve3(new Vector3(-reach, y, z), new Vector3(reach, y, z))
  const motion = { type: 'train', distance: 2.6 }
  const alpha = (d) => 1 - clamp((Math.abs(d - reach) + CAR_GAP / 2 - edge) / 0.3)
  const show = (p) => train.place(path, reach + dir * trainOffset(p) * motion.distance, dir > 0 ? 1 : 0, alpha)
  show(0)
  const ms = motionMs(motion)
  return { group: train.group, update: (now) => show(Math.min((now % (ms * 1.6)) / ms, 1)) }
}
