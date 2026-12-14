import { useSyncExternalStore } from 'react'
import { getAiStatus, subscribeAiStatus } from './aiPlanner.js'

// AI 運算中（busy）或剛完成後 3 秒冷卻中（cooling）時，所有 AI 按鈕都先停用（locked）
export default function useAiStatus() {
  const { busy, coolUntil } = useSyncExternalStore(subscribeAiStatus, getAiStatus)
  const cooling = !busy && coolUntil > 0
  return { busy, cooling, locked: busy || cooling }
}

// 按鈕被別的 AI 請求鎖住時顯示的文字（沒有鎖住時回傳空字串）
export const aiWaitLabel = ({ busy, cooling }) => (busy ? 'AI 忙碌中…' : cooling ? '⏳ 稍候幾秒…' : '')
