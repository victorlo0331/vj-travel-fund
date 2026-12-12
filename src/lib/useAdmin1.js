import { useEffect, useState } from 'react'

// 各國的城市／行政區界線，點進該國時才載入，每個國家一個檔案（打包後檔名含雜湊，可長期快取）。
const loaders = import.meta.glob('../data/admin1/*.json', { import: 'default' })
const cache = new Map()
// 固定的空陣列，避免每次重新算地圖
const EMPTY = []

function loadAdmin1(code) {
  if (!cache.has(code)) {
    const load = loaders[`../data/admin1/${code}.json`]
    const promise = load ? load().then((data) => data.features) : Promise.resolve(null)
    // 載入失敗不留在快取，下次可以重試
    promise.catch(() => cache.delete(code))
    cache.set(code, promise)
  }
  return cache.get(code)
}

// 回傳 { status: 'loading' | 'ready' | 'missing' | 'error', features, error, retry }
export function useAdmin1(code) {
  const [result, setResult] = useState({ code: null })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!code) return
    let active = true
    loadAdmin1(code).then(
      (features) => active && setResult({ code, attempt, status: features ? 'ready' : 'missing', features: features ?? EMPTY }),
      (error) => active && setResult({ code, attempt, status: 'error', features: EMPTY, error }),
    )
    return () => {
      active = false
    }
  }, [code, attempt])

  const retry = () => setAttempt((value) => value + 1)
  if (!code) return { status: 'idle', features: EMPTY, retry }
  if (result.code !== code || result.attempt !== attempt) return { status: 'loading', features: EMPTY, retry }
  return { ...result, retry }
}
