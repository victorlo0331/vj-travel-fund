import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './index.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// iPhone 的 Safari 不理會 user-scalable=no，另外擋下整頁的雙指縮放手勢。
// 地圖的縮放用的是 pointer 事件，不受影響。
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, (event) => event.preventDefault(), { passive: false })
}

// 註冊 Service Worker，讓網站可以安裝成手機 App；開發時不註冊，以免快取干擾
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .then(() => navigator.serviceWorker.ready)
      // 把還沒用到的畫面（旅行頁的 3D、地圖等）也先存好，離線時才打得開
      .then((registration) => registration.active?.postMessage('store-offline'))
      .catch((cause) => console.error('[App 安裝]', cause))
  })
}
