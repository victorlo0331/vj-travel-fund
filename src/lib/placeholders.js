// 微縮導覽框的占位模型：只用 three 內建幾何＋圓角方塊組成，做出陶瓷／軟膠玩具質感
// - 材質分層：釉面（屋頂、球體）、軟膠（牆面）、玫瑰金屬（點綴）、薄紫玻璃（窗格、帷幕）
// - 每個模型依材質合併成少數幾個網格（手機繪製次數少），再加一層反面外擴的細描邊
// - 每個模型底部在 y = 0、占地約 2.2 × 2.2；同一種模型在場景中只烘焙一次（createKit 快取），卸載時一次釋放
// - 機場、豫園、東方明珠、陸家嘴、飯店、遊樂園為自帶底座與名牌的微縮場景（dioramas.js）
import { CanvasTexture, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three'
import { DIORAMAS } from './dioramas.js'
import { createFireworks } from './fireworks.js'
import { awning, bake, ball, builder, cone, cyl, ring, rbox, tree } from './modelParts.js'
export { SWATCHES, createKit, puck } from './modelParts.js'

// ---------- 類別通用 ----------

// 商圈購物：粉色店面、展示櫥窗、條紋遮陽棚、招牌、購物袋與禮物盒
function catShop(b) {
  b.add(rbox(1.42, 1.0, 0.8), 'pinkSoft', [-0.15, 0.5, -0.3])
  b.add(rbox(1.5, 0.1, 0.88, 0.04), 'pinkDeep', [-0.15, 1.05, -0.3])
  b.add(rbox(1.0, 0.24, 0.06, 0.03), 'rose', [-0.15, 1.25, 0.05])
  for (const x of [-0.45, -0.15, 0.15]) b.add(ball(0.035, 8, 6), 'white', [x, 1.25, 0.09])
  for (const x of [-0.58, 0.28]) {
    b.add(rbox(0.42, 0.4, 0.04, 0.02), 'glass', [x, 0.42, 0.11])
    b.add(rbox(0.46, 0.04, 0.08, 0.015), 'white', [x, 0.2, 0.13])
  }
  b.add(rbox(0.26, 0.52, 0.04, 0.02), 'gold', [-0.15, 0.27, 0.11])
  awning(b, [-0.15, 0.84, 0.3], 1.4, 7)
  b.add(rbox(0.32, 0.38, 0.16, 0.03), 'berry', [0.76, 0.19, 0.6])
  b.add(ring(0.09, 0.018, Math.PI), 'gold', [0.76, 0.38, 0.6])
  b.add(rbox(0.26, 0.32, 0.14, 0.03), 'pink', [0.5, 0.16, 0.78], [0, 0.45, 0])
  b.add(ring(0.075, 0.016, Math.PI), 'gold', [0.5, 0.32, 0.78], [0, 0.45, 0])
  b.add(rbox(0.26, 0.22, 0.26, 0.03), 'white', [0.92, 0.11, 0.24])
  b.add(rbox(0.27, 0.23, 0.05, 0.01), 'rose', [0.92, 0.11, 0.24])
  b.add(rbox(0.05, 0.23, 0.27, 0.01), 'rose', [0.92, 0.11, 0.24])
}

// 寄放行李：圓角行李箱（直條紋、提把、拉桿、輪子、貼紙、吊牌）
function catLuggage(b) {
  b.add(rbox(0.9, 1.15, 0.5, 0.1), 'pink', [0, 0.7, 0])
  for (const x of [-0.22, 0.22]) b.add(rbox(0.05, 1.08, 0.52, 0.02), 'pinkDeep', [x, 0.7, 0])
  b.add(ring(0.16, 0.035, Math.PI), 'gold', [0, 1.28, 0])
  for (const x of [-0.12, 0.12]) b.add(cyl(0.02, 0.02, 0.4, 8), 'gold', [x, 1.45, -0.2])
  b.add(rbox(0.3, 0.05, 0.05, 0.02), 'gold', [0, 1.66, -0.2])
  for (const x of [-0.34, 0.34]) for (const z of [-0.16, 0.16]) b.add(cyl(0.065, 0.065, 0.06, 14), 'creamDeep', [x, 0.07, z], [Math.PI / 2, 0, 0])
  b.add(cyl(0.12, 0.12, 0.02, 20), 'berry', [0.08, 0.9, 0.26], [Math.PI / 2, 0, 0])
  b.add(cyl(0.08, 0.08, 0.02, 18), 'white', [-0.06, 0.5, 0.26], [Math.PI / 2, 0, 0])
  b.add(rbox(0.13, 0.18, 0.02, 0.02), 'cream', [0.38, 1.05, 0.27], [0, 0, 0.2])
}

// 其他景點：三層小塔（翹簷＋寶頂）、小樹、長椅
function catDefault(b) {
  const x = -0.3
  b.add(rbox(0.9, 0.14, 0.9), 'stone', [x, 0.07, 0])
  const tiers = [[0.66, 0.42, 0.14], [0.48, 0.32, 0.72], [0.34, 0.26, 1.2]]
  for (const [w, h, y] of tiers) {
    b.add(rbox(w, h, w), 'cream', [x, y + h / 2, 0])
    b.add(rbox(w * 0.5, h * 0.5, 0.03, 0.01), 'glassPink', [x, y + h / 2, w / 2])
    b.add(cone(w * 1.0, 0.24, 4), 'pinkDeep', [x, y + h + 0.1, 0], [0, Math.PI / 4, 0])
  }
  b.add(cyl(0.025, 0.04, 0.3, 8), 'gold', [x, 1.85, 0])
  b.add(ball(0.05), 'berry', [x, 2.02, 0])
  tree(b, [0.62, -0.25], 0.95)
  b.add(rbox(0.5, 0.05, 0.16, 0.02), 'pink', [0.55, 0.22, 0.6])
  b.add(rbox(0.5, 0.16, 0.04, 0.02), 'pink', [0.55, 0.33, 0.52])
  for (const sx of [-0.2, 0.2]) b.add(cyl(0.02, 0.02, 0.2, 6), 'gold', [0.55 + sx, 0.1, 0.6])
}

// 地標：airport、airport_pvg、garden、tower、skyline 與 cat_hotel、cat_park 為微縮場景（dioramas.js）；其餘類別為簡易模型
export const PLACEHOLDERS = {
  ...DIORAMAS,
  cat_shop: catShop,
  cat_luggage: catLuggage,
  cat_default: catDefault,
}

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
export const PAD_SIZE = 2.5
// 模型在畫面上的占地邊長：排站點時先問（同一種只烘焙一次，之後建立模型時直接沿用）
export function footprintOf(kit, type) {
  const key = PLACEHOLDERS[type] ? type : 'cat_default'
  if (!kit.baked.has(key)) buildPlaceholder(kit, key)
  return kit.baked.get(key).size
}

// 建立一個占位模型（同一種只烘焙一次，之後共用幾何）
const FLAT_GROUND = new Set(['tarmac', 'grass', 'lawn', 'joint', 'shade', 'parkLawn', 'parkStreet', 'reefWater', 'canLake', 'aurora'])
export function buildPlaceholder(kit, type) {
  const key = PLACEHOLDERS[type] ? type : 'cat_default'
  if (!kit.baked.has(key)) {
    const b = builder()
    PLACEHOLDERS[key](b)
    const rigs = b.rigs.map(({ pivot, motion, parts }) => ({ pivot, motion, ...bake(kit, parts) }))
    kit.baked.set(key, { ...bake(kit, b.parts), rigs, plate: b.plate && plateOf(kit, b.plate), ownBase: Boolean(b.ownBase), fit: b.fit ?? 1, size: b.size ?? PAD_SIZE, soft: b.outline === 'soft', fireworks: b.fireworks })
  }
  const { meshes, outline, rigs, plate, ownBase, fit, size, soft, fireworks } = kit.baked.get(key)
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
    if (motion.hidden) node.visible = false // 平常不出現的列車：有鐵軌相連時才由微縮導覽打開（車站場景）
    fill(node, parts, line)
    group.add(node)
    return { node, motion }
  })
  // 夜間煙火：由微縮導覽依天色開關
  if (fireworks) {
    const show = createFireworks(kit, fireworks.key, fireworks)
    show.points.position.y = fireworks.lift
    group.add(show.points)
    group.userData.fireworks = show
  }
  if (plate) {
    const label = new Mesh(plate.geometry, plate.material)
    label.position.set(...plate.position)
    group.add(label)
  }
  group.scale.setScalar(fit) // 場景依武康大樓的比例等比放大（plinth 的 scale）
  group.userData.size = size // 畫面上的占地邊長（微縮導覽依此排站距、光圈與風景留白）
  group.userData.ownBase = ownBase // 自帶底座：場景不再畫站點的圓形底座
  return group
}
