import { deleteField, doc, onSnapshot, runTransaction } from 'firebase/firestore'
import { db } from '../firebase.js'
import { requireOnline } from '../lib/offline.js'

// userSettings/{V|J}：各自的發薪日、快捷存款模板與「本月略過」的月份（見 lib/quickDeposits.js）
const settingsRef = (role) => doc(db, 'userSettings', role)

export const subscribeQuickSettings = (role, onData, onError) =>
  onSnapshot(settingsRef(role), (snapshot) => onData(snapshot.data()), onError)

// 用 transaction 等伺服器確認，離線時直接失敗；沒有發薪日時移除欄位
export const saveQuickSettings = async (role, { payday, templates }) => {
  requireOnline()
  return runTransaction(db, async (transaction) => {
    transaction.set(settingsRef(role), { payday: payday || deleteField(), templates }, { merge: true })
  })
}

export const skipPaydayMonth = async (role, monthKey) => {
  requireOnline()
  return runTransaction(db, async (transaction) => {
    transaction.set(settingsRef(role), { skippedMonth: monthKey }, { merge: true })
  })
}
