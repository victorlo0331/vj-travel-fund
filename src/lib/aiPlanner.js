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
          name: { type: 'string', description: '地圖上搜得到的地點正式名稱，不加城市前綴' },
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
        required: ['name', 'kind', 'city', 'note', 'travelToNext'],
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
    '- 依城市分段，跨城市時把同一城市的站點排在一起；每到一個城市先安排住宿，再依地理位置排出不走回頭路的景點順序。',
    '- name 用該地點在地圖上搜得到的正式名稱（繁體中文），不要加上城市名稱；city 用繁體中文。',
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
      return {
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

async function askAi(text, context) {
  try {
    const model = (await loadModel())(systemPrompt(context))
    const result = await model.generateContent(text)
    const plan = cleanPlan(JSON.parse(result.response.text()))
    if (plan.stops.length === 0) throw Object.assign(new Error('empty'), { reason: 'empty' })
    return plan
  } catch (cause) {
    if (!cause.reason) cause.reason = reasonOf(cause)
    throw cause
  }
}

// 口語裡常見的連接詞與動詞，整理時拿掉。單字連接詞（和、跟…）會誤拆「和平飯店」這類名稱，先保護常見詞
const PROTECTED = /和平|和服|和風|和牛|大和|昭和|中和|平和|跟團|與那|及川/g
const CONNECTORS = /還有|然後|再來|接著|以及|最後|另外|和|跟|及|與|\s+and\s+|&/g
const LEADING = /^(?:我們|我|也|還|先|再|會|想要|想|要|打算|順便|一定要|必去|去|到|逛逛|逛|看看|看|住在|住|玩|吃|在)+/
const TRAILING = /(?:附近|一下|看看|逛逛|走走|玩玩|吧|啦|喔|哦|呀|～|~)+$/
const DURATION = /(?:\d+|[一二兩三四五六七八九十半])\s*(?:天|晚|日|夜|小時|個小時)/
const NOTE = /^(.*?)\s*[（(]([^()（）]*)[)）]\s*$/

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

// 規則版規劃：拆出地點、判斷住宿／景點與城市，依城市分段，每個城市住宿排在前面。
// 句子提到某個城市（「然後去蘇州玩一天」）就切換到那個城市，直到下次提到其他城市。
export function roughPlan(text, { goal, existing = [] }) {
  const cities = goal.cities ?? []
  const known = [...cities, ...cityOptions(goal.countryCode).filter((name) => !cities.some((city) => sameCity(name, city)))]
  const mentioned = (segment) => known.find((city) => segment.includes(city) || (city.length > 2 && segment.includes(city.replace(/[市縣县]$/, ''))))
  const seen = new Set(existing.map((name) => name.toLowerCase()))
  const stops = []
  let section = cities[0] ?? ''
  const marks = []
  const prepared = text
    .replace(PROTECTED, (word) => {
      marks.push(word)
      return `\u0000${marks.length - 1}\u0000`
    })
    .replace(/[。！!？?]/g, '\n')
    .replace(CONNECTORS, '、')
    .replace(/\u0000(\d+)\u0000/g, (_, index) => marks[index])

  for (const line of prepared.split(/\r?\n/)) {
    for (const segment of splitLine(line)) {
      const raw = segment.trim()
      if (!raw) continue
      const city = mentioned(raw)
      if (city) section = city
      const match = raw.match(NOTE)
      // 「想去上海住外灘」「蘇州看拙政園」拿掉城市與前面的字；「上海虹橋站」這種以城市開頭的地名保留
      const body = match ? match[1] : raw
      const at = city ? body.indexOf(city) : -1
      const cut = at >= 0 ? body.slice(at + city.length) : ''
      const name = tidyName(at >= 0 && (at > 0 || /^[住看逛玩吃去的待]/.test(cut)) && tidyName(cut).length >= 2 ? cut : body).slice(0, MAX_STOP_NAME)
      const key = name.toLowerCase()
      if (name.length < 2 || DURATION.test(name) || known.some((item) => sameCity(name, item)) || seen.has(key)) continue
      seen.add(key)
      const near = raw.match(/([^、，,的]{2,12}附近)的/)
      const note = (match ? match[2] : near ? tidyName(near[1].replace(city ?? '', '')) + '附近' : '').trim().slice(0, MAX_STOP_NOTE)
      stops.push({ name, note, kind: guessKind(name), city: guessCity(raw, cities) ?? section, leg: null })
    }
  }

  const order = [...new Set(stops.map((stop) => stop.city))]
  const sorted = order.flatMap((city) => {
    const group = stops.filter((stop) => stop.city === city)
    return [...group.filter((stop) => stop.kind === 'stay'), ...group.filter((stop) => stop.kind !== 'stay')]
  })
  return {
    summary: sorted.length ? `依城市分段整理出 ${sorted.length} 站，每個城市先安排住宿再排景點，加入後會自動定位並估算交通時間。` : '',
    stops: sorted.slice(0, MAX_STOPS),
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

// 回傳 { source: 'ai' | 'rough', summary, stops, reason? }
export async function planTrip(text, { goal, engine, existing }) {
  const context = { goal, engine, existing }
  try {
    return { source: 'ai', ...(await askAi(text, context)) }
  } catch (cause) {
    console.error('[AI 行程規劃]', cause.code ?? cause.reason, cause.message)
    return { source: 'rough', reason: cause.reason ?? 'offline', ...roughPlan(text, context) }
  }
}
