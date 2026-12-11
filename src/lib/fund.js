// 交易的 type：deposit（存入）／withdraw（取出）／trip（完成出發的結算）；by：V／J
// V／J 的累積存入只計 deposit，取出與出發都只從共同基金扣除。
// 目標被刪除後，其交易會自動歸入「未指定目標」。
export const TRANSACTION_TYPES = { deposit: '存入', withdraw: '取出', trip: '完成出發' }

export const isCompleted = (goal) => goal.status === 'completed'

// 每個目標只會有一筆出發結算，用固定 ID 對應，也能避免兩人同時按下而重複扣款。
export const tripIdOf = (goalId) => `trip_${goalId}`

// 出發結算，以及已結算目標的存取紀錄都已鎖定；目標卡片被刪除後也一樣，否則帳會對不起來。
export const isSettled = ({ type, goalId }, transactions) =>
  type === 'trip' || (goalId != null && transactions.some((item) => item.id === tripIdOf(goalId)))

// Firestore 的 batch 一次最多寫入 500 份文件
export const MAX_MOVE = 500

// 找出刪除或移動明細後會變成負數的目標（例如只處理存入、卻留下取出）。
export function findShortages(goals, before, after) {
  const buckets = [
    ...goals.map((goal) => ({ name: goal.name, from: before.goalBalances[goal.id], to: after.goalBalances[goal.id] })),
    { name: '未指定目標', from: before.unassigned, to: after.unassigned },
  ]
  // 原本就是負數、且沒有更糟的不擋，才有辦法把帳清乾淨
  return buckets.filter(({ from, to }) => to < 0 && to < from)
}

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

// 把剩下的錢依兩人的存入比例分給 V 與 J。
function splitLeft(left, { V, J }) {
  const shareOfV = V + J > 0 ? Math.round((left * V) / (V + J)) : 0
  return { V: shareOfV, J: left - shareOfV }
}

// 這個目標目前累積的錢，V 與 J 各佔多少；取出依存入比例分攤。
export function goalShares(goalId, transactions) {
  const deposits = { V: 0, J: 0 }
  let left = 0
  for (const item of transactions) {
    if (item.goalId !== goalId) continue
    if (item.type === 'deposit') {
      deposits[item.by] += item.amount
      left += item.amount
    } else left -= item.amount
  }
  return splitLeft(Math.max(left, 0), deposits)
}

// 明細可以用 subItemId 指定歸入哪個內項；回傳 { 內項 id: { V, J, net } }，net 已扣除指定到該內項的取出。
export function earmarksOf(goalId, transactions) {
  const earmarks = {}
  for (const { type, by, amount, goalId: id, subItemId } of transactions) {
    if (id !== goalId || !subItemId) continue
    const earmark = (earmarks[subItemId] ??= { V: 0, J: 0, net: 0 })
    if (type === 'deposit') {
      earmark[by] += amount
      earmark.net += amount
    } else earmark.net -= amount
  }
  return earmarks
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
    const share = splitLeft(pool.left, pool.V + pool.J > 0 ? pool : deposits)
    balances.V += share.V
    balances.J += share.J
  }
  return balances
}

// 預算內項：goal.subItems = [{ id, name, amount, isPaid, owner }]，選填。
// isPaid 代表已預訂或付清，舊資料沒有時視為 false；owner 是負責人，舊資料沒有時視為 shared（共同）。
// 有內項時，targetAmount 一律等於內項加總；上限需與 firestore.rules 一致。
export const MAX_AMOUNT = 999999999
export const MAX_SUB_ITEMS = 50

export const OWNERS = { V: 'V', J: 'J', shared: '共同' }
export const ownerOf = (item) => (item.owner in OWNERS ? item.owner : 'shared')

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

// 把目標累積的錢（shares：V 與 J 各佔多少）分配到每個內項，每一塊錢只算一次：
// 0. 有指定內項的存款（earmarks，見 earmarksOf）先填到該內項。
// 1. 兩人的錢先依順序填自己負責的內項。
// 2. 剩下的合在一起，依順序填共同的內項；還沒存過這個目標的人，他的內項也在這一輪分配，不會一直是 0。
// 3. 再有剩就填其他還沒滿的內項，所以目標達標時每一項都會填滿。
// current 是第一個還沒填滿的內項，previous 是它前面剛完成的那一項。
export function budgetProgress(subItems, shares, earmarks = {}) {
  const filled = new Map(subItems.map((item) => [item, 0]))
  const left = { ...shares }
  for (const item of subItems) {
    const earmark = earmarks[item.id]
    if (!earmark) continue
    const added = Math.max(0, Math.min(earmark.net, item.amount, left.V + left.J))
    // 依兩人指定的金額比例扣除，其中一人不夠時由另一人補上
    const fromV = Math.max(added - left.J, Math.min(left.V, splitLeft(added, earmark).V))
    left.V -= fromV
    left.J -= added - fromV
    filled.set(item, added)
  }
  function pour(money, accepts) {
    for (const item of subItems.filter(accepts)) {
      const added = Math.min(money, item.amount - filled.get(item))
      filled.set(item, filled.get(item) + added)
      money -= added
    }
    return money
  }

  let rest = pour(left.V, (item) => ownerOf(item) === 'V') + pour(left.J, (item) => ownerOf(item) === 'J')
  rest = pour(rest, (item) => ownerOf(item) === 'shared' || shares[ownerOf(item)] === 0)
  pour(rest, () => true)

  const items = subItems.map((item) => {
    const saved = filled.get(item)
    return { ...item, saved, done: saved >= item.amount, percent: Math.floor((saved / item.amount) * 100) }
  })
  const index = items.findIndex((item) => !item.done)
  const current = items[index]
  return { items, current, previous: items[index - 1], currentRemaining: current ? current.amount - current.saved : 0 }
}
