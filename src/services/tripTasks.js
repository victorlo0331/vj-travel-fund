import { collection, doc, getDocsFromServer, onSnapshot, orderBy, query, runTransaction, where, writeBatch } from 'firebase/firestore'
import { db } from '../firebase.js'
import { requireOnline, saveCopy, withCopy } from '../lib/offline.js'
import { ENTRY_KEY, ENTRY_TITLE, mergeGuide } from '../lib/entryTasks.js'
import { guideOf } from '../lib/flights.js'
import { KEPT, suggestedCardId } from '../lib/taskSuggestions.js'
import { MAX_TASK_ITEMS, signatureOf } from '../lib/tripTasks.js'

// tripTaskCards/{id} = { goalId, title, order, items: [{ id, name, address?, owner, note?, done, auto? }] }
// 細項與目標內項一樣存在卡片裡，修改時用 transaction 讀取最新內容再寫入，兩人同時編輯也不會互相覆蓋。
const cardsRef = collection(db, 'tripTaskCards')

// 用 transaction 寫入會等伺服器確認，離線時直接失敗
const commit = async (write) => {
  requireOnline()
  return runTransaction(db, async (transaction) => write(transaction))
}

const cardsQuery = query(cardsRef, orderBy('order'))

// 「完成旅行」的記號也存在這個集合：文件 id 為 {goalId}_finished，內容和任務卡片同格式（order 是按下的時間）。
// 不是任務，一律從卡片清單濾掉；復原時刪除。放在這裡不必改安全規則，AI 排程重建行程時也不會弄丟
const FINISH_TITLE = '完成旅行'
const FINISH_SUFFIX = '_finished'
const finishRef = (goalId) => doc(cardsRef, `${goalId}${FINISH_SUFFIX}`)
const isFinishMark = ({ id }) => id.endsWith(FINISH_SUFFIX)

// 收藏櫃的「展示台」也存在這裡：文件 id 為 showcase_V、showcase_J，goalId 固定為 SHOWCASE，items 為挑的模型 [{ id: 模型 key }]
const SHOWCASE = 'showcase'
const isShowcase = (item) => item.data().goalId === SHOWCASE

const toCards = (snapshot) => snapshot.docs.filter((item) => !isFinishMark(item) && !isShowcase(item)).map((item) => ({ id: item.id, ...item.data(), items: item.data().items ?? [] }))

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

export const subscribeFinishedTrips = (onData, onError) =>
  withCopy(
    'finished',
    (next, fail) =>
      onSnapshot(
        query(cardsRef, where('title', '==', FINISH_TITLE)),
        { includeMetadataChanges: true },
        // 使用者自己也可能取同名的任務卡片，所以再看 id
        ({ docs, metadata }) => next(Object.fromEntries(docs.filter(isFinishMark).map((item) => [item.data().goalId, item.data().order])), metadata.fromCache),
        fail,
      ),
    onData,
    onError,
    { optional: true },
  )

export const finishTrip = (goalId) => commit((transaction) => transaction.set(finishRef(goalId), { goalId, title: FINISH_TITLE, order: Date.now(), items: [] }))
export const resumeTrip = (goalId) => commit((transaction) => transaction.delete(finishRef(goalId)))
// 目標恢復成未完成時，在同一個 batch 一併清掉
export const clearFinishMark = (batch, goalId) => batch.delete(finishRef(goalId))

// 兩人各自挑的模型 { V: [key], J: [key] }，還沒挑過的沒有那一格
export const subscribeShowcase = (onData, onError) =>
  withCopy(
    'showcase',
    (next, fail) =>
      onSnapshot(
        query(cardsRef, where('goalId', '==', SHOWCASE)),
        { includeMetadataChanges: true },
        ({ docs, metadata }) => next(Object.fromEntries(docs.map((item) => [item.id.slice(SHOWCASE.length + 1), (item.data().items ?? []).map(({ id }) => id)])), metadata.fromCache),
        fail,
      ),
    onData,
    onError,
    { optional: true },
  )
export const saveShowcase = (role, keys) =>
  commit((transaction) => transaction.set(doc(cardsRef, `${SHOWCASE}_${role}`), { goalId: SHOWCASE, title: '展示台', order: 0, items: keys.map((id) => ({ id })) }))

// 細項只存有填的欄位
const cleanItem = ({ id, name, address, owner, note, done, auto }) => ({
  id,
  name,
  owner,
  done: Boolean(done),
  ...(address && { address }),
  ...(note && { note }),
  ...(auto && { auto }),
})

export function addTaskCard({ goalId, title, items }) {
  const ref = doc(cardsRef)
  // 以時間當排序值，必定排在重新排序過（0、1、2…）的卡片之後
  return commit((transaction) => transaction.set(ref, { goalId, title, order: Date.now(), items: items.map(cleanItem) }))
}

// 依行程建立與更新：一次寫入所有卡片。
// cards 為要加入的 [{ key, title, items }]：卡片已存在時（之前建立過，或對方剛按過）只補上還沒有的細項。
// stale 為和行程對不上的細項 [{ key, item, next?, accepted }]：accepted 時更新成 next（沒有 next 就移除），否則原樣保留並記下來，下次改行程前不再詢問。
// 勾選與負責對象一律不動；預覽之後才被改過的細項不碰。
export function applyTaskSuggestions(goalId, cards, stale = []) {
  const keys = [...new Set([...cards, ...stale].map(({ key }) => key))]
  return commit(async (transaction) => {
    const refs = keys.map((key) => doc(cardsRef, suggestedCardId(goalId, key)))
    // transaction 必須先讀完才能寫
    const saved = await Promise.all(refs.map((ref) => transaction.get(ref)))
    const order = Date.now()
    keys.forEach((key, index) => {
      const card = cards.find((item) => item.key === key)
      const old = saved[index].data()
      if (!old) {
        if (card) transaction.set(refs[index], { goalId, title: card.title, order: order + index, items: card.items.map(cleanItem) })
        return
      }
      const existing = old.items ?? []
      const checked = existing.flatMap((item) => {
        const change = stale.find((entry) => entry.key === key && entry.item.id === item.id)
        if (!change || signatureOf(change.item) !== signatureOf(item)) return [item]
        const { next, accepted } = change
        if (!accepted) return [{ ...item, auto: next ? signatureOf(next) : KEPT }]
        if (!next) return item.done === change.item.done ? [] : [item]
        const { name, note, address, auto } = next
        return [cleanItem({ ...item, name, note, address, auto })]
      })
      const added = (card?.items ?? []).filter(({ id }) => !existing.some((item) => item.id === id))
      transaction.update(refs[index], { items: [...checked, ...added.map(cleanItem)].slice(0, MAX_TASK_ITEMS) })
    })
  })
}

// 把舊的入境備忘錄（存在行程裡）併進行前任務，再從行程移除；同一個 transaction，不會只做一半，兩人同時打開也只搬一次。
export function moveGuideToTasks(goalId) {
  const planRef = doc(db, 'tripItineraries', goalId)
  return commit(async (transaction) => {
    const plan = (await transaction.get(planRef)).data()
    const guide = guideOf(plan?.items ?? [])
    if (!guide) return
    const keys = ['documents', 'essentials', 'luggage', ENTRY_KEY]
    const refs = keys.map((key) => doc(cardsRef, suggestedCardId(goalId, key)))
    const saved = (await Promise.all(refs.map((ref) => transaction.get(ref)))).map((snapshot) => snapshot.data())
    const merged = mergeGuide(guide.sections ?? [], (key) => saved[keys.indexOf(key)]?.items ?? [])
    if (!merged) return
    for (const [key, items] of Object.entries(merged)) {
      const index = keys.indexOf(key)
      if (saved[index]) transaction.update(refs[index], { items: items.map(cleanItem) })
      else transaction.set(refs[index], { goalId, title: ENTRY_TITLE, order: Date.now(), items: items.map(cleanItem) })
    }
    transaction.update(planRef, { items: plan.items.filter((item) => item.kind !== 'guide') })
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
