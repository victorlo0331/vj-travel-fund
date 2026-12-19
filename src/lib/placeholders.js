// 微縮導覽框的占位模型：只用 three 內建幾何＋圓角方塊組成，做出陶瓷／軟膠玩具質感
// - 材質分層：釉面（屋頂、球體）、軟膠（牆面）、玫瑰金屬（點綴）、薄紫玻璃（窗格、帷幕）
// - 每個模型依材質合併成少數幾個網格（手機繪製次數少），再加一層反面外擴的細描邊
// - 每個模型底部在 y = 0、占地約 2.2 × 2.2；同一種模型在場景中只烘焙一次（createKit 快取），卸載時一次釋放
import {
  BackSide,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  Quaternion,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// ---------- 材質 ----------
const FINISHES = {
  matte: { roughness: 0.78, sheen: 0.5, sheenColor: new Color('#FFE6EE'), sheenRoughness: 0.7 },
  satin: { roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.35 },
  glaze: { roughness: 0.34, clearcoat: 0.8, clearcoatRoughness: 0.18 },
  metal: { roughness: 0.3, metalness: 0.7 },
  glass: { roughness: 0.06, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.5 },
}

// 色票：[顏色, 質感]
export const SWATCHES = {
  cream: ['#FFF3E6', 'matte'],
  creamDeep: ['#F3D8C3', 'matte'],
  stone: ['#F0DED3', 'matte'],
  pink: ['#F5B5C8', 'satin'],
  pinkSoft: ['#FCD6E1', 'matte'],
  pinkDeep: ['#E8879F', 'glaze'],
  rose: ['#D8668A', 'glaze'],
  berry: ['#C2456D', 'glaze'],
  gold: ['#E2AE98', 'metal'],
  white: ['#FFFCFA', 'satin'],
  glass: ['#E6DBFF', 'glass'],
  glassPink: ['#F6CFE0', 'glass'],
  water: ['#EBD3F2', 'glass'],
  leaf: ['#F3A6BF', 'matte'],
  boardTop: ['#FFF1E4', 'matte'],
  boardSide: ['#F6C3D2', 'satin'],
  path: ['#F7D7CF', 'matte'],
  ring: ['#E8879F', 'glaze'],
}

const OUTLINE_COLOR = '#C47F95'
const OUTLINE_WIDTH = 0.016

// 反面外擴描邊：沿法線推出一點點、只畫背面，模型周圍就有一圈細線
function outlineMaterial() {
  const material = new MeshBasicMaterial({ color: OUTLINE_COLOR, side: BackSide })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normal * ${OUTLINE_WIDTH.toFixed(3)};`)
  }
  return material
}

export function createKit() {
  const materials = new Map()
  const baked = new Map()
  const owned = []
  const own = (resource) => (owned.push(resource), resource)
  const material = (token) => {
    if (!materials.has(token)) {
      const [color, finish] = SWATCHES[token] ?? SWATCHES.cream
      materials.set(token, own(new MeshPhysicalMaterial({ color, ...FINISHES[finish] })))
    }
    return materials.get(token)
  }
  let outline = null
  return {
    material,
    outline: () => (outline ??= own(outlineMaterial())),
    baked,
    own,
    dispose: () => owned.forEach((resource) => resource.dispose()),
  }
}

// ---------- 幾何零件 ----------
const rbox = (w, h, d, r = Math.min(w, h, d, 0.4) * 0.22) => new RoundedBoxGeometry(w, h, d, 2, r)
const cyl = (top, bottom, h, segments = 20) => new CylinderGeometry(top, bottom, h, segments)
const cone = (r, h, segments = 4) => new ConeGeometry(r, h, segments)
const ball = (r, w = 18, h = 12) => new SphereGeometry(r, w, h)
const ring = (r, tube, arc = Math.PI * 2) => new TorusGeometry(r, tube, 8, 32, arc)
const capsule = (r, length) => new CapsuleGeometry(r, length, 4, 12)
const dome = (r) => new SphereGeometry(r, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2) // 下半球（碗）
// 半圓筒：沿 x 方向延伸、往上拱（拱頂屋頂、拱橋）
const vault = (r, length) => new CylinderGeometry(r, r, length, 20, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).rotateY(Math.PI / 2)
// 圓角圓盤（車站月台、底座）
export function puck(radius, height, fillet = 0.05) {
  const f = Math.min(fillet, height / 2)
  const points = [new Vector2(0, 0), new Vector2(radius - f, 0)]
  for (let i = 0; i <= 6; i += 1) {
    const angle = -Math.PI / 2 + (i / 6) * Math.PI
    const y = i <= 3 ? f + Math.sin(angle) * f : height - f + Math.sin(angle) * f
    points.push(new Vector2(radius - f + Math.cos(angle) * f, i === 3 ? height / 2 : y))
  }
  points.push(new Vector2(radius - f, height), new Vector2(0, height))
  return new LatheGeometry(points, 40)
}

// 收集零件：add(幾何, 色票, 位置, 旋轉, 縮放)；strut(起點, 終點, 半徑, 色票) 畫兩點之間的柱子
function builder() {
  const parts = []
  const add = (geometry, token, [x = 0, y = 0, z = 0] = [], [rx = 0, ry = 0, rz = 0] = [], scale = 1, outline = true) => {
    const s = Array.isArray(scale) ? scale : [scale, scale, scale]
    const matrix = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(...s))
    parts.push({ geometry, token, matrix, outline })
  }
  const strut = (from, to, radius, token, outline = true) => {
    const a = new Vector3(...from)
    const b = new Vector3(...to)
    const direction = b.clone().sub(a)
    const length = direction.length()
    const matrix = new Matrix4().compose(
      a.clone().add(b).multiplyScalar(0.5),
      new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize()),
      new Vector3(1, 1, 1),
    )
    parts.push({ geometry: cyl(radius, radius, length, 10), token, matrix, outline })
  }
  return { add, strut, parts }
}

// 依材質合併成少數網格，另外合併一份給描邊用
function bake(kit, parts) {
  const byToken = new Map()
  const outlined = []
  const temporary = []
  for (const { geometry, token, matrix, outline } of parts) {
    const piece = geometry.index ? geometry.toNonIndexed() : geometry.clone()
    geometry.dispose()
    piece.applyMatrix4(matrix)
    for (const name of Object.keys(piece.attributes)) if (name !== 'position' && name !== 'normal') piece.deleteAttribute(name)
    temporary.push(piece)
    if (!byToken.has(token)) byToken.set(token, [])
    byToken.get(token).push(piece)
    if (outline) outlined.push(piece)
  }
  const meshes = [...byToken].map(([token, list]) => ({ geometry: kit.own(mergeGeometries(list)), material: kit.material(token) }))
  const outline = outlined.length ? kit.own(mergeGeometries(outlined)) : null
  temporary.forEach((piece) => piece.dispose())
  return { meshes, outline }
}

// 小盆栽／樹叢
function bush(b, [x, z], size = 1) {
  b.add(ball(0.16 * size), 'leaf', [x, 0.16 * size, z])
  b.add(ball(0.11 * size), 'leaf', [x + 0.1 * size, 0.24 * size, z + 0.05 * size])
  b.add(ball(0.09 * size), 'pinkSoft', [x - 0.08 * size, 0.27 * size, z - 0.04 * size])
}
// 粉色小樹
function tree(b, [x, z], size = 1) {
  b.add(cyl(0.05 * size, 0.07 * size, 0.45 * size, 10), 'creamDeep', [x, 0.22 * size, z])
  b.add(ball(0.26 * size), 'leaf', [x, 0.62 * size, z])
  b.add(ball(0.18 * size), 'leaf', [x + 0.16 * size, 0.52 * size, z + 0.08 * size])
  b.add(ball(0.15 * size), 'pinkSoft', [x - 0.13 * size, 0.78 * size, z - 0.05 * size])
}
// 條紋遮陽棚：寬 width、往前斜，前緣有扇貝小球
function awning(b, [x, y, z], width, stripes = 6) {
  const stripe = width / stripes
  for (let i = 0; i < stripes; i += 1) {
    const sx = x - width / 2 + stripe * (i + 0.5)
    b.add(rbox(stripe, 0.035, 0.42, 0.015), i % 2 ? 'white' : 'pinkDeep', [sx, y, z], [0.42, 0, 0])
    b.add(ball(0.055, 10, 8), i % 2 ? 'white' : 'pinkDeep', [sx, y - 0.1, z + 0.19])
  }
}

// ---------- 地標 ----------

// 機場：拱頂航廈＋玻璃帷幕、空橋、塔台、小飛機
function airport(b) {
  b.add(rbox(2.0, 0.46, 0.8), 'cream', [0, 0.23, -0.3])
  b.add(rbox(1.84, 0.3, 0.05, 0.02), 'glass', [0, 0.26, 0.11])
  for (let i = -3; i <= 3; i += 1) b.add(rbox(0.035, 0.32, 0.07, 0.012), 'white', [i * 0.27, 0.26, 0.13])
  b.add(vault(0.48, 2.12), 'pinkDeep', [0, 0.44, -0.3], [0, 0, 0], [1, 0.38, 0.9])
  b.add(rbox(2.16, 0.06, 0.92, 0.03), 'pink', [0, 0.46, -0.3])
  b.add(rbox(0.14, 0.13, 0.5, 0.05), 'creamDeep', [0.45, 0.3, 0.38])
  // 塔台
  b.add(cyl(0.1, 0.15, 1.35, 16), 'cream', [0.78, 0.68, -0.62])
  b.add(cyl(0.2, 0.15, 0.1, 16), 'pink', [0.78, 1.38, -0.62])
  b.add(cyl(0.29, 0.22, 0.22, 16), 'glass', [0.78, 1.54, -0.62])
  b.add(cyl(0.33, 0.33, 0.06, 20), 'pinkDeep', [0.78, 1.68, -0.62])
  b.add(cone(0.2, 0.14, 16), 'pinkDeep', [0.78, 1.78, -0.62])
  b.add(cyl(0.015, 0.02, 0.32, 6), 'gold', [0.78, 1.98, -0.62])
  b.add(ball(0.035), 'berry', [0.78, 2.15, -0.62])
  // 小飛機
  b.add(capsule(0.13, 0.95), 'white', [-0.3, 0.34, 0.82], [0, 0, Math.PI / 2])
  b.add(rbox(0.62, 0.035, 0.03, 0.01), 'glass', [-0.25, 0.39, 0.95])
  b.add(rbox(0.34, 0.035, 1.2, 0.015), 'pink', [-0.22, 0.31, 0.82])
  b.add(rbox(0.12, 0.03, 0.42, 0.012), 'pink', [-0.78, 0.38, 0.82])
  b.add(rbox(0.22, 0.3, 0.035, 0.015), 'pinkDeep', [-0.78, 0.52, 0.82], [0, 0, -0.35])
  for (const side of [-1, 1]) b.add(cyl(0.065, 0.065, 0.2, 14), 'gold', [-0.22, 0.24, 0.82 + side * 0.3], [0, 0, Math.PI / 2])
  b.add(rbox(0.9, 0.012, 0.06, 0.005), 'white', [-0.3, 0.004, 0.55], [0, 0, 0], 1, false)
}

// 豫園：石台與台階、朱粉柱、雙層翹簷、寶頂、池塘與九曲橋、假山與樹
function garden(b) {
  const [px, pz] = [-0.2, -0.32]
  b.add(rbox(1.6, 0.2, 1.05), 'stone', [px, 0.1, pz])
  b.add(rbox(0.5, 0.08, 0.22, 0.03), 'stone', [px, 0.04, pz + 0.6])
  b.add(rbox(1.0, 0.42, 0.06, 0.02), 'cream', [px, 0.41, pz - 0.3])
  for (const sx of [-0.45, 0.45]) for (const sz of [-0.25, 0.28]) b.add(cyl(0.045, 0.05, 0.56, 12), 'rose', [px + sx, 0.48, pz + sz])
  b.add(rbox(1.0, 0.08, 0.62, 0.03), 'gold', [px, 0.79, pz])
  // 下層屋簷＋四角翹起
  b.add(cone(1.02, 0.44, 4), 'pinkDeep', [px, 1.04, pz], [0, Math.PI / 4, 0], [1.05, 1, 0.78])
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cone(0.035, 0.13, 8), 'rose', [px + sx * 0.72, 0.86, pz + sz * 0.53], [sz * 0.55, 0, -sx * 0.55])
  b.add(rbox(0.56, 0.3, 0.42), 'cream', [px, 1.32, pz])
  for (const sx of [-0.15, 0.15]) b.add(rbox(0.12, 0.14, 0.03, 0.01), 'glassPink', [px + sx, 1.33, pz + 0.21])
  // 上層屋簷＋寶頂
  b.add(cone(0.64, 0.38, 4), 'pinkDeep', [px, 1.65, pz], [0, Math.PI / 4, 0], [1.1, 1, 0.85])
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cone(0.028, 0.1, 8), 'rose', [px + sx * 0.48, 1.49, pz + sz * 0.37], [sz * 0.55, 0, -sx * 0.55])
  b.add(cyl(0.03, 0.04, 0.16, 8), 'gold', [px, 1.9, pz])
  b.add(ball(0.065), 'gold', [px, 2.0, pz])
  // 池塘＋九曲橋
  b.add(puck(0.58, 0.03, 0.015), 'water', [0.32, 0.005, 0.66], [0, 0, 0], 1, false)
  const zig = [[0.0, 0.48, 0.6], [0.3, 0.68, -0.6], [0.6, 0.86, 0.6]]
  for (const [x, z, angle] of zig) {
    b.add(rbox(0.42, 0.045, 0.14, 0.015), 'stone', [x, 0.1, z], [0, angle, 0])
    b.add(cyl(0.015, 0.015, 0.1, 6), 'rose', [x, 0.16, z])
  }
  // 假山與樹
  b.add(ball(0.2, 8, 6), 'stone', [0.82, 0.15, -0.42], [0.3, 0.5, 0], [1, 1.3, 0.9])
  b.add(ball(0.13, 8, 6), 'creamDeep', [0.98, 0.1, -0.24], [0.2, 0, 0.4])
  tree(b, [0.72, 0.08], 0.85)
}

// 東方明珠：底座、三支斜腳、三根立柱、下球（金環）、五顆小球、上球（金環）、太空艙、天線
function tower(b) {
  b.add(puck(0.62, 0.18, 0.06), 'cream', [0, 0, 0])
  b.add(cyl(0.5, 0.56, 0.04, 28), 'pinkSoft', [0, 0.19, 0])
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2 + Math.PI / 6
    const [c, s] = [Math.cos(angle), Math.sin(angle)]
    b.strut([c * 0.5, 0.18, s * 0.5], [c * 0.15, 0.78, s * 0.15], 0.055, 'cream')
    b.add(cyl(0.065, 0.07, 2.3, 12), 'cream', [c * 0.12, 1.35, s * 0.12])
  }
  b.add(ball(0.46, 24, 16), 'rose', [0, 1.0, 0])
  b.add(ring(0.465, 0.03), 'gold', [0, 1.0, 0], [Math.PI / 2, 0, 0])
  b.add(ring(0.43, 0.022), 'glassPink', [0, 1.14, 0], [Math.PI / 2, 0, 0])
  for (let i = 0; i < 5; i += 1) {
    const angle = (i / 5) * Math.PI * 2
    b.add(ball(0.085), 'pinkDeep', [Math.cos(angle) * 0.17, 1.6 + (i % 2) * 0.18, Math.sin(angle) * 0.17])
  }
  b.add(ball(0.3, 24, 16), 'rose', [0, 2.3, 0])
  b.add(ring(0.305, 0.025), 'gold', [0, 2.3, 0], [Math.PI / 2, 0, 0])
  b.add(cyl(0.06, 0.07, 0.3, 10), 'cream', [0, 2.68, 0])
  b.add(ball(0.12), 'pinkDeep', [0, 2.86, 0])
  b.add(cyl(0.02, 0.055, 0.6, 8), 'gold', [0, 3.26, 0])
  b.add(ball(0.03), 'berry', [0, 3.57, 0])
  bush(b, [0.75, 0.55], 0.8)
  bush(b, [-0.72, 0.6], 0.7)
}

// 環球金融中心：上窄下寬、頂部有梯形開口（開瓶器）
function bottleOpener(height, bottom, top, depth) {
  const shape = new Shape()
  shape.moveTo(-bottom / 2, 0)
  shape.lineTo(bottom / 2, 0)
  shape.lineTo(top / 2, height)
  shape.lineTo(-top / 2, height)
  shape.closePath()
  const hole = new Shape()
  const [y0, y1] = [height * 0.84, height * 0.94]
  hole.moveTo(-top * 0.3, y0)
  hole.lineTo(top * 0.3, y0)
  hole.lineTo(top * 0.24, y1)
  hole.lineTo(-top * 0.24, y1)
  hole.closePath()
  shape.holes.push(hole)
  return new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 }).translate(0, 0, -depth / 2)
}

// 上海中心：錐形漸縮並扭轉
function twistedTower(height, bottom, top, turn) {
  const geometry = new CylinderGeometry(top, bottom, height, 9, 16)
  const position = geometry.attributes.position
  for (let i = 0; i < position.count; i += 1) {
    const y = position.getY(i)
    const angle = ((y + height / 2) / height) * turn
    const [x, z] = [position.getX(i), position.getZ(i)]
    position.setXYZ(i, x * Math.cos(angle) - z * Math.sin(angle), y + height / 2, x * Math.sin(angle) + z * Math.cos(angle))
  }
  geometry.computeVertexNormals()
  return geometry
}

// 陸家嘴：上海中心、環球金融中心、金茂（層層收分＋尖塔）與低樓
function skyline(b) {
  b.add(twistedTower(3.0, 0.36, 0.17, 1.3), 'glassPink', [0.48, 0, -0.28])
  b.add(cone(0.17, 0.2, 9), 'pinkDeep', [0.48, 3.1, -0.28])
  b.add(bottleOpener(2.6, 0.6, 0.34, 0.38), 'glass', [-0.38, 0, -0.42], [0, 0.3, 0])
  for (let i = 0; i < 8; i += 1) {
    const w = 0.44 - i * 0.035
    b.add(rbox(w, 0.26, w, 0.04), i % 2 ? 'pinkDeep' : 'cream', [-0.12, 0.13 + i * 0.25, 0.45])
  }
  b.add(cone(0.07, 0.42, 8), 'gold', [-0.12, 2.2, 0.45])
  b.add(rbox(0.42, 0.72, 0.36), 'pinkSoft', [0.78, 0.36, 0.55])
  for (let i = 0; i < 3; i += 1) b.add(rbox(0.44, 0.04, 0.38, 0.015), 'glass', [0.78, 0.2 + i * 0.2, 0.55])
  b.add(rbox(0.36, 0.48, 0.32), 'cream', [-0.82, 0.24, 0.52])
  bush(b, [0.25, 0.85], 0.7)
}

// ---------- 類別通用 ----------

// 住宿：基座、三層樓（分層色帶＋窗格）、雨遮與門、屋頂招牌、盆栽
function catHotel(b) {
  b.add(rbox(1.7, 0.32, 1.2), 'creamDeep', [0, 0.16, 0])
  b.add(rbox(1.26, 1.52, 0.9), 'cream', [0, 1.08, -0.08])
  for (const y of [0.88, 1.28, 1.68]) b.add(rbox(1.32, 0.06, 0.96, 0.025), 'pinkDeep', [0, y, -0.08])
  for (const y of [1.08, 1.48]) {
    for (const x of [-0.42, -0.14, 0.14, 0.42]) b.add(rbox(0.17, 0.22, 0.04, 0.02), 'glass', [x, y, 0.38])
    for (const side of [-1, 1]) for (const z of [-0.3, 0.12]) b.add(rbox(0.04, 0.22, 0.17, 0.02), 'glass', [side * 0.64, y, z])
  }
  for (const x of [-0.42, 0.42]) b.add(rbox(0.22, 0.28, 0.04, 0.02), 'glass', [x, 0.6, 0.38])
  b.add(rbox(0.32, 0.44, 0.05, 0.03), 'gold', [0, 0.54, 0.38])
  b.add(rbox(0.62, 0.05, 0.34, 0.02), 'pink', [0, 0.82, 0.52])
  b.add(rbox(1.36, 0.12, 1.0, 0.04), 'pink', [0, 1.9, -0.08])
  b.add(rbox(0.66, 0.26, 0.06, 0.03), 'rose', [0, 2.12, 0.1])
  b.add(cyl(0.1, 0.1, 0.22, 14), 'gold', [-0.42, 2.07, -0.3])
  for (const x of [-0.62, 0.62]) {
    b.add(cyl(0.1, 0.075, 0.14, 14), 'creamDeep', [x, 0.39, 0.45])
    b.add(ball(0.13), 'leaf', [x, 0.55, 0.45])
  }
}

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

// 遊樂園：A 字支架摩天輪（雙輪圈、輪輻、懸吊座艙）＋扇貝頂棚旋轉木馬
function catPark(b) {
  const [cx, cy, cz] = [-0.32, 1.38, -0.2]
  const radius = 0.82
  for (const side of [-1, 1]) {
    const z = cz + side * 0.22
    b.strut([cx - 0.58, 0.02, z], [cx, cy, z], 0.04, 'cream')
    b.strut([cx + 0.58, 0.02, z], [cx, cy, z], 0.04, 'cream')
    b.strut([cx - 0.36, 0.5, z], [cx + 0.36, 0.5, z], 0.025, 'cream')
    b.add(ring(radius, 0.032), 'pinkDeep', [cx, cy, cz + side * 0.09])
  }
  b.add(cyl(0.045, 0.045, 0.5, 10), 'gold', [cx, cy, cz], [Math.PI / 2, 0, 0])
  b.add(ball(0.1), 'gold', [cx, cy, cz])
  for (let i = 0; i < 6; i += 1) b.add(rbox(radius * 2, 0.022, 0.022, 0.008), 'white', [cx, cy, cz], [0, 0, (i * Math.PI) / 6], 1, false)
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2
    const [x, y] = [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]
    b.add(cyl(0.012, 0.012, 0.08, 6), 'gold', [x, y - 0.04, cz], [0, 0, 0], 1, false)
    b.add(ball(0.11, 16, 12), i % 2 ? 'berry' : 'pinkSoft', [x, y - 0.14, cz], [0, 0, 0], [1, 0.9, 1])
    b.add(cone(0.08, 0.06, 12), 'cream', [x, y - 0.05, cz])
  }
  // 旋轉木馬
  const [mx, mz] = [0.66, 0.6]
  b.add(puck(0.46, 0.1, 0.04), 'cream', [mx, 0, mz])
  b.add(cyl(0.42, 0.42, 0.03, 28), 'pinkSoft', [mx, 0.11, mz])
  b.add(cyl(0.05, 0.05, 0.62, 10), 'gold', [mx, 0.42, mz])
  for (let i = 0; i < 4; i += 1) {
    const angle = (i / 4) * Math.PI * 2 + 0.4
    const [x, z] = [mx + Math.cos(angle) * 0.3, mz + Math.sin(angle) * 0.3]
    b.add(cyl(0.014, 0.014, 0.6, 6), 'gold', [x, 0.42, z])
    b.add(capsule(0.05, 0.12), i % 2 ? 'white' : 'pink', [x, 0.3, z], [0, -angle, Math.PI / 2])
  }
  b.add(cone(0.56, 0.3, 20), 'pinkDeep', [mx, 0.88, mz])
  for (let i = 0; i < 14; i += 1) {
    const angle = (i / 14) * Math.PI * 2
    b.add(ball(0.05, 8, 6), i % 2 ? 'white' : 'pinkDeep', [mx + Math.cos(angle) * 0.52, 0.72, mz + Math.sin(angle) * 0.52])
  }
  b.add(ball(0.06), 'gold', [mx, 1.08, mz])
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
  b.add(capsule(0.22, 1.25), 'white', [0, 0.42, 0.12], [0, 0, Math.PI / 2])
  b.add(rbox(1.5, 0.05, 0.45, 0.02), 'pink', [0, 0.34, 0.12])
  for (let i = -2; i <= 2; i += 1) b.add(rbox(0.16, 0.12, 0.02, 0.01), 'glass', [i * 0.24, 0.5, 0.33])
  b.add(rbox(0.08, 0.1, 0.02, 0.01), 'glass', [0.78, 0.48, 0.3], [0, 0.6, 0])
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

// 建立一個占位模型（同一種只烘焙一次，之後共用幾何）
export function buildPlaceholder(kit, type) {
  const key = PLACEHOLDERS[type] ? type : 'cat_default'
  if (!kit.baked.has(key)) {
    const b = builder()
    PLACEHOLDERS[key](b)
    kit.baked.set(key, bake(kit, b.parts))
  }
  const { meshes, outline } = kit.baked.get(key)
  const group = new Group()
  for (const { geometry, material } of meshes) {
    const mesh = new Mesh(geometry, material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
  }
  if (outline) group.add(new Mesh(outline, kit.outline()))
  return group
}
