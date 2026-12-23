// 夜間煙火（迪士尼樂園的城堡周圍）：升空的火光 → 綻放 → 火花拖著尾巴落下
// 每一點的位置都在頂點著色器依時間算出來，整場煙火只有一次繪製、不需要每幀更新幾何；同一場每次都一樣，循環播放
// 微縮導覽依天色開關（strength 0～1，白天為 0 時整個不畫），減少動態效果時不顯示
import { BufferGeometry, Color, CustomBlending, Float32BufferAttribute, OneFactor, OneMinusSrcAlphaFactor, Points, ShaderMaterial, Vector2 } from 'three'

const RISE = 1.0 // 升空秒數
const TAIL = 9 // 每顆火花的拖尾點數
const GOLDEN = Math.PI * (3 - Math.sqrt(5))

const VERTEX = `
attribute vec3 aOffset;
attribute vec3 aColor;
attribute vec4 aInfo; // 發射時間、綻放秒數、拖尾延遲（秒）、點的種類（0 火花、1 升空、2 綻放瞬間的光暈）
attribute vec3 aLook; // 大小、垂落程度、閃爍相位
uniform float uTime;
uniform float uLoop;
uniform float uScale;
uniform vec3 uLaunch;
varying vec3 vColor;
varying float vAlpha;
varying float vCore;
void main() {
  float t = mod(uTime - aInfo.x, uLoop) - aInfo.z;
  float size = aLook.x;
  float lag = 1.0 - aInfo.z * 2.0;
  vec3 p = position;
  float alpha = 0.0;
  if (aInfo.w > 0.5 && aInfo.w < 1.5) {
    float u = t / ${RISE.toFixed(2)};
    if (u > 0.0 && u < 1.0) {
      float e = 1.0 - (1.0 - u) * (1.0 - u);
      p = mix(vec3(position.x * 0.75 + uLaunch.x * 0.25, uLaunch.y, position.z), position, e);
      p.x += sin(u * 22.0) * 0.006;
      alpha = 0.9 * lag * (1.0 - u * 0.4);
    }
  } else {
    float age = (t - ${RISE.toFixed(2)}) / aInfo.y;
    if (age > 0.0 && age < 1.0) {
      if (aInfo.w > 1.5) {
        alpha = 0.4 * pow(1.0 - age, 6.0);
      } else {
        float spread = (1.0 - exp(-4.2 * age)) / (1.0 - exp(-4.2));
        p += aOffset * spread;
        p.y -= aLook.y * age * age;
        float twinkle = mix(1.0, 0.55 + 0.45 * sin(uTime * 17.0 + aLook.z), smoothstep(0.45, 0.8, age));
        alpha = pow(1.0 - age, 0.8) * twinkle * lag;
        size *= 1.0 - 0.3 * age;
      }
    }
  }
  vColor = aColor;
  vAlpha = alpha;
  vCore = aInfo.w > 1.5 ? 0.0 : 1.0;
  vec4 view = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * view;
  gl_PointSize = alpha > 0.0 ? max(size * length(modelMatrix[1].xyz) * uScale / -view.z, 1.5) : 0.0;
  if (alpha <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`
const FRAGMENT = `
uniform float uStrength;
varying vec3 vColor;
varying float vAlpha;
varying float vCore;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float glow = pow(max(1.0 - d, 0.0), 1.6);
  float core = smoothstep(0.45, 0.0, d);
  gl_FragColor = vec4(mix(vColor, vec3(1.0), core * 0.4 * vCore), 1.0);
  #include <colorspace_fragment>
  // 預乘透明度：介於加亮與一般混合之間，在深色夜空與淺色地面前都看得清楚
  float alpha = min(glow * mix(1.0, 1.7, vCore), 1.0) * vAlpha * uStrength;
  gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha * 0.55 * vCore);
}`

// 綻放的形狀：回傳每顆火花最後散開的方向與距離
function pattern(kind, radius) {
  if (kind === 'heart') {
    return Array.from({ length: 72 }, (_, i) => {
      const a = (i / 72) * Math.PI * 2
      const x = 16 * Math.sin(a) ** 3
      const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)
      return [(x / 16) * radius, ((y + 2) / 16) * radius, 0]
    })
  }
  const count = kind === 'willow' ? 64 : 92
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - ((i + 0.5) / count) * 2
    const r = Math.sqrt(1 - y * y)
    const reach = radius * (kind === 'double' && i % 3 === 0 ? 0.5 : 0.92 + ((i * 7) % 5) * 0.03)
    return [Math.cos(i * GOLDEN) * r * reach, y * reach, Math.sin(i * GOLDEN) * r * reach]
  })
}

// spec：{ launch: [x, y, z], loop: 秒, shells: [{ at: 秒, center, radius, kind, colors }] }
function build(kit, { launch, loop, shells }) {
  const data = { position: [], aOffset: [], aColor: [], aInfo: [], aLook: [] }
  const point = (center, offset, color, info, look) => {
    data.position.push(...center)
    data.aOffset.push(...offset)
    data.aColor.push(color.r, color.g, color.b)
    data.aInfo.push(...info)
    data.aLook.push(...look)
  }
  for (const { at, center, radius, kind = 'peony', colors } of shells) {
    const tints = colors.map((color) => new Color(color))
    const life = kind === 'willow' ? 2.8 : 2.1
    const droop = kind === 'willow' ? 0.24 : kind === 'heart' ? 0.04 : 0.1
    for (let k = 0; k < 14; k += 1) point(center, [0, 0, 0], tints[0], [at, life, k * 0.022, 1], [0.045 - k * 0.002, 0, 0])
    point(center, [0, 0, 0], tints[0], [at, life, 0, 2], [radius * 2.8, 0, 0])
    pattern(kind, radius).forEach((offset, i) => {
      const color = tints[kind === 'double' ? (i % 3 === 0 ? 1 : 0) : i % tints.length]
      for (let k = 0; k < TAIL; k += 1) point(center, offset, color, [at, life, k * (kind === 'willow' ? 0.046 : 0.026), 0], [0.05 - k * 0.0042, droop, i * 2.4])
    })
  }
  const geometry = kit.own(new BufferGeometry())
  for (const [name, list] of Object.entries(data)) geometry.setAttribute(name, new Float32BufferAttribute(list, list.length / (data.position.length / 3)))
  const material = kit.own(
    new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { uTime: { value: 0 }, uLoop: { value: loop }, uScale: { value: 1 }, uStrength: { value: 0 }, uLaunch: { value: launch } },
      transparent: true,
      depthWrite: false, // 仍會被城堡擋住（depthTest），只是彼此不遮擋
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    }),
  )
  return { geometry, material }
}

const buffer = new Vector2()
// 回傳 { points, update(毫秒), setStrength(0～1) }；key 相同時沿用同一份幾何與材質
export function createFireworks(kit, key, spec) {
  const { geometry, material } = kit.keep(`fireworks-${key}`, (shared) => build(shared, spec))
  const points = new Points(geometry, material)
  points.frustumCulled = false // 實際位置由著色器決定
  points.visible = false
  points.raycast = () => {} // 不擋點擊
  points.renderOrder = 5
  points.onBeforeRender = (renderer, _scene, camera) => {
    material.uniforms.uScale.value = renderer.getDrawingBufferSize(buffer).y * camera.projectionMatrix.elements[5] * 0.5
  }
  return {
    points,
    update: (now) => {
      material.uniforms.uTime.value = (now / 1000) % (spec.loop * 100)
    },
    setStrength: (strength) => {
      material.uniforms.uStrength.value = strength
      points.visible = strength > 0.01
    },
  }
}
