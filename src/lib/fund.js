// 交易的 type：deposit（存入）／withdraw（取出）／trip（完成出發的結算）；by：V／J
// V／J 的累積存入只計 deposit，取出與出發都只從共同基金扣除。
// 目標被刪除後，其交易會自動歸入「未指定目標」。
export const TRANSACTION_TYPES = { deposit: '存入', withdraw: '取出', trip: '完成出發' }

export const isCompleted = (goal) => goal.status === 'completed'

// 每個目標只會有一筆出發結算，用固定 ID 對應，也能避免兩人同時按下而重複扣款。
export const tripIdOf = (goalId) => `trip_${goalId}`

export function summarize(goals, transactions) {
  const deposits = { V: 0, J: 0 }
  const goalBalances = Object.fromEntries(goals.map((goal) => [goal.id, 0]))
  let total = 0
  let unassigned = 0

  for (const { type, by, amount, goalId } of transactions) {
    const signed = type === 'deposit' ? amount : -amount
    if (type === 'deposit') deposits[by] += amount
    total += signed
    if (goalId && goalId in goalBalances) goalBalances[goalId] += signed
    else unassigned += signed
  }

  return { deposits, total, unassigned, goalBalances }
}

// V／J 的目前餘額：每個目標剩下的錢，依兩人存入該目標的比例計算，兩人相加等於目前總金額。
// 完成出發會把目標扣到 0，所以兩人的餘額會各自扣掉自己存入的部分。
export function personalBalances(goals, transactions) {
  // 已出發的目標即使被刪除仍單獨計算，避免旅費攤到其他存款上
  const separate = new Set(goals.map((goal) => goal.id))
  for (const { type, goalId } of transactions) if (type === 'trip') separate.add(goalId)

  const pools = new Map()
  const deposits = { V: 0, J: 0 }
  for (const { type, by, amount, goalId } of transactions) {
    const key = separate.has(goalId) ? goalId : null
    if (!pools.has(key)) pools.set(key, { V: 0, J: 0, left: 0 })
    const pool = pools.get(key)
    if (type === 'deposit') {
      pool[by] += amount
      pool.left += amount
      deposits[by] += amount
    } else {
      pool.left -= amount
    }
  }

  const balances = { V: 0, J: 0 }
  for (const pool of pools.values()) {
    // 只有取出、沒有存入的目標，改用兩人的總存入比例
    const { V, J } = pool.V + pool.J > 0 ? pool : deposits
    const shareOfV = V + J > 0 ? Math.round((pool.left * V) / (V + J)) : 0
    balances.V += shareOfV
    balances.J += pool.left - shareOfV
  }
  return balances
}

// 預算內項：goal.subItems = [{ id, name, amount, isPaid }]，選填；isPaid 代表已預訂或付清，舊資料沒有時視為 false。
// 有內項時，targetAmount 一律等於內項加總；上限需與 firestore.rules 一致。
export const MAX_AMOUNT = 999999999
export const MAX_SUB_ITEMS = 50

export const sumSubItems = (items) => items.reduce((sum, item) => sum + item.amount, 0)

export const upsertSubItem = (items, item) =>
  items.some(({ id }) => id === item.id) ? items.map((old) => (old.id === item.id ? item : old)) : [...items, item]

export const removeSubItem = (items, id) => items.filter((item) => item.id !== id)

// 把 before → after 的修改（含順序）套用到最新的內項，保留對方在這段期間的變更。
// 同一項只套用有改到的欄位，例如我改金額時，不會蓋掉對方剛標記的「已訂」。
export function mergeSubItems(latest, before, after) {
  const has = (items, { id }) => items.some((item) => item.id === id)
  const removed = before.filter((item) => !has(after, item))
  const changed = after
    .filter((item) => !before.includes(item))
    .map((item) => {
      const old = before.find(({ id }) => id === item.id)
      const current = latest.find(({ id }) => id === item.id)
      if (!old || !current) return item
      return { ...current, ...Object.fromEntries(Object.entries(item).filter(([key, value]) => value !== old[key])) }
    })
  const merged = changed.reduce(upsertSubItem, latest.filter((item) => !has(removed, item)))

  const oldOrder = before.filter((item) => has(after, item)).map(({ id }) => id)
  const newOrder = after.filter((item) => has(before, item)).map(({ id }) => id)
  if (oldOrder.join() === newOrder.join()) return merged

  // 使用者調整過順序：照新順序排列，對方剛新增的排在最後
  const position = ({ id }) => {
    const index = after.findIndex((item) => item.id === id)
    return index < 0 ? after.length : index
  }
  return merged.sort((a, b) => position(a) - position(b))
}

// 階段進度：目前累積金額依內項順序逐項填滿。
// current 是正在存的那一項（第一個還沒填滿的），previous 是它前面剛完成的那一項。
export function budgetProgress(subItems, balance) {
  let covered = 0
  let currentRemaining = 0
  const items = subItems.map((item) => {
    covered += item.amount
    const done = balance >= covered
    if (!done && currentRemaining === 0) currentRemaining = covered - balance
    return { ...item, done }
  })
  const index = items.findIndex((item) => !item.done)
  return { items, current: items[index], previous: items[index - 1], currentRemaining }
}
