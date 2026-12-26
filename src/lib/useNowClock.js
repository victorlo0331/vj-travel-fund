import { useEffect, useState } from 'react'
import { nowClock } from './daylight.js'

// 這台裝置現在的時間 { date, minutes }：每 30 秒與切回網站時更新，同一分鐘內不重新渲染
export function useNowClock() {
  const [now, setNow] = useState(() => nowClock())
  useEffect(() => {
    const tick = () =>
      setNow((previous) => {
        const next = nowClock()
        return next.minutes === previous.minutes && next.date === previous.date ? previous : next
      })
    const timer = setInterval(tick, 30000)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('focus', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('focus', tick)
    }
  }, [])
  return now
}
