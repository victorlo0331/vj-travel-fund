import { collection, doc, getDocsFromServer, onSnapshot, orderBy, query, runTransaction, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase.js'
import { requireOnline, saveCopy, withCopy } from '../lib/offline.js'

// tripExpenses/{id} = { goalId, amount, currency, rate, category, paidBy, split, date, note, createdBy, createdAt }
const expensesRef = collection(db, 'tripExpenses')
const expensesQuery = query(expensesRef, orderBy('createdAt', 'desc'))

const toExpenses = (snapshot) =>
  snapshot.docs.map((item) => {
    const data = item.data({ serverTimestamps: 'estimate' })
    return { id: item.id, ...data, createdAt: data.createdAt.toMillis() }
  })

// 後台還沒發布記帳的規則時只有記帳讀不到（permission-denied），不可清掉其他功能的離線副本
export const subscribeExpenses = (onData, onError) =>
  withCopy(
    'expenses',
    (next, fail) => onSnapshot(expensesQuery, { includeMetadataChanges: true }, (snapshot) => next(toExpenses(snapshot), snapshot.metadata.fromCache), fail),
    onData,
    onError,
    { optional: true },
  )

// 先把所有花費存在這台裝置，沒打開過記帳也能離線看
export const storeExpenses = async () => saveCopy('expenses', toExpenses(await getDocsFromServer(expensesQuery)))

// 用 transaction 寫入會等伺服器確認，離線時直接失敗
const commit = async (write) => {
  requireOnline()
  return runTransaction(db, async (transaction) => write(transaction))
}

export function addExpense(goalId, role, expense) {
  const ref = doc(expensesRef)
  return commit((transaction) => transaction.set(ref, { goalId, ...expense, createdBy: role, createdAt: serverTimestamp() }))
}

// before 是開始編輯時的內容：只寫入使用者改到的欄位，不會蓋掉對方同時改的其他欄位
export function updateExpense(before, expense) {
  const changes = Object.fromEntries(Object.entries(expense).filter(([key, value]) => value !== before[key]))
  // 金額、幣別與匯率要一起換，才不會混到對方剛改的幣別
  if ('amount' in changes || 'currency' in changes || 'rate' in changes)
    Object.assign(changes, { amount: expense.amount, currency: expense.currency, rate: expense.rate })
  const ref = doc(expensesRef, before.id)
  return commit(async (transaction) => {
    if (!(await transaction.get(ref)).exists()) throw Object.assign(new Error('花費已被刪除'), { userMessage: '這筆花費剛剛被刪除了。' })
    if (Object.keys(changes).length > 0) transaction.update(ref, changes)
  })
}

export const deleteExpense = (id) => commit((transaction) => transaction.delete(doc(expensesRef, id)))
