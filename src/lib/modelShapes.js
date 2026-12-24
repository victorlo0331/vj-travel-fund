// 所有微縮模型的造型：簡易模型（商圈、寄放行李、其他景點）與 dioramas.js 的微縮場景
// 只在背景執行緒組裝（modelWorker.js），主畫面不直接載入這份程式；scripts/check-clipping.mjs 也從這裡取得模型
import { DIORAMAS } from './dioramas.js'
import { awning, ball, cone, cyl, rbox, ring, tree } from './modelParts.js'

// ---------- 類別通用 ----------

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
  cat_shop: catShop,
  cat_luggage: catLuggage,
  cat_default: catDefault,
}
