// AI 智慧行程規劃：把口語描述整理成有順序的住宿／景點清單。
// 用 Firebase AI Logic（firebase/ai，Gemini Developer API）直接呼叫 Gemini，不需要自己的 Gemini 金鑰或 Cloud Functions。
// 還沒在 Firebase Console 啟用 AI Logic、連不上或沒有結果時，改用規則整理出可用的初稿。
import { app } from '../firebase.js'
import { sameCity, cityOptions } from './cities.js'
import { countryOf } from './countries.js'
import { LIST_MARK, MAX_STOP_NAME, MAX_STOP_NOTE, MAX_STOPS, TRAVEL_MODES, guessCity, guessKind, splitLine } from './itinerary.js'

// 舊版把 AI 金鑰存在瀏覽器，現在不需要了，清掉
try {
  localStorage.removeItem('vj_ai_key')
} catch {
  // 無法存取時略過
}

const clip = (text, max) =>
  String(text ?? '')
    .trim()
    .slice(0, max)

// gemini-2.5-flash 已不開放給新專案，依 Google 的建議改用 gemini-3.5-flash-lite
const MODEL = 'gemini-3.5-flash-lite'
const MODES = ['transit', 'driving', 'walking']
export const AI_LOGIC_CONSOLE = 'https://console.firebase.google.com/project/vj-travel-fund/ailogic'
export const APP_CHECK_CONSOLE = 'https://console.firebase.google.com/project/vj-travel-fund/appcheck'

// Gemini 輸出的格式；最後一站的 travelToNext.mode 為 none
const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: '一兩句話說明這份規劃的動線安排，繁體中文' },
    stops: {
      type: 'array',
      maxItems: MAX_STOPS,
      items: {
        type: 'object',
        properties: {
          day: { type: 'integer', description: '第幾天（從 1 開始）；無法判斷時為 0' },
          name: { type: 'string', description: '地點完整名稱；使用者寫了完整店名（含括號分店名）時原樣保留' },
          kind: { type: 'string', enum: ['stay', 'spot'] },
          city: { type: 'string', description: '所屬城市，繁體中文，例如 上海' },
          note: { type: 'string', description: '建議停留時間或小提醒，20 字以內，可為空字串' },
          travelToNext: {
            type: 'object',
            properties: {
              mode: { type: 'string', enum: [...MODES, 'none'] },
              minutes: { type: 'integer', description: '到下一站的預估分鐘數，最後一站為 0' },
              tip: { type: 'string', description: '交通小提示，例如「搭地鐵 2 號線」，20 字以內，可為空字串' },
            },
            required: ['mode', 'minutes', 'tip'],
          },
        },
        required: ['day', 'name', 'kind', 'city', 'note', 'travelToNext'],
      },
    },
  },
  required: ['summary', 'stops'],
}

function systemPrompt({ goal, engine, existing }) {
  const country = countryOf(goal.countryCode)
  const cities = goal.cities ?? []
  return [
    '你是 V 與 J 這對情侶的旅遊行程規劃小幫手。請把使用者口語、零散的想法整理成一份有順序、動線順暢的住宿與景點清單。',
    `旅程：「${goal.name}」${country ? `，國家：${country.name}` : ''}${cities.length ? `，城市：${cities.join('、')}` : ''}。`,
    '規則：',
    '- 只放使用者提到或明確想要的地點；使用者只說了類型（例如「想住外灘附近的飯店」）時，可以推薦一間具體、真實存在的地點，並在 note 註明「推薦」。不要編造不存在的地點。',
    '- 依天數編排（day 從 1 開始）：使用者有寫「第一天」「Day 2」等天數時照著安排；沒寫時依天數長度與地理位置，合理分配到每一天（例如 Day 1 上海市區 → Day 2 蘇州一日遊 → Day 3～5 回上海）。同一天的景點排出不走回頭路的順序。',
    '- 每天的住宿放在當天最後（第一天可以先入住放行李再出門）；同一家住宿連住多晚時，每晚都列一次並在 note 寫「續住」。跨城市一日遊當晚回原本住宿時，也要列出回程的住宿。',
    '- 使用者寫「住宿待確認／待定」時，列一站 kind 為 stay、name 為「第X天住宿（待確認）」（X 用中文數字）的提醒，不要省略。',
    '- name 保留使用者寫的完整名稱，包括括號裡的分店名稱（例如「上海雲和夜泊飯店（上海武寧路環球港店）」）；括號裡只是「(飯店)」「(景點)」這類類別標記時，用它判斷 kind，不放進 name。使用者沒寫完整名稱時，用地圖上搜得到的正式名稱（繁體中文）。city 用繁體中文。',
    `- travelToNext 是到下一站的建議交通方式與預估時間。${
      engine === 'amap'
        ? '這是中國行程，交通習慣以地鐵、打車（滴滴）與高鐵為主，預估時間參考高德地圖。'
        : '預估時間參考 Google 地圖，依當地習慣選擇大眾運輸、開車／計程車或步行。'
    }跨城市移動選 transit 並在 tip 寫高鐵或火車。最後一站的 mode 為 none、minutes 為 0。`,
    existing.length ? `- 行程清單裡已經有：${existing.join('、')}，不要重複列出，新的站點會接在它們後面。` : '',
    `- 最多 ${MAX_STOPS} 站。summary、note、tip 都用繁體中文，語氣溫暖簡潔。`,
  ]
    .filter(Boolean)
    .join('\n')
}

// 檢查並整理 Gemini 回傳的內容
function cleanPlan(plan) {
  const stops = (Array.isArray(plan?.stops) ? plan.stops : [])
    .map((stop) => {
      const leg = stop?.travelToNext
      const day = Math.round(Number(stop?.day))
      return {
        day: day >= 1 && day <= 99 ? day : null,
        name: clip(stop?.name, MAX_STOP_NAME),
        kind: stop?.kind === 'stay' ? 'stay' : 'spot',
        city: clip(stop?.city, 30),
        note: clip(stop?.note, MAX_STOP_NOTE),
        leg: leg && MODES.includes(leg.mode) ? { mode: leg.mode, minutes: Math.max(1, Math.round(Number(leg.minutes)) || 1), tip: clip(leg.tip, 40) } : null,
      }
    })
    .filter((stop) => stop.name)
    .slice(0, MAX_STOPS)
  return { summary: clip(plan?.summary, 200), stops }
}

let modelPromise = null

// 延遲載入 firebase/ai，第一次使用時才初始化
function loadModel() {
  modelPromise ??= import('firebase/ai').then(({ getAI, getGenerativeModel, GoogleAIBackend }) => {
    const ai = getAI(app, { backend: new GoogleAIBackend() })
    return (systemInstruction) =>
      getGenerativeModel(ai, {
        model: MODEL,
        systemInstruction,
        generationConfig: { responseMimeType: 'application/json', responseJsonSchema: PLAN_SCHEMA },
      })
  })
  return modelPromise.catch((cause) => {
    modelPromise = null
    throw cause
  })
}

// 把錯誤分類成畫面上的提示
function reasonOf(cause) {
  if (cause instanceof SyntaxError) return 'unavailable'
  const message = String(cause?.message ?? '')
  const status = cause?.customErrorData?.status ?? Number(message.match(/\[(\d{3})\s/)?.[1])
  if (cause?.code === 'api-not-enabled' || /SERVICE_DISABLED|has not been used|is disabled/i.test(message)) return 'notready'
  if (status === 401 || /App Check/i.test(message)) return 'appcheck'
  if (status === 404) return 'model'
  if (status === 429 || /quota|RESOURCE_EXHAUSTED/i.test(message)) return 'busy'
  if (status === 403) return 'notready'
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 'offline'
  return cause?.code === 'fetch-error' ? 'offline' : 'unavailable'
}

// 精簡的錯誤代碼，顯示在畫面提示裡方便排查，例如「401 · appCheck/recaptcha-error」
function errorCodeOf(cause) {
  const message = String(cause?.message ?? '')
  const status = cause?.customErrorData?.status ?? Number(message.match(/\[(\d{3})\s/)?.[1])
  return (
    [status || null, cause?.code && cause.code !== 'fetch-error' ? cause.code : null, cause?.detail].filter(Boolean).join(' · ') || cause?.name || 'unknown'
  )
}

// App Check 驗證失敗時，再取一次權杖找出真正原因（reCAPTCHA 網域、節流、App ID 不符…）並印在 console
async function diagnoseAppCheck(cause) {
  try {
    const [{ getToken }, { appCheck }] = await Promise.all([import('firebase/app-check'), import('../firebase.js')])
    if (!appCheck) return 'appcheck-not-initialized'
    const { token } = await getToken(appCheck, false)
    console.error(
      '[App Check] 已取得權杖但被 AI Logic 拒絕：請確認 App Check 登記的網頁應用程式與 reCAPTCHA Enterprise 網站金鑰相符。',
      token ? `（權杖長度 ${token.length}）` : '',
    )
    return 'token-rejected'
  } catch (error) {
    console.error('[App Check] 取得權杖失敗：', error?.code, error?.message, error?.customData ?? '', cause)
    return error?.code ?? 'token-error'
  }
}

async function askAi(text, context) {
  try {
    const model = (await loadModel())(systemPrompt(context))
    const result = await model.generateContent(text)
    const plan = cleanPlan(JSON.parse(result.response.text()))
    if (plan.stops.length === 0) throw Object.assign(new Error('empty'), { reason: 'empty' })
    return plan
  } catch (cause) {
    if (!cause.reason) cause.reason = reasonOf(cause)
    if (cause.reason === 'appcheck') cause.detail = await diagnoseAppCheck(cause)
    throw cause
  }
}

// 口語裡常見的連接詞與動詞，整理時拿掉
const LONG_CONNECTORS = /還有|然後|再來|接著|以及|最後|另外|\s+and\s+|&/g
const SHORT_CONNECTORS = new Set(['和', '跟', '與', '及'])
const LEADING = /^(?:我們|我|也|還|先|再|會|預計|計畫|打算|想要|想|要|順便|一定要|必去|去|到|逛逛|逛|看看|看|住在|住|玩|吃|在)+/
const TRAILING = /(?:附近|一下|看看|逛逛|走走|玩玩|吧|啦|喔|哦|呀|～|~)+$/
const DURATION = /(?:\d+|[一二兩三四五六七八九十半])\s*(?:天|晚|日|夜|小時|個小時)/
// 「第一天」「第 2 天」「Day 3」「D4」
const DAY_MARK = /^\s*(?:第\s*([一二兩三四五六七八九十\d]+)\s*[天日晚]|day\s*(\d+)|d(\d+)(?![a-z]))\s*[：:，,、.．]?\s*/i
// 括號裡只是類別標記，例如「(飯店)」
const KIND_TAG = /^(?:飯店|酒店|旅館|民宿|住宿|hotel|景點|景点|spot)$/i
// 括號裡是分店名稱，屬於地點名稱的一部分，例如「（上海武寧路環球港店）」
const BRANCH = /店|館|號|樓|廣場|中心|branch/i
const PENDING = /(?:住宿|飯店|酒店|旅館|民宿)?\s*(?:待確認?|待定|未定|還沒訂|再決定|tbd)/i
const TRAILING_GROUP = /\s*[（(]([^()（）]*)[)）]\s*$/
const VERB_AFTER_CITY = /^[住看逛玩吃去的待在]/

const DIGITS = { 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
function dayNumber(text) {
  if (/^\d+$/.test(text)) return Number(text)
  if (text === '十') return 10
  const [tens, ones] = text.split('十')
  if (ones === undefined) return DIGITS[tens] ?? 0
  return (tens ? (DIGITS[tens] ?? 0) : 1) * 10 + (DIGITS[ones] ?? 0)
}

const CHINESE = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九']
const chineseDay = (day) =>
  day < 10 ? CHINESE[day] : day < 20 ? `十${CHINESE[day - 10]}` : day < 100 ? `${CHINESE[Math.floor(day / 10)]}十${CHINESE[day % 10]}` : String(day)

function tidyName(name) {
  let current = name
    .replace(LIST_MARK, '')
    .replace(/^.*[：:]/, '')
    .trim()
  // 「外灘附近的和平飯店」取「的」後面的名稱
  const tail = current.split('的').pop().trim()
  if (tail.length >= 2) current = tail
  for (let round = 0; round < 3; round += 1) {
    const next = current.replace(LEADING, '').replace(TRAILING, '').trim()
    if (next.length < 2) break
    current = next
  }
  return current
}

// 拆單字連接詞（和、跟…）時，兩邊都要還是像樣的地名，「雲和夜泊飯店」「和平飯店」才不會被切斷
function splitShortConnectors(segment, known) {
  const core = (piece) =>
    known
      .reduce((text, city) => text.replaceAll(city, ''), piece.replace(/[（(][^()（）]*[)）]/g, ''))
      .replace(LIST_MARK, '')
      .replace(LEADING, '')
      .replace(TRAILING, '')
      .trim()
  let depth = 0
  for (let index = 0; index < segment.length; index += 1) {
    const char = segment[index]
    if (char === '(' || char === '（') depth += 1
    if (char === ')' || char === '）') depth = Math.max(0, depth - 1)
    if (depth > 0 || !SHORT_CONNECTORS.has(char)) continue
    const left = segment.slice(0, index)
    const right = segment.slice(index + 1)
    // 「外灘附近的和平飯店」：「的」後面接的是名稱開頭，不是連接詞
    if (/的\s*$/.test(left)) continue
    if (core(left).length >= 2 && core(right).length >= 2) return [left, ...splitShortConnectors(right, known)]
  }
  return [segment]
}

// 拆出一個地點：括號裡的類別標記決定住宿／景點，分店名稱保留在名稱裡，其他括號內容當成備註
function parseItem(raw, city) {
  let body = raw
  let kind = null
  const notes = []
  for (let match = body.match(TRAILING_GROUP); match; match = body.match(TRAILING_GROUP)) {
    const inside = match[1].trim()
    if (KIND_TAG.test(inside)) kind = /景/.test(inside) || /spot/i.test(inside) ? 'spot' : 'stay'
    else if (BRANCH.test(inside) && !DURATION.test(inside)) break
    else if (inside) notes.unshift(inside)
    body = body.slice(0, match.index)
  }
  const open = body.search(/[（(]/)
  let head = open >= 0 ? body.slice(0, open) : body
  const branch = open >= 0 ? body.slice(open).trim() : ''
  // 「想去上海住外灘」「蘇州看拙政園」拿掉城市與前面的字；「上海雲和夜泊飯店」這種以城市開頭的店名保留
  const at = city ? head.indexOf(city) : -1
  if (at >= 0 && VERB_AFTER_CITY.test(head.slice(at + city.length)) && tidyName(head.slice(at + city.length)).length >= 2) head = head.slice(at + city.length)
  const name = (tidyName(head) + branch).slice(0, MAX_STOP_NAME)
  const near = raw.match(/([^、，,的]{2,12}附近)的/)
  if (near) notes.unshift(tidyName(near[1].replace(city ?? '', '')) + '附近')
  return { name, kind: kind ?? guessKind(name), note: notes.join('、').slice(0, MAX_STOP_NOTE) }
}

// 依天數排出動線：每天先去景點、晚上回當天的住宿（第一天先入住放行李）；沒寫天數的景點分配到同城市的日子
function arrangeByDay(stops, dayCity, fallbackCity) {
  const lastDay = Math.max(...stops.map((stop) => stop.day ?? 0), ...Object.keys(dayCity).map(Number))
  const cityOf = []
  for (let day = 1; day <= lastDay; day += 1) cityOf[day] = dayCity[day] ?? cityOf[day - 1] ?? fallbackCity
  const days = Array.from({ length: lastDay + 1 }, () => ({ stays: [], spots: [] }))
  for (const stop of stops.filter((item) => item.day)) days[stop.day][stop.kind === 'stay' ? 'stays' : 'spots'].push(stop)

  const loose = stops.filter((item) => !item.day)
  for (const city of [...new Set(loose.map((stop) => stop.city))]) {
    const group = loose.filter((stop) => stop.city === city)
    let matching = cityOf.flatMap((name, day) => (day > 0 && name === city ? [day] : []))
    if (matching.length === 0) {
      days.push({ stays: [], spots: [] })
      cityOf.push(city)
      matching = [days.length - 1]
    }
    const stays = group.filter((stop) => stop.kind === 'stay')
    const spots = group.filter((stop) => stop.kind !== 'stay')
    days[matching[0]].stays.unshift(...stays.map((stop) => ({ ...stop, day: matching[0] })))
    const share = Math.ceil(spots.length / matching.length)
    matching.forEach((day, index) => days[day].spots.push(...spots.slice(index * share, (index + 1) * share).map((stop) => ({ ...stop, day }))))
  }

  // 同一家住宿連續出現（例如第二天少寫了「上海」前綴）視為續住，名稱統一成第一次寫的完整名稱
  const sameStay = (a, b) => a && b && (a === b || a.endsWith(b) || b.endsWith(a))
  let previousStay = ''
  const ordered = days.flatMap(({ stays, spots }, day) => {
    if (day === 0) return []
    const marked = stays.map((stop) => {
      if (stop.pending || !sameStay(stop.name, previousStay)) return stop
      const name = previousStay.length >= stop.name.length ? previousStay : stop.name
      return { ...stop, name, note: stop.note.includes('續住') ? stop.note : ['續住', stop.note].filter(Boolean).join('、') }
    })
    if (stays.length) previousStay = marked.at(-1).name
    return day === 1 ? [...marked, ...spots] : [...spots, ...marked]
  })
  const route = cityOf.map((city, day) => (day > 0 && (days[day].stays.length || days[day].spots.length) ? `Day ${day} ${city}` : '')).filter(Boolean)
  return { stops: ordered, route }
}

// 規則版規劃：拆出地點、判斷住宿／景點與城市。
// 有寫「第一天」「Day 2」時依天數排出跨城市動線；沒有天數時依城市分段，每個城市住宿在前。
// 句子提到某個城市（「然後去蘇州玩一天」）就切換到那個城市；單獨一行的城市名稱或空行會結束目前的天數。
export function roughPlan(text, { goal, existing = [] }) {
  const cities = goal.cities ?? []
  const known = [...cities, ...cityOptions(goal.countryCode).filter((name) => !cities.some((city) => sameCity(name, city)))]
  const mentioned = (segment) => known.find((city) => segment.includes(city) || (city.length > 2 && segment.includes(city.replace(/[市縣县]$/, ''))))
  const taken = new Set(existing.map((name) => name.toLowerCase()))
  const seen = new Set()
  const stops = []
  const dayCity = {}
  let section = cities[0] ?? ''
  let day = null

  for (const rawLine of text.replace(/[。！!？?]/g, '\n').split(/\r?\n/)) {
    let line = rawLine.trim()
    if (!line) {
      day = null
      continue
    }
    const mark = line.match(DAY_MARK)
    if (mark) {
      day = dayNumber(mark[1] ?? mark[2] ?? mark[3]) || null
      line = line.slice(mark[0].length)
    }
    // 「第四天住宿待確」保留成待確認的住宿提醒
    if (PENDING.test(line) && tidyName(line.replace(PENDING, '')).length < 2) {
      const city = mentioned(line) ?? (day && dayCity[day]) ?? section
      const name = day ? `第${chineseDay(day)}天住宿（待確認）` : '住宿（待確認）'
      if (!seen.has(name)) stops.push({ name, kind: 'stay', city, note: '', day, pending: true })
      seen.add(name)
      continue
    }
    const segments = splitLine(line.replace(LONG_CONNECTORS, '、')).flatMap((segment) => splitShortConnectors(segment, known))
    for (const segment of segments) {
      const raw = segment.trim()
      if (!raw) continue
      const city = mentioned(raw)
      if (city) {
        section = city
        if (day) dayCity[day] ??= city
      }
      const item = parseItem(raw, city)
      if (item.name.length < 2 || DURATION.test(item.name) || known.some((name) => sameCity(item.name, name))) {
        // 單獨一行的城市名稱是新段落，結束目前的天數
        if (!mark && city && segments.length === 1) day = null
        continue
      }
      const key = `${item.name.toLowerCase()}|${day ?? ''}`
      if (seen.has(key) || (!day && taken.has(item.name.toLowerCase()))) continue
      seen.add(key)
      const stopCity = guessCity(raw, cities) ?? city ?? section
      if (day) dayCity[day] ??= stopCity
      stops.push({ ...item, city: stopCity, day })
    }
  }

  if (stops.some((stop) => stop.day)) {
    const { stops: ordered, route } = arrangeByDay(stops, dayCity, cities[0] ?? section)
    return {
      summary: `依天數排出 ${route.length} 天、${ordered.length} 站：${route.join(' → ')}。每天先逛景點、晚上回住宿，加入後會自動定位並估算交通時間。`,
      stops: ordered.slice(0, MAX_STOPS).map((stop) => ({ ...stop, leg: null })),
    }
  }

  const order = [...new Set(stops.map((stop) => stop.city))]
  const sorted = order.flatMap((city) => {
    const group = stops.filter((stop) => stop.city === city)
    return [...group.filter((stop) => stop.kind === 'stay'), ...group.filter((stop) => stop.kind !== 'stay')]
  })
  return {
    summary: sorted.length ? `依城市分段整理出 ${sorted.length} 站，每個城市先安排住宿再排景點，加入後會自動定位並估算交通時間。` : '',
    stops: sorted.slice(0, MAX_STOPS).map((stop) => ({ ...stop, leg: null })),
  }
}

export const FALLBACK_REASONS = {
  notready: 'AI 智慧規劃還沒啟用，先用智慧整理幫你排好初稿 🧭',
  appcheck: 'AI 智慧規劃還差最後一步設定，先用智慧整理幫你排好初稿 🧭',
  model: 'AI 模型暫時無法使用，先用智慧整理幫你排好初稿 🧭',
  busy: 'AI 現在有點忙，先用智慧整理幫你排好初稿，稍後可以再試一次 🧭',
  offline: 'AI 暫時連不上，先用智慧整理幫你排好初稿 🧭',
  unavailable: 'AI 這次沒有順利整理完成，先用智慧整理幫你排好初稿 🧭',
  empty: 'AI 沒有找到可以加入的地點，先用智慧整理試試看 🧭',
}

// 回傳 { source: 'ai' | 'rough', summary, stops, reason?, errorCode? }
export async function planTrip(text, { goal, engine, existing }) {
  const context = { goal, engine, existing }
  try {
    return { source: 'ai', ...(await askAi(text, context)) }
  } catch (cause) {
    const errorCode = cause.reason === 'empty' ? null : errorCodeOf(cause)
    console.error('[AI 行程規劃]', cause.reason, errorCode, cause.message)
    return { source: 'rough', reason: cause.reason ?? 'offline', errorCode, ...roughPlan(text, context) }
  }
}
