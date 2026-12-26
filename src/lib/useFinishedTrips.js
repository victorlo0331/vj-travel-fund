import { useEffect, useState } from 'react'
import { subscribeFinishedTrips } from '../services/tripTasks.js'

// 按過「完成旅行」的旅程 { [goalId]: 按下的時間 }，兩支手機即時同步；還沒讀到時為 null
export function useFinishedTrips() {
  const [finished, setFinished] = useState(null)
  useEffect(() => subscribeFinishedTrips(setFinished, (cause) => console.error('[完成旅行]', cause.code, cause.message)), [])
  return finished
}
