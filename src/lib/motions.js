// 微縮模型的小動畫：點一下模型（或轉場到這一站）時播放 PLAY_MS，播完一定回到原本的姿勢
// 每個動作是純函式 applyMotion(node, motion, p)：p 為 0～1 的播放進度，node 為 rig 的群組（位置原點 = 支點）
// - spin：繞軸旋轉 turns 圈（摩天輪、旋轉木馬），轉的圈數要符合模型的對稱，播完看起來和原本一樣
// - orbit：跟著 spin 一起繞圓心公轉、自己不轉（摩天輪座艙保持直立）
// - track：沿著封閉曲線跑 laps 圈（雲霄飛車）
// - train：開出月台、縮小消失，再從另一側滑進來停好（列車進站離站）
// - plane：依關鍵影格移動的機場飛機。node.userData.leg 由微縮導覽依站點決定：
//   入境的起點機場為 'arrive'（從跑道降落、滑回停機位），回程的機場站為 'depart'（滑出停機位、起飛離開）
// - drive：沿著道路往前開，開到盡頭縮小、從另一頭出現（車、公車）
// - walk：來回散步並上下輕晃（小人）
// - bob：上下彈跳（噴水池的水花）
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

// 關鍵影格：[{ t, at: [x, y, z], yaw, pitch, scale, ease }]，ease 決定「前一格到這一格」的速度曲線
function keyframe(keys, p) {
  let index = 1
  while (index < keys.length - 1 && keys[index].t < p) index += 1
  const a = keys[index - 1]
  const b = keys[index]
  const u = (EASES[b.ease] ?? EASES.inout)(clamp((p - a.t) / (b.t - a.t || 1)))
  const mix = (from, to) => from + (to - from) * u
  return { at: a.at.map((value, i) => mix(value, b.at[i])), yaw: mix(a.yaw, b.yaw), pitch: mix(a.pitch, b.pitch), scale: mix(a.scale, b.scale) }
}

export const motionMs = (motion) => motion.ms ?? PLAY_MS
const TAU = Math.PI * 2

// 在 [min, max] 之間循環，回傳位移與邊緣縮放（接近盡頭時縮小，看不出瞬移）
function loop(p, laps, min, max) {
  const span = max - min
  const travel = (((p * laps * span - min) % span) + span) % span
  const offset = travel + min
  const edge = Math.min(travel, span - travel)
  return { offset, scale: clamp(edge / 0.14) }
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
      let scale = 1
      if (p < 0.42) {
        const t = p / 0.42
        offset = easeIn(t) * motion.distance
        scale = 1 - clamp((t - 0.6) / 0.4)
      } else if (p < 0.55) scale = 0
      else {
        const t = (p - 0.55) / 0.45
        offset = -(1 - easeOut(t)) * motion.distance
        scale = clamp(t / 0.4)
      }
      node.position.set(px + dx * offset, py, pz + dz * offset)
      node.scale.setScalar(Math.max(scale, 0.001))
      break
    }
    case 'drive': {
      const [dx, dz] = motion.dir
      const { offset, scale } = loop(smoother(p), motion.laps ?? 1, motion.min, motion.max)
      node.position.set(px + dx * offset, py, pz + dz * offset)
      node.scale.setScalar(Math.max(scale, 0.001))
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
      node.scale.setScalar(Math.max(frame.scale, 0.001))
      break
    }
    case 'bob': {
      node.position.y = py + Math.abs(Math.sin(TAU * motion.times * p)) * motion.height
      break
    }
  }
}
