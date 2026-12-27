import { useRef } from 'react'

// 點視窗外面關閉。要等整下點完（click）才關：手指一碰到就關的話，同一下會接著點到底下的按鈕。
// 按下時也要在外面，在視窗裡按住、拖到外面放開（例如選取文字）不關
export function useBackdropClose(ref) {
  const pressed = useRef(false)
  return {
    onPointerDown: (event) => {
      pressed.current = event.target === ref.current
    },
    onClick: (event) => {
      if (pressed.current && event.target === ref.current) ref.current.close()
      pressed.current = false
    },
  }
}
