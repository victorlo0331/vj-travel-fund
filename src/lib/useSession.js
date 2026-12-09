import { useEffect, useState } from 'react'
import { fetchRole, watchUser } from '../services/auth.js'

// status：loading｜signedOut｜member（附 role）｜blocked（附 email、cause）｜error（附 cause）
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
        next = { status: 'member', role: await fetchRole(user) }
      } catch (cause) {
        console.error(`[登入權限] ${cause.step}失敗`, cause.code, cause.message, cause)
        // 只有安全規則拒絕才算不在白名單；其他錯誤（例如斷線）讓使用者重試
        const status = cause.code === 'permission-denied' ? 'blocked' : 'error'
        next = { status, email: user.email, cause }
      }
      if (current === latest) setSession(next)
    })
    return () => {
      latest = -1
      unsubscribe()
    }
  }, [attempt])

  return { session, retry: () => setAttempt((count) => count + 1) }
}
