import { useEffect, useState } from 'react'

const CHECK_INTERVAL = 60_000
const SEEN_KEY = 'vj_seen_version'

// 建置時寫進程式的版本號（見 vite.config.js），與同一次建置的 version.json 相同。
// 不在載入時才抓 version.json，否則瀏覽器用到舊快取頁面時，會誤以為已經是新版。
export const APP_VERSION = __APP_VERSION__

// 網址加時間戳、fetch 用 no-store，瀏覽器與 CDN 的快取都不會給到舊的版本號
async function fetchLatestVersion() {
  const response = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: 'no-store' })
  if (!response.ok) throw new Error(`version.json ${response.status}`)
  return (await response.json()).version
}

// 網頁開啟期間每 60 秒檢查一次；切回分頁、解鎖手機、App 從背景回來、從上一頁返回或重新連上網路時立即檢查。
// 發現新版本後回傳 true 並停止檢查。
export function useUpdateAvailable() {
  const [available, setAvailable] = useState(false)

  useEffect(() => {
    // 開發伺服器沒有 version.json
    if (import.meta.env.DEV || available) return
    let active = true

    let last = 0
    async function check() {
      // focus 與 visibilitychange 常常同時發生，2 秒內只查一次
      if (document.hidden || Date.now() - last < 2000) return
      last = Date.now()
      try {
        const latest = await fetchLatestVersion()
        // 版本號是建置時間，只有較新的才提示，避免部署途中讀到舊檔而誤報
        if (active && latest > APP_VERSION) setAvailable(true)
      } catch {
        // 離線或部署途中讀不到，下次再檢查
      }
    }

    check()
    const timer = setInterval(check, CHECK_INTERVAL)
    const events = ['focus', 'pageshow', 'online']
    document.addEventListener('visibilitychange', check)
    for (const type of events) window.addEventListener(type, check)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      for (const type of events) window.removeEventListener(type, check)
    }
  }, [available])

  return available
}

// 立即更新：把存在這台裝置的首頁換成最新的，再重新載入。模型圖片與沒改過的程式檔名不變，留著不用重新下載。
// 任何一步出錯或超過 3 秒都直接重新載入，不會卡在更新中；來不及換好時刪掉舊首頁，重新載入時直接向網路拿。
export async function applyUpdate() {
  const page = new URL(import.meta.env.BASE_URL, window.location.href).href
  const keys = 'caches' in window ? await caches.keys().catch(() => []) : []
  const eachCache = (run) => Promise.all(keys.map(async (key) => run(await caches.open(key))))
  const prepare = async () => {
    const registration = await navigator.serviceWorker?.getRegistration()
    await registration?.update()
    const response = await fetch(`${page}?t=${Date.now()}`, { cache: 'no-store' })
    if (!response.ok) throw new Error(`index.html ${response.status}`)
    await eachCache((cache) => cache.put(page, response.clone()))
    return true
  }
  const timeout = new Promise((resolve) => setTimeout(resolve, 3000))
  const done = await Promise.race([prepare(), timeout]).catch(() => false)
  if (!done && navigator.onLine) await eachCache((cache) => cache.delete(page, { ignoreVary: true })).catch(() => {})
  window.location.reload()
}

// 瀏覽器停用 localStorage 時讀寫會出錯，當作沒看過，不影響網站使用。
export function hasSeenVersion() {
  try {
    return localStorage.getItem(SEEN_KEY) === APP_VERSION
  } catch {
    return false
  }
}

export function markVersionSeen() {
  try {
    localStorage.setItem(SEEN_KEY, APP_VERSION)
  } catch {
    // 無法記錄時，下次進入會再顯示一次
  }
}
