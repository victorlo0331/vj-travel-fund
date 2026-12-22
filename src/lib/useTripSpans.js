import { useMemo } from 'react'
import { tripSpan } from './departure.js'
import { readCopy, useCopyVersion } from './offline.js'

// 各目標的旅程期間 { [goalId]: { start, end } | null }，依這台裝置存下的行程計算，離線時也能用
export function useTripSpans(goals) {
  const version = useCopyVersion()
  return useMemo(
    () => Object.fromEntries((goals ?? []).map((goal) => [goal.id, tripSpan(readCopy(`trip_${goal.id}`)?.data.items ?? [], goal.departureDate)])),
    // version 改變代表副本有更新
    [goals, version],
  )
}
