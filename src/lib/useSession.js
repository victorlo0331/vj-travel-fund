import { useEffect, useState } from 'react'
import { watchUser } from '../services/auth.js'
import { fetchRole } from '../services/users.js'
import { clearCopies, readCopy, saveCopy } from './offline.js'

// 登入服務或伺服器這麼久沒回應時，先用這台裝置上次的身分進入（只能看上次存下的內容）
const WAIT_MS = 4000

// 這台裝置上次成功登入的人；沒有網路時登入服務可能很久才回應，先用它代替真正的使用者
function savedMember() {
  const saved = readCopy('session')?.data
  if (!saved?.uid || !saved.role) return null
  const user = { uid: saved.uid, displayName: saved.displayName, offline: true, getIdToken: () => Promise.reject(new Error('離線中')) }
  return { status: 'member', user, role: saved.role }
}

// status：loading｜signedOut｜needsRole（附 user）｜member（附 user、role）
//         ｜blocked（附 user、cause）｜error（附 user、cause）
export function useSession() {
  const [session, setSession] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    // 帳號切換時，忽略前一個帳號較晚回來的查詢結果
    let latest = 0
    const wait = navigator.onLine ? WAIT_MS : 0
    const fallback = setTimeout(() => setSession((current) => (current.status === 'loading' && savedMember()) || current), wait)

    const unsubscribe = watchUser(async (user) => {
      clearTimeout(fallback)
      const current = ++latest
      if (!user) {
        clearCopies()
        return setSession({ status: 'signedOut' })
      }

      const saved = savedMember()
      const known = saved?.user.uid === user.uid ? { ...saved, user } : null
      if (saved && !known) clearCopies() // 換了帳號
      // 已經用上次的身分進入時不要跳回讀取畫面
      setSession((previous) => (known && previous.status === 'member' ? known : { status: 'loading' }))
      const slow = known && setTimeout(() => current === latest && setSession(known), wait)
      let next
      try {
        const role = await fetchRole(user)
        next = role ? { status: 'member', user, role } : { status: 'needsRole', user }
        if (role && current === latest) saveCopy('session', { uid: user.uid, displayName: user.displayName, role })
      } catch (cause) {
        console.error('[登入權限]', cause.code, cause.message, cause)
        // 只有安全規則拒絕才算不在白名單；其他錯誤（例如斷線）用上次的身分，沒有時讓使用者重試
        const blocked = cause.code === 'permission-denied'
        if (blocked) clearCopies()
        next = blocked ? { status: 'blocked', user, cause } : (known ?? { status: 'error', user, cause })
      }
      clearTimeout(slow)
      if (current === latest) setSession((previous) => (previous.status === 'member' && previous.user === user && previous.role === next.role ? previous : next))
    })
    return () => {
      latest = -1
      clearTimeout(fallback)
      unsubscribe()
    }
  }, [attempt])

  return { session, refresh: () => setAttempt((count) => count + 1) }
}
