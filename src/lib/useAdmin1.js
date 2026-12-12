import { useEffect, useState } from 'react'

// 各國的城市／行政區界線，每個國家一個檔案（打包後檔名含雜湊，可長期快取）。
// 打開里程碑時先在背景預載點亮的國家，滑鼠移上或手指剛碰到國家時也會預載，點進去時通常已經就緒。
const loaders = import.meta.glob('../data/admin1/*.json', { import: 'default' })
const pending = new Map()
// 已載入完成的圖資（沒有圖資的國家存 null），讀取時不必等下一個事件循環，畫面不會閃過「載入中」
const resolved = new Map()
// 固定的空陣列，避免每次重新算地圖
const EMPTY = []

function loadAdmin1(code) {
  if (!pending.has(code)) {
    const load = loaders[`../data/admin1/${code}.json`]
    const promise = (load ? load().then((data) => data.features) : Promise.resolve(null)).then((features) => {
      resolved.set(code, features)
      return features
    })
    // 載入失敗不留在快取，下次可以重試
    promise.catch(() => pending.delete(code))
    pending.set(code, promise)
  }
  return pending.get(code)
}

// 背景靜默預載，失敗也不打擾使用者（真的點進去時會再試）
export function prefetchAdmin1(code) {
  if (code && !resolved.has(code)) loadAdmin1(code).catch(() => {})
}

// 回傳 { status: 'idle' | 'loading' | 'ready' | 'missing' | 'error', features, error, retry }
export function useAdmin1(code) {
  const [failure, setFailure] = useState(null)
  const [, setLoaded] = useState(0)

  useEffect(() => {
    if (!code || resolved.has(code)) return
    let active = true
    loadAdmin1(code).then(
      () => active && setLoaded((count) => count + 1),
      (error) => active && setFailure({ code, error }),
    )
    return () => {
      active = false
    }
  }, [code, failure])

  const retry = () => setFailure(null)
  if (!code) return { status: 'idle', features: EMPTY, retry }
  if (resolved.has(code)) {
    const features = resolved.get(code)
    return { status: features ? 'ready' : 'missing', features: features ?? EMPTY, retry }
  }
  if (failure?.code === code) return { status: 'error', features: EMPTY, error: failure.error, retry }
  return { status: 'loading', features: EMPTY, retry }
}
