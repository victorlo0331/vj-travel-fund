// 組裝一種模型並依材質合併成可以直接交給顯示卡的陣列（不碰畫面與材質，背景執行緒與主執行緒都能跑）
import { PLACEHOLDERS } from './modelShapes.js'
import { builder, mergeParts } from './modelParts.js'

export function bakeModel(key) {
  const b = builder()
  ;(PLACEHOLDERS[key] ?? PLACEHOLDERS.cat_default)(b)
  return {
    ...mergeParts(b.parts),
    // 沿軌道移動的動作帶有曲線物件，先轉成純資料才能跨執行緒傳送（placeholders.js 再還原）
    rigs: b.rigs.map(({ pivot, motion, parts }) => ({ pivot, motion: motion.curve ? { ...motion, curve: motion.curve.toJSON() } : motion, ...mergeParts(parts) })),
    plate: b.plate,
    ownBase: Boolean(b.ownBase),
    fit: b.fit ?? 1,
    soft: b.outline === 'soft',
    fireworks: b.fireworks,
    club: b.club,
  }
}

// 傳送時直接移交、不複製的陣列
export function buffersOf(model) {
  return [model, ...model.rigs].flatMap(({ meshes, outline }) => [...meshes, ...(outline ? [outline] : [])]).flatMap(({ position, normal, index }) => [position.buffer, normal.buffer, index.buffer])
}
