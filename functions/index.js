// V&J 旅遊基金的 Cloud Functions。
// generateItinerary：把口語描述的旅行想法交給 Gemini，整理成結構化的住宿／景點清單。
// Gemini API 金鑰存在 Firebase Secret Manager（GEMINI_API_KEY），不會出現在前端或原始碼。
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { defineSecret } from 'firebase-functions/params'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { ApiError, GoogleGenAI } from '@google/genai'

initializeApp()

const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY')
// 想換模型時在 functions/.env 設定 GEMINI_MODEL
const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash'

// 上限需與 src/lib/itinerary.js 一致
const MAX_STOPS = 50
const MAX_STOP_NAME = 40
const MAX_STOP_NOTE = 60
const MAX_TEXT = 2000
const MODES = ['transit', 'driving', 'walking']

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

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const list = (value, max, length) =>
  Array.isArray(value)
    ? value
        .map((item) => text(item, length))
        .filter(Boolean)
        .slice(0, max)
    : []

function systemPrompt({ goal, engine, existing }) {
  const china = engine === 'amap'
  return [
    '你是 V 與 J 這對情侶的旅遊行程規劃小幫手。請把使用者口語、零散的想法整理成一份有順序、動線順暢的住宿與景點清單。',
    `旅程：「${goal.name}」${goal.country ? `，國家：${goal.country}` : ''}${goal.cities.length ? `，城市：${goal.cities.join('、')}` : ''}。`,
    '規則：',
    '- 只放使用者提到或明確想要的地點；使用者只說了類型（例如「想住外灘附近的飯店」）時，可以推薦一間具體、真實存在的地點，並在 note 註明「推薦」。不要編造不存在的地點。',
    '- 依城市分段，跨城市時把同一城市的站點排在一起；每到一個城市先安排住宿，再依地理位置排出不走回頭路的景點順序。',
    '- name 用該地點在地圖上搜得到的正式名稱（繁體中文），不要加上城市名稱；city 用繁體中文。',
    `- travelToNext 是到下一站的建議交通方式與預估時間。${
      china
        ? '這是中國行程，交通習慣以地鐵、打車（滴滴）與高鐵為主，預估時間參考高德地圖。'
        : '預估時間參考 Google 地圖，依當地習慣選擇大眾運輸、開車／計程車或步行。'
    }跨城市移動選 transit 並在 tip 寫高鐵或火車。最後一站的 mode 為 none、minutes 為 0。`,
    existing.length ? `- 行程清單裡已經有：${existing.join('、')}，不要重複列出，新的站點會接在它們後面。` : '',
    `- 最多 ${MAX_STOPS} 站。summary、note、tip 都用繁體中文，語氣溫暖簡潔。`,
  ]
    .filter(Boolean)
    .join('\n')
}

function cleanPlan(plan) {
  const stops = (Array.isArray(plan?.stops) ? plan.stops : [])
    .map((stop) => {
      const leg = stop?.travelToNext
      return {
        name: text(stop?.name, MAX_STOP_NAME),
        kind: stop?.kind === 'stay' ? 'stay' : 'spot',
        city: text(stop?.city, 30),
        note: text(stop?.note, MAX_STOP_NOTE),
        leg: leg && MODES.includes(leg.mode) ? { mode: leg.mode, minutes: Math.max(1, Math.round(Number(leg.minutes)) || 1), tip: text(leg.tip, 40) } : null,
      }
    })
    .filter((stop) => stop.name)
    .slice(0, MAX_STOPS)
  return { summary: text(plan?.summary, 200), stops }
}

export const generateItinerary = onCall({ region: 'asia-east1', secrets: [GEMINI_API_KEY], timeoutSeconds: 120, memory: '512MiB' }, async (request) => {
  // 只有已選好 V／J 身分的成員可以使用（users/{uid} 只有白名單帳號能建立）
  if (!request.auth?.token?.email_verified) throw new HttpsError('unauthenticated', '請先登入。')
  const member = await getFirestore().doc(`users/${request.auth.uid}`).get()
  if (!['V', 'J'].includes(member.get('role'))) throw new HttpsError('permission-denied', '此功能僅限 V&J 使用。')

  const data = request.data ?? {}
  const prompt = text(data.text, MAX_TEXT)
  if (!prompt) throw new HttpsError('invalid-argument', '請先描述想去的地方。')
  const context = {
    goal: { name: text(data.goal?.name, 30), country: text(data.goal?.country, 30), cities: list(data.goal?.cities, 10, 30) },
    engine: data.engine === 'amap' ? 'amap' : 'google',
    existing: list(data.existing, MAX_STOPS, MAX_STOP_NAME),
  }

  try {
    const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY.value() })
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: prompt,
      config: {
        systemInstruction: systemPrompt(context),
        responseMimeType: 'application/json',
        responseJsonSchema: PLAN_SCHEMA,
      },
    })
    // 找不到地點時回傳空清單，由前端改用智慧整理
    return cleanPlan(JSON.parse(response.text ?? '{}'))
  } catch (cause) {
    if (cause instanceof HttpsError) throw cause
    console.error('[generateItinerary]', cause)
    if (cause instanceof ApiError && cause.status === 429) throw new HttpsError('resource-exhausted', 'AI 現在有點忙，請稍後再試。')
    throw new HttpsError('unavailable', 'AI 暫時無法產生規劃。')
  }
})
