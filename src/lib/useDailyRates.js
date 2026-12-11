import { useCallback, useEffect, useState } from 'react'
import { loadDailyRates, refreshDailyRates } from './currency.js'

// 每日匯率：先顯示快取，需要時在背景更新。status：loading／ready／failed。
export function useDailyRates() {
  const [daily, setDaily] = useState(loadDailyRates)
  const [status, setStatus] = useState('loading')

  const load = useCallback(
    (options) =>
      refreshDailyRates(options).then(
        (next) => {
          setDaily(next)
          setStatus('ready')
        },
        (cause) => {
          console.error('[匯率]', cause)
          setStatus('failed')
        },
      ),
    [],
  )

  useEffect(() => {
    load()
  }, [load])

  function refresh() {
    setStatus('loading')
    load({ force: true })
  }

  return { daily, status, refresh }
}
