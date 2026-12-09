import { useEffect, useState } from 'react'
import { subscribePermissions } from '../services/permissions.js'
import { ALL_ALLOWED, isAdmin, withDefaults } from './permissions.js'

// 回傳 can（目前使用者能用的功能）與 partner（J 的設定，供管理員編輯）。
export function usePermissions(role) {
  const [partner, setPartner] = useState(() => withDefaults())

  useEffect(
    () =>
      subscribePermissions(
        (saved) => setPartner(withDefaults(saved)),
        // 讀不到時沿用目前的設定；真正的限制仍由安全規則執行
        (cause) => console.error('[功能權限]', cause.code, cause.message),
      ),
    [],
  )

  return { can: isAdmin(role) ? ALL_ALLOWED : partner, partner }
}
