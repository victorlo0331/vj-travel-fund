// V&J的旅遊基金：讓網站可以安裝成手機 App，並在網路不穩時先顯示上次的畫面。
// 基金資料一律即時讀取，不經過這裡快取；version.json 也不快取，才能正確提示「立即更新」。
const CACHE = 'vj-travel-fund-v1'
const SCOPE = self.registration.scope
const NETWORK_WAIT_MS = 4000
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

// 把首頁換成最新的。先存好它需要的程式與樣式才換，下次打開就能立刻顯示、不會缺檔案。
// 首頁不經過瀏覽器的 HTTP 快取，否則部署後約 10 分鐘內仍可能拿到舊的
async function refreshPage() {
  const cache = await caches.open(CACHE)
  const response = await fetch(SCOPE, { cache: 'no-store' })
  if (!response.ok) return
  const html = await response.clone().text()
  // 不是這個網站的頁面（例如 Wi-Fi 登入頁）就不存
  if (!html.includes('id="root"')) return
  const saved = await cache.match(SCOPE, MATCH)
  if (saved && (await saved.text()) === html) return
  const urls = [...html.matchAll(/(?:src|href)="([^"]*\/assets\/[^"]+\.(?:js|css))"/g)].map(([, path]) => new URL(path, SCOPE).href)
  await Promise.all(urls.map(async (url) => (await cache.match(url, MATCH)) ?? cache.add(url)))
  await cache.put(SCOPE, response)
}

// 打開網站：有存好的首頁就馬上用，同時在背景換成最新的。這次看到的若是舊版，網頁自己會提示「立即更新」
function openPage(event) {
  const saved = caches.open(CACHE).then((cache) => cache.match(SCOPE, MATCH))
  event.respondWith(saved.then((page) => page ?? fetch(event.request)))
  event.waitUntil(saved.then(refreshPage).catch(() => {}))
}

// 連線沒斷但超過 4 秒沒有回應時，先用存好的；沒有存過時繼續等
async function networkFirst(request) {
  const cache = await caches.open(CACHE)
  const saved = await cache.match(request, MATCH)
  try {
    const loading = fetch(request)
    const response = await (saved ? Promise.race([loading, new Promise((_, reject) => setTimeout(() => reject(new Error('連線逾時')), NETWORK_WAIT_MS))]) : loading)
    if (response.ok) cache.put(request, response.clone())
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
  if (request.mode === 'navigate') return openPage(event)
  // 首頁本身（path 為空）由「立即更新」自己存，這裡不攔
  if (!path || path.startsWith('?') || path.startsWith('version.json') || path.startsWith('offline.json')) return
  if (path.startsWith('assets/')) return event.respondWith(cacheFirst(request))
  event.respondWith(networkFirst(request))
})

// 事先存好首頁與所有畫面的程式（清單由 vite.config.js 產生），已經存過的不重複下載
async function storeOffline(entry) {
  await refreshPage()
  const cache = await caches.open(CACHE)
  const response = await fetch(`${SCOPE}offline.json`, { cache: 'no-store' })
  if (!response.ok) return
  const urls = (await response.json()).map((file) => SCOPE + file)
  for (const url of urls) if (!(await cache.match(url, MATCH))) await cache.add(url)
  // 開著的網頁已經是最新版時，才清掉舊版留下的程式與圖片；兩個大寫字母開頭的是看過的各國界線，留著
  if (!urls.includes(entry)) return
  const keep = new Set(urls)
  for (const { url } of await cache.keys()) if (/\/assets\/(?![A-Z]{2}-)[^/]+\.(js|css|webp)$/.test(url) && !keep.has(url)) await cache.delete(url, MATCH)
}

self.addEventListener('message', (event) => {
  if (event.data?.type === 'store-offline') event.waitUntil(storeOffline(event.data.entry).catch(() => {}))
})
