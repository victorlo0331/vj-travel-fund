import { useEffect, useState, useSyncExternalStore } from 'react'
import { getAiStatus, subscribeAiStatus } from './aiPlanner.js'

// AI 運算中（busy）或剛完成後 3 秒冷卻中（cooling）時，所有 AI 按鈕都先停用（locked）。
// 收到 429 後的冷卻（wait 為剩餘秒數，quota 為疑似今日額度用完）不停用按鈕：按下去直接用距離初稿，不送出請求。
export default function useAiStatus() {
  const { busy, coolUntil, penaltyUntil, strikes } = useSyncExternalStore(subscribeAiStatus, getAiStatus)
  const [now, setNow] = useState(() => Date.now())
  const penalized = penaltyUntil > now
  useEffect(() => {
    if (penaltyUntil <= Date.now()) return undefined
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [penaltyUntil])
  const cooling = !busy && coolUntil > 0
  const wait = penalized ? Math.ceil((penaltyUntil - now) / 1000) : 0
  return { busy, cooling, locked: busy || cooling, wait, quota: penalized && strikes >= 2 }
}

export const formatWait = (seconds) => (seconds >= 60 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : `${seconds} 秒`)

// 按鈕被別的 AI 請求鎖住或 429 冷卻中時顯示的文字（都沒有時回傳空字串）；local 為冷卻時改用的本機做法
export const aiWaitLabel = ({ busy, cooling, wait }, local = '先用距離排序') =>
  busy ? 'AI 忙碌中…' : cooling ? '⏳ 稍候幾秒…' : wait ? `🧭 ${local}（AI ${formatWait(wait)} 後恢復）` : ''
