import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut as firebaseSignOut } from 'firebase/auth'
import { auth } from '../firebase.js'

const provider = new GoogleAuthProvider()
// 每次都讓使用者選帳號，登錯帳號時才換得回來
provider.setCustomParameters({ prompt: 'select_account' })

export const watchUser = (listener) => onAuthStateChanged(auth, listener)
export const signIn = () => signInWithPopup(auth, provider)
export const signOut = () => firebaseSignOut(auth)
