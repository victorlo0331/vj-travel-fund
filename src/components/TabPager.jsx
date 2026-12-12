import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { TABS } from './BottomNav.jsx'

// 跟手拖曳切換分頁：手指或滑鼠左鍵左右拖曳時，目前頁面即時跟著移動，相鄰分頁從旁邊銜接進場，
// 導覽列的水滴依拖曳進度同步偏移；放手後依距離或速度吸附到相鄰分頁，否則回彈。
// 點導覽列切換時，新頁面依方向從右側或左側滑入（direction：1 右、-1 左、0 第一次進入、null 不播動畫）。

const KEYS = TABS.map(({ key }) => key)
// 超過這個距離才判斷手勢方向；橫向明顯大於縱向才鎖定成分頁拖曳
const DEADZONE = 10
const SNAP_DISTANCE = 70
const SNAP_RATIO = 0.22
// px/ms，放手前約 100ms 的平均速度
const SNAP_VELOCITY = 0.45
const SETTLE_MS = 320
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'
// 這些地方開始的手勢交給元件自己處理：世界地圖、旅程膠囊列、彈窗、輸入框、拖曳把手
const IGNORE = '[data-no-swipe], dialog, input, textarea, select, [contenteditable="true"], [aria-roledescription="sortable"], .touch-none'

// 第一頁往右拉、最後一頁往左拉時的邊界阻力：越拉越緊，最多約三分之一個畫面
function rubberBand(dx, width) {
  const limit = width * 0.35
  return Math.sign(dx) * limit * (1 - 1 / (Math.abs(dx) / limit + 1))
}

const ENTER = {
  1: 'animate-tab-from-right',
  '-1': 'animate-tab-from-left',
  0: 'animate-tab-in',
}

// ref.slideTo(key)：點導覽列時用，舊頁面整頁滑出、新頁面從同一側整頁滑入，跟拖曳切換一樣
export default function TabPager({ ref, active, direction, onSwitch, renderPage, indicatorRef }) {
  const index = KEYS.indexOf(active)
  // 拖曳中才畫出左右相鄰的分頁；top 是讓相鄰分頁對齊目前畫面頂端的位移
  const [peek, setPeek] = useState(null)
  const trackRef = useRef(null)
  const frameRef = useRef(null)
  const gesture = useRef(null)
  const busy = useRef(false)
  // 吸附切換後要把頁面捲動多少，讓剛滑進來的分頁停在原本看到的位置
  const pendingScroll = useRef(0)

  const latest = useRef({})
  latest.current = { index, onSwitch }
  // 點按切換後，新分頁滑進來再平滑捲回頂端
  const scrollHome = useRef(false)

  useImperativeHandle(ref, () => ({
    slideTo(key) {
      const { index: from, onSwitch: switchTo } = latest.current
      const to = KEYS.indexOf(key)
      const track = trackRef.current
      const frame = frameRef.current
      if (busy.current || gesture.current || to < 0 || to === from || !track || !frame) return
      const padding = parseFloat(getComputedStyle(frame).paddingLeft) || 16
      const distance = track.offsetWidth + padding * 2
      const top = Math.max(0, -track.getBoundingClientRect().top)
      busy.current = true
      // 先把目標分頁畫在對應的一側，再整條軌道滑過去
      flushSync(() => setPeek({ top, keys: [key] }))
      track.style.transition = 'none'
      track.style.transform = 'translateX(0px)'
      track.getBoundingClientRect()
      track.style.transition = `transform ${SETTLE_MS}ms ${EASE}`
      track.style.transform = `translateX(${-Math.sign(to - from) * distance}px)`
      const indicator = indicatorRef?.current
      if (indicator) {
        indicator.style.transition = `transform ${SETTLE_MS}ms ${EASE}`
        indicator.style.transform = `translateX(${to * 100}%)`
      }
      window.setTimeout(() => {
        busy.current = false
        pendingScroll.current = top
        scrollHome.current = true
        switchTo(key, 'drag')
        setPeek(null)
      }, SETTLE_MS)
    },
  }))

  // 分頁換好（或回彈完）後，在畫面更新前把拖曳用的樣式清掉
  useLayoutEffect(() => {
    if (peek) return
    const track = trackRef.current
    if (track) {
      track.style.transition = 'none'
      track.style.transform = ''
    }
    const indicator = indicatorRef?.current
    if (indicator) indicator.style.transition = ''
    if (pendingScroll.current) {
      window.scrollTo({
        top: Math.max(0, window.scrollY - pendingScroll.current),
        behavior: 'instant',
      })
      pendingScroll.current = 0
    }
    if (scrollHome.current) {
      scrollHome.current = false
      if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }, [active, peek, indicatorRef])

  useEffect(() => {
    const frame = frameRef.current
    if (!frame) return

    function moveIndicator(position, animated) {
      const indicator = indicatorRef?.current
      if (!indicator) return
      indicator.style.transition = animated ? `transform ${SETTLE_MS}ms ${EASE}` : 'none'
      indicator.style.transform = `translateX(${position * 100}%)`
    }

    function begin(x, y, target) {
      if (busy.current || !(target instanceof Element) || target.closest(IGNORE)) return false
      // 螢幕左右邊緣留給瀏覽器的返回手勢
      if (x < 16 || x > window.innerWidth - 16) return false
      gesture.current = {
        x,
        y,
        locked: false,
        samples: [{ t: performance.now(), x }],
      }
      return true
    }

    // 回傳 true 表示這次移動屬於分頁拖曳（呼叫端要阻止捲動）
    function move(x, y) {
      const g = gesture.current
      if (!g) return false
      const dx = x - g.x
      const dy = y - g.y
      if (!g.locked) {
        if (Math.hypot(dx, dy) < DEADZONE) return false
        if (Math.abs(dx) <= Math.abs(dy) * 1.2) {
          gesture.current = null
          return false
        }
        const track = trackRef.current
        const padding = parseFloat(getComputedStyle(frame).paddingLeft) || 16
        g.locked = true
        g.width = track.offsetWidth
        // 相鄰分頁與目前分頁之間隔著兩倍的外框內距，靜止時剛好在畫面外
        g.distance = track.offsetWidth + padding * 2
        g.top = Math.max(0, -track.getBoundingClientRect().top)
        g.origin = dx
        track.style.transition = 'none'
        setPeek({ top: g.top, keys: [KEYS[latest.current.index - 1], KEYS[latest.current.index + 1]] })
      }
      const travel = dx - g.origin
      const next = KEYS[latest.current.index + (travel < 0 ? 1 : -1)]
      const offset = next ? Math.max(-g.distance, Math.min(g.distance, travel)) : rubberBand(travel, g.width)
      g.offset = offset
      g.next = next
      trackRef.current.style.transform = `translateX(${offset}px)`
      moveIndicator(latest.current.index - offset / g.distance, false)
      const now = performance.now()
      g.samples.push({ t: now, x })
      while (g.samples.length > 2 && now - g.samples[0].t > 100) g.samples.shift()
      return true
    }

    function end() {
      const g = gesture.current
      gesture.current = null
      if (!g?.locked) return false
      const first = g.samples[0]
      const last = g.samples[g.samples.length - 1]
      const velocity = (last.x - first.x) / Math.max(1, last.t - first.t)
      const offset = g.offset ?? 0
      const commit =
        Boolean(g.next) &&
        (Math.abs(offset) > Math.min(SNAP_DISTANCE, g.width * SNAP_RATIO) || (Math.abs(velocity) > SNAP_VELOCITY && Math.sign(velocity) === Math.sign(offset)))
      const { index: from, onSwitch: switchTo } = latest.current
      const track = trackRef.current
      busy.current = true
      track.style.transition = `transform ${SETTLE_MS}ms ${EASE}`
      track.style.transform = `translateX(${commit ? -Math.sign(offset) * g.distance : 0}px)`
      moveIndicator(commit ? KEYS.indexOf(g.next) : from, true)
      window.setTimeout(() => {
        busy.current = false
        if (commit) {
          pendingScroll.current = g.top
          switchTo(g.next, 'drag')
        }
        setPeek(null)
      }, SETTLE_MS)
      return true
    }

    // 觸控：用非被動的 touchmove，鎖定成橫向拖曳後才阻止頁面上下捲動
    function touchStart(event) {
      if (event.touches.length !== 1) {
        if (gesture.current?.locked) end()
        gesture.current = null
        return
      }
      const touch = event.touches[0]
      begin(touch.clientX, touch.clientY, event.target)
    }
    function touchMove(event) {
      const touch = event.touches[0]
      if (touch && move(touch.clientX, touch.clientY) && event.cancelable) event.preventDefault()
    }
    function touchEnd() {
      end()
    }

    // 滑鼠：左鍵按住拖曳；拖曳期間不選取文字，放手後不觸發點擊
    function pointerDown(event) {
      if (event.pointerType !== 'mouse' || event.button !== 0) return
      if (!begin(event.clientX, event.clientY, event.target)) return
      window.addEventListener('pointermove', pointerMove)
      window.addEventListener('pointerup', pointerUp)
      window.addEventListener('pointercancel', pointerUp)
    }
    function pointerMove(event) {
      const wasLocked = gesture.current?.locked
      if (move(event.clientX, event.clientY) && !wasLocked) {
        document.body.style.userSelect = 'none'
        window.getSelection()?.removeAllRanges()
      }
    }
    function pointerUp() {
      window.removeEventListener('pointermove', pointerMove)
      window.removeEventListener('pointerup', pointerUp)
      window.removeEventListener('pointercancel', pointerUp)
      document.body.style.userSelect = ''
      if (end()) {
        const swallow = (event) => {
          event.stopPropagation()
          event.preventDefault()
        }
        window.addEventListener('click', swallow, {
          capture: true,
          once: true,
        })
        window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0)
      }
    }
    // 拖曳連結或圖片時不要變成瀏覽器的拖放
    function dragStart(event) {
      if (gesture.current) event.preventDefault()
    }

    frame.addEventListener('touchstart', touchStart, { passive: true })
    frame.addEventListener('touchmove', touchMove, { passive: false })
    frame.addEventListener('touchend', touchEnd)
    frame.addEventListener('touchcancel', touchEnd)
    frame.addEventListener('pointerdown', pointerDown)
    frame.addEventListener('dragstart', dragStart)
    return () => {
      frame.removeEventListener('touchstart', touchStart)
      frame.removeEventListener('touchmove', touchMove)
      frame.removeEventListener('touchend', touchEnd)
      frame.removeEventListener('touchcancel', touchEnd)
      frame.removeEventListener('pointerdown', pointerDown)
      frame.removeEventListener('dragstart', dragStart)
      pointerUp()
    }
  }, [indicatorRef])

  const neighbors = peek?.keys ?? []

  return (
    // 外框往左右延伸到容器內距，卡片陰影不會被裁掉；超出的相鄰分頁則裁在外框外
    <div ref={frameRef} className="-mx-4 overflow-x-clip px-4 sm:-mx-6 sm:px-6">
      <main ref={trackRef} className="relative">
        {KEYS.map((key) => {
          if (key === active) {
            return (
              <div key={key} className={`w-full min-w-0 ${direction == null ? '' : ENTER[direction]}`}>
                {renderPage(key)}
              </div>
            )
          }
          if (!neighbors.includes(key)) return null
          const before = KEYS.indexOf(key) < index
          return (
            <div
              key={key}
              aria-hidden="true"
              inert
              className={`absolute w-full min-w-0 ${before ? 'right-[calc(100%+2rem)] sm:right-[calc(100%+3rem)]' : 'left-[calc(100%+2rem)] sm:left-[calc(100%+3rem)]'}`}
              style={{ top: peek.top }}
            >
              {renderPage(key)}
            </div>
          )
        })}
      </main>
    </div>
  )
}
