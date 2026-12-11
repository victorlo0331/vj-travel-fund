const STORAGE_KEY = 'vj_exchange_rates'

// rate：1 單位外幣可換多少台幣，取自 2026/12/11 前後的市場行情，僅供估算。
export const RATES_DATE = '2026/12/11'
export const CURRENCIES = [
  { code: 'JPY', name: '日圓', rate: 0.205 },
  { code: 'CNY', name: '人民幣', rate: 4.95 },
  { code: 'THB', name: '泰銖', rate: 0.98 },
  { code: 'KRW', name: '韓元', rate: 0.025 },
  { code: 'USD', name: '美元', rate: 33 },
]

const isRate = (value) => Number.isFinite(value) && value > 0

// 只存使用者改過的匯率，日後更新參考匯率時，沒改過的幣別會自動跟上。
export function loadCustomRates() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {}
    return Object.fromEntries(CURRENCIES.filter(({ code }) => isRate(saved[code])).map(({ code }) => [code, saved[code]]))
  } catch {
    return {}
  }
}

export function saveCustomRates(rates) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rates))
  } catch {
    // 瀏覽器停用 localStorage 時，只在這次開啟期間有效
  }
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
