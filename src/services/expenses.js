import { collection, doc, getDocsFromServer, onSnapshot, orderBy, query, runTransaction, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase.js'
import { requireOnline, saveCopy, withCopy } from '../lib/offline.js'

// tripExpenses/{id}：帶去的現金 { kind: 'cash', goalId, amount, currency, rate, paidBy, note, createdBy, createdAt }
// 當地的花費 { kind: 'spend', …同上, method, category, split, date }
// 結清 { kind: 'settle', …同帶去的現金 }：paidBy 已補給對方 amount 台幣（currency 固定 TWD、rate 為 1）
const expensesRef = collection(db, 'tripExpenses')
const expensesQuery = query(expensesRef, orderBy('createdAt', 'desc'))

const toExpenses = (snapshot) =>
  snapshot.docs.map((item) => {
    const data = item.data({ serverTimestamps: 'estimate' })
    return { id: item.id, kind: 'spend', method: 'card', ...data, createdAt: data.createdAt.toMillis() }
  })

// 後台還沒發布旅費的規則時只有旅費讀不到（permission-denied），不可清掉其他功能的離線副本
export const subscribeExpenses = (onData, onError) =>
  withCopy(
    'expenses',
    (next, fail) => onSnapshot(expensesQuery, { includeMetadataChanges: true }, (snapshot) => next(toExpenses(snapshot), snapshot.metadata.fromCache), fail),
    onData,
    onError,
    { optional: true },
  )

// 先把所有旅費存在這台裝置，沒打開過也能離線看
export const storeExpenses = async () => saveCopy('expenses', toExpenses(await getDocsFromServer(expensesQuery)))

// 用 transaction 寫入會等伺服器確認，離線時直接失敗
const commit = async (write) => {
  requireOnline()
  return runTransaction(db, async (transaction) => write(transaction))
}

// 結清與後來新增的幣別要等後台發布新規則才存得進去，被拒絕時說明原因，其他紀錄照常可用
const FIRST_CURRENCIES = ['TWD', 'JPY', 'CNY', 'THB', 'KRW', 'USD']
const explain = (expense) => (cause) => {
  const what = expense.kind === 'settle' ? '結清' : !FIRST_CURRENCIES.includes(expense.currency) && expense.currency
  if (cause.code !== 'permission-denied' || !what) throw cause
  const tip = expense.kind === 'settle' ? '' : '還沒發布前可以先改用台幣記。'
  throw Object.assign(new Error('安全規則還沒更新'), { code: 'rules-outdated', userMessage: `「${what}」還沒開通：請 V 先到 Firebase 後台發布新的安全規則。${tip}` })
}

export function addExpense(goalId, role, expense) {
  const ref = doc(expensesRef)
  return commit((transaction) => transaction.set(ref, { goalId, ...expense, createdBy: role, createdAt: serverTimestamp() })).catch(explain(expense))
}

// before 是開始編輯時的內容：只寫入使用者改到的欄位，不會蓋掉對方同時改的其他欄位
export function updateExpense(before, expense) {
  const changes = Object.fromEntries(Object.entries(expense).filter(([key, value]) => value !== before[key]))
  // 金額、幣別與匯率要一起換，才不會混到對方剛改的幣別
  if ('amount' in changes || 'currency' in changes || 'rate' in changes)
    Object.assign(changes, { amount: expense.amount, currency: expense.currency, rate: expense.rate })
  // 早期的紀錄沒有這兩欄，修改時一併補上
  Object.assign(changes, { kind: expense.kind, ...(expense.method && { method: expense.method }) })
  const ref = doc(expensesRef, before.id)
  return commit(async (transaction) => {
    if (!(await transaction.get(ref)).exists()) throw Object.assign(new Error('紀錄已被刪除'), { userMessage: '這筆紀錄剛剛被刪除了。' })
    transaction.update(ref, changes)
  }).catch(explain(expense))
}

export const deleteExpenses = (ids) => commit((transaction) => ids.forEach((id) => transaction.delete(doc(expensesRef, id))))
