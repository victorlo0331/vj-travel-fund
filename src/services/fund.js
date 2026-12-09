import { collection, deleteField, doc, onSnapshot, orderBy, query, runTransaction, serverTimestamp, writeBatch } from 'firebase/firestore'
import { db } from '../firebase.js'
import { isCompleted, tripIdOf } from '../lib/fund.js'

const goalsRef = collection(db, 'goals')
const transactionsRef = collection(db, 'transactions')

// 用 transaction 寫入會等伺服器確認，離線時直接失敗，
// 不會先排隊等之後才送出，避免使用者以為沒存到而重複記帳。
const commit = (write) => runTransaction(db, async (transaction) => write(transaction))

// 一次寫入多份文件，全部成功或全部不變。
// batch 在離線時會排隊等連線後才送出，先擋下來以免使用者誤以為沒有執行。
async function commitBatch(write) {
  if (!navigator.onLine) throw new Error('目前離線，無法寫入')
  const batch = writeBatch(db)
  write(batch)
  return batch.commit()
}

// 即時監聽目標與明細，兩者都讀到後才通知；回傳取消監聽的函式。
export function subscribe(onData, onError) {
  let goals
  let transactions
  const emit = () => goals && transactions && onData({ goals, transactions })

  const unsubscribeGoals = onSnapshot(
    query(goalsRef, orderBy('order')),
    (snapshot) => {
      goals = snapshot.docs.map((item) => {
        const data = item.data({ serverTimestamps: 'estimate' })
        return { id: item.id, ...data, completedAt: data.completedAt?.toMillis() ?? null }
      })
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

// 刪除出發結算時會一併恢復的目標。
export const findReopenedGoals = (ids, goals) => goals.filter((goal) => isCompleted(goal) && ids.includes(tripIdOf(goal.id)))

// 目標、V／J 與總金額都由明細加總而來（見 lib/fund.js），刪除後會自動回推，不需另外改金額。
// 若刪除的是出發結算，同時把該目標恢復成未完成。
export function deleteTransactions(ids, goals) {
  return commitBatch((batch) => {
    ids.forEach((id) => batch.delete(doc(transactionsRef, id)))
    findReopenedGoals(ids, goals).forEach((goal) =>
      batch.update(doc(goalsRef, goal.id), { status: deleteField(), completedAt: deleteField() }),
    )
  })
}

// 完成出發：鎖定目標，並新增一筆結算明細扣除旅費。
export function completeGoal({ goal, amount, by }) {
  return commitBatch((batch) => {
    batch.update(doc(goalsRef, goal.id), { status: 'completed', completedAt: serverTimestamp() })
    batch.set(doc(transactionsRef, tripIdOf(goal.id)), {
      type: 'trip',
      by,
      amount,
      goalId: goal.id,
      goalName: goal.name,
      note: `完成出發：${goal.name}`,
      createdAt: serverTimestamp(),
    })
  })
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
