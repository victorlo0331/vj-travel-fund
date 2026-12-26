import { timeToMinutes } from './flights.js'

// 旅行當天的「下一站」：不抓定位，只用現在的時間對照行程上填的時間推算，使用者可以手動前後切換。

// 依時間推算下一站是第幾站：最後一個「時間已經到了」的站的下一站；都還沒到時為第一站（0）。
// 沒填時間的站照順序排在前一站後面。times 為各站的 HH:MM，now 為從午夜起算的分鐘數；全部走完時回傳 times.length
export function nextIndexAt(times, now) {
  let next = 0
  let last = null
  times.forEach((time, index) => {
    const clock = timeToMinutes(time)
    if (clock === null) return
    // 晚上排到凌晨（例如 22:00 之後的 00:30）算隔天
    const start = last !== null && last - clock > 720 ? clock + 1440 : clock
    last = start
    if (start <= now) next = index + 1
  })
  return next
}

// 手動切換過的紀錄 pick：{ date, id, auto }，id 為選的那一站（'done' 為走完了），auto 為切換當下推算的位置。
// 提早到（切到後面）：停在選的那一站，直到時間追上；延誤（切回前面）：之後時間每過一站就跟著往後一站。
// 回傳 { index, manual }；不是今天、或那一站已經不在行程上時不採用
export function resolveNext(ids, auto, pick, date) {
  if (!pick || pick.date !== date) return { index: auto, manual: false }
  const picked = pick.id === 'done' ? ids.length : ids.indexOf(pick.id)
  if (picked < 0) return { index: auto, manual: false }
  const index = picked < pick.auto ? picked + Math.max(0, auto - pick.auto) : Math.max(picked, auto)
  return { index: Math.min(index, ids.length), manual: index !== auto }
}

// 記在這台裝置，關掉再打開仍然有效
const KEY = 'vj_next_stop'
export function readNextPick(goalId) {
  try {
    return JSON.parse(localStorage.getItem(KEY))?.[goalId] ?? null
  } catch {
    return null
  }
}
export function saveNextPick(goalId, pick) {
  try {
    const { [goalId]: _, ...rest } = JSON.parse(localStorage.getItem(KEY)) ?? {}
    localStorage.setItem(KEY, JSON.stringify(pick ? { ...rest, [goalId]: pick } : rest))
  } catch {
    // 無法寫入時，只在這次開啟期間有效
  }
}
