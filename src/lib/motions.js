// 微縮模型的小動畫：點一下模型（或轉場到這一站）時播放 PLAY_MS，播完一定回到原本的姿勢
// 每個動作是純函式 applyMotion(node, motion, p)：p 為 0～1 的播放進度，node 為 rig 的群組（位置原點 = 支點）
// - spin：繞軸旋轉 turns 圈（摩天輪、旋轉木馬），轉的圈數要符合模型的對稱，播完看起來和原本一樣
// - orbit：跟著 spin 一起繞圓心公轉、自己不轉（摩天輪座艙保持直立）
// - track：沿著封閉曲線跑 laps 圈（雲霄飛車）
// - train：開出月台、漸漸淡出，再從另一側淡入滑進來停好（列車進站離站）
// - plane：依關鍵影格移動的機場飛機。node.userData.leg 由微縮導覽依站點決定：
//   入境的起點機場為 'arrive'（從跑道降落、滑回停機位），回程的機場站為 'depart'（滑出停機位、起飛離開）
// - drive：沿著道路往前開，開到盡頭淡出、從另一頭淡入（車、公車、小船）
// 離開與進入畫面一律用透明度漸變（fade），不縮放：第一次變透明時才替這個 rig 複製材質，回到不透明就換回共用材質
// - walk：來回散步並上下輕晃（小人）
// - bob：上下彈跳（噴水池的水花）
// - drift：循環上升或落下並淡出淡入（溫泉蒸氣往上飄、雪花往下飄），height 正為上升、負為落下；播完回到原位
export const PLAY_MS = 6000

const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10) // 頭尾速度都是 0
const easeIn = (t) => t * t
const easeOut = (t) => 1 - (1 - t) * (1 - t)
const clamp = (t) => Math.min(Math.max(t, 0), 1)
const EASES = { linear: (t) => t, in: easeInQuad, out: easeOutQuad, inout: (t) => t * t * (3 - 2 * t) }
function easeInQuad(t) {
  return t * t
}
function easeOutQuad(t) {
  return 1 - (1 - t) * (1 - t)
}

// 關鍵影格：[{ t, at: [x, y, z], yaw, pitch, alpha, ease }]（alpha 為不透明度），ease 決定「前一格到這一格」的速度曲線
function keyframe(keys, p) {
  let index = 1
  while (index < keys.length - 1 && keys[index].t < p) index += 1
  const a = keys[index - 1]
  const b = keys[index]
  const u = (EASES[b.ease] ?? EASES.inout)(clamp((p - a.t) / (b.t - a.t || 1)))
  const mix = (from, to) => from + (to - from) * u
  return { at: a.at.map((value, i) => mix(value, b.at[i])), yaw: mix(a.yaw, b.yaw), pitch: mix(a.pitch, b.pitch), alpha: mix(a.alpha, b.alpha) }
}

// 整個 rig 的不透明度：描邊在半透明時隱藏（背面外擴描邊透明後會露出一圈色塊），太透明時不投影
export function fade(node, alpha) {
  const list = (node.userData.fadeList ??= collect(node))
  const solid = alpha >= 0.999
  for (const entry of list) {
    const { mesh, base } = entry
    mesh.visible = alpha > 0.01 && (solid || !entry.outline)
    mesh.castShadow = alpha > 0.5
    if (entry.outline) continue
    if (solid) {
      mesh.material = base
      continue
    }
    if (!entry.clone) {
      entry.clone = base.clone()
      entry.clone.transparent = true
      ;(node.userData.owned ??= []).push(entry.clone)
    }
    entry.clone.opacity = alpha * (base.opacity ?? 1)
    mesh.material = entry.clone
  }
}
function collect(node) {
  const list = []
  node.traverse((child) => {
    if (child.isMesh) list.push({ mesh: child, base: child.material, outline: Boolean(child.userData.outline), clone: null })
  })
  return list
}

export const motionMs = (motion) => motion.ms ?? PLAY_MS
const TAU = Math.PI * 2

// 在 [min, max] 之間循環，回傳位移與邊緣的不透明度（接近盡頭時淡出，看不出瞬移）
function loop(p, laps, min, max) {
  const span = max - min
  const travel = (((p * laps * span - min) % span) + span) % span
  const offset = travel + min
  const edge = Math.min(travel, span - travel)
  return { offset, alpha: clamp(edge / 0.2) }
}

export function applyMotion(node, motion, p) {
  const [px, py, pz] = node.userData.pivot
  switch (motion.type) {
    case 'spin': {
      node.rotation[motion.axis ?? 'y'] = smoother(p) * TAU * motion.turns * (motion.dir ?? 1)
      break
    }
    case 'orbit': {
      const [cx, cy] = motion.center
      const angle = motion.angle + smoother(p) * TAU * motion.turns * (motion.dir ?? 1)
      node.position.set(cx + Math.cos(angle) * motion.radius, cy + Math.sin(angle) * motion.radius, pz)
      break
    }
    case 'track': {
      const u = (((motion.at + smoother(p) * motion.laps) % 1) + 1) % 1
      const point = motion.curve.getPointAt(u)
      const rest = motion.curve.getPointAt(motion.at)
      node.position.set(px + point.x - rest.x, py + point.y - rest.y, pz + point.z - rest.z)
      const ahead = motion.curve.getTangentAt(u)
      node.rotation.y = Math.atan2(-ahead.z, ahead.x)
      break
    }
    case 'train': {
      // 0～0.42 開出、0.42～0.55 不在畫面、0.55～1 進站
      const [dx, dz] = motion.dir
      let offset = 0
      let alpha = 1
      if (p < 0.42) {
        const t = p / 0.42
        offset = easeIn(t) * motion.distance
        alpha = 1 - clamp((t - 0.35) / 0.55)
      } else if (p < 0.55) alpha = 0
      else {
        const t = (p - 0.55) / 0.45
        offset = -(1 - easeOut(t)) * motion.distance
        alpha = clamp(t / 0.55)
      }
      node.position.set(px + dx * offset, py, pz + dz * offset)
      fade(node, alpha)
      break
    }
    case 'drive': {
      const [dx, dz] = motion.dir
      const { offset, alpha } = loop(smoother(p), motion.laps ?? 1, motion.min, motion.max)
      node.position.set(px + dx * offset, py, pz + dz * offset)
      fade(node, alpha)
      break
    }
    case 'walk': {
      const [dx, dz] = motion.dir
      const offset = Math.sin(TAU * motion.laps * p) * motion.amp
      const hop = Math.abs(Math.sin(TAU * motion.steps * p)) * 0.012
      node.position.set(px + dx * offset, py + hop, pz + dz * offset)
      break
    }
    case 'plane': {
      const frame = keyframe(node.userData.leg === 'arrive' ? motion.arrive : motion.depart, p)
      node.position.set(px + frame.at[0], py + frame.at[1], pz + frame.at[2])
      node.rotation.order = 'YXZ'
      node.rotation.set(-frame.pitch * (motion.nose ?? 1), frame.yaw, 0) // 機頭朝 ±z（nose）：繞自己的 x 軸抬頭，再轉向
      fade(node, frame.alpha)
      break
    }
    case 'bob': {
      node.position.y = py + Math.abs(Math.sin(TAU * motion.times * p)) * motion.height
      break
    }
    case 'drift': {
      // 每一輪：0～0.85 從原位飄到 height 並在後段淡出，0.85～1 回到原位淡入
      const u = (p * motion.laps) % 1
      const travel = u < 0.85 ? u / 0.85 : 0
      node.position.y = py + travel * motion.height
      node.scale.setScalar(1 + travel * (motion.grow ?? 0))
      fade(node, u < 0.85 ? 1 - clamp((travel - 0.55) / 0.45) : (u - 0.85) / 0.15)
      break
    }
  }
}
