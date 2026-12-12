import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { TABS } from './BottomNav.jsx'

// 分頁軌道：每個分頁在軌道上有自己的格子（相對目前分頁的位置 k，間隔一個畫面寬加 --pager-gap），
// 整條軌道用 translate3d 平移。三種操作共用這條軌道：
// 1. 在主內容左右拖曳：目前頁面跟手移動，相鄰分頁從旁邊銜接，導覽列水滴同步偏移；放手吸附或回彈。
// 2. 按住導覽列滑動（beginPreview／preview／endPreview）：軌道跟著水滴的連續進度移動，放手吸附到最近的分頁。
// 3. 輕點導覽列（slideTo）：目標分頁畫在對應的一側，整頁滑過去。
// 平時只畫目前分頁，操作時才畫出需要的分頁。direction 只在第一次進入時為 0（播淡入）。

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

const clamp = (value) => Math.max(0, Math.min(KEYS.length - 1, value))

export default function TabPager({ ref, active, direction, onSwitch, renderPage, indicatorRef }) {
  const index = KEYS.indexOf(active)
  // 操作中才有：top 讓其他分頁對齊目前畫面頂端，slots 是要畫出的分頁與它的格子 { key: k }
  const [peek, setPeek] = useState(null)
  // 按住導覽列滑動時的狀態：current 是軌道目前的連續進度，target 是水滴的進度
  const lens = useRef(null)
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

  // 軌道一格的距離（畫面寬＋間隔）與其他分頁要對齊的高度
  function measure() {
    const track = trackRef.current
    const frame = frameRef.current
    const padding = parseFloat(getComputedStyle(frame).paddingLeft) || 16
    return { distance: track.offsetWidth + padding * 2, top: Math.max(0, -track.getBoundingClientRect().top) }
  }
  function moveTrack(x, animated) {
    const track = trackRef.current
    track.style.transition = animated ? `transform ${SETTLE_MS}ms ${EASE}` : 'none'
    track.style.transform = `translate3d(${x}px, 0, 0)`
  }
  // 吸附動畫結束後切換到 to（或留在原分頁），並收起其他分頁
  function finish(to, top, home) {
    window.setTimeout(() => {
      busy.current = false
      const { index: from, onSwitch: switchTo } = latest.current
      if (to !== from) {
        pendingScroll.current = top
        scrollHome.current = home
        switchTo(KEYS[to], 'drag')
      }
      setPeek(null)
    }, SETTLE_MS)
  }

  useImperativeHandle(ref, () => ({
    // 輕點導覽列：目標分頁畫在對應的一側（不經過中間的分頁），整頁滑過去
    slideTo(key) {
      const from = latest.current.index
      const to = KEYS.indexOf(key)
      if (busy.current || gesture.current || to < 0 || to === from || !trackRef.current) return
      const { distance, top } = measure()
      const side = Math.sign(to - from)
      busy.current = true
      flushSync(() => setPeek({ top, slots: { [key]: side } }))
      moveTrack(0, false)
      trackRef.current.getBoundingClientRect()
      moveTrack(-side * distance, true)
      const indicator = indicatorRef?.current
      if (indicator) {
        indicator.style.transition = `transform ${SETTLE_MS}ms ${EASE}`
        indicator.style.transform = `translateX(${to * 100}%)`
      }
      finish(to, top, true)
    },

    // 按住導覽列滑動：開始時回傳是否接手（其他切換進行中時不接）
    beginPreview() {
      if (busy.current || gesture.current || !trackRef.current) return false
      const { distance, top } = measure()
      busy.current = true
      lens.current = { current: latest.current.index, target: latest.current.index, distance, top, frame: 0 }
      flushSync(() => setPeek({ top, slots: {} }))
      moveTrack(0, false)
      return true
    },
    // progress：水滴中心的連續進度（0 ～ 分頁數 - 1）。軌道每幀以極短的緩衝追上，
    // 按下瞬間跳到遠處的分頁時也是滑過去而不是閃過去，一般滑動時與水滴同步
    preview(progress) {
      const state = lens.current
      if (!state) return
      state.target = clamp(progress)
      if (!state.frame) state.frame = requestAnimationFrame(step)
    },
    // 放手：軌道與水滴一起吸附到 to
    endPreview(to) {
      const state = lens.current
      if (!state) return
      cancelAnimationFrame(state.frame)
      lens.current = null
      const from = latest.current.index
      to = clamp(Math.round(to))
      flushSync(() => ensureSlots([to]))
      moveTrack(-(to - from) * state.distance, true)
      finish(to, state.top, true)
    },
  }))

  // 確保這些分頁已經畫在軌道上自己的格子
  function ensureSlots(indexes) {
    const from = latest.current.index
    setPeek((prev) => {
      if (!prev) return prev
      const missing = indexes.filter((i) => i !== from && KEYS[i] && !(KEYS[i] in prev.slots))
      if (!missing.length) return prev
      const slots = { ...prev.slots }
      for (const i of missing) slots[KEYS[i]] = i - from
      return { ...prev, slots }
    })
  }

  function step() {
    const state = lens.current
    if (!state) return
    const gap = state.target - state.current
    state.current = Math.abs(gap) < 0.002 ? state.target : state.current + gap * 0.45
    // 畫出軌道正在經過的兩個分頁，以及水滴指向的分頁（提早準備）
    ensureSlots([Math.floor(state.current), Math.ceil(state.current), Math.floor(state.target), Math.ceil(state.target)])
    moveTrack(-(state.current - latest.current.index) * state.distance, false)
    state.frame = state.current === state.target ? 0 : requestAnimationFrame(step)
  }

  useEffect(() => () => lens.current && cancelAnimationFrame(lens.current.frame), [])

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
        const here = latest.current.index
        const slots = {}
        if (KEYS[here - 1]) slots[KEYS[here - 1]] = -1
        if (KEYS[here + 1]) slots[KEYS[here + 1]] = 1
        setPeek({ top: g.top, slots })
      }
      const travel = dx - g.origin
      const next = KEYS[latest.current.index + (travel < 0 ? 1 : -1)]
      const offset = next ? Math.max(-g.distance, Math.min(g.distance, travel)) : rubberBand(travel, g.width)
      g.offset = offset
      g.next = next
      trackRef.current.style.transform = `translate3d(${offset}px, 0, 0)`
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
      track.style.transform = `translate3d(${commit ? -Math.sign(offset) * g.distance : 0}px, 0, 0)`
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

  const slots = peek?.slots ?? {}

  return (
    // 外框往左右延伸到容器內距，卡片陰影不會被裁掉；超出的其他分頁則裁在外框外。
    // 分頁之間的間隔 --pager-gap 等於左右內距相加，靜止時其他分頁剛好在畫面外
    <div ref={frameRef} className="-mx-4 overflow-x-clip px-4 [--pager-gap:2rem] sm:-mx-6 sm:px-6 sm:[--pager-gap:3rem]">
      <main ref={trackRef} className="relative">
        {KEYS.map((key) => {
          if (key === active) {
            return (
              <div key={key} className={`w-full min-w-0 ${direction == null ? '' : ENTER[direction]}`}>
                {renderPage(key)}
              </div>
            )
          }
          if (!(key in slots)) return null
          return (
            <div
              key={key}
              aria-hidden="true"
              inert
              className="absolute w-full min-w-0"
              style={{ top: peek.top, left: `calc(${slots[key]} * (100% + var(--pager-gap)))` }}
            >
              {renderPage(key)}
            </div>
          )
        })}
      </main>
    </div>
  )
}
