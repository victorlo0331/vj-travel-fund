// 分頁是否正在左右滑動。滑動期間 3D 微縮導覽暫停繪製與烘焙模型，把時間全部留給滑動，停下後再接著動。
// 不用 React state：滑動中不該為了這件事重新渲染任何元件。
const RESUME_MS = 150 // 停下後稍等一下才接著動：離開畫面的 3D 這時已經知道自己看不見，不會多畫幾格

const listeners = new Set()
let moving = false
let timer = null

export const isPageMoving = () => moving

function change(next) {
  if (moving === next) return
  moving = next
  listeners.forEach((listener) => listener(next))
}

export function setPageMoving(next) {
  clearTimeout(timer)
  if (next) change(true)
  else timer = setTimeout(() => change(false), RESUME_MS)
}

// 開始或停止滑動時通知；回傳取消監聽的函式
export function onPageMotion(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
