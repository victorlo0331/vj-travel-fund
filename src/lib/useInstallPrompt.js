import { useEffect, useState } from 'react'

// Android Chrome 會在可以安裝時發出 beforeinstallprompt；事件可能比畫面更早出現，所以載入時就先接住。
let deferred = null
const listeners = new Set()
const notify = () => listeners.forEach((listener) => listener(deferred))

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferred = event
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    notify()
  })
}

// 已經是從桌面 App 開啟的
export const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true

// 回傳可直接跳出安裝視窗的函式；瀏覽器不支援（例如 iPhone Safari）時為 null。
export function useInstallPrompt() {
  const [prompt, setPrompt] = useState(deferred)

  useEffect(() => {
    listeners.add(setPrompt)
    return () => listeners.delete(setPrompt)
  }, [])

  if (!prompt) return null
  return async () => {
    prompt.prompt()
    await prompt.userChoice
    deferred = null
    notify()
  }
}
