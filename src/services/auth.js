import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut as firebaseSignOut } from 'firebase/auth'
import { auth } from '../firebase.js'
import { clearCopies } from '../lib/offline.js'

const provider = new GoogleAuthProvider()
// 每次都讓使用者選帳號，登錯帳號時才換得回來
provider.setCustomParameters({ prompt: 'select_account' })

export const watchUser = (listener) => onAuthStateChanged(auth, listener)
export const signIn = () => signInWithPopup(auth, provider)
// 登出時一併清掉存在這台裝置的離線副本
export const signOut = () => {
  clearCopies()
  return firebaseSignOut(auth)
}
