import { useCallback, useEffect, useRef, useState } from 'react'
import { useOffline } from './offline.js'
import { setOfflineOnUnload, setOnline, subscribeUsers } from '../services/users.js'

const HEARTBEAT_MS = 30_000
const ONLINE_WINDOW_MS = 60_000
const RECHECK_MS = 5_000
const LEAVE_TIMEOUT_MS = 2_000

const report = (cause) => console.error('[線上狀態]', cause.code, cause.message)

// 回報自己的線上狀態，並監聽兩人的狀態。
// 回傳 online（{ V, J }）與登出前要呼叫的 leave()。
export function usePresence(user) {
  const [users, setUsers] = useState({})
  const [now, setNow] = useState(Date.now)
  const leaving = useRef(false)
  const { offline } = useOffline()

  useEffect(() => {
    // 連不上時不回報，否則每 30 秒就多一筆等著送出的寫入；恢復後會立刻回報
    if (offline || user.offline) return
    let token
    leaving.current = false

    // 分頁在背景時不回報：瀏覽器會放慢背景計時器，燈號會忽明忽滅
    const beat = () => {
      if (leaving.current || document.hidden || !navigator.onLine) return
      user.getIdToken().then((value) => (token = value), report)
      setOnline(user, true).catch(report)
    }
    const unload = () => setOfflineOnUnload(user, token)

    beat()
    const timer = setInterval(beat, HEARTBEAT_MS)
    document.addEventListener('visibilitychange', beat)
    window.addEventListener('online', beat)
    window.addEventListener('pageshow', beat)
    window.addEventListener('beforeunload', unload)
    // 手機瀏覽器不一定會觸發 beforeunload
    window.addEventListener('pagehide', unload)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', beat)
      window.removeEventListener('online', beat)
      window.removeEventListener('pageshow', beat)
      window.removeEventListener('beforeunload', unload)
      window.removeEventListener('pagehide', unload)
    }
  }, [user, offline])

  useEffect(() => {
    const unsubscribe = subscribeUsers((next) => {
      setUsers(next)
      setNow(Date.now())
    }, report)
    const timer = setInterval(() => setNow(Date.now()), RECHECK_MS)
    return () => {
      unsubscribe()
      clearInterval(timer)
    }
  }, [])

  const leave = useCallback(async () => {
    leaving.current = true
    // 斷線時寫入不會完成，所以最多等 2 秒就繼續登出
    const timeout = new Promise((resolve) => setTimeout(resolve, LEAVE_TIMEOUT_MS))
    await Promise.race([setOnline(user, false).catch(report), timeout])
  }, [user])

  const isOnline = (person) => Boolean(person?.online) && now - person.lastActive < ONLINE_WINDOW_MS
  return { online: { V: isOnline(users.V), J: isOnline(users.J) }, leave }
}
