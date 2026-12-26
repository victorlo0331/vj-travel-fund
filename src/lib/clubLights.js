// 夜店燈光（夜景酒吧的 DJ 台）：搖頭燈光束、雷射、LED 螢幕、會變色的舞池、鏡球灑出的光點與光暈
// 光的位置與顏色都在著色器依時間算出來，整場只多一次繪製；微縮導覽與收藏櫃依天色開關（strength 0～1，白天為 0 時整個不畫）
// 節奏固定為每秒兩拍（BEAT），和 motions.js 的 groove／pulse 對得上；亮度只柔和起伏，不做爆閃
import { BufferGeometry, Color, CustomBlending, DoubleSide, Float32BufferAttribute, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial } from 'three'

const SIDES = 20
const LOOP = 1600 // 秒；所有頻率都是 2π/16 的倍數，重新計時時接得起來
const KIND = { beam: 0, laser: 1, screen: 2, floor: 3, dots: 4, halo: 5, strip: 6 }

const VERTEX = `
attribute vec3 aOrigin;
attribute vec4 aAim; // 光束的方位、離正上方的角度、左右擺幅、上下擺幅；平面為格數
attribute vec3 aColor;
attribute vec4 aInfo; // 種類、相位、長度、末端半徑
uniform float uTime;
varying vec2 vUv;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vView;
varying vec2 vCells;
varying float vKind;
varying float vPhase;
const float W = 0.39269908;
void main() {
  vUv = uv;
  vColor = aColor;
  vKind = aInfo.x;
  vPhase = aInfo.y;
  vCells = aAim.xy;
  vNormal = vec3(0.0, 0.0, 1.0);
  vec3 p = position;
  if (aInfo.x < 1.5) {
    float yaw = aAim.x + aAim.z * sin(uTime * W * 2.0 + aInfo.y);
    float tilt = aAim.y + aAim.w * sin(uTime * W * 3.0 + aInfo.y * 1.7);
    vec3 dir = vec3(sin(yaw) * sin(tilt), cos(tilt), cos(yaw) * sin(tilt));
    vec3 side = normalize(cross(dir, abs(dir.z) > 0.8 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0)));
    vec3 around = side * position.x + cross(side, dir) * position.z;
    float r = aInfo.x < 0.5 ? mix(0.008, aInfo.w, position.y) : aInfo.w;
    p = aOrigin + dir * position.y * aInfo.z + around * r;
    vNormal = normalize(normalMatrix * around);
  }
  vec4 view = modelViewMatrix * vec4(p, 1.0);
  if (aInfo.x > 4.5 && aInfo.x < 5.5) {
    view = modelViewMatrix * vec4(aOrigin, 1.0);
    view.xy += position.xy * aInfo.w * length(modelMatrix[1].xyz);
  }
  vView = -view.xyz;
  gl_Position = projectionMatrix * view;
}`

const FRAGMENT = `
uniform float uTime;
uniform float uStrength;
varying vec2 vUv;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vView;
varying vec2 vCells;
varying float vKind;
varying float vPhase;
const float W = 0.39269908;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// 粉紅 → 紫 → 青 → 琥珀，頭尾相接的夜店配色
vec3 palette(float t) {
  t = fract(t) * 4.0;
  vec3 a = vec3(1.0, 0.12, 0.42);
  vec3 b = vec3(0.32, 0.14, 1.0);
  vec3 c = vec3(0.04, 0.62, 1.0);
  vec3 d = vec3(1.0, 0.36, 0.08);
  return t < 1.0 ? mix(a, b, t) : t < 2.0 ? mix(b, c, t - 1.0) : t < 3.0 ? mix(c, d, t - 2.0) : mix(d, a, t - 3.0);
}
// 小方格燈珠：格子中間亮、邊緣暗
float led(vec2 cell) {
  vec2 q = abs(fract(cell) - 0.5) * 2.0;
  return (1.0 - smoothstep(0.72, 0.95, q.x)) * (1.0 - smoothstep(0.72, 0.95, q.y));
}
void main() {
  float beat = exp(-3.0 * fract(uTime * 2.0)); // 每秒兩拍，重拍最亮再慢慢暗下來
  vec3 color = vColor;
  float light = 0.0;
  float cover = 0.35; // 遮住後面的程度：光為加亮，螢幕與舞池比較實
  if (vKind < 0.5) {
    float facing = abs(dot(normalize(vNormal), normalize(vView)));
    light = pow(facing, 1.4) * pow(1.0 - vUv.y, 1.2) * (0.42 + 0.16 * beat);
  } else if (vKind < 1.5) {
    light = pow(1.0 - vUv.y, 0.7) * (0.6 + 0.3 * sin(uTime * W * 8.0 + vPhase * 3.0));
  } else if (vKind < 2.5) {
    vec2 cell = vUv * vCells;
    vec2 id = floor(cell);
    float column = abs(id.x + 0.5 - vCells.x * 0.5); // 左右對稱的等化器
    float wave = 0.5 + 0.5 * sin(uTime * W * 10.0 + column * 1.9 + vPhase);
    float jump = 0.5 + 0.5 * sin(uTime * W * 26.0 - column * 0.8);
    float level = 0.16 + 0.5 * wave * jump + 0.3 * beat * (1.0 - column / vCells.x);
    float on = 1.0 - smoothstep(level - 0.03, level + 0.03, (id.y + 0.5) / vCells.y);
    color = palette(vUv.y * 0.45 + column / vCells.x * 0.5 + uTime * 0.0625);
    light = led(cell) * (0.16 + 0.95 * on);
    cover = 0.8;
  } else if (vKind < 3.5) {
    vec2 cell = vUv * vCells;
    vec2 id = floor(cell);
    float tick = floor(uTime);
    float next = smoothstep(0.55, 1.0, fract(uTime));
    float tone = mix(hash(id + tick * 1.7), hash(id + (tick + 1.0) * 1.7), next);
    color = palette(tone + uTime * 0.0625);
    light = led(cell) * (0.4 + 0.4 * tone + 0.2 * beat);
    cover = 0.75;
  } else if (vKind < 4.5) {
    vec2 q = (vUv - 0.5) * 2.0;
    float r = length(q);
    float ring = r * 13.0;
    float row = floor(ring);
    float count = floor(6.0 + row * 3.0);
    float angle = (atan(q.y, q.x) / 6.2831853 + 0.5 + uTime * 0.0125) * count + row * 0.37;
    float id = hash(vec2(mod(floor(angle), count), row));
    vec2 d = vec2(fract(angle) - 0.5, fract(ring) - 0.5);
    light = (1.0 - smoothstep(0.1, 0.34, length(d))) * step(0.35, id) * (1.0 - smoothstep(0.55, 1.0, r)) * (0.45 + 0.3 * sin(uTime * W * 6.0 + id * 20.0));
    color = mix(palette(id + uTime * 0.0625), vec3(1.0, 0.85, 0.9), 0.35);
  } else if (vKind < 5.5) {
    float d = length(vUv - 0.5) * 2.0;
    light = pow(max(1.0 - d, 0.0), 2.2) * (0.3 + 0.12 * beat);
    color = mix(vColor, palette(uTime * 0.0625), 0.6);
    cover = 0.1;
  } else {
    color = palette(vUv.x * 1.2 - uTime * 0.25);
    light = 0.95;
    cover = 0.8;
  }
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
  float alpha = clamp(light, 0.0, 1.0) * uStrength;
  gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha * cover);
}`

function build(kit, { lights }) {
  const data = { position: [], uv: [], aOrigin: [], aAim: [], aColor: [], aInfo: [] }
  const index = []
  for (const { kind, at = [0, 0, 0], corners, aim = [0, 0, 0, 0], cells = [1, 1], color = '#FFFFFF', phase = 0, length = 0, radius = 0 } of lights) {
    const first = data.position.length / 3
    const tint = new Color(color)
    const tube = kind === 'beam' || kind === 'laser'
    const vertex = (position, uv) => {
      data.position.push(...position)
      data.uv.push(...uv)
      data.aOrigin.push(...at)
      data.aAim.push(...(tube ? aim : [...cells, 0, 0]))
      data.aColor.push(tint.r, tint.g, tint.b)
      data.aInfo.push(KIND[kind], phase, length, radius)
    }
    if (tube) {
      for (let i = 0; i <= SIDES; i += 1) for (const y of [0, 1]) vertex([Math.cos((i / SIDES) * Math.PI * 2), y, Math.sin((i / SIDES) * Math.PI * 2)], [i / SIDES, y])
      for (let i = 0; i < SIDES; i += 1) index.push(...[0, 1, 2, 2, 1, 3].map((k) => first + i * 2 + k))
    } else {
      // corners：左下、右下、右上、左上；光暈永遠面向鏡頭
      const spots = corners ?? [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]]
      spots.forEach((spot, i) => vertex(spot, [[0, 0], [1, 0], [1, 1], [0, 1]][i]))
      index.push(...[0, 1, 2, 0, 2, 3].map((k) => first + k))
    }
  }
  const geometry = kit.own(new BufferGeometry())
  const count = data.position.length / 3
  for (const [name, list] of Object.entries(data)) geometry.setAttribute(name, new Float32BufferAttribute(list, list.length / count))
  geometry.setIndex(index)
  const material = kit.own(
    new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { uTime: { value: 0 }, uStrength: { value: 0 } },
      transparent: true,
      depthWrite: false, // 仍會被人與家具擋住（depthTest）
      side: DoubleSide,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    }),
  )
  return { geometry, material }
}

// spec：{ key, lights: [{ kind, … }] }。回傳 { object, update(毫秒), setStrength(0～1) }；key 相同時沿用同一份幾何與材質
export function createClubLights(kit, spec) {
  const { geometry, material } = kit.keep(`club-${spec.key}`, (shared) => build(shared, spec))
  const object = new Mesh(geometry, material)
  object.frustumCulled = false // 實際位置由著色器決定
  object.visible = false
  object.raycast = () => {} // 不擋點擊
  object.renderOrder = 5
  return {
    object,
    update: (now) => {
      material.uniforms.uTime.value = (now / 1000) % LOOP
    },
    setStrength: (strength) => {
      material.uniforms.uStrength.value = strength
      object.visible = strength > 0.01
    },
  }
}
