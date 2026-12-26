import { formatDate } from './format.js'

// 每日匯率快取：{ fetchedAt, rates: { CNY: 0.2022, … } }，rates 是 1 台幣可換多少外幣。
const CACHE_KEY = 'vj_exchange_rates'
// 使用者自訂的匯率：{ CNY: 4.95, … }，1 單位外幣可換多少台幣。
const CUSTOM_KEY = 'vj_custom_rates'
const API_URL = 'https://open.er-api.com/v6/latest/TWD'
const TIMEOUT_MS = 10_000

// fallback：1 單位外幣可換多少台幣，從來沒有抓到過匯率時才使用。
export const FALLBACK_DATE = '2026/12/26'
// 前 COMMON_COUNT 個是常用幣別，其他收在選單裡；新增幣別時不用改 firestore.rules（規則只檢查三碼代號）
export const COMMON_COUNT = 5
export const CURRENCIES = [
  { code: 'JPY', name: '日圓', fallback: 0.204 },
  { code: 'CNY', name: '人民幣', fallback: 4.92 },
  { code: 'THB', name: '泰銖', fallback: 0.973 },
  { code: 'KRW', name: '韓元', fallback: 0.025 },
  { code: 'USD', name: '美元', fallback: 33 },
  { code: 'HKD', name: '港幣', fallback: 4.21 },
  { code: 'MOP', name: '澳門幣', fallback: 4.09 },
  { code: 'VND', name: '越南盾', fallback: 0.00127 },
  { code: 'SGD', name: '新加坡幣', fallback: 25.4 },
  { code: 'MYR', name: '馬來幣', fallback: 7.94 },
  { code: 'PHP', name: '菲律賓披索', fallback: 0.515 },
  { code: 'IDR', name: '印尼盾', fallback: 0.00179 },
  { code: 'KHR', name: '柬埔寨瑞爾', fallback: 0.00809 },
  { code: 'LAK', name: '寮國基普', fallback: 0.00146 },
  { code: 'MMK', name: '緬元', fallback: 0.0157 },
  { code: 'INR', name: '印度盧比', fallback: 0.355 },
  { code: 'NPR', name: '尼泊爾盧比', fallback: 0.222 },
  { code: 'LKR', name: '斯里蘭卡盧比', fallback: 0.0989 },
  { code: 'MVR', name: '馬爾地夫盧非亞', fallback: 2.14 },
  { code: 'MNT', name: '蒙古圖格里克', fallback: 0.00911 },
  { code: 'EUR', name: '歐元', fallback: 35.3 },
  { code: 'GBP', name: '英鎊', fallback: 42.3 },
  { code: 'CHF', name: '瑞士法郎', fallback: 38.3 },
  { code: 'CZK', name: '捷克克朗', fallback: 1.45 },
  { code: 'HUF', name: '匈牙利福林', fallback: 0.0967 },
  { code: 'PLN', name: '波蘭茲羅提', fallback: 7.99 },
  { code: 'DKK', name: '丹麥克朗', fallback: 4.73 },
  { code: 'SEK', name: '瑞典克朗', fallback: 3.15 },
  { code: 'NOK', name: '挪威克朗', fallback: 3.32 },
  { code: 'ISK', name: '冰島克朗', fallback: 0.26 },
  { code: 'RUB', name: '俄羅斯盧布', fallback: 0.402 },
  { code: 'CAD', name: '加幣', fallback: 23 },
  { code: 'MXN', name: '墨西哥披索', fallback: 1.66 },
  { code: 'BRL', name: '巴西雷亞爾', fallback: 5.84 },
  { code: 'ARS', name: '阿根廷披索', fallback: 0.0202 },
  { code: 'PEN', name: '秘魯索爾', fallback: 9.45 },
  { code: 'CLP', name: '智利披索', fallback: 0.0326 },
  { code: 'AUD', name: '澳幣', fallback: 21.5 },
  { code: 'NZD', name: '紐幣', fallback: 17.8 },
  { code: 'FJD', name: '斐濟幣', fallback: 14.2 },
  { code: 'AED', name: '阿聯酋迪拉姆', fallback: 8.99 },
  { code: 'TRY', name: '土耳其里拉', fallback: 0.639 },
  { code: 'EGP', name: '埃及鎊', fallback: 0.613 },
  { code: 'MAD', name: '摩洛哥迪拉姆', fallback: 3.21 },
  { code: 'ZAR', name: '南非蘭特', fallback: 1.86 },
  { code: 'KES', name: '肯亞先令', fallback: 0.254 },
]

const isRate = (value) => Number.isFinite(value) && value > 0
const pickRates = (source) => Object.fromEntries(CURRENCIES.filter(({ code }) => isRate(source?.[code])).map(({ code }) => [code, source[code]]))
// 常用幣別都有才算完整；其他幣別少了就用參考匯率
const hasCommonRates = (rates) => CURRENCIES.slice(0, COMMON_COUNT).every(({ code }) => isRate(rates?.[code]))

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
  if (Number.isFinite(saved?.fetchedAt) && hasCommonRates(saved.rates)) cache = saved
  return cache
}

// 跨日就算過期，所以同一份匯率最多使用不到 24 小時。
export const isToday = (ms, now = new Date()) => new Date(ms).toDateString() === now.toDateString()

let pending = null

async function fetchRates() {
  const response = await fetch(API_URL, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!response.ok) throw new Error(`匯率服務 ${response.status}`)
  const data = await response.json()
  if (data.result !== 'success' || data.base_code !== 'TWD' || !hasCommonRates(data.rates)) throw new Error('匯率資料不完整')
  cache = { fetchedAt: Date.now(), known: CURRENCIES.length, rates: pickRates(data.rates) }
  write(CACHE_KEY, cache)
  return cache
}

// 今天抓過就直接用快取；force 為 true 時一定重新抓取。同時呼叫只會送出一次請求。
// 失敗時會拋出錯誤，並保留原本的快取。
export async function refreshDailyRates({ force = false } = {}) {
  const saved = loadDailyRates()
  // known 不同代表快取是新增幣別之前存的，要重新抓一次
  if (!force && saved && saved.known === CURRENCIES.length && isToday(saved.fetchedAt)) return saved
  pending ??= fetchRates().finally(() => (pending = null))
  return pending
}

const round = (value) => Number(value.toPrecision(5))

// 1 單位外幣可換多少台幣。
export const rateOf = (currency, daily) => (daily?.rates[currency.code] ? round(1 / daily.rates[currency.code]) : currency.fallback)

// 1 台幣可換多少外幣，顯示用。
export const inverseRateOf = (currency, daily) => Number((daily?.rates[currency.code] ?? 1 / currency.fallback).toPrecision(4))

// 這個幣別目前使用的匯率是哪一天的，顯示用。status 見 useDailyRates。
export function describeRates(daily, status, code) {
  if (status === 'loading') return '更新中…'
  const failed = status === 'failed' ? '暫時無法更新，' : ''
  if (!daily?.rates[code]) return `${failed}使用 ${FALLBACK_DATE} 參考匯率`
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
