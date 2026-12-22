import { useSyncExternalStore } from 'react'

// 離線副本：把最近一次從伺服器讀到的內容存在這台裝置（localStorage 的 vj_offline_*），沒有網路時拿來看。
// 只供閱讀，離線時的修改一律擋下，不會排隊等連線後才送出，避免重複記帳。登出或失去權限時全部清掉。
const PREFIX = 'vj_offline_'
// 連不上伺服器多久後改看副本；navigator.onLine 為 true 但服務連不到（例如在中國大陸）時也適用
const GRACE_MS = 3000

const listeners = new Set()
// 目前拿不到最新內容的資料：{ 名稱 → 副本的儲存時間（沒有副本時為 null） }
const stale = new Map()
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

export function requireOnline() {
  if (state.offline) throw Object.assign(new Error('目前離線，無法寫入'), { code: 'offline', userMessage: '目前離線，只能查看；連上網路後再修改。' })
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
// 連不上時先給上次的副本，連上後自動換成最新內容。
export function withCopy(name, start, onData, onError) {
  let live = false // 這次開啟後曾經拿到最新內容
  let savedAt = null
  let timer = null

  function fresh() {
    clearTimeout(timer)
    timer = null
    if (stale.delete(name)) notify()
  }
  function goStale() {
    clearTimeout(timer)
    timer = null
    if (stale.has(name)) return
    if (!live) {
      const copy = readCopy(name)
      savedAt = copy?.savedAt ?? null
      if (copy) onData(copy.data)
    }
    stale.set(name, savedAt)
    notify()
  }
  const wait = () => (timer ??= setTimeout(goStale, navigator.onLine ? GRACE_MS : 0))
  // 還在等第一次回應時斷線，不用等完
  const dropped = () => !live && goStale()

  const unsubscribe = start(
    (data, fromCache) => {
      if (fromCache) {
        // 沒連過伺服器時，快取裡是空的，不能當成「沒有資料」
        if (live) onData(data)
        return wait()
      }
      live = true
      savedAt = Date.now()
      fresh()
      onData(data)
      saveCopy(name, data)
    },
    (cause) => {
      fresh()
      if (cause.code === 'permission-denied') clearCopies()
      onError(cause)
    },
  )
  wait()
  window.addEventListener('offline', dropped)
  return () => {
    window.removeEventListener('offline', dropped)
    fresh()
    unsubscribe()
  }
}
