import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut as firebaseSignOut } from 'firebase/auth'
import { doc, getDocFromServer, setDoc } from 'firebase/firestore'
import { auth, db } from '../firebase.js'

const provider = new GoogleAuthProvider()
// 每次都讓使用者選帳號，登錯帳號時才換得回來
provider.setCustomParameters({ prompt: 'select_account' })

export const watchUser = (listener) => onAuthStateChanged(auth, listener)
export const signIn = () => signInWithPopup(auth, provider)
export const signOut = () => firebaseSignOut(auth)

const roles = ['V', 'J']

// 標記是哪一步失敗，讓畫面能顯示完整的錯誤資訊
async function step(name, action) {
  try {
    return await action()
  } catch (cause) {
    cause.step = name
    throw cause
  }
}

// 兩個授權 Email 只寫在 Firebase 後台的安全規則裡，前端不知道是誰。
// 讀取自己的 members/{Email}：非白名單帳號會得到 permission-denied。
// 第一次登入時文件還不存在，就自動建立；規則只接受該 Email 對應的代號，
// 所以依序嘗試 V、J，被接受的就是自己的代號。
export async function fetchRole(user) {
  const ref = doc(db, 'members', user.email)
  const snapshot = await step('讀取成員文件', () => getDocFromServer(ref))
  const saved = snapshot.data()?.role
  if (roles.includes(saved)) return saved

  return step('初始化成員文件', async () => {
    let denied
    for (const role of roles) {
      try {
        await setDoc(ref, { role })
        return role
      } catch (cause) {
        if (cause.code !== 'permission-denied') throw cause
        denied = cause
      }
    }
    throw denied
  })
}
