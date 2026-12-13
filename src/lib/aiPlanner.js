// AI 智慧行程規劃：把口語描述整理成有順序的住宿／景點清單。
// 透過 Firebase Cloud Functions 的 generateItinerary 呼叫 Gemini（functions/index.js），金鑰只存在 Firebase 後台，前端不經手。
// 服務還沒開通、連不上或沒有結果時，改用規則整理出可用的初稿。
import { app } from '../firebase.js'
import { sameCity, cityOptions } from './cities.js'
import { countryOf } from './countries.js'
import { LIST_MARK, MAX_STOP_NAME, MAX_STOP_NOTE, MAX_STOPS, TRAVEL_MODES, guessCity, guessKind, splitLine } from './itinerary.js'

// 舊版把 AI 金鑰存在瀏覽器，改用 Firebase 後清掉
try {
  localStorage.removeItem('vj_ai_key')
} catch {
  // 無法存取時略過
}

const clip = (text, max) =>
  String(text ?? '')
    .trim()
    .slice(0, max)

// 再檢查一次 Cloud Function 回傳的內容
function cleanPlan(plan) {
  const stops = (Array.isArray(plan?.stops) ? plan.stops : [])
    .map((stop) => ({
      name: clip(stop.name, MAX_STOP_NAME),
      kind: stop.kind === 'stay' ? 'stay' : 'spot',
      city: clip(stop.city, 30),
      note: clip(stop.note, MAX_STOP_NOTE),
      leg:
        stop.leg && TRAVEL_MODES[stop.leg.mode]
          ? { mode: stop.leg.mode, minutes: Math.max(1, Math.round(stop.leg.minutes) || 1), tip: clip(stop.leg.tip, 40) }
          : null,
    }))
    .filter((stop) => stop.name)
    .slice(0, MAX_STOPS)
  return { summary: clip(plan?.summary, 200), stops }
}

// 呼叫 Cloud Function；失敗時丟出帶有 reason 的錯誤，由呼叫端退回規則整理
async function askAi(text, { goal, engine, existing }) {
  const { getFunctions, httpsCallable } = await import('firebase/functions')
  const call = httpsCallable(getFunctions(app, 'asia-east1'), 'generateItinerary', { timeout: 120_000 })
  try {
    const { data } = await call({
      text,
      goal: { name: goal.name, country: countryOf(goal.countryCode)?.name ?? '', cities: goal.cities ?? [] },
      engine,
      existing,
    })
    const plan = cleanPlan(data)
    if (plan.stops.length === 0) throw Object.assign(new Error('empty'), { reason: 'empty' })
    return plan
  } catch (cause) {
    if (cause.reason) throw cause
    const reason =
      {
        'functions/resource-exhausted': 'busy',
        'functions/unauthenticated': 'denied',
        'functions/permission-denied': 'denied',
        'functions/unavailable': 'offline',
        'functions/deadline-exceeded': 'offline',
        // 函式還沒部署時，瀏覽器通常回報 internal 或 not-found
        'functions/internal': 'notready',
        'functions/not-found': 'notready',
      }[cause.code] ?? 'offline'
    throw Object.assign(cause, { reason })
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
      const name = tidyName(match ? match[1] : raw).slice(0, MAX_STOP_NAME)
      const key = name.toLowerCase()
      if (name.length < 2 || DURATION.test(name) || known.some((item) => sameCity(name, item)) || seen.has(key)) continue
      seen.add(key)
      const note = (match ? match[2] : /附近/.test(raw) ? raw.split('的')[0].replace(LEADING, '') : '').trim().slice(0, MAX_STOP_NOTE)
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
  notready: 'AI 規劃服務還沒開通，先用智慧整理幫你排好初稿 🧭',
  denied: 'AI 規劃需要先登入並選好 V／J 身分，先用智慧整理幫你排好初稿 🧭',
  busy: 'AI 現在有點忙，先用智慧整理幫你排好初稿，稍後可以再試一次 🧭',
  offline: 'AI 暫時連不上，先用智慧整理幫你排好初稿 🧭',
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
