import { useEffect, useState } from 'react'
import { watchUser } from '../services/auth.js'
import { fetchRole } from '../services/users.js'

// status：loading｜signedOut｜needsRole（附 user）｜member（附 user、role）
//         ｜blocked（附 user、cause）｜error（附 user、cause）
export function useSession() {
  const [session, setSession] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    // 帳號切換時，忽略前一個帳號較晚回來的查詢結果
    let latest = 0
    const unsubscribe = watchUser(async (user) => {
      const current = ++latest
      if (!user) return setSession({ status: 'signedOut' })

      setSession({ status: 'loading' })
      let next
      try {
        const role = await fetchRole(user)
        next = role ? { status: 'member', user, role } : { status: 'needsRole', user }
      } catch (cause) {
        console.error('[登入權限]', cause.code, cause.message, cause)
        // 只有安全規則拒絕才算不在白名單；其他錯誤（例如斷線）讓使用者重試
        next = { status: cause.code === 'permission-denied' ? 'blocked' : 'error', user, cause }
      }
      if (current === latest) setSession(next)
    })
    return () => {
      latest = -1
      unsubscribe()
    }
  }, [attempt])

  return { session, refresh: () => setAttempt((count) => count + 1) }
}
