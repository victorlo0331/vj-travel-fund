import { doc, onSnapshot, runTransaction } from 'firebase/firestore'
import { db } from '../firebase.js'
import { requireOnline } from '../lib/offline.js'
import { toSaved } from '../lib/permissions.js'

const permissionsRef = doc(db, 'settings', 'permissions')

export const subscribePermissions = (onData, onError) =>
  onSnapshot(permissionsRef, (snapshot) => onData(snapshot.data()), onError)

// 用 transaction 等伺服器確認，離線時直接失敗
export const savePermissions = async (permissions) => {
  requireOnline()
  return runTransaction(db, async (transaction) => {
    transaction.set(permissionsRef, toSaved(permissions))
  })
}
