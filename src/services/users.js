import { collection, doc, getDocFromServer, onSnapshot, runTransaction, serverTimestamp, updateDoc } from 'firebase/firestore'
import { auth, db, documentsUrl } from '../firebase.js'

// users/{uid} = { role: 'V' | 'J', displayName, online, lastActive }
const usersRef = collection(db, 'users')

export const ROLES = ['V', 'J']

const presence = (user, online) => ({
  displayName: user.displayName ?? '',
  online,
  lastActive: serverTimestamp(),
})

// 讀取自己的身份；還沒選過時回傳 null。
// 兩個授權 Email 只寫在 Firebase 後台的安全規則，其他帳號在這裡會得到 permission-denied。
export async function fetchRole(user) {
  const snapshot = await getDocFromServer(doc(usersRef, user.uid))
  const role = snapshot.data()?.role
  return ROLES.includes(role) ? role : null
}

// 身份只能設定一次；若另一個分頁已經設定過，保留原本的。
export function saveRole(user, role) {
  const ref = doc(usersRef, user.uid)
  return runTransaction(db, async (transaction) => {
    const saved = (await transaction.get(ref)).data()?.role
    if (!ROLES.includes(saved)) transaction.set(ref, { role, ...presence(user, true) })
  })
}

// 監聽兩人的資料，回傳 { V: {...}, J: {...} }，尚未設定身份的不會出現。
export function subscribeUsers(onData, onError) {
  return onSnapshot(
    usersRef,
    (snapshot) => {
      const byRole = {}
      for (const item of snapshot.docs) {
        const data = item.data({ serverTimestamps: 'estimate' })
        byRole[data.role] = { ...data, uid: item.id, lastActive: data.lastActive?.toMillis() ?? 0 }
      }
      onData(byRole)
    },
    onError,
  )
}

export const setOnline = (user, online) => updateDoc(doc(usersRef, user.uid), presence(user, online))

// 關閉視窗時 SDK 來不及送出寫入，改用 keepalive 請求，頁面關閉後瀏覽器仍會送完。
export function setOfflineOnUnload(user, token) {
  // 已登出時不再送出
  if (!token || auth.currentUser?.uid !== user.uid) return
  fetch(`${documentsUrl}/users/${user.uid}?updateMask.fieldPaths=online`, {
    method: 'PATCH',
    keepalive: true,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { online: { booleanValue: false } } }),
  }).catch(() => {})
}
