import { guideTexts, isBuiltInGuide } from './flights.js'
import { MAX_ITEM_NAME, MAX_ITEM_NOTE, MAX_TASK_ITEMS, hashOf } from './tripTasks.js'

// 入境與通關提醒：以前放在行程的入境備忘錄（kind: 'guide'），現在是行前任務的一張卡片。
export const ENTRY_KEY = 'entry'
export const ENTRY_TITLE = '🛬 入境與通關'

// 內建提醒和其他任務卡片講的是同一件事時，只留任務卡片那一項
const SAME_TASKS = [
  [/台胞證|護照|簽證/, 'documents', ['auto_permit', 'auto_passport']],
  [/回程機票/, 'documents', ['auto_flight_back']],
  [/行動電源/, 'luggage', ['auto_powerbank']],
  [/支付寶/, 'essentials', ['auto_alipay', 'auto_wechat']],
  [/高德/, 'essentials', ['auto_amap']],
  [/eSIM/, 'essentials', ['auto_esim']],
  [/日圓現金/, 'essentials', ['auto_cash']],
]
const sameTasksOf = (text) => SAME_TASKS.find(([pattern]) => pattern.test(text))

const entryId = (text) => `auto_entry_${hashOf(text)}`

// 一句提醒 → 任務的名稱與備註：太長時在標點處斷開，後半放進備註，不丟掉任何字
export function splitText(text) {
  if (text.length <= MAX_ITEM_NAME) return { name: text }
  const breaks = [...text.slice(0, MAX_ITEM_NAME + 1).matchAll(/[：，；。]/g)].map(({ index }) => index).filter((index) => index > 0)
  const at = breaks.at(-1)
  return at ? { name: text.slice(0, at), note: text.slice(at + 1, at + 1 + MAX_ITEM_NOTE) } : { name: `${text.slice(0, MAX_ITEM_NAME - 1)}…`, note: text.slice(0, MAX_ITEM_NOTE) }
}

// 一鍵建立用的內建提醒 [{ id, name, note }]；其他卡片已經有的不列。去台灣不用入境
export const entryReminders = (countryCode) =>
  !countryCode || countryCode === 'TW' ? [] : guideTexts(countryCode).filter((text) => !sameTasksOf(text)).map((text) => ({ id: entryId(text), ...splitText(text) }))

// 入境卡片裡已經有同一件事時，不再建議那幾項任務
export const coveredByEntry = (entryItems) => {
  const texts = entryItems.filter(({ id }) => id.startsWith('auto_entry_')).map(({ name, note }) => `${name}${note ?? ''}`)
  return new Set(texts.flatMap((text) => sameTasksOf(text)?.[2] ?? []))
}

// 把舊的入境備忘錄併進任務卡片。itemsOf(key) 回傳那張卡片目前的細項（沒有卡片時為空陣列）。
// 內建的提醒若和現有任務是同一件事，就併成那一項（備忘錄全部勾完時一起勾）；其餘逐項搬進入境卡片，勾選照舊。
// 回傳 { [卡片 key]: 新的細項 }；放不下時回傳 null，先不搬，不可以丟掉內容
export function mergeGuide(sections, itemsOf) {
  const cards = {}
  const read = (key) => cards[key] ?? itemsOf(key)
  const matched = new Map() // 任務 id → { key, done }
  const moved = []
  for (const { id, text, done } of sections.flatMap(({ items }) => items)) {
    const builtIn = isBuiltInGuide(text)
    const [, key, ids] = (builtIn && sameTasksOf(text)) || []
    const same = key ? read(key).filter((item) => ids.includes(item.id)) : []
    if (same.length) for (const item of same) matched.set(item.id, { key, done: Boolean(done) && (matched.get(item.id)?.done ?? true) })
    else moved.push({ id: builtIn ? entryId(text) : id, owner: 'shared', done: Boolean(done), ...splitText(text) })
  }
  for (const [id, { key, done }] of matched) if (done) cards[key] = read(key).map((item) => (item.id === id ? { ...item, done: true } : item))
  const entry = read(ENTRY_KEY)
  const added = moved.filter((item, index) => !entry.some(({ id }) => id === item.id) && moved.findIndex(({ id }) => id === item.id) === index)
  if (entry.length + added.length > MAX_TASK_ITEMS) return null
  if (added.length) cards[ENTRY_KEY] = [...entry, ...added]
  return cards
}
