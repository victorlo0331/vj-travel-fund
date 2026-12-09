import { doc, onSnapshot, runTransaction } from 'firebase/firestore'
import { db } from '../firebase.js'

const permissionsRef = doc(db, 'settings', 'permissions')

export const subscribePermissions = (onData, onError) =>
  onSnapshot(permissionsRef, (snapshot) => onData(snapshot.data()), onError)

// 用 transaction 等伺服器確認，離線時直接失敗
export const savePermissions = (permissions) =>
  runTransaction(db, async (transaction) => {
    transaction.set(permissionsRef, permissions)
  })
