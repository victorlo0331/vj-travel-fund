// 微縮模型：把背景組裝好的零件（modelLoader.js）變成場景裡的模型
// - 造型在 modelShapes.js 與 dioramas.js，組裝很花時間，一律在背景執行緒進行，畫面不會卡住
// - 每個模型依材質合併成少數幾個網格（手機繪製次數少），再加一層反面外擴的細描邊
// - 每個模型底部在 y = 0；同一種模型在同一個 kit 只建立一次幾何（kit.baked），卸載時一次釋放
import { CanvasTexture, CatmullRomCurve3, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three'
import { createClubLights } from './clubLights.js'
import { createFireworks } from './fireworks.js'
import { FOOTPRINTS } from './footprints.js'
import { loadModel } from './modelLoader.js'
import { geometryOf } from './modelParts.js'
import { fade, restYaw } from './motions.js'
export { createKit, puck } from './modelParts.js'

// 微縮場景的名牌：把文字畫成貼圖貼在底座前方的名牌上（同一個名稱只畫一次）
function plateOf(kit, { text, width, height, position, strong = false, gilded = false }) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = Math.round((512 * height) / width)
  const context = canvas.getContext('2d')
  // gilded：透明底、金褐色楷體字，直接寫在匾額造型的名牌上（西園寺）
  if (!gilded) {
    context.fillStyle = '#FFF3E6'
    context.fillRect(0, 0, canvas.width, canvas.height)
  }
  context.fillStyle = gilded ? '#A5763C' : '#9E5F68'
  if (strong) {
    // 微凹陷的雙層邊框：外圈霧玫瑰細框、內圈上緣與左緣較深（像壓進去的字框），字改成深玫瑰紅
    const [w, h] = [canvas.width, canvas.height]
    const edge = Math.round(h * 0.07)
    context.strokeStyle = '#C98E98'
    context.lineWidth = edge
    context.strokeRect(edge / 2, edge / 2, w - edge, h - edge)
    const inner = edge * 2.2
    const shade = context.createLinearGradient(0, inner, 0, inner + h * 0.22)
    shade.addColorStop(0, 'rgba(158, 95, 104, 0.28)')
    shade.addColorStop(1, 'rgba(158, 95, 104, 0)')
    context.fillStyle = shade
    context.fillRect(inner, inner, w - inner * 2, h * 0.22)
    context.strokeStyle = 'rgba(158, 95, 104, 0.45)'
    context.lineWidth = Math.max(2, edge * 0.35)
    context.strokeRect(inner, inner, w - inner * 2, h - inner * 2)
    context.fillStyle = '#7A3346'
  }
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  let size = canvas.height * (gilded ? 0.82 : 0.62)
  const font = (px) => (gilded ? `700 ${px}px "Kaiti TC", "BiauKai", "DFKai-SB", "STKaiti", "KaiTi", "Noto Serif TC", serif` : `600 ${px}px "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif`)
  context.font = font(size)
  while (context.measureText(text).width > canvas.width * 0.86 && size > 12) context.font = font((size -= 2))
  context.fillText(text, canvas.width / 2, canvas.height / 2 + size * 0.04)
  const texture = kit.own(new CanvasTexture(canvas))
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return {
    geometry: kit.own(new PlaneGeometry(width, height)),
    material: kit.own(new MeshBasicMaterial({ map: texture, toneMapped: false, transparent: gilded })),
    position,
  }
}

// 沒有自帶底座的模型放在站點的圓形底座上（直徑 2.5）
const PAD_SIZE = 2.5
// 模型在畫面上的占地邊長與是否自帶底座：排站點時還沒組裝好，從 footprints.js 查
export const footprintOf = (key) => FOOTPRINTS[key] ?? PAD_SIZE
export const hasOwnBase = (key) => key in FOOTPRINTS

// 先準備好一種模型（背景組裝），之後 buildPlaceholder 才能建立；urgent：排到最前面
export async function prepareModel(kit, key, urgent = false) {
  if (kit.baked.has(key)) return
  const raw = await loadModel(key, urgent)
  if (kit.baked.has(key)) return
  const bakedOf = ({ meshes, outline }) => ({
    meshes: meshes.map(({ token, ...data }) => ({ token, geometry: geometryOf(kit, data), material: kit.material(token) })),
    outline: outline && geometryOf(kit, outline),
  })
  const rigs = raw.rigs.map(({ pivot, motion, ...parts }) => ({
    pivot,
    motion: motion.curve ? { ...motion, curve: new CatmullRomCurve3().fromJSON(motion.curve) } : motion,
    ...bakedOf(parts),
  }))
  kit.baked.set(key, { ...raw, ...bakedOf(raw), rigs, plate: raw.plate && plateOf(kit, raw.plate) })
}

// 建立一個模型（要先 prepareModel；同一種共用幾何）
const FLAT_GROUND = new Set(['steam', 'pvgLawn', 'pvgApron', 'pvgRunway', 'pvgRoad', 'pvgLine', 'pvgLineSoft', 'pvgDash', 'tarmac', 'grass', 'lawn', 'joint', 'shade', 'parkLawn', 'parkStreet', 'reefWater', 'canLake', 'viewWater', 'seaShore', 'beachFoam', 'onsenWater', 'gaWater', 'trWater', 'aurora'])
export function buildPlaceholder(kit, key) {
  const { meshes, outline, rigs, plate, ownBase, fit, soft, fireworks, club } = kit.baked.get(key)
  const group = new Group()
  const fill = (target, list, line) => {
    for (const { geometry, material, token } of list) {
      const mesh = new Mesh(geometry, material)
      // 貼地的路面與草地只接收陰影、不投影：薄薄幾層疊在一起互相投影會出現細條紋（陰影痘痕）
      mesh.castShadow = !FLAT_GROUND.has(token)
      mesh.receiveShadow = true
      target.add(mesh)
    }
    if (line) {
      const edge = new Mesh(line, soft ? kit.softOutline() : kit.outline())
      edge.userData.outline = true
      target.add(edge)
    }
  }
  fill(group, meshes, outline)
  // 會動的零件：各自一個小群組，放在支點上（motions.js 的 applyMotion 依播放進度移動）
  group.userData.motions = rigs.map(({ pivot, motion, meshes: parts, outline: line }) => {
    const node = new Group()
    node.position.set(...pivot)
    node.userData.pivot = pivot
    node.rotation.y = restYaw(motion)
    if (motion.night) node.visible = false // 只在晚上出現（夜景酒吧的 DJ），由 nightShow 打開
    if (motion.hidden) node.visible = false // 平常不出現的列車：有鐵軌相連時才由微縮導覽打開（車站場景）
    fill(node, parts, line)
    group.add(node)
    return { node, motion }
  })
  // 只在天黑後出現的表演：煙火、夜店燈光與標了 night 的零件，由微縮導覽與收藏櫃依天色開關
  const nightNodes = group.userData.motions.filter(({ motion }) => motion.night).map(({ node }) => node)
  const sky = fireworks && createFireworks(kit, fireworks.key, fireworks)
  if (sky) {
    sky.points.position.y = fireworks.lift
    group.add(sky.points)
  }
  const lights = club && createClubLights(kit, club)
  if (lights) {
    lights.object.position.y = club.lift
    group.add(lights.object)
  }
  if (sky || lights || nightNodes.length) {
    group.userData.nightShow = {
      update(now) {
        sky?.update(now)
        lights?.update(now)
      },
      // still：減少動態效果時不放煙火，夜店燈光停在同一個畫面
      setStrength(strength, still = false) {
        sky?.setStrength(still ? 0 : strength)
        lights?.setStrength(strength)
        for (const node of nightNodes) {
          node.visible = strength > 0.01
          if (node.visible) fade(node, strength)
        }
      },
    }
  }
  if (plate) {
    const label = new Mesh(plate.geometry, plate.material)
    label.position.set(...plate.position)
    group.add(label)
  }
  group.scale.setScalar(fit) // 場景依武康大樓的比例等比放大（plinth 的 scale）
  group.userData.ownBase = ownBase // 自帶底座：場景不再畫站點的圓形底座
  return group
}
