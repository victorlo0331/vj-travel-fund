import { useEffect, useRef } from 'react'

const SECONDS_TO_READ = 6

// 累計真正看得到的時間：捲到畫面外、分頁在背景或被彈窗蓋住時不算。
export default function PaidHint({ onSeen }) {
  const ref = useRef(null)

  useEffect(() => {
    let inView = false
    let seconds = 0
    const observer = new IntersectionObserver((entries) => (inView = entries.at(-1).isIntersecting))
    observer.observe(ref.current)
    const timer = setInterval(() => {
      if (!inView || document.hidden || document.querySelector('dialog[open]')) return
      seconds += 1
      if (seconds >= SECONDS_TO_READ) onSeen()
    }, 1000)
    return () => {
      observer.disconnect()
      clearInterval(timer)
    }
  }, [onSeen])

  return (
    <p ref={ref} className="mt-1.5 text-xs text-ink-soft">
      訂好或付清了？點一下項目就能標記「已訂」。
    </p>
  )
}
