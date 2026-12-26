import { useSyncExternalStore } from 'react'

// 離線副本：把最近一次從伺服器讀到的內容存在這台裝置（localStorage 的 vj_offline_*），沒有網路時拿來看。
// 只供閱讀，離線時的修改一律擋下，不會排隊等連線後才送出，避免重複記帳。登出或失去權限時全部清掉。
const PREFIX = 'vj_offline_'
// 連不上伺服器多久後改看副本；navigator.onLine 為 true 但服務連不到（例如在中國大陸）時也適用
const GRACE_MS = 3000

const listeners = new Set()
// 目前拿不到最新內容的資料：{ 名稱 → 副本的儲存時間（沒有副本時為 null） }
const stale = new Map()
// 畫面上是上次存下的副本、還沒等到伺服器最新內容的資料名稱
const unconfirmed = new Set()
let state = { offline: false, savedAt: null }
let version = 0

function notify() {
  const offline = !navigator.onLine || stale.size > 0
  // 有好幾份時顯示最舊的時間
  const times = [...stale.values()].filter(Boolean)
  const savedAt = times.length ? Math.min(...times) : null
  if (offline !== state.offline || savedAt !== state.savedAt) state = { offline, savedAt }
  listeners.forEach((listener) => listener())
}

function subscribeStore(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', notify)
  window.addEventListener('offline', notify)
  state = { offline: !navigator.onLine, savedAt: null }
}

export const useOffline = () => useSyncExternalStore(subscribeStore, () => state)
// 副本有更新時會改變的版本號
export const useCopyVersion = () => useSyncExternalStore(subscribeStore, () => version)

// 每個寫入都要先呼叫。name 為寫入前必須先是最新內容的資料（例如金額檢查依畫面上的基金計算），剛打開還在顯示副本時先擋下
export function requireOnline(name) {
  if (state.offline) throw Object.assign(new Error('目前離線，無法寫入'), { code: 'offline', userMessage: '目前離線，只能查看；連上網路後再修改。' })
  if (unconfirmed.has(name)) throw Object.assign(new Error('還在讀取最新內容'), { code: 'syncing', userMessage: '正在讀取最新內容，請等一兩秒再試一次。' })
}

export function readCopy(name) {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + name))
  } catch {
    return null
  }
}

export function saveCopy(name, data) {
  try {
    localStorage.setItem(PREFIX + name, JSON.stringify({ data, savedAt: Date.now() }))
  } catch {
    // 空間不足或瀏覽器停用時就沒有離線副本，不影響連線時使用
  }
  version += 1
  notify()
}

// 移除名稱開頭符合、但不在 keep 裡的副本
export function clearCopies(start = '', keep = []) {
  try {
    const kept = new Set(keep.map((name) => PREFIX + name))
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX + start) && !kept.has(key)) localStorage.removeItem(key)
  } catch {
    // 瀏覽器停用 localStorage 時本來就沒有副本
  }
  version += 1
  notify()
}

// 即時監聽，並附上離線副本。
// start(onSnapshot, onError) 開始監聽，onSnapshot(data, fromCache) 的 fromCache 代表還沒跟伺服器確認過。
// 有副本時馬上給副本，不用等網路；收到伺服器的內容後自動換成最新的。
// onData(data, confirmed) 的 confirmed 代表已經是伺服器的最新內容，false 為這台裝置的副本。
// 讀取被拒絕代表失去權限，會清掉全部副本；optional 為 true 的附加功能只清掉自己的那一份。
export function withCopy(name, start, onData, onError, { optional = false } = {}) {
  let live = false // 這次開啟後曾經拿到最新內容
  let timer = null
  const copy = readCopy(name)
  let savedAt = copy?.savedAt ?? null

  function fresh() {
    clearTimeout(timer)
    timer = null
    if (stale.delete(name)) notify()
  }
  function goStale() {
    clearTimeout(timer)
    timer = null
    if (stale.has(name)) return
    stale.set(name, savedAt)
    notify()
  }
  const wait = () => (timer ??= setTimeout(goStale, navigator.onLine ? GRACE_MS : 0))
  // 還在等第一次回應時斷線，不用等完
  const dropped = () => !live && goStale()

  if (copy) {
    unconfirmed.add(name)
    onData(copy.data, false)
  }
  const unsubscribe = start(
    (data, fromCache) => {
      if (fromCache) {
        // 沒連過伺服器時，快取裡是空的，不能當成「沒有資料」
        if (live) onData(data, true)
        return wait()
      }
      live = true
      savedAt = Date.now()
      unconfirmed.delete(name)
      fresh()
      onData(data, true)
      saveCopy(name, data)
    },
    (cause) => {
      fresh()
      if (cause.code === 'permission-denied') clearCopies(optional ? name : '')
      onError(cause)
    },
  )
  wait()
  window.addEventListener('offline', dropped)
  return () => {
    window.removeEventListener('offline', dropped)
    unconfirmed.delete(name)
    fresh()
    unsubscribe()
  }
}
