// 微縮導覽框的占位模型：只用 three 內建幾何＋圓角方塊組成，做出陶瓷／軟膠玩具質感
// - 材質分層：釉面（屋頂、球體）、軟膠（牆面）、玫瑰金屬（點綴）、薄紫玻璃（窗格、帷幕）
// - 每個模型依材質合併成少數幾個網格（手機繪製次數少），再加一層反面外擴的細描邊
// - 每個模型底部在 y = 0、占地約 2.2 × 2.2；同一種模型在場景中只烘焙一次（createKit 快取），卸載時一次釋放
// - 機場、豫園、東方明珠、陸家嘴、飯店、遊樂園為自帶底座與名牌的微縮場景（dioramas.js）
import { CanvasTexture, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three'
import { DIORAMAS } from './dioramas.js'
import { awning, bake, ball, builder, capsule, cone, cyl, dome, ring, rbox, tree } from './modelParts.js'
export { SWATCHES, createKit, puck } from './modelParts.js'

// ---------- 類別通用 ----------

// 餐飲：小店面、條紋遮雨棚、招牌與燈籠、戶外桌椅與陽傘
function catFood(b) {
  b.add(rbox(1.3, 0.9, 0.8), 'cream', [-0.2, 0.45, -0.38])
  b.add(rbox(1.42, 0.12, 0.92, 0.04), 'pinkDeep', [-0.2, 0.96, -0.38])
  b.add(rbox(0.82, 0.24, 0.06, 0.03), 'rose', [-0.2, 1.14, 0.0])
  b.add(dome(0.07), 'white', [-0.2, 1.17, 0.04], [Math.PI / 2, 0, 0])
  b.add(rbox(0.5, 0.42, 0.04, 0.02), 'glass', [-0.45, 0.44, 0.03])
  b.add(rbox(0.28, 0.52, 0.04, 0.02), 'gold', [0.13, 0.28, 0.03])
  awning(b, [-0.2, 0.8, 0.2], 1.32)
  for (const x of [-0.82, 0.42]) {
    b.add(cyl(0.008, 0.008, 0.12, 4), 'gold', [x, 0.86, 0.12], [0, 0, 0], 1, false)
    b.add(ball(0.06, 12, 10), 'berry', [x, 0.76, 0.12], [0, 0, 0], [1, 1.25, 1])
  }
  // 戶外桌椅與陽傘
  const [tx, tz] = [0.55, 0.6]
  b.add(cyl(0.035, 0.07, 0.42, 10), 'creamDeep', [tx, 0.21, tz])
  b.add(cyl(0.3, 0.3, 0.05, 24), 'white', [tx, 0.44, tz])
  b.add(dome(0.07), 'pink', [tx - 0.08, 0.53, tz])
  b.add(cyl(0.018, 0.018, 0.82, 6), 'gold', [tx, 0.86, tz])
  b.add(cone(0.5, 0.2, 16), 'pinkDeep', [tx, 1.24, tz])
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2
    b.add(ball(0.04, 8, 6), i % 2 ? 'white' : 'pinkDeep', [tx + Math.cos(angle) * 0.48, 1.12, tz + Math.sin(angle) * 0.48])
  }
  for (const [cx, cz, ry] of [[tx - 0.4, tz + 0.05, Math.PI / 2], [tx + 0.4, tz - 0.05, -Math.PI / 2]]) {
    b.add(cyl(0.02, 0.03, 0.24, 8), 'gold', [cx, 0.12, cz])
    b.add(rbox(0.22, 0.05, 0.22, 0.02), 'pink', [cx, 0.26, cz])
    b.add(rbox(0.22, 0.24, 0.04, 0.02), 'pink', [cx + (ry > 0 ? -0.1 : 0.1), 0.4, cz], [0, ry, 0])
  }
}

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

// 交通站：圓角月台、雨棚與柱子、時鐘、子彈列車（車窗＋腰帶）、站牌
function catTransit(b) {
  b.add(rbox(2.0, 0.16, 0.95), 'stone', [0, 0.08, 0])
  b.add(rbox(2.02, 0.02, 0.08, 0.01), 'pinkDeep', [0, 0.17, 0.42], [0, 0, 0], 1, false)
  for (const x of [-0.8, 0, 0.8]) b.add(cyl(0.035, 0.04, 1.06, 10), 'gold', [x, 0.69, -0.32])
  b.add(rbox(1.96, 0.07, 0.56, 0.03), 'pinkDeep', [0, 1.24, -0.18], [0.12, 0, 0])
  b.add(cyl(0.11, 0.11, 0.04, 20), 'white', [0, 1.06, -0.3], [Math.PI / 2, 0, 0])
  // 子彈列車：點一下開出月台、再從另一側進站停好
  const train = b.rig([0, 0.42, 0.12], { type: 'train', dir: [1, 0], distance: 2.2 })
  train.add(capsule(0.22, 1.25), 'white', [0, 0, 0], [0, 0, Math.PI / 2])
  train.add(rbox(1.5, 0.05, 0.45, 0.02), 'pink', [0, -0.08, 0])
  for (let i = -2; i <= 2; i += 1) train.add(rbox(0.16, 0.12, 0.02, 0.01), 'glass', [i * 0.24, 0.08, 0.21])
  train.add(rbox(0.08, 0.1, 0.02, 0.01), 'glass', [0.78, 0.06, 0.18], [0, 0.6, 0])
  b.add(cyl(0.018, 0.018, 0.7, 6), 'gold', [-0.86, 0.5, 0.36])
  b.add(rbox(0.32, 0.16, 0.04, 0.02), 'rose', [-0.86, 0.86, 0.36])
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
  cat_food: catFood,
  cat_shop: catShop,
  cat_transit: catTransit,
  cat_luggage: catLuggage,
  cat_default: catDefault,
}

// 微縮場景的名牌：把文字畫成貼圖貼在底座前方的名牌上（同一個名稱只畫一次）
function plateOf(kit, { text, width, height, position }) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = Math.round((512 * height) / width)
  const context = canvas.getContext('2d')
  context.fillStyle = '#FFF3E6'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#9E5F68'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  let size = canvas.height * 0.62
  const font = (px) => `600 ${px}px "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif`
  context.font = font(size)
  while (context.measureText(text).width > canvas.width * 0.86 && size > 12) context.font = font((size -= 2))
  context.fillText(text, canvas.width / 2, canvas.height / 2 + size * 0.04)
  const texture = kit.own(new CanvasTexture(canvas))
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return {
    geometry: kit.own(new PlaneGeometry(width, height)),
    material: kit.own(new MeshBasicMaterial({ map: texture, toneMapped: false })),
    position,
  }
}

// 建立一個占位模型（同一種只烘焙一次，之後共用幾何）
export function buildPlaceholder(kit, type) {
  const key = PLACEHOLDERS[type] ? type : 'cat_default'
  if (!kit.baked.has(key)) {
    const b = builder()
    PLACEHOLDERS[key](b)
    const rigs = b.rigs.map(({ pivot, motion, parts }) => ({ pivot, motion, ...bake(kit, parts) }))
    kit.baked.set(key, { ...bake(kit, b.parts), rigs, plate: b.plate && plateOf(kit, b.plate), ownBase: Boolean(b.ownBase) })
  }
  const { meshes, outline, rigs, plate, ownBase } = kit.baked.get(key)
  const group = new Group()
  const fill = (target, list, line) => {
    for (const { geometry, material } of list) {
      const mesh = new Mesh(geometry, material)
      mesh.castShadow = true
      mesh.receiveShadow = true
      target.add(mesh)
    }
    if (line) target.add(new Mesh(line, kit.outline()))
  }
  fill(group, meshes, outline)
  // 會動的零件：各自一個小群組，放在支點上（motions.js 的 applyMotion 依播放進度移動）
  group.userData.motions = rigs.map(({ pivot, motion, meshes: parts, outline: line }) => {
    const node = new Group()
    node.position.set(...pivot)
    node.userData.pivot = pivot
    fill(node, parts, line)
    group.add(node)
    return { node, motion }
  })
  if (plate) {
    const label = new Mesh(plate.geometry, plate.material)
    label.position.set(...plate.position)
    group.add(label)
  }
  group.userData.ownBase = ownBase // 自帶底座：場景不再畫站點的圓形底座
  return group
}
