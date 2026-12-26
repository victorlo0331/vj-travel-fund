import { collection, deleteField, doc, onSnapshot, orderBy, query, runTransaction, serverTimestamp, writeBatch } from 'firebase/firestore'
import { db } from '../firebase.js'
import { requireOnline, withCopy } from '../lib/offline.js'
import { isCompleted, mergeSubItems, movedRecord, sumSubItems, tripIdOf } from '../lib/fund.js'
import { clearFinishMark } from './tripTasks.js'

const goalsRef = collection(db, 'goals')
const transactionsRef = collection(db, 'transactions')

// 用 transaction 寫入會等伺服器確認，離線時直接失敗，
// 不會先排隊等之後才送出，避免使用者以為沒存到而重複記帳。
const commit = async (write) => {
  requireOnline('fund')
  return runTransaction(db, async (transaction) => write(transaction))
}

// 一次寫入多份文件，全部成功或全部不變。
// batch 在離線時會排隊等連線後才送出，先擋下來以免使用者誤以為沒有執行。
async function commitBatch(write) {
  requireOnline('fund')
  const batch = writeBatch(db)
  write(batch)
  return batch.commit()
}

// 即時監聽目標與明細，兩者都讀到後才通知；離線時給上次存下的內容。回傳取消監聽的函式。
export const subscribe = (onData, onError) => withCopy('fund', listen, onData, onError)

function listen(onData, onError) {
  let goals
  let transactions
  const cached = { goals: true, transactions: true }
  const emit = () => goals && transactions && onData({ goals, transactions }, cached.goals || cached.transactions)

  const unsubscribeGoals = onSnapshot(
    query(goalsRef, orderBy('order')),
    { includeMetadataChanges: true },
    (snapshot) => {
      cached.goals = snapshot.metadata.fromCache
      goals = snapshot.docs.map((item) => {
        const data = item.data({ serverTimestamps: 'estimate' })
        const subItems = data.subItems ?? []
        const targetAmount = subItems.length > 0 ? sumSubItems(subItems) : data.targetAmount
        return {
          id: item.id,
          ...data,
          subItems,
          targetAmount,
          departureDate: data.departureDate ?? '',
          notes: data.notes ?? '',
          countryCode: data.countryCode ?? '',
          // 城市可複選；舊資料只有單一字串 city，讀取時轉成陣列
          cities: data.cities ?? (data.city ? [data.city] : []),
          memoryNotes: { V: data.memoryNoteV ?? '', J: data.memoryNoteJ ?? '' },
          completedAt: data.completedAt?.toMillis() ?? null,
        }
      })
      emit()
    },
    onError,
  )
  const unsubscribeTransactions = onSnapshot(
    query(transactionsRef, orderBy('createdAt', 'desc')),
    { includeMetadataChanges: true },
    (snapshot) => {
      cached.transactions = snapshot.metadata.fromCache
      transactions = snapshot.docs.map((item) => {
        const data = item.data({ serverTimestamps: 'estimate' })
        return { id: item.id, ...data, createdAt: data.createdAt.toMillis(), ...(data.editedAt && { editedAt: data.editedAt.toMillis() }) }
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

// advanceFor 只用於代墊的存入，creditor 只用於還款；createdBy 是管理員代對方新增時的實際操作人。
// subItemId 指定歸入的內項；templateId 是用快捷存款模板存入時的模板，用來判斷本月是否已經存過。
export function addTransaction({ type, by, amount, goalId, goalName, note, advanceFor, creditor, createdBy, subItemId, templateId }) {
  const ref = doc(transactionsRef)
  return commit((transaction) =>
    transaction.set(ref, {
      type,
      by,
      amount,
      goalId,
      goalName,
      note,
      createdAt: serverTimestamp(),
      ...(advanceFor && { advanceFor }),
      ...(creditor && { creditor }),
      ...(createdBy && { createdBy }),
      ...(subItemId && { subItemId }),
      ...(templateId && { templateId }),
    }),
  )
}

// 修改自己那筆的金額與備註；目標、V／J 與總金額都由明細加總，會自動重算。
export const editTransaction = (id, { amount, note }) =>
  commit((transaction) => transaction.update(doc(transactionsRef, id), { amount, note, editedAt: serverTimestamp() }))

// 刪除出發結算時會一併恢復的目標。
export const findReopenedGoals = (ids, goals) => goals.filter((goal) => isCompleted(goal) && ids.includes(tripIdOf(goal.id)))

// 目標、V／J 與總金額都由明細加總而來（見 lib/fund.js），刪除後會自動回推，不需另外改金額。
// 若刪除的是出發結算，同時把該目標恢復成未完成。
export function deleteTransactions(ids, goals) {
  return commitBatch((batch) => {
    ids.forEach((id) => batch.delete(doc(transactionsRef, id)))
    findReopenedGoals(ids, goals).forEach((goal) => {
      batch.update(doc(goalsRef, goal.id), { status: deleteField(), completedAt: deleteField() })
      clearFinishMark(batch, goal.id)
    })
  })
}

// 把明細改歸到另一個目標，可指定內項，也可把一般存入轉為代墊或還款（見 movedRecord）。
// 操作人、金額與時間都不變；各目標的金額與還款項目由明細加總而來，會自動重算。
export function moveTransactions(items, goal, options) {
  return commitBatch((batch) =>
    items.forEach((item) => {
      const next = movedRecord(item, goal, options)
      batch.update(doc(transactionsRef, item.id), {
        goalId: next.goalId,
        goalName: next.goalName,
        subItemId: next.subItemId ?? deleteField(),
        ...(next.type !== item.type && { type: next.type, creditor: next.creditor }),
        ...(next.advanceFor !== item.advanceFor && { advanceFor: next.advanceFor }),
      })
    }),
  )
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

export function addGoal({ name, targetAmount, subItems, departureDate, notes, countryCode, cities }) {
  const ref = doc(goalsRef)
  // 以時間當排序值，必定排在重新排序過（0、1、2…）的目標之後
  return commit((transaction) =>
    transaction.set(ref, {
      name,
      targetAmount,
      order: Date.now(),
      ...(subItems.length > 0 && { subItems }),
      ...(departureDate && { departureDate }),
      ...(notes && { notes }),
      ...(countryCode && { countryCode }),
      ...(countryCode && cities.length > 0 && { cities }),
    }),
  )
}

// 先讀取最新的內項再修改，兩人同時編輯也不會互相覆蓋。
// 有內項時目標金額等於加總；沒有內項時移除欄位，改用 targetAmount（未提供則沿用目前金額）。
function changeGoal(id, change) {
  const ref = doc(goalsRef, id)
  return commit(async (transaction) => {
    const saved = (await transaction.get(ref)).data()
    if (!saved) throw new Error('目標已被刪除')
    const { subItems, targetAmount = saved.targetAmount, ...fields } = change(saved.subItems ?? [], saved)
    transaction.update(
      ref,
      subItems.length > 0
        ? { ...fields, subItems, targetAmount: sumSubItems(subItems) }
        : { ...fields, subItems: deleteField(), targetAmount },
    )
  })
}

// 只寫入有改到的國家、城市、出發日期與筆記，清空時移除欄位。
// 筆記是整段文字，無法自動合併；對方同時改過時不覆蓋，請使用者重新開啟。
const sameList = (a, b) => a.length === b.length && a.every((item, index) => item === b[index])

function changedDetails(goal, saved, { departureDate = goal.departureDate, notes = goal.notes, countryCode = goal.countryCode, cities = goal.cities }) {
  const changes = {}
  if (countryCode !== goal.countryCode) changes.countryCode = countryCode || deleteField()
  // 城市改存成 cities 陣列，同時移除舊的單一 city 欄位
  if (!sameList(cities, goal.cities)) Object.assign(changes, { cities: cities.length > 0 ? cities : deleteField(), city: deleteField() })
  if (departureDate !== goal.departureDate) changes.departureDate = departureDate || deleteField()
  if (notes !== goal.notes) {
    if ((saved.notes ?? '') !== goal.notes) {
      throw Object.assign(new Error('筆記已被對方修改'), { userMessage: '對方剛剛也更新了這份筆記。請先複製你寫的內容，關閉後重新開啟再編輯。' })
    }
    changes.notes = notes || deleteField()
  }
  return changes
}

// goal 是開始編輯時的內容，用來判斷使用者改了哪些欄位與內項。
export const updateGoal = (goal, { name, targetAmount, subItems, ...details }) =>
  changeGoal(goal.id, (latest, saved) => ({
    name,
    targetAmount,
    subItems: mergeSubItems(latest, goal.subItems, subItems),
    ...changedDetails(goal, saved, details),
  }))

// 只改出發日（改成和去程航班同一天）
export const setDepartureDate = (goal, departureDate) =>
  changeGoal(goal.id, (latest, saved) => ({ subItems: latest, ...changedDetails(goal, saved, { departureDate }) }))

export const updateNotes = (goal, notes) =>
  changeGoal(goal.id, (latest, saved) => ({ subItems: latest, ...changedDetails(goal, saved, { notes }) }))

// 已出發的旅程，各自寫自己的旅行小語（memoryNoteV、memoryNoteJ）；清空時移除欄位。
export const saveMemoryNote = (id, role, text) =>
  commit((transaction) => transaction.update(doc(goalsRef, id), { [`memoryNote${role}`]: text || deleteField() }))

// 已出發的旅程只能補上或修改國家與城市，其他內容維持鎖定。
export const setGoalCountry = (id, code, cities) =>
  commit((transaction) =>
    transaction.update(doc(goalsRef, id), { countryCode: code || deleteField(), cities: code && cities.length > 0 ? cities : deleteField(), city: deleteField() }),
  )

export const updateSubItems = (goal, subItems) =>
  changeGoal(goal.id, (latest) => ({ subItems: mergeSubItems(latest, goal.subItems, subItems) }))

// 在卡片上直接切換「已訂」，只改這一項的標記。
export const setSubItemPaid = (goal, itemId, isPaid) =>
  changeGoal(goal.id, (latest) => ({ subItems: latest.map((item) => (item.id === itemId ? { ...item, isPaid } : item)) }))

export const deleteGoal = (id) =>
  commit((transaction) => {
    transaction.delete(doc(goalsRef, id))
    clearFinishMark(transaction, id)
  })

// 用 batch 讓畫面立即套用新順序，寫入失敗時 Firestore 會自動還原。
export async function reorderGoals(ids) {
  requireOnline('fund')
  const batch = writeBatch(db)
  ids.forEach((id, order) => batch.update(doc(goalsRef, id), { order }))
  return batch.commit()
}
