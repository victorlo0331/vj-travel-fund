// APP 圖示的 3D 場景（草稿三款：?k=a 愛心、b 字母、c 地球），由 scripts/icon.html 開啟
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { feature } from 'topojson-client'
import world from 'world-atlas/land-110m.json'
import { geoEquirectangular, geoPath } from 'd3-geo'

const kind = new URLSearchParams(location.search).get('k')
const S = 1024
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(2); renderer.setSize(S, S)
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.08
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap
const scene = new THREE.Scene()
const pm = new THREE.PMREMGenerator(renderer)
scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture
scene.environmentIntensity = 0.55
const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 100); camera.position.set(0, 0, 12); 
const mat = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.12, ...o })
const M = {
  berry: mat('#cf3f63', { roughness: 0.22, sheen: 0.4, sheenColor: '#ff9fb6' }),
  peach: mat('#f7a07c'), cream: mat('#fff4ea', { roughness: 0.4 }), white: mat('#ffffff', { roughness: 0.3 }),
  pink: mat('#f08aa2'), gold: new THREE.MeshPhysicalMaterial({ color: '#ffcdb0', metalness: 0.75, roughness: 0.2, clearcoat: 1 }),
  dark: mat('#6b2538'),
}
const add = (geo, m, parent = scene, p = [0, 0, 0], r = [0, 0, 0], s = 1) => { const x = new THREE.Mesh(geo, m); x.position.set(...p); x.rotation.set(...r); Array.isArray(s) ? x.scale.set(...s) : x.scale.setScalar(s); x.castShadow = x.receiveShadow = true; parent.add(x); return x }
// 背景：柔和漸層
function backdrop(a, b, c) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1024; const g = cv.getContext('2d')
  const l = g.createLinearGradient(0, 0, 700, 1024); l.addColorStop(0, a); l.addColorStop(0.5, b); l.addColorStop(1, c); g.fillStyle = l; g.fillRect(0, 0, 1024, 1024)
  const r = g.createRadialGradient(340, 260, 0, 340, 260, 620); r.addColorStop(0, 'rgba(255,255,255,.75)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 1024, 1024)
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace
  scene.background = t
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({ color: '#8a2743', opacity: 0.2 })); wall.position.z = -1.5; wall.receiveShadow = true; scene.add(wall)
}
// 飽滿的愛心：先把輪廓修圓，再像吹氣球一樣算出每一點的厚度，表面沒有折痕
const OUTLINE = (() => {
  const N = 360
  let p = Array.from({ length: N }, (_, j) => { const t = (j / N) * Math.PI * 2; return [(16 * Math.sin(t) ** 3) / 17, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2.5) / 17] })
  // 等距重新取樣後平滑
  const even = (q) => { const L = [0]; for (let i = 0; i < N; i++) L.push(L[i] + Math.hypot(q[(i + 1) % N][0] - q[i][0], q[(i + 1) % N][1] - q[i][1])); let k = 0; return Array.from({ length: N }, (_, i) => { const d = (i / N) * L[N]; while (L[k + 1] < d) k++; const t = (d - L[k]) / (L[k + 1] - L[k]); const u = q[k], v = q[(k + 1) % N]; return [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t] }) }
  p = even(p)
  for (let n = 0; n < 70; n++) p = p.map((q, i) => { const u = p[(i + N - 1) % N], v = p[(i + 1) % N]; return [(u[0] + 2 * q[0] + v[0]) / 4, (u[1] + 2 * q[1] + v[1]) / 4] })
  return even(p)
})()
const G = 240, U = (() => {
  const at = (i) => -1.2 + (2.4 * i) / (G - 1), inside = new Uint8Array(G * G), u = new Float32Array(G * G)
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { let c = false; const X = at(x), Y = at(y); for (let i = 0, j = OUTLINE.length - 1; i < OUTLINE.length; j = i++) { const [xi, yi] = OUTLINE[i], [xj, yj] = OUTLINE[j]; if (yi > Y !== yj > Y && X < ((xj - xi) * (Y - yi)) / (yj - yi) + xi) c = !c } inside[y * G + x] = c }
  const h = (2.4 / (G - 1)) ** 2
  for (let n = 0; n < 900; n++) for (let y = 1; y < G - 1; y++) for (let x = 1; x < G - 1; x++) { const k = y * G + x; if (inside[k]) u[k] += 1.95 * ((u[k - 1] + u[k + 1] + u[k - G] + u[k + G] + h) / 4 - u[k]) }
  const max = Math.max(...u); return (X, Y) => { const fx = ((X + 1.2) / 2.4) * (G - 1), fy = ((Y + 1.2) / 2.4) * (G - 1), x = Math.floor(fx), y = Math.floor(fy), a = fx - x, b = fy - y; const k = y * G + x; return Math.max(0, ((u[k] * (1 - a) + u[k + 1] * a) * (1 - b) + (u[k + G] * (1 - a) + u[k + G + 1] * a) * b) / max) }
})()
function heart(depth = 0.62) {
  const N = OUTLINE.length, R = 90, pos = [], idx = [], base = (R + 1) * N
  for (const side of [1, -1]) for (let i = 0; i <= R; i++) for (let j = 0; j < N; j++) { const r = Math.sin(((i / R) * Math.PI) / 2), x = OUTLINE[j][0] * r, y = OUTLINE[j][1] * r; pos.push(x, y, side * depth * Math.sqrt(r > 0.92 ? (U(OUTLINE[j][0] * 0.92, OUTLINE[j][1] * 0.92) * (1 - r)) / 0.08 : U(x, y))) }
  for (const s of [0, 1]) for (let i = 0; i < R; i++) for (let j = 0; j < N; j++) { const a = s * base + i * N + j, b = s * base + i * N + ((j + 1) % N), c = a + N, d = b + N; s ? idx.push(a, c, b, b, c, d) : idx.push(a, b, c, b, d, c) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals()
  const n = g.attributes.normal, a = R * N
  for (let j = 0; j < N; j++) { const v = new THREE.Vector3(n.getX(a + j) + n.getX(base + a + j), n.getY(a + j) + n.getY(base + a + j), 0).normalize(); n.setXYZ(a + j, v.x, v.y, 0); n.setXYZ(base + a + j, v.x, v.y, 0) }
  return g
}
// 圓潤的玩具飛機，機頭朝 +x、上方 +z（俯視看得到機翼）
function plane(body = M.white, accent = M.berry) {
  const g = new THREE.Group()
  const pts = [[0, -1], [0.05, -0.98], [0.1, -0.8], [0.17, -0.4], [0.2, 0], [0.2, 0.5], [0.185, 0.72], [0.14, 0.89], [0.07, 0.98], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y))
  const smooth = new THREE.SplineCurve(pts).getPoints(60).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y))
  add(new THREE.LatheGeometry(smooth, 48), body, g, [0, 0, 0], [0, 0, -Math.PI / 2])
  const wing = (span, root, tip, sweep, th) => { const s = new THREE.Shape(); s.moveTo(root / 2, 0); s.lineTo(root / 2 - sweep, span); s.quadraticCurveTo(root / 2 - sweep - tip / 2, span + tip * 0.35, root / 2 - sweep - tip, span); s.lineTo(-root / 2, 0); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 6, curveSegments: 16 }) }
  for (const k of [1, -1]) {
    add(wing(0.95, 0.5, 0.2, 0.5, 0.03), body, g, [0.12, 0.08 * k, -0.06], [0, 0, 0], [1, k, 1]).material = k > 0 ? body : Object.assign(body.clone(), { side: THREE.DoubleSide })
    add(wing(0.4, 0.26, 0.12, 0.22, 0.02), accent, g, [-0.78, 0.04 * k, 0.02], [0, 0, 0], [1, k, 1]).material = k > 0 ? accent : Object.assign(accent.clone(), { side: THREE.DoubleSide })
    add(new THREE.CapsuleGeometry(0.075, 0.2, 8, 24), accent, g, [0.14, 0.42 * k, -0.15], [0, 0, Math.PI / 2])
  }
  add(wing(0.42, 0.34, 0.16, 0.26, 0.03), accent, g, [-0.76, 0.015, 0.1], [Math.PI / 2, 0, 0])
  const dots = 5; for (const k of [1, -1]) for (let i = 0; i < dots; i++) add(new THREE.SphereGeometry(0.028, 16, 12), M.dark, g, [0.42 - i * 0.18, 0.165 * k, 0.095])
  add(new THREE.SphereGeometry(0.11, 24, 16), M.dark, g, [0.76, 0, 0.075], [0, 0.35, 0], [0.8, 1, 0.55])
  return g
}
const light = (x, y, z, i, c = '#fff') => { const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); scene.add(l); return l }
const key = light(-1.8, 3.6, 8, 2.3, '#fff3e8'); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 }); key.shadow.radius = 32; key.shadow.blurSamples = 25; key.shadow.bias = -0.0008; key.shadow.normalBias = 0.03
light(4, -1, 3, 0.8, '#ffc2d2'); light(0, 3, -4, 1.5, '#ffd9c8')
// 沿軌道淡淡的飛行雲
const star = ([x, y, z], k) => { const p = new THREE.Shape(); p.moveTo(0, 1); for (const [cx, cy, ex, ey] of [[0.12, 0.12, 1, 0], [0.12, -0.12, 0, -1], [-0.12, -0.12, -1, 0], [-0.12, 0.12, 0, 1]]) p.quadraticCurveTo(cx, cy, ex, ey); add(new THREE.ShapeGeometry(p, 24), new THREE.MeshBasicMaterial({ color: '#fff', toneMapped: false }), scene, [x, y, z], [0, 0, 0], k).castShadow = false }

if (kind === 'a') {
  backdrop('#ffeef0', '#fbc6cf', '#ee8fa4')
  add(heart(0.6), M.berry, scene, [0, 0.02, 0], [0.04, -0.3, 0.02], 1.52)
  const orbit = new THREE.Group(); orbit.rotation.set(-1.12, 0.32, 0.28); scene.add(orbit)
  add(new THREE.TorusGeometry(1.98, 0.06, 32, 240), M.gold, orbit)
  const p = plane(); p.scale.setScalar(0.62); const a = -0.95; p.position.set(1.98 * Math.cos(a), 1.98 * Math.sin(a), 0.16); orbit.add(p)
  orbit.updateMatrixWorld(true); const w = p.getWorldPosition(new THREE.Vector3()); orbit.remove(p); scene.add(p); p.position.copy(w); p.rotation.set(-0.55, 0.15, 0.5); p.scale.setScalar(0.88)
  star([-1.62, 1.5, 0], 0.24); star([1.5, 1.62, 0], 0.14); star([-1.3, -1.45, 0], 0.13)
}
if (kind === 'b') {
  backdrop('#fff6ec', '#ffd9cf', '#f5a3ae')
  const tube = (points, r, m, parent) => { const c = new THREE.CurvePath(); for (let i = 1; i < points.length; i++) c.add(new THREE.LineCurve3(points[i - 1], points[i])); add(new THREE.TubeGeometry(c, 300, r, 48), m, parent); add(new THREE.SphereGeometry(r, 48, 32), m, parent, points[0].toArray()); add(new THREE.SphereGeometry(r, 48, 32), m, parent, points.at(-1).toArray()) }
  const v3 = (x, y) => new THREE.Vector3(x, y, 0)
  const soften = (a, b, c, k = 0.16) => { const p = []; const q = new THREE.QuadraticBezierCurve3(a.clone().lerp(b, 1 - k), b, c.clone().lerp(b, 1 - k)); p.push(a, ...q.getPoints(30), c); return p }
  const V = new THREE.Group(), J = new THREE.Group(); scene.add(V, J)
  tube(soften(v3(-0.58, 0.72), v3(0, -0.68), v3(0.58, 0.72)), 0.34, M.berry, V)
  const jp = [v3(0.38, 0.72)]; for (let i = 0; i <= 40; i++) { const t = (i / 40) * Math.PI * 0.92; jp.push(v3(-0.08 + 0.46 * Math.cos(t), -0.18 - 0.46 * Math.sin(t))) } tube(jp, 0.34, M.peach, J)
  V.scale.setScalar(1.14); J.scale.setScalar(1.14); V.position.set(-0.9, -0.42, 0); V.rotation.set(0, 0.22, 0.1); J.position.set(0.98, -0.44, 0.1); J.rotation.set(0, -0.2, -0.08)
  for (const [g, x, y] of [[V, 0, -0.3], [J, 0.38, 0.34]]) { for (const k of [-1, 1]) { add(new THREE.SphereGeometry(0.062, 24, 16), M.dark, g, [x + k * 0.15, y, g === V ? 0.33 : 0.305], [0, 0, 0], [1, 1.15, 0.5]); add(new THREE.SphereGeometry(0.062, 24, 16), M.pink, g, [x + k * 0.23, y - 0.11, 0.255], [0, k * 0.7, 0], [1, 0.7, 0.35]) } add(new THREE.TorusGeometry(0.055, 0.015, 12, 30, Math.PI), M.dark, g, [x, y - 0.06, 0.335], [0, 0, Math.PI]) }
  add(heart(0.62), mat('#f0587c'), scene, [0.1, 1.24, 0.3], [0, -0.1, 0.06], 0.56)
  const p = plane(M.white, M.berry); p.position.set(1.38, 1.38, 0.2); p.rotation.set(-0.5, 0.1, 0.5); p.scale.setScalar(0.62); scene.add(p)
  star([-1.45, 1.35, 0], 0.22); star([-0.95, 1.72, 0], 0.12)
}
if (kind === 'c') {
  backdrop('#fff2ee', '#f9c9cd', '#e98a9f')
  const cv = document.createElement('canvas'); cv.width = 4096; cv.height = 2048; const g = cv.getContext('2d')
  const path = geoPath(geoEquirectangular().scale(4096 / (2 * Math.PI)).translate([2048, 1024]), g)
  g.fillStyle = '#f7a3b4'; g.fillRect(0, 0, 4096, 2048); g.beginPath(); path(feature(world, world.objects.land)); g.fillStyle = '#fff3e6'; g.strokeStyle = '#fff3e6'; g.lineWidth = 14; g.lineJoin = 'round'; g.fill(); g.stroke()
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16
  const bc = document.createElement('canvas'); bc.width = 4096; bc.height = 2048; const h = bc.getContext('2d'); h.fillStyle = '#000'; h.fillRect(0, 0, 4096, 2048); h.filter = 'blur(5px)'; const p2 = geoPath(geoEquirectangular().scale(4096 / (2 * Math.PI)).translate([2048, 1024]), h); h.beginPath(); p2(feature(world, world.objects.land)); h.fillStyle = '#fff'; h.strokeStyle = '#fff'; h.lineWidth = 14; h.fill(); h.stroke()
  const bump = new THREE.CanvasTexture(bc); bump.anisotropy = 16
  const globe = add(new THREE.SphereGeometry(1.46, 128, 96), mat('#ffffff', { map: tex, bumpMap: bump, bumpScale: 5, roughness: 0.35 }), scene, [0, -0.12, 0], [0.42, (-118 - 90) * Math.PI / 180, 0.12])
  const orbit = new THREE.Group(); orbit.rotation.set(-1.2, 0.3, 0.2); orbit.position.y = -0.12; scene.add(orbit); add(new THREE.TorusGeometry(1.98, 0.055, 32, 240), M.gold, orbit)
  add(heart(0.62), M.berry, scene, [0.05, 0.98, 1.35], [-0.1, -0.2, 0.1], 0.62)
  const p = plane(); p.position.set(1.12, -0.82, 1.5); p.rotation.set(-0.55, 0.15, 0.42); p.scale.setScalar(0.82); scene.add(p)
  star([-1.6, 1.55, 0], 0.22); star([1.62, 1.4, 0], 0.14)
}
console.time("r"); renderer.render(scene, camera); renderer.getContext().finish(); console.timeEnd("r"); window.done = true
