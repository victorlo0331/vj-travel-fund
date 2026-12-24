// V&J的旅遊基金：讓網站可以安裝成手機 App，並在網路不穩時先顯示上次的畫面。
// 基金資料一律即時讀取，不經過這裡快取；version.json 也不快取，才能正確提示「立即更新」。
const CACHE = 'vj-travel-fund-v1'
const SCOPE = self.registration.scope
const NETWORK_WAIT_MS = 4000
// 打開網站時等頁面的時間要短：等待期間畫面還是空的。先用存好的頁面也沒關係，有新版本會提示「立即更新」
const PAGE_WAIT_MS = 1500
// 檔案內容不會因請求標頭而不同，忽略 Vary 才不會明明存過卻找不到
const MATCH = { ignoreVary: true }

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

// 頁面本身（index.html）不經過瀏覽器的 HTTP 快取，否則部署後重新整理仍可能拿到約 10 分鐘內的舊頁面
// 連線沒斷但遲遲沒有回應時，超過等待時間（頁面 1.5 秒、其他 4 秒）就先用存好的；沒有存過時繼續等
async function networkFirst(request, fallbackUrl, fresh = false) {
  const cache = await caches.open(CACHE)
  const saved = await cache.match(fallbackUrl ?? request, MATCH)
  try {
    const loading = fetch(fresh ? new Request(request.url, { cache: 'no-store', credentials: 'same-origin' }) : request)
    const response = await (saved ? Promise.race([loading, new Promise((_, reject) => setTimeout(() => reject(new Error('連線逾時')), fresh ? PAGE_WAIT_MS : NETWORK_WAIT_MS))]) : loading)
    if (response.ok) cache.put(fallbackUrl ?? request, response.clone())
    return response
  } catch (cause) {
    if (saved) return saved
    throw cause
  }
}

// 建置後的檔名含雜湊，內容不會變，可以直接用快取
async function cacheFirst(request) {
  const cache = await caches.open(CACHE)
  const cached = await cache.match(request, MATCH)
  if (cached) return cached
  const response = await fetch(request)
  if (response.ok) cache.put(request, response.clone())
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(SCOPE)) return
  const path = request.url.slice(SCOPE.length)
  if (path.startsWith('version.json') || path.startsWith('offline.json')) return
  if (request.mode === 'navigate') return event.respondWith(networkFirst(request, SCOPE, true))
  if (path.startsWith('assets/')) return event.respondWith(cacheFirst(request))
  event.respondWith(networkFirst(request))
})

// 事先存好首頁與所有畫面的程式（清單由 vite.config.js 產生），已經存過的不重複下載
async function storeOffline() {
  const cache = await caches.open(CACHE)
  const response = await fetch(`${SCOPE}offline.json`, { cache: 'no-store' })
  if (!response.ok) return
  for (const file of await response.json()) {
    const url = SCOPE + file
    if (!(await cache.match(url, MATCH))) await cache.add(url)
  }
  if (!(await cache.match(SCOPE, MATCH))) await cache.add(SCOPE)
}

self.addEventListener('message', (event) => {
  if (event.data === 'store-offline') event.waitUntil(storeOffline().catch(() => {}))
})
