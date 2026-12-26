import { formatDate } from './format.js'

// 每日匯率快取：{ fetchedAt, rates: { CNY: 0.2022, … } }，rates 是 1 台幣可換多少外幣。
const CACHE_KEY = 'vj_exchange_rates'
// 使用者自訂的匯率：{ CNY: 4.95, … }，1 單位外幣可換多少台幣。
const CUSTOM_KEY = 'vj_custom_rates'
const API_URL = 'https://open.er-api.com/v6/latest/TWD'
const TIMEOUT_MS = 10_000

// fallback：1 單位外幣可換多少台幣，從來沒有抓到過匯率時才使用。
export const FALLBACK_DATE = '2026/12/11'
export const CURRENCIES = [
  { code: 'JPY', name: '日圓', fallback: 0.205 },
  { code: 'CNY', name: '人民幣', fallback: 4.95 },
  { code: 'THB', name: '泰銖', fallback: 0.98 },
  { code: 'KRW', name: '韓元', fallback: 0.025 },
  { code: 'USD', name: '美元', fallback: 33 },
]

const isRate = (value) => Number.isFinite(value) && value > 0
const pickRates = (source) => Object.fromEntries(CURRENCIES.filter(({ code }) => isRate(source?.[code])).map(({ code }) => [code, source[code]]))
const hasAllRates = (rates) => CURRENCIES.every(({ code }) => isRate(rates?.[code]))

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // 瀏覽器停用 localStorage 時，只在這次開啟期間有效
  }
}

// 舊版把自訂匯率存在 CACHE_KEY，搬到新的位置以免遺失。
function migrate() {
  const saved = read(CACHE_KEY)
  if (!saved || saved.fetchedAt) return
  const custom = pickRates(saved)
  if (Object.keys(custom).length > 0 && !read(CUSTOM_KEY)) write(CUSTOM_KEY, custom)
  try {
    localStorage.removeItem(CACHE_KEY)
  } catch {
    // 無法移除時，下次抓到匯率會直接覆蓋
  }
}
migrate()

export const loadCustomRates = () => pickRates(read(CUSTOM_KEY))
export const saveCustomRates = (rates) => write(CUSTOM_KEY, rates)

// 同時留在記憶體，localStorage 不能用時也不必重複抓取。
let cache = null

export function loadDailyRates() {
  const saved = read(CACHE_KEY)
  if (Number.isFinite(saved?.fetchedAt) && hasAllRates(saved.rates)) cache = saved
  return cache
}

// 跨日就算過期，所以同一份匯率最多使用不到 24 小時。
export const isToday = (ms, now = new Date()) => new Date(ms).toDateString() === now.toDateString()

let pending = null

async function fetchRates() {
  const response = await fetch(API_URL, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!response.ok) throw new Error(`匯率服務 ${response.status}`)
  const data = await response.json()
  if (data.result !== 'success' || data.base_code !== 'TWD' || !hasAllRates(data.rates)) throw new Error('匯率資料不完整')
  cache = { fetchedAt: Date.now(), rates: pickRates(data.rates) }
  write(CACHE_KEY, cache)
  return cache
}

// 今天抓過就直接用快取；force 為 true 時一定重新抓取。同時呼叫只會送出一次請求。
// 失敗時會拋出錯誤，並保留原本的快取。
export async function refreshDailyRates({ force = false } = {}) {
  const saved = loadDailyRates()
  if (!force && saved && isToday(saved.fetchedAt)) return saved
  pending ??= fetchRates().finally(() => (pending = null))
  return pending
}

const round = (value) => Number(value.toPrecision(5))

// 1 單位外幣可換多少台幣。
export const rateOf = (currency, daily) => (daily ? round(1 / daily.rates[currency.code]) : currency.fallback)

// 1 台幣可換多少外幣，顯示用。
export const inverseRateOf = (currency, daily) => Number((daily ? daily.rates[currency.code] : 1 / currency.fallback).toPrecision(4))

// 目前使用的匯率是哪一天的，顯示用。status 見 useDailyRates。
export function describeRates(daily, status) {
  if (status === 'loading') return '更新中…'
  const failed = status === 'failed' ? '暫時無法更新，' : ''
  if (!daily) return `${failed}使用 ${FALLBACK_DATE} 參考匯率`
  if (isToday(daily.fetchedAt)) return failed ? `${failed}沿用今日匯率` : '今日已自動更新'
  return `${failed}使用 ${formatDate(daily.fetchedAt)} 的匯率`
}

// 只留下數字與一個小數點。
export function cleanDecimal(text) {
  const [whole, ...rest] = text.replace(/[^\d.]/g, '').split('.')
  return rest.length > 0 ? `${whole}.${rest.join('')}` : whole
}

// 從 from 這一側的輸入換算出另一側；輸入或匯率無效時回傳空字串。
export function convert(text, from, rate) {
  if (text === '' || text === '.' || !isRate(rate)) return ''
  const value = from === 'TWD' ? Number(text) / rate : Number(text) * rate
  return String(Math.round(value * 100) / 100)
}
