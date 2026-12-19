// 微縮導覽框的低多邊形占位模型：只用 three 內建幾何組成，啞光粉＋暖奶油的陶瓷／軟膠玩具質感
// 每個模型底部在 y = 0、占地約 2.2 × 2.2；同一個場景共用 geometry 與 material（createKit），卸載時一次釋放
import {
  BoxGeometry,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
} from 'three'

export const PALETTE = {
  pink: '#F4B6C6',
  pinkDeep: '#E58FA6',
  pinkSoft: '#FBD3DD',
  cream: '#FFF1E0',
  creamDeep: '#F6DFC6',
  roseGold: '#D9A79C',
  berry: '#B83358',
  white: '#FFFBF8',
}

export function createKit() {
  const geometries = new Map()
  const materials = new Map()
  const owned = []
  const geometry = (key, make) => {
    if (!geometries.has(key)) {
      const created = make()
      geometries.set(key, created)
      owned.push(created)
    }
    return geometries.get(key)
  }
  const material = (color) => {
    if (!materials.has(color)) {
      const created = new MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, flatShading: true })
      materials.set(color, created)
      owned.push(created)
    }
    return materials.get(color)
  }
  return {
    geometry,
    material,
    // 場景自己建立的其他資源（底板、小路、陰影貼圖）也交給 kit 一起釋放
    own: (resource) => (owned.push(resource), resource),
    dispose: () => owned.forEach((resource) => resource.dispose()),
  }
}

// 放一個零件：kit、幾何 key 與建立函式、顏色、位置、旋轉
function part(kit, group, [key, make], color, [x = 0, y = 0, z = 0] = [], [rx = 0, ry = 0, rz = 0] = []) {
  const mesh = new Mesh(kit.geometry(key, make), kit.material(color))
  mesh.position.set(x, y, z)
  mesh.rotation.set(rx, ry, rz)
  group.add(mesh)
  return mesh
}

const box = (w, h, d) => [`box:${w}:${h}:${d}`, () => new BoxGeometry(w, h, d)]
const cylinder = (top, bottom, h, segments = 8) => [`cyl:${top}:${bottom}:${h}:${segments}`, () => new CylinderGeometry(top, bottom, h, segments)]
const cone = (r, h, segments = 4) => [`cone:${r}:${h}:${segments}`, () => new ConeGeometry(r, h, segments)]
const ball = (r, detail = 1) => [`ico:${r}:${detail}`, () => new IcosahedronGeometry(r, detail)]
const capsule = (r, length) => [`cap:${r}:${length}`, () => new CapsuleGeometry(r, length, 3, 8)]
const torus = (r, tube, arc = Math.PI * 2) => [`torus:${r}:${tube}:${arc}`, () => new TorusGeometry(r, tube, 6, 16, arc)]
// 半圓拱橋：沿 x 方向拱起、z 方向為橋面寬度
const arch = (r, width) => [
  `arch:${r}:${width}`,
  () => new CylinderGeometry(r, r, width, 10, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2),
]
const bowl = (r) => [`bowl:${r}`, () => new SphereGeometry(r, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)]

const { pink, pinkDeep, pinkSoft, cream, creamDeep, roseGold, berry, white } = PALETTE

// 機場：扁長航廈＋塔台＋小飛機
function airport(kit, g) {
  part(kit, g, box(2.1, 0.5, 0.95), cream, [0, 0.25, -0.15])
  part(kit, g, box(2.25, 0.12, 1.08), pink, [0, 0.56, -0.15])
  part(kit, g, box(1.6, 0.18, 0.02), roseGold, [0, 0.3, 0.33])
  part(kit, g, cylinder(0.12, 0.16, 1.4), pink, [0.85, 0.7, -0.45])
  part(kit, g, cylinder(0.3, 0.22, 0.26, 8), roseGold, [0.85, 1.48, -0.45])
  part(kit, g, cone(0.32, 0.2, 8), pinkDeep, [0.85, 1.71, -0.45])
  part(kit, g, capsule(0.13, 0.85), white, [-0.25, 0.3, 0.85], [0, 0, Math.PI / 2])
  part(kit, g, box(0.32, 0.04, 1.1), pinkDeep, [-0.2, 0.3, 0.85])
  part(kit, g, box(0.18, 0.3, 0.04), pinkDeep, [-0.8, 0.46, 0.85])
}

// 豫園：石台、廳堂、兩層翹簷屋頂、小池與半圓拱橋
function garden(kit, g) {
  part(kit, g, box(1.9, 0.22, 1.3), creamDeep, [0, 0.11, -0.2])
  part(kit, g, box(1.2, 0.55, 0.75), cream, [0, 0.5, -0.25])
  part(kit, g, box(0.24, 0.32, 0.04), roseGold, [0, 0.38, 0.13])
  part(kit, g, cone(1.0, 0.7), pink, [0, 1.12, -0.25], [0, Math.PI / 4, 0]).scale.set(1.2, 1, 0.82)
  part(kit, g, box(0.5, 0.28, 0.42), cream, [0, 1.5, -0.25])
  part(kit, g, cone(0.6, 0.55), pinkDeep, [0, 1.9, -0.25], [0, Math.PI / 4, 0]).scale.set(1.15, 1, 0.85)
  part(kit, g, ball(0.08, 0), roseGold, [0, 2.2, -0.25])
  part(kit, g, cylinder(0.55, 0.55, 0.04, 12), pinkSoft, [0.1, 0.02, 0.78])
  part(kit, g, arch(0.42, 0.34), roseGold, [0.1, 0.02, 0.78]).scale.set(1, 0.55, 1)
}

// 東方明珠：三支腳、細塔身、上下兩顆球與尖頂
function tower(kit, g) {
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2
    part(kit, g, cylinder(0.06, 0.09, 1.1, 6), cream, [Math.cos(angle) * 0.32, 0.5, Math.sin(angle) * 0.32], [Math.sin(angle) * 0.3, 0, -Math.cos(angle) * 0.3])
  }
  part(kit, g, cylinder(0.08, 0.1, 2.5, 6), cream, [0, 1.6, 0])
  part(kit, g, ball(0.45), pink, [0, 1.0, 0])
  part(kit, g, ball(0.3), pinkDeep, [0, 2.2, 0])
  part(kit, g, ball(0.13, 0), roseGold, [0, 2.75, 0])
  part(kit, g, cylinder(0.02, 0.05, 0.65, 5), roseGold, [0, 3.15, 0])
}

// 陸家嘴：三棟高低不同的大樓，其中一棟上窄下寬
function skyline(kit, g) {
  part(kit, g, cylinder(0.14, 0.36, 3.0, 4), pink, [0.45, 1.5, -0.2], [0, Math.PI / 4, 0])
  part(kit, g, box(0.5, 2.4, 0.5), pinkDeep, [-0.35, 1.2, -0.35])
  part(kit, g, box(0.22, 0.25, 0.22), roseGold, [-0.35, 2.52, -0.35])
  part(kit, g, box(0.55, 1.6, 0.5), cream, [-0.15, 0.8, 0.5])
  part(kit, g, box(0.6, 0.8, 0.55), creamDeep, [0.65, 0.4, 0.6])
}

// 類別・住宿：奶油色小樓、粉色屋頂、玫瑰金門
function catHotel(kit, g) {
  part(kit, g, box(1.2, 1.2, 0.9), cream, [0, 0.6, 0])
  part(kit, g, cone(0.95, 0.5), pink, [0, 1.45, 0], [0, Math.PI / 4, 0]).scale.set(1, 1, 0.75)
  part(kit, g, box(0.3, 0.45, 0.04), roseGold, [0, 0.23, 0.46])
  for (const x of [-0.35, 0.35]) part(kit, g, box(0.22, 0.22, 0.04), pinkSoft, [x, 0.8, 0.46])
}

// 類別・餐廳：小圓桌上一碗麵與筷子
function catFood(kit, g) {
  part(kit, g, cylinder(0.75, 0.75, 0.12, 12), cream, [0, 0.5, 0])
  part(kit, g, cylinder(0.12, 0.16, 0.45, 8), creamDeep, [0, 0.22, 0])
  part(kit, g, bowl(0.42), pink, [0, 0.98, 0])
  part(kit, g, cylinder(0.4, 0.4, 0.03, 10), creamDeep, [0, 0.96, 0])
  part(kit, g, cylinder(0.025, 0.025, 0.9, 5), roseGold, [0.12, 1.15, 0.05], [0, 0, 0.9])
  part(kit, g, cylinder(0.025, 0.025, 0.9, 5), roseGold, [0.12, 1.15, -0.06], [0, 0, 0.95])
}

// 類別・交通站：月台與一節膠囊列車
function catTransit(kit, g) {
  part(kit, g, box(2.0, 0.18, 0.9), creamDeep, [0, 0.09, 0])
  part(kit, g, capsule(0.3, 1.2), pink, [0, 0.5, 0], [0, 0, Math.PI / 2])
  part(kit, g, box(1.3, 0.16, 0.62), cream, [0, 0.58, 0])
  part(kit, g, box(1.9, 0.06, 1.0), pinkDeep, [0, 1.25, -0.6])
  for (const x of [-0.85, 0.85]) part(kit, g, cylinder(0.05, 0.05, 1.2, 6), roseGold, [x, 0.65, -0.6])
}

// 類別・寄放行李：粉色行李箱
function catLuggage(kit, g) {
  part(kit, g, box(0.95, 1.2, 0.5), pink, [0, 0.68, 0])
  part(kit, g, box(0.97, 0.12, 0.52), pinkDeep, [0, 0.9, 0])
  part(kit, g, torus(0.2, 0.05, Math.PI), roseGold, [0, 1.28, 0])
  for (const x of [-0.32, 0.32]) part(kit, g, cylinder(0.07, 0.07, 0.08, 8), cream, [x, 0.05, 0], [Math.PI / 2, 0, 0])
}

// 類別・其他景點：三層小塔＋一棵粉樹
function catDefault(kit, g) {
  part(kit, g, box(0.8, 0.5, 0.8), cream, [-0.25, 0.25, 0])
  part(kit, g, cone(0.75, 0.35), pink, [-0.25, 0.67, 0], [0, Math.PI / 4, 0])
  part(kit, g, box(0.5, 0.35, 0.5), cream, [-0.25, 1.0, 0])
  part(kit, g, cone(0.55, 0.3), pinkDeep, [-0.25, 1.32, 0], [0, Math.PI / 4, 0])
  part(kit, g, cylinder(0.02, 0.04, 0.35, 5), roseGold, [-0.25, 1.62, 0])
  part(kit, g, cylinder(0.06, 0.08, 0.5, 6), creamDeep, [0.65, 0.25, 0.3])
  part(kit, g, ball(0.38, 0), pinkSoft, [0.65, 0.72, 0.3])
  part(kit, g, ball(0.1, 0), berry, [0.75, 0.95, 0.5])
}

// 類別・遊樂園：小摩天輪＋旋轉木馬
function catPark(kit, g) {
  const [cx, cy, cz] = [-0.3, 1.25, -0.15]
  part(kit, g, cylinder(0.05, 0.07, 1.35, 6), cream, [cx - 0.36, 0.62, cz], [0, 0, -0.28])
  part(kit, g, cylinder(0.05, 0.07, 1.35, 6), cream, [cx + 0.36, 0.62, cz], [0, 0, 0.28])
  part(kit, g, torus(0.85, 0.05), pink, [cx, cy, cz])
  for (let i = 0; i < 4; i += 1) part(kit, g, box(1.7, 0.035, 0.035), creamDeep, [cx, cy, cz], [0, 0, (i * Math.PI) / 4])
  part(kit, g, ball(0.12, 0), roseGold, [cx, cy, cz])
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2
    part(kit, g, ball(0.13, 0), i % 2 ? pinkDeep : pinkSoft, [cx + Math.cos(angle) * 0.85, cy + Math.sin(angle) * 0.85, cz])
  }
  part(kit, g, cylinder(0.45, 0.5, 0.12, 12), cream, [0.68, 0.06, 0.62])
  part(kit, g, cylinder(0.04, 0.04, 0.55, 6), roseGold, [0.68, 0.39, 0.62])
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2
    part(kit, g, cylinder(0.02, 0.02, 0.55, 5), roseGold, [0.68 + Math.cos(angle) * 0.32, 0.39, 0.62 + Math.sin(angle) * 0.32])
    part(kit, g, ball(0.09, 0), pinkSoft, [0.68 + Math.cos(angle) * 0.32, 0.3, 0.62 + Math.sin(angle) * 0.32])
  }
  part(kit, g, cone(0.55, 0.35, 12), pinkDeep, [0.68, 0.84, 0.62])
  part(kit, g, ball(0.07, 0), roseGold, [0.68, 1.06, 0.62])
}

// 類別・商圈購物：條紋遮陽棚小店面＋購物袋
function catShop(kit, g) {
  part(kit, g, box(1.4, 0.9, 0.8), cream, [-0.15, 0.45, -0.2])
  part(kit, g, box(1.5, 0.1, 0.9), pinkDeep, [-0.15, 0.95, -0.2])
  part(kit, g, box(1.0, 0.26, 0.06), pink, [-0.15, 1.15, 0.1])
  part(kit, g, box(0.3, 0.5, 0.04), roseGold, [-0.45, 0.25, 0.21])
  part(kit, g, box(0.5, 0.32, 0.04), pinkSoft, [0.15, 0.48, 0.21])
  for (let i = 0; i < 5; i += 1)
    part(kit, g, box(0.3, 0.04, 0.42), i % 2 ? white : pink, [-0.75 + i * 0.3, 0.78, 0.38], [0.45, 0, 0])
  part(kit, g, box(0.36, 0.42, 0.18), pinkDeep, [0.8, 0.21, 0.62])
  part(kit, g, torus(0.1, 0.025, Math.PI), roseGold, [0.8, 0.42, 0.62])
  part(kit, g, box(0.28, 0.32, 0.14), pinkSoft, [0.5, 0.16, 0.78], [0, 0.4, 0])
}

// 地標：airport、garden、tower、skyline；類別：cat_*（與 modelRegistry 的 categories 對應）
export const PLACEHOLDERS = {
  airport,
  garden,
  tower,
  skyline,
  cat_hotel: catHotel,
  cat_food: catFood,
  cat_park: catPark,
  cat_shop: catShop,
  cat_transit: catTransit,
  cat_luggage: catLuggage,
  cat_default: catDefault,
}

export function buildPlaceholder(kit, type) {
  const group = new Group()
  ;(PLACEHOLDERS[type] ?? catDefault)(kit, group)
  return group
}
