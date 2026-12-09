import { useEffect, useState } from 'react'
import { fetchRole, watchUser } from '../services/auth.js'

// status：loading｜signedOut｜member（附 role）｜blocked（附 email）｜error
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
        next = role ? { status: 'member', role } : { status: 'blocked', email: user.email }
      } catch (cause) {
        // 安全規則拒絕＝不在白名單；其他錯誤（例如斷線）則讓使用者重試
        if (cause.code === 'permission-denied') {
          next = { status: 'blocked', email: user.email }
        } else {
          console.error(cause)
          next = { status: 'error' }
        }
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
