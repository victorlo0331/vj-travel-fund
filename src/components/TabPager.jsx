import { startTransition, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { setPageMoving } from '../lib/pageMotion.js'
import { useSplashGone } from '../lib/splash.js'
import { MAIN_INDEX, TABS } from './BottomNav.jsx'

// 分頁軌道：每個分頁在軌道上有自己的格子（相對目前分頁的位置 k，間隔一個畫面寬加 --pager-gap），
// 整條軌道用 translate3d 平移。只有底部導覽列能切換分頁（主內容不攔截左右滑動，避免操作天數列、地圖時誤觸）：
// 1. 按住導覽列滑動（beginPreview／preview／endPreview）：軌道跟著水滴的連續進度移動，放手吸附到最近的分頁。
// 2. 輕點導覽列（slideTo）：目標分頁畫在對應的一側，整頁滑過去。
// 分頁準備好之後就不卸載：沒在看的收成高度 0（版面仍保留），滑動時直接露出來，不必當下重建整頁與 3D。
// 還沒看過的分頁在進入網站後趁空檔先準備好。direction 只在第一次進入時為 0（播淡入）。

const KEYS = TABS.map(({ key }) => key)
const SETTLE_MS = 320
const PREPARE_MS = 800 // 開場動畫收起多久後開始準備其他分頁
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'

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
  // 已經準備好、之後不再卸載的分頁
  const [ready, setReady] = useState(() => new Set([active]))
  const trackRef = useRef(null)
  const frameRef = useRef(null)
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
      setPageMoving(false)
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
      if (busy.current || to < 0 || to === from || !trackRef.current) return
      const { distance, top } = measure()
      const side = Math.sign(to - from)
      busy.current = true
      setPageMoving(true)
      flushSync(() => setPeek({ top, slots: { [key]: side } }))
      moveTrack(0, false)
      trackRef.current.getBoundingClientRect()
      moveTrack(-side * distance, true)
      const indicator = indicatorRef?.current
      if (indicator) {
        indicator.style.transition = `transform ${SETTLE_MS}ms ${EASE}`
        indicator.style.transform = `translateX(${to * 100}%)`
        indicator.style.setProperty('--main', to === MAIN_INDEX ? 1 : 0)
      }
      finish(to, top, true)
    },

    // 按住導覽列滑動：開始時回傳是否接手（其他切換進行中時不接）
    beginPreview() {
      if (busy.current || !trackRef.current) return false
      const { distance, top } = measure()
      busy.current = true
      setPageMoving(true)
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

  useEffect(
    () => () => {
      if (lens.current) cancelAnimationFrame(lens.current.frame)
      setPageMoving(false)
    },
    [],
  )

  // 還沒輪到準備就先滑到的分頁，也留著不卸載
  const shownKeys = [active, ...Object.keys(peek?.slots ?? {})]
  if (shownKeys.some((key) => !ready.has(key))) setReady(new Set([...ready, ...shownKeys]))

  // 趁空檔準備其他分頁（低優先、可中斷），第一次滑過去也不用等
  const splashGone = useSplashGone()
  useEffect(() => {
    if (!splashGone) return
    const timer = setTimeout(() => startTransition(() => setReady(new Set(KEYS))), PREPARE_MS)
    return () => clearTimeout(timer)
  }, [splashGone])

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

  const slots = peek?.slots ?? {}
  // 滑動中只有軌道在動，分頁內容沿用同一份元素，不跟著重新渲染
  const pages = useMemo(() => new Map(), [renderPage])
  const pageOf = (key) => {
    if (!pages.has(key)) pages.set(key, renderPage(key))
    return pages.get(key)
  }

  return (
    // 外框往左右延伸到容器內距，卡片陰影不會被裁掉；超出的其他分頁則裁在外框外。
    // 分頁之間的間隔 --pager-gap 等於左右內距相加，靜止時其他分頁剛好在畫面外
    <div ref={frameRef} className="-mx-4 overflow-x-clip px-4 [--pager-gap:2rem] sm:-mx-6 sm:px-6 sm:[--pager-gap:3rem]">
      <main ref={trackRef} className="relative">
        {KEYS.map((key) => {
          if (key === active) {
            return (
              <div key={key} className={`w-full min-w-0 ${direction == null ? '' : ENTER[direction]}`}>
                {pageOf(key)}
              </div>
            )
          }
          const shown = key in slots
          if (!shown && !ready.has(key)) return null
          return (
            <div
              key={key}
              aria-hidden="true"
              inert
              className={`absolute w-full min-w-0 ${shown ? '' : 'h-0 overflow-hidden'}`}
              style={shown ? { top: peek.top, left: `calc(${slots[key]} * (100% + var(--pager-gap)))` } : { top: 0, left: 0 }}
            >
              {pageOf(key)}
            </div>
          )
        })}
      </main>
    </div>
  )
}
