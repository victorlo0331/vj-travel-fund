// 旅行分頁的任務卡片：每張卡片屬於一個旅遊目標，裡面有多個細項。上限需與 firestore.rules 一致。
export const MAX_TASK_ITEMS = 50
export const MAX_CARD_TITLE = 30
export const MAX_ITEM_NAME = 40
export const MAX_ADDRESS = 120
export const MAX_ITEM_NOTE = 100

export const newTaskItemId = () => `task_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

// 已完成 / 總數 與百分比
export function taskProgress(items) {
  const total = items.length
  const done = items.filter((item) => item.done).length
  return { done, total, percent: total > 0 ? Math.round((done / total) * 100) : 0 }
}

// 短雜湊：分辨文字有沒有變過
export function hashOf(text) {
  let hash = 5381
  for (const char of text) hash = (hash * 33 + char.codePointAt(0)) >>> 0
  return hash.toString(36)
}

// 細項的 auto：依行程產生（或上次決定保留）時的文字雜湊。和現在的文字相同，代表使用者沒有改過
export const signatureOf = ({ name, address, note }) => hashOf([name, address ?? '', note ?? ''].join('\n'))

export const mapSearchUrl = (address) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
