import { useCallback, useState } from 'react'

const SEEN_KEY = 'vj_paid_hint_shown'

function hasSeen() {
  try {
    return localStorage.getItem(SEEN_KEY) === '1'
  } catch {
    return false
  }
}

// 「點一下項目就能標記已訂」的操作提示，每台裝置只出現一次。
export function usePaidHint() {
  const [seen, setSeen] = useState(hasSeen)

  const dismiss = useCallback(() => {
    setSeen(true)
    try {
      localStorage.setItem(SEEN_KEY, '1')
    } catch {
      // 瀏覽器停用 localStorage 時，只在這次開啟期間隱藏
    }
  }, [])

  return { visible: !seen, dismiss }
}
