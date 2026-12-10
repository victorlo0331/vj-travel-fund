import { useEffect, useState } from 'react'

const CHECK_INTERVAL = 60_000
const SEEN_KEY = 'vj_seen_version'

// 建置時寫進程式的版本號（見 vite.config.js），與同一次建置的 version.json 相同。
// 不在載入時才抓 version.json，否則瀏覽器用到舊快取頁面時，會誤以為已經是新版。
export const APP_VERSION = __APP_VERSION__

async function fetchLatestVersion() {
  const response = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: 'no-store' })
  if (!response.ok) throw new Error(`version.json ${response.status}`)
  return (await response.json()).version
}

// 網頁開啟期間，每 60 秒與切回前景時檢查一次；發現新版本後回傳 true 並停止檢查。
export function useUpdateAvailable() {
  const [available, setAvailable] = useState(false)

  useEffect(() => {
    // 開發伺服器沒有 version.json
    if (import.meta.env.DEV || available) return
    let active = true

    async function check() {
      if (document.hidden) return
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
    document.addEventListener('visibilitychange', check)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [available])

  return available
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
