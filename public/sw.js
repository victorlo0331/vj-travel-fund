// V&J的旅遊基金：讓網站可以安裝成手機 App，並在網路不穩時先顯示上次的畫面。
// 基金資料一律即時讀取，不經過這裡快取；version.json 也不快取，才能正確提示「立即更新」。
const CACHE = 'vj-travel-fund-v1'
const SCOPE = self.registration.scope

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

async function networkFirst(request, fallbackUrl) {
  const cache = await caches.open(CACHE)
  try {
    const response = await fetch(request)
    if (response.ok) cache.put(fallbackUrl ?? request, response.clone())
    return response
  } catch (cause) {
    const cached = await cache.match(fallbackUrl ?? request)
    if (cached) return cached
    throw cause
  }
}

// 建置後的檔名含雜湊，內容不會變，可以直接用快取
async function cacheFirst(request) {
  const cache = await caches.open(CACHE)
  const cached = await cache.match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (response.ok) cache.put(request, response.clone())
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(SCOPE)) return
  const path = request.url.slice(SCOPE.length)
  if (path.startsWith('version.json')) return
  if (request.mode === 'navigate') return event.respondWith(networkFirst(request, SCOPE))
  if (path.startsWith('assets/')) return event.respondWith(cacheFirst(request))
  event.respondWith(networkFirst(request))
})
