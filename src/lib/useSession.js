import { useEffect, useState } from 'react'
import { watchUser } from '../services/auth.js'
import { fetchRole } from '../services/users.js'
import { clearCopies, readCopy, saveCopy } from './offline.js'

// 這台裝置上次成功登入的人；登入服務要連線才會回應，先用它代替真正的使用者
function savedMember() {
  const saved = readCopy('session')?.data
  if (!saved?.uid || !saved.role) return null
  const user = { uid: saved.uid, displayName: saved.displayName, offline: true, getIdToken: () => Promise.reject(new Error('離線中')) }
  return { status: 'member', user, role: saved.role }
}

// status：loading｜signedOut｜needsRole（附 user）｜member（附 user、role）
//         ｜blocked（附 user、cause）｜error（附 user、cause）
export function useSession() {
  // 這台裝置登入過就直接用上次的身分進入，畫面先顯示上次存下的內容；登入狀態與權限在背景確認，不符時馬上離開
  const [session, setSession] = useState(() => savedMember() ?? { status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    // 帳號切換時，忽略前一個帳號較晚回來的查詢結果
    let latest = 0
    const unsubscribe = watchUser(async (user) => {
      const current = ++latest
      if (!user) {
        clearCopies()
        return setSession({ status: 'signedOut' })
      }

      const saved = savedMember()
      const known = saved?.user.uid === user.uid ? { ...saved, user } : null
      if (saved && !known) clearCopies() // 換了帳號
      setSession(known ?? { status: 'loading' })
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
      if (current === latest) setSession((previous) => (previous.status === 'member' && previous.user === user && previous.role === next.role ? previous : next))
    })
    return () => {
      latest = -1
      unsubscribe()
    }
  }, [attempt])

  return { session, refresh: () => setAttempt((count) => count + 1) }
}
