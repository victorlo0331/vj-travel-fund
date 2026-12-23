import { collection, doc, getDocsFromServer, onSnapshot, orderBy, query, runTransaction, writeBatch } from 'firebase/firestore'
import { db } from '../firebase.js'
import { requireOnline, saveCopy, withCopy } from '../lib/offline.js'
import { suggestedCardId } from '../lib/taskSuggestions.js'
import { MAX_TASK_ITEMS } from '../lib/tripTasks.js'

// tripTaskCards/{id} = { goalId, title, order, items: [{ id, name, address?, owner, note?, done }] }
// 細項與目標內項一樣存在卡片裡，修改時用 transaction 讀取最新內容再寫入，兩人同時編輯也不會互相覆蓋。
const cardsRef = collection(db, 'tripTaskCards')

// 用 transaction 寫入會等伺服器確認，離線時直接失敗
const commit = async (write) => {
  requireOnline()
  return runTransaction(db, async (transaction) => write(transaction))
}

const cardsQuery = query(cardsRef, orderBy('order'))
const toCards = (snapshot) => snapshot.docs.map((item) => ({ id: item.id, ...item.data(), items: item.data().items ?? [] }))

export function subscribeTaskCards(onData, onError) {
  return withCopy(
    'tasks',
    (next, fail) => onSnapshot(cardsQuery, { includeMetadataChanges: true }, (snapshot) => next(toCards(snapshot), snapshot.metadata.fromCache), fail),
    onData,
    onError,
  )
}

// 先把所有任務卡片存在這台裝置，沒打開過旅行頁也能離線看
export const storeTaskCards = async () => saveCopy('tasks', toCards(await getDocsFromServer(cardsQuery)))

// 細項只存有填的欄位
const cleanItem = ({ id, name, address, owner, note, done }) => ({
  id,
  name,
  owner,
  done: Boolean(done),
  ...(address && { address }),
  ...(note && { note }),
})

export function addTaskCard({ goalId, title, items }) {
  const ref = doc(cardsRef)
  // 以時間當排序值，必定排在重新排序過（0、1、2…）的卡片之後
  return commit((transaction) => transaction.set(ref, { goalId, title, order: Date.now(), items: items.map(cleanItem) }))
}

// 依行程一鍵建立：一次寫入所有卡片。卡片已存在時（之前建立過，或對方剛按過）只補上還沒有的細項，不動原本的內容。
export function addSuggestedCards(goalId, suggestions) {
  return commit(async (transaction) => {
    const refs = suggestions.map(({ key }) => doc(cardsRef, suggestedCardId(goalId, key)))
    // transaction 必須先讀完才能寫
    const saved = await Promise.all(refs.map((ref) => transaction.get(ref)))
    const order = Date.now()
    suggestions.forEach(({ title, items }, index) => {
      const old = saved[index].data()
      if (!old) return transaction.set(refs[index], { goalId, title, order: order + index, items: items.map(cleanItem) })
      const existing = old.items ?? []
      const added = items.filter(({ id }) => !existing.some((item) => item.id === id))
      if (added.length) transaction.update(refs[index], { items: [...existing, ...added.map(cleanItem)].slice(0, MAX_TASK_ITEMS) })
    })
  })
}

function changeCard(id, change) {
  const ref = doc(cardsRef, id)
  return commit(async (transaction) => {
    const saved = (await transaction.get(ref)).data()
    if (!saved) throw Object.assign(new Error('卡片已被刪除'), { userMessage: '這張任務卡片剛剛被刪除了。' })
    transaction.update(ref, change(saved))
  })
}

// before 是開始編輯時的細項：只套用使用者改到的，保留對方在這段期間勾選的完成狀態與新增的細項。
export const updateTaskCard = (id, { title, before, items }) =>
  changeCard(id, (saved) => {
    const latest = saved.items ?? []
    const removed = new Set(before.filter((item) => !items.some(({ id }) => id === item.id)).map(({ id }) => id))
    const edited = items.map((item) => {
      const old = before.find(({ id }) => id === item.id)
      const current = latest.find(({ id }) => id === item.id)
      if (!old || !current) return cleanItem(item)
      const changes = Object.fromEntries(Object.entries(item).filter(([key, value]) => value !== old[key]))
      return cleanItem({ ...current, ...changes })
    })
    // 對方剛新增的細項排在最後
    const added = latest.filter((item) => !removed.has(item.id) && !before.some(({ id }) => id === item.id))
    // 對方剛刪掉、我卻沒改到的細項不要加回來
    const kept = edited.filter((item) => latest.some(({ id }) => id === item.id) || !before.some(({ id }) => id === item.id))
    return { title, items: [...kept, ...added] }
  })

export const toggleTaskItem = (cardId, itemId, done) =>
  changeCard(cardId, (saved) => ({ items: (saved.items ?? []).map((item) => (item.id === itemId ? { ...item, done } : item)) }))

// 依新的 id 順序排列，對方剛新增的排在最後
export const reorderTaskItems = (cardId, ids) =>
  changeCard(cardId, (saved) => {
    const position = ({ id }) => (ids.includes(id) ? ids.indexOf(id) : ids.length)
    return { items: [...(saved.items ?? [])].sort((a, b) => position(a) - position(b)) }
  })

export const deleteTaskCard = (id) => commit((transaction) => transaction.delete(doc(cardsRef, id)))

// 用 batch 讓畫面立即套用新順序，寫入失敗時 Firestore 會自動還原。
export async function reorderTaskCards(ids) {
  requireOnline()
  const batch = writeBatch(db)
  ids.forEach((id, order) => batch.update(doc(cardsRef, id), { order }))
  return batch.commit()
}
