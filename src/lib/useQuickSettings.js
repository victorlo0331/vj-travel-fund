import { useEffect, useState } from 'react'
import { subscribeQuickSettings } from '../services/quickDeposits.js'

const EMPTY = { payday: null, templates: [], skippedMonth: null }

// 即時讀取自己的發薪日與快捷存款模板；讀不到時當作還沒設定，不影響其他功能。
export function useQuickSettings(role) {
  const [settings, setSettings] = useState(EMPTY)

  useEffect(
    () =>
      subscribeQuickSettings(
        role,
        (saved) =>
          setSettings({
            payday: saved?.payday ?? null,
            templates: Array.isArray(saved?.templates) ? saved.templates : [],
            skippedMonth: saved?.skippedMonth ?? null,
          }),
        (cause) => console.error('[快捷存款]', cause.code, cause.message),
      ),
    [role],
  )

  return settings
}

// 今天的日期，跨日或切回前景時更新，讓發薪日提醒不用重新整理就會出現。
export function useToday() {
  const [today, setToday] = useState(() => new Date().toDateString())
  useEffect(() => {
    const check = () => setToday(new Date().toDateString())
    const timer = setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return today
}
