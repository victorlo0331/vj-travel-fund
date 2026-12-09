import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut as firebaseSignOut } from 'firebase/auth'
import { doc, getDocFromServer } from 'firebase/firestore'
import { auth, db } from '../firebase.js'

const provider = new GoogleAuthProvider()
// 每次都讓使用者選帳號，登錯帳號時才換得回來
provider.setCustomParameters({ prompt: 'select_account' })

export const watchUser = (listener) => onAuthStateChanged(auth, listener)
export const signIn = () => signInWithPopup(auth, provider)
export const signOut = () => firebaseSignOut(auth)

// 白名單：Firestore 的 members/{Email}，內容為 { role: 'V' } 或 { role: 'J' }。
// 不在白名單的帳號會被 firestore.rules 拒絕（permission-denied）；role 無效時回傳 null。
export async function fetchRole(user) {
  const snapshot = await getDocFromServer(doc(db, 'members', user.email))
  const role = snapshot.data()?.role
  return role === 'V' || role === 'J' ? role : null
}
