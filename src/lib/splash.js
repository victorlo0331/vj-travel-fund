import { useEffect, useSyncExternalStore } from 'react'

// 開場動畫（V 與 J 跳跳、愛心、小飛機）的畫面寫在 index.html，網頁一打開就有，不必等程式載入。
// 這裡只決定什麼時候收起來：還有畫面在讀取（useSplash）就繼續播，都好了才淡出；登入後再讀取資料時也用同一個動畫。
const FIRST_MS = 1500 // 剛打開時至少播這麼久，讀得很快也看得到動畫
const AGAIN_MS = 700 // 之後再出現時至少播這麼久，避免一閃而過
const FADE_MS = 400 // 與 index.html 的 #splash 淡出時間相同

const splash = typeof document === 'undefined' ? null : document.getElementById('splash')
const listeners = new Set()
let waiting = 0 // 還在讀取的畫面數
let until = FIRST_MS // 最早可以收起來的時間（performance.now）
let timer = null
let gone = !splash

function setGone(value) {
  gone = value
  listeners.forEach((listener) => listener())
}

function hold() {
  waiting += 1
  clearTimeout(timer)
  if (splash && (gone || splash.classList.contains('leaving'))) {
    until = performance.now() + AGAIN_MS
    splash.hidden = false
    splash.classList.remove('leaving')
    setGone(false)
  }
  return () => {
    waiting -= 1
    if (waiting || !splash) return
    // 換到下一個讀取畫面時會馬上再 hold，計時器就取消，動畫不中斷
    timer = setTimeout(leave, Math.max(0, until - performance.now()))
  }
}

function leave() {
  splash.classList.add('leaving')
  timer = setTimeout(() => {
    splash.hidden = true
    setGone(true)
  }, FADE_MS)
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// 這個元件還在畫面上時播放開場動畫
export function useSplash() {
  useEffect(hold, [])
}

// 放在最外層：打開時就有上次的內容、沒有任何讀取畫面時，播完最短時間也會收起來
export function useSplashEnd() {
  useEffect(() => hold()(), [])
}

export const useSplashGone = () => useSyncExternalStore(subscribe, () => gone)
