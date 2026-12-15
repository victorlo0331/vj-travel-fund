// 口語需求理解：把使用者的口語（含常見錯字）整理成「第幾天、哪個用餐時段、想吃什麼」的需求清單，
// 排程完成後逐條對齊時間軸：AI 漏排的時段補上「待選店家」卡片，並產生「本次排程重點」摘要。

// ---- 錯字校正 ----
const NUM = '一二兩三四五六七八九十'
const TYPOS = [
  // 「低一天／底一天／地一天／弟一天／帝一天」→「第一天」
  [new RegExp(`[低底地弟帝递遞](?=\\s*[${NUM}\\d]{1,3}\\s*[天日])`, 'g'), '第'],
  [/晚[紹绍韶召稍]/g, '晚上'],
  [/下午[察查叉]/g, '下午茶'],
  [/早[午五]參/g, '早午餐'],
  [/[消削]夜/g, '宵夜'],
  [/中[五舞]/g, '中午'],
  [/美[時實石]/g, '美食'],
  [/特[設射]美食/g, '特色美食'],
]

export function normalizeRequest(text) {
  return TYPOS.reduce((result, [pattern, replacement]) => result.replace(pattern, replacement), String(text ?? ''))
}

// ---- 天數 ----
const toNumber = (text) => {
  if (/^\d+$/.test(text)) return Number(text)
  const digits = { 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
  if (text === '十') return 10
  const [tens, ones] = text.split('十')
  if (text.includes('十')) return (tens ? digits[tens] : 1) * 10 + (ones ? digits[ones] : 0)
  return digits[text] ?? null
}

// 回傳文字中所有提到天數的位置：{ index, end, day: 數字 | 'last' | 'all' }
const DAY_RE = new RegExp(
  `第\\s*([${NUM}\\d]{1,3})\\s*[天日]|day\\s*(\\d{1,2})|\\bD(\\d{1,2})\\b|(首日|頭一天|抵達當天|落地當天|到的那天|到達當天)|(最後一天|最後一日|最後那天|回程那天|回程當天|離開那天)|(隔天|翌日)|(每天|每日|天天)`,
  'gi',
)
function dayMentions(text) {
  const result = []
  for (const match of text.matchAll(DAY_RE)) {
    const [, zh, en, short, first, last, next, every] = match
    let day = null
    if (zh) day = toNumber(zh)
    else if (en || short) day = Number(en || short)
    else if (first) day = 1
    else if (last) day = 'last'
    else if (next) day = 2
    else if (every) day = 'all'
    if (day) result.push({ index: match.index, end: match.index + match[0].length, day })
  }
  return result
}

// ---- 用餐時段 ----
// time 為預設安排時間，from／to 為「有排到」的判斷範圍
export const MEAL_SLOTS = {
  breakfast: { label: '早餐', time: '08:30', from: '07:00', to: '10:00', duration: 45, words: /早餐|早飯|早點/ },
  brunch: { label: '早午餐', time: '10:30', from: '09:30', to: '11:45', duration: 60, words: /早午餐|brunch/i },
  lunch: { label: '午餐', time: '12:00', from: '11:00', to: '14:00', duration: 60, words: /午餐|午飯|中餐|中午/ },
  tea: { label: '下午茶', time: '15:30', from: '14:30', to: '17:00', duration: 60, words: /下午茶|afternoon\s*tea/i },
  dinner: { label: '晚餐', time: '19:00', from: '17:30', to: '21:00', duration: 90, words: /晚餐|晚飯|晚膳|晚上|晚間|傍晚|夜晚/ },
  night: { label: '宵夜', time: '21:30', from: '20:30', to: '23:59', duration: 45, words: /宵夜|夜宵|夜市/ },
}
const SLOT_ORDER = ['brunch', 'breakfast', 'lunch', 'tea', 'dinner', 'night']
// 「晚上」「中午」只是時間，要搭配吃的字眼才算用餐需求
const VAGUE = /^(?:晚上|晚間|傍晚|夜晚|中午)$/
const FOOD_WORDS = /吃|美食|小吃|餐|飯|料理|菜|館|好吃|甜點|咖啡|火鍋|燒烤|烤鴨|拉麵|壽司|麵|生煎|小籠/
const THEME_RE = /特色美食|特色小吃|特色料理|特色餐廳|在地美食|在地小吃|當地美食|當地小吃|道地美食|道地小吃|米其林|老字號|網美|景觀餐廳|夜景餐廳|好吃的?|人氣|小吃|甜點|咖啡/

// 找出所有用餐時段關鍵字的位置
function slotMentions(text) {
  const result = []
  for (const key of SLOT_ORDER) {
    const pattern = new RegExp(MEAL_SLOTS[key].words.source, 'gi')
    for (const match of text.matchAll(pattern)) {
      // 「早午餐」裡的「午餐」、「下午茶」以外的重疊不重複計算
      if (result.some((other) => match.index < other.end && match.index + match[0].length > other.index)) continue
      result.push({ key, index: match.index, end: match.index + match[0].length, word: match[0] })
    }
  }
  return result.sort((a, b) => a.index - b.index)
}

// 文字 → [{ day: 數字 | 'last' | 'all' | null, slot, label, time, theme, quote }]
export function parseRequests(text) {
  const normalized = normalizeRequest(text)
  const days = dayMentions(normalized)
  const slots = slotMentions(normalized)
  const marks = [...days.map((mark) => ({ ...mark, type: 'day' })), ...slots.map((mark) => ({ ...mark, type: 'slot' }))].sort((a, b) => a.index - b.index)
  const seen = new Set()
  const result = []
  slots.forEach((slot) => {
    const at = marks.indexOf(marks.find((mark) => mark.type === 'slot' && mark.index === slot.index))
    // 這個時段的上下文：從前一個標記結束到下一個標記開始（同一句話裡的形容詞，例如「好吃的下午茶」「晚上也要安排特色美食」）
    const start = at > 0 ? marks[at - 1].end : 0
    const end = at < marks.length - 1 ? marks[at + 1].index : normalized.length
    const context = normalized.slice(start, end)
    if (VAGUE.test(slot.word) && !FOOD_WORDS.test(context.replace(slot.word, ''))) return
    const day = [...days].reverse().find((mark) => mark.index < slot.index)?.day ?? null
    const key = `${day}-${slot.key}`
    if (seen.has(key)) return
    seen.add(key)
    const found = context.replace(slot.word, '').match(THEME_RE)?.[0]?.replace(/的$/, '') ?? ''
    const theme = found === '好吃' ? '人氣' : found
    const { label, time } = MEAL_SLOTS[slot.key]
    result.push({ day, slot: slot.key, label, time, theme, quote: context.replace(/^[，,。、\s也還再然後並且和跟]+|[，,。、\s]+$/g, '').slice(0, 30) })
  })
  return result
}

const dayText = (day) => (day === 'last' ? '最後一天' : day === 'all' ? '每天' : day ? `Day ${day}` : '未指定天數')
const mealName = (request) =>
  request.theme && request.theme !== request.label ? `${request.theme}${request.slot === 'tea' ? '下午茶' : request.label}` : request.label

// 給 AI 的需求清單（每條一行）
export const describeRequests = (requests) => requests.map((request) => `- ${dayText(request.day)} 約 ${request.time} ${mealName(request)}（原文：「${request.quote}」）`)

// 口語輸入裡看起來是需求句、不是地點名稱的片段（距離初稿時不要變成行程卡片）
export function isRequestPhrase(text) {
  const name = normalizeRequest(text).trim()
  return (
    dayMentions(name).length > 0 ||
    slotMentions(name).some((slot) => slot.word !== '夜市') ||
    /想要|希望|安排|不想|不要|記得|順便|可以|一點|幾天|[一二兩三四五六七八九十\d]+\s*天|[一二兩三四五六七八九十\d]+\s*夜|早起|晚睡|輕鬆|悠閒|行程/.test(name) ||
    name.length > 20
  )
}

// 「想去武康大樓」→「武康大樓」
export const stripIntent = (text) => String(text ?? '').replace(/^(?:我們?|也|還)*(?:想要|想|要|希望|打算)?(?:去|吃|逛|看|喝|拜訪)/, '').trim()

// ---- 排程結果對齊 ----
const minutes = (time) => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time ?? '')
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}
const isFoodStop = (stop) => stop.kind === 'food' || FOOD_WORDS.test(stop.name ?? '')

function matches(stop, slot) {
  const meal = MEAL_SLOTS[slot]
  if (meal.words.test(stop.name ?? '') && !stop.time) return true
  const time = minutes(stop.time)
  return isFoodStop(stop) && time !== null && time >= minutes(meal.from) && time <= minutes(meal.to)
}

export const PLACEHOLDER = '待選店家'
export const isPlaceholderStop = (stop) => String(stop?.name ?? '').includes(PLACEHOLDER)

// 依時間插入（沒有時間的站維持原位，插在第一個時間比它晚的站前面）
function insertByTime(stops, stop) {
  const at = stops.findIndex((other) => minutes(other.time) !== null && minutes(other.time) > minutes(stop.time))
  return at < 0 ? [...stops, stop] : [...stops.slice(0, at), stop, ...stops.slice(at)]
}

// days 為排程的天數（{ day, city, stops }），回傳 { days（補上漏排時段後）, checks }
// checks：[{ status: 'ok' | 'added' | 'missing', day, slot, label, time, name, request }]
export function alignRequests(days, requests) {
  const last = days.at(-1)?.day ?? 0
  const checks = []
  let next = days.map((day) => ({ ...day, stops: [...day.stops] }))
  for (const request of requests) {
    const targets =
      request.day === 'all' ? next.map((day) => day.day) : request.day === 'last' ? [last] : [typeof request.day === 'number' ? request.day : null]
    for (const target of targets) {
      if (target === null) {
        // 沒指定天數：任何一天有排到就算數，都沒有時放在第一天
        const found = next.flatMap((day) => day.stops.map((stop) => ({ day: day.day, stop }))).find(({ stop }) => matches(stop, request.slot))
        if (found) checks.push({ status: 'ok', day: found.day, time: found.stop.time, name: found.stop.name, request })
        else if (next.length) next = addMeal(next, next[0].day, request, checks)
        continue
      }
      const day = next.find((entry) => entry.day === target)
      if (!day) {
        checks.push({ status: 'missing', day: target, request })
        continue
      }
      const found = day.stops.find((stop) => matches(stop, request.slot))
      if (found) checks.push({ status: 'ok', day: target, time: found.time, name: found.name, request })
      else next = addMeal(next, target, request, checks)
    }
  }
  return { days: next, checks }
}

function addMeal(days, target, request, checks) {
  const day = days.find((entry) => entry.day === target)
  const meal = MEAL_SLOTS[request.slot]
  const name = `${day.city ?? ''}${mealName(request)}（${PLACEHOLDER}）`
  const stop = {
    name,
    kind: 'food',
    time: request.time,
    duration: meal.duration,
    bestTimeTip: '',
    note: `依你的需求「${request.quote}」保留的時段，點「⋯ → 編輯」換成想去的店家`,
    leg: null,
  }
  checks.push({ status: 'added', day: target, time: request.time, name, request })
  return days.map((entry) => (entry.day === target ? { ...entry, stops: insertByTime(entry.stops, stop) } : entry))
}

// 「本次排程重點」摘要：天數與城市、每條需求的落點
export function scheduleHighlights(days, checks) {
  const lines = []
  if (days.length) {
    const cities = days.map((day) => `Day ${day.day}${day.city ? ` ${day.city}` : ''}（${day.stops.length} 站）`)
    lines.push({ icon: '📅', text: `共 ${days.length} 天：${cities.join('、')}` })
  }
  for (const check of checks) {
    const what = `${dayText(check.day)}${check.time ? ` ${check.time}` : ''} ${mealName(check.request)}`
    if (check.status === 'ok') lines.push({ icon: '✅', text: `${what}：${check.name}` })
    else if (check.status === 'added')
      lines.push({ icon: '➕', text: `${what}：排程沒有排到，已先保留這個時段（${PLACEHOLDER}），套用後可換成想去的店` })
    else lines.push({ icon: '⚠️', text: `${what}：行程只有 ${days.length} 天，沒有這一天，請調整天數或需求` })
  }
  return lines
}
