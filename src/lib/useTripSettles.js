import { useMemo } from 'react'
import { summarizeExpenses } from './expenses.js'
import { readCopy, useCopyVersion } from './offline.js'

// 旅費還沒補清的旅程 { [goalId]: { debtor, creditor, amount } }，依這台裝置存下的旅費計算；讀不到旅費時為空，不推測
export function useTripSettles() {
  const version = useCopyVersion()
  return useMemo(
    () => {
      const trips = {}
      for (const record of readCopy('expenses')?.data ?? []) (trips[record.goalId] ??= []).push(record)
      return Object.fromEntries(
        Object.entries(trips)
          .map(([goalId, records]) => [goalId, summarizeExpenses(records).settle])
          .filter(([, settle]) => settle),
      )
    },
    // version 改變代表副本有更新
    [version],
  )
}
