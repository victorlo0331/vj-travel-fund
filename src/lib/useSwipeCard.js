// 左右滑卡片切換上一張／下一張：前後幾張卡片並排在同一條軌道上，軌道 1:1 跟著手指走，放手後順著速度滑到定位。
// 每張卡片的位置只由自己的格號決定（left: 格號 × 100%），換張時軌道不用歸位，所以不會空白或閃一下；
// 還在滑的時候再按下去，會從畫面上目前的位置接著走。上下捲動仍交給瀏覽器（外框要加 touch-pan-y）。
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

const START = 6 // 超過這個距離才判斷是左右滑還是上下捲
const FLICK = 0.3 // 放手時每毫秒幾 px 以上算輕掃
const RECENT_MS = 90 // 放手速度只看最後這段時間
const EASE = 'cubic-bezier(0.25, 0.8, 0.25, 1)'
const EASE_START = 3.2 // 上面曲線一開始的斜率，用來讓放手後的速度接得上手指
const MIN_MS = 260
const MAX_MS = 420
const REST_MS = 300 // 停下來多久才算沒在滑，連續滑動時中間不算停
export const NEARBY = [-2, -1, 0, 1, 2] // 要畫出來的格子：連續快滑時後面兩張都已經準備好

const isReduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

// start：一開始的格號；onMoving(是否在滑)：手指碰到與停下來時通知，讓 3D 把時間讓給滑動。
// 回傳目前格號 slot、外框 frameRef 與事件 bind、軌道 trackRef，以及按鈕共用的 step(±1)。
// 事件一定要放在不動的外框，滑動中按下才不會穿過去點到後面的彈窗（會被當成點外面而關閉）
export function useSwipeCard(start, onMoving) {
  const [slot, setSlot] = useState(start)
  const at = useRef(start) // 最新的格號，不等重新渲染
  const frameRef = useRef(null)
  const trackRef = useRef(null)
  const drag = useRef(null)
  const swiped = useRef(false)
  const height = useRef(0)
  const rest = useRef(0)
  const moving = useRef(false)
  const notify = useRef(onMoving)

  const place = (offset) => {
    trackRef.current.style.transform = `translate3d(calc(${at.current * -100}% + ${offset}px), 0, 0)`
  }
  // 畫面上目前離定位多遠（滑到一半時不是 0）
  const offsetNow = () => new DOMMatrixReadOnly(getComputedStyle(trackRef.current).transform).m41 + at.current * trackRef.current.clientWidth

  const move = () => {
    clearTimeout(rest.current)
    if (moving.current) return
    moving.current = true
    notify.current(true)
  }
  // 再過 after 毫秒就會停下來
  const relax = (after) => {
    clearTimeout(rest.current)
    rest.current = setTimeout(() => {
      moving.current = false
      notify.current(false)
    }, after + REST_MS)
  }
  // 滑到目前格號的定位；speed 為放手時的速度（px／毫秒）
  const settle = (distance, speed = 0) => {
    const duration = isReduced() ? 0 : Math.min(Math.max((EASE_START * Math.abs(distance)) / Math.max(speed, 0.01), MIN_MS), MAX_MS)
    trackRef.current.style.transition = `transform ${duration}ms ${EASE}`
    place(0)
    relax(duration)
  }
  const go = (direction, offset, speed) => {
    move()
    // 焦點在滑走的卡片裡時移到外框，左右方向鍵才能繼續用
    if (trackRef.current.contains(document.activeElement)) frameRef.current.focus({ preventScroll: true })
    height.current = frameRef.current.offsetHeight
    at.current += direction
    settle(offset + direction * trackRef.current.clientWidth, speed)
    setSlot(at.current)
  }
  const step = (direction) => go(direction, offsetNow())

  useEffect(() => {
    notify.current = onMoving
  })

  // 前後兩張高度不同時（例如解鎖它的旅程比較多），外框平順地變高變矮
  useLayoutEffect(() => {
    if (!trackRef.current.style.transform) place(0)
    const from = height.current
    height.current = 0
    const to = frameRef.current.offsetHeight
    if (from && from !== to && !isReduced()) frameRef.current.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: MIN_MS, easing: EASE })
  }, [slot])

  useEffect(() => () => clearTimeout(rest.current), [])

  // 只是點一下或上下捲：滑到一半被按住的接著滑完
  const letGo = ({ caught, offset }) => (caught ? settle(offset) : relax(0))

  const release = (event, cancelled) => {
    const state = drag.current
    if (state?.pointer !== event.pointerId) return
    drag.current = null
    if (!state.active) {
      letGo(state)
      return
    }
    const { dx } = state
    const first = state.samples.find(({ time }) => event.timeStamp - time <= RECENT_MS)
    const speed = first ? (event.clientX - first.x) / Math.max(event.timeStamp - first.time, 8) : 0
    const flicked = Math.abs(speed) > FLICK
    const far = Math.abs(dx) > Math.min(trackRef.current.clientWidth * 0.22, 90)
    // 往回輕掃代表反悔，不切換
    if (!cancelled && dx && (flicked ? speed * dx > 0 : far)) go(dx < 0 ? 1 : -1, state.offset + dx, Math.abs(speed))
    else settle(state.offset + dx, Math.abs(speed))
  }

  const bind = {
    onPointerDown: (event) => {
      swiped.current = false
      if (!event.isPrimary || event.button !== 0) return
      const caught = moving.current
      const offset = caught ? offsetNow() : 0
      if (caught) {
        // 還在滑：停在手指按下的位置，接著跟著手指走
        trackRef.current.style.transition = 'none'
        place(offset)
      }
      move() // 一碰到就先讓 3D 停下來，跟手的第一格才不會卡
      drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, offset, caught, samples: [], active: false }
    },
    onPointerMove: (event) => {
      const state = drag.current
      if (state?.pointer !== event.pointerId) return
      if (!state.active) {
        const dx = Math.abs(event.clientX - state.x)
        const dy = Math.abs(event.clientY - state.y)
        if (Math.max(dx, dy) < START) return
        if (dy >= dx) {
          drag.current = null
          letGo(state)
          return
        }
        state.active = true
        state.x = event.clientX // 從判斷出左右滑的位置開始跟，卡片不會先跳一下
        swiped.current = true
        trackRef.current.style.transition = 'none'
        event.currentTarget.setPointerCapture(event.pointerId)
      }
      state.dx = event.clientX - state.x
      state.samples.push({ x: event.clientX, time: event.timeStamp })
      if (state.samples.length > 12) state.samples.shift()
      place(state.offset + state.dx)
    },
    onPointerUp: (event) => release(event, false),
    onPointerCancel: (event) => release(event, true),
    onClickCapture: (event) => {
      if (!swiped.current) return
      swiped.current = false
      event.preventDefault()
      event.stopPropagation()
    },
  }

  return { slot, frameRef, trackRef, bind, step }
}
