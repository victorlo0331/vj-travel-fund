// 所有微縮模型的造型：簡易模型（寄放行李）與 dioramas.js 的微縮場景
// 只在背景執行緒組裝（modelWorker.js），主畫面不直接載入這份程式；scripts/check-clipping.mjs 也從這裡取得模型
import { DIORAMAS } from './dioramas.js'
import { cyl, rbox, ring } from './modelParts.js'

// ---------- 類別通用 ----------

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

// 地標：airport、airport_pvg、garden、tower、skyline 與 cat_hotel、cat_park 為微縮場景（dioramas.js）；其餘類別為簡易模型
export const PLACEHOLDERS = {
  ...DIORAMAS,
  cat_luggage: catLuggage,
}
