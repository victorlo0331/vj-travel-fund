import { collection, doc, onSnapshot, orderBy, query, runTransaction, serverTimestamp, writeBatch } from 'firebase/firestore'
import { db } from '../firebase.js'

const goalsRef = collection(db, 'goals')
const transactionsRef = collection(db, 'transactions')

// 用 transaction 寫入會等伺服器確認，離線時直接失敗，
// 不會先排隊等之後才送出，避免使用者以為沒存到而重複記帳。
const commit = (write) => runTransaction(db, async (transaction) => write(transaction))

// 即時監聽目標與明細，兩者都讀到後才通知；回傳取消監聽的函式。
export function subscribe(onData, onError) {
  let goals
  let transactions
  const emit = () => goals && transactions && onData({ goals, transactions })

  const unsubscribeGoals = onSnapshot(
    query(goalsRef, orderBy('order')),
    (snapshot) => {
      goals = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
      emit()
    },
    onError,
  )
  const unsubscribeTransactions = onSnapshot(
    query(transactionsRef, orderBy('createdAt', 'desc')),
    (snapshot) => {
      transactions = snapshot.docs.map((item) => {
        const data = item.data({ serverTimestamps: 'estimate' })
        return { id: item.id, ...data, createdAt: data.createdAt.toMillis() }
      })
      emit()
    },
    onError,
  )

  return () => {
    unsubscribeGoals()
    unsubscribeTransactions()
  }
}

export function addTransaction({ type, by, amount, goalId, goalName, note }) {
  const ref = doc(transactionsRef)
  return commit((transaction) => transaction.set(ref, { type, by, amount, goalId, goalName, note, createdAt: serverTimestamp() }))
}

export function addGoal({ name, targetAmount }) {
  const ref = doc(goalsRef)
  // 以時間當排序值，必定排在重新排序過（0、1、2…）的目標之後
  return commit((transaction) => transaction.set(ref, { name, targetAmount, order: Date.now() }))
}

export const updateGoal = (id, { name, targetAmount }) =>
  commit((transaction) => transaction.update(doc(goalsRef, id), { name, targetAmount }))

export const deleteGoal = (id) => commit((transaction) => transaction.delete(doc(goalsRef, id)))

// 用 batch 讓畫面立即套用新順序，寫入失敗時 Firestore 會自動還原。
export function reorderGoals(ids) {
  const batch = writeBatch(db)
  ids.forEach((id, order) => batch.update(doc(goalsRef, id), { order }))
  return batch.commit()
}
