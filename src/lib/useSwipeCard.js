// 左右滑卡片切換上一張／下一張：卡片跟著手指走，滑過門檻就滑出去、新卡片從另一側滑進來。
// 上下捲動仍交給瀏覽器（卡片要加 touch-pan-y），滑動後不觸發卡片裡的按鈕。
import { useEffect, useLayoutEffect, useRef } from 'react'

const START = 6 // 超過這個距離才判斷是左右滑還是上下捲
const FLICK = 0.3 // 平均每毫秒幾 px 以上算快速輕掃
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'

const isReduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

// id：目前卡片的識別；onStep(±1)：切到下一張或上一張。回傳外框的事件 bind、會移動的卡片 ref，以及按鈕共用的 step。
// 事件一定要放在不動的外框：卡片滑出去時再按下，才不會穿過去點到後面的彈窗（會被當成點外面而關閉）
export function useSwipeCard(id, onStep) {
  const ref = useRef(null)
  const drag = useRef(null)
  const leaving = useRef(null) // 正在滑出去的動畫
  const entering = useRef(0) // 新卡片從哪一側進來
  const swiped = useRef(false)

  const slide = (from, to, duration) =>
    ref.current.animate([{ transform: `translateX(${from}px)`, opacity: from ? 1 - Math.min(Math.abs(from) / 400, 0.6) : 1 }, { transform: `translateX(${to}px)`, opacity: to ? 0 : 1 }], {
      duration: isReduced() ? 0 : duration,
      easing: EASE,
    })

  const step = (direction) => {
    leaving.current?.cancel()
    leaving.current = null
    entering.current = direction
    onStep(direction)
  }

  // 換好內容後，從另一側滑進來
  useLayoutEffect(() => {
    ref.current.style.transform = ''
    if (entering.current) slide(entering.current * 120, 0, 260)
    entering.current = 0
  }, [id])

  useEffect(() => () => leaving.current?.cancel(), [])

  const release = (event, cancelled) => {
    const state = drag.current
    if (state?.pointer !== event.pointerId) return
    drag.current = null
    if (!state.active) return
    const { dx } = state
    ref.current.style.transform = ''
    const far = Math.abs(dx) > Math.min(ref.current.clientWidth * 0.22, 90)
    const flicked = Math.abs(dx) > 24 && Math.abs(dx) / Math.max(event.timeStamp - state.at, 1) > FLICK
    if (cancelled || !(far || flicked)) {
      slide(dx, 0, 240)
      return
    }
    const direction = dx < 0 ? 1 : -1
    const animation = slide(dx, -direction * ref.current.clientWidth * 0.6, 130)
    leaving.current = animation
    animation.onfinish = () => leaving.current === animation && step(direction)
  }

  const bind = {
    onPointerDown: (event) => {
      swiped.current = false
      if (!event.isPrimary || event.button !== 0 || leaving.current) return
      drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, at: event.timeStamp, active: false }
    },
    onPointerMove: (event) => {
      const state = drag.current
      if (state?.pointer !== event.pointerId) return
      const dx = event.clientX - state.x
      if (!state.active) {
        const dy = Math.abs(event.clientY - state.y)
        if (Math.max(Math.abs(dx), dy) < START) return
        if (dy >= Math.abs(dx)) {
          drag.current = null
          return
        }
        state.active = true
        swiped.current = true
        event.currentTarget.setPointerCapture(event.pointerId)
      }
      state.dx = dx
      ref.current.style.transform = `translateX(${dx}px)`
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

  return { ref, bind, step }
}
