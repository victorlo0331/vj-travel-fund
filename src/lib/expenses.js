import { CURRENCIES } from './currency.js'

// 旅途記帳：tripExpenses/{id}，每筆花費屬於一個旅遊目標。和共同基金分開計算，不影響存款、代墊與出發結算。
// 上限與選項需與 firestore.rules 一致。
export const MAX_EXPENSE = 999_999_999
export const MAX_RATE = 100_000
export const MAX_EXPENSE_NOTE = 60

export const EXPENSE_CATEGORIES = {
  food: { icon: '🍜', label: '餐飲' },
  transport: { icon: '🚇', label: '交通' },
  stay: { icon: '🏨', label: '住宿' },
  shop: { icon: '🛍️', label: '購物' },
  ticket: { icon: '🎟️', label: '門票娛樂' },
  other: { icon: '📦', label: '其他' },
}

export const EXPENSE_CURRENCIES = [{ code: 'TWD', name: '台幣' }, ...CURRENCIES]

// 國家 → 當地幣別；沒列到的國家以台幣記
const COUNTRY_CURRENCY = { JP: 'JPY', CN: 'CNY', TH: 'THB', KR: 'KRW', US: 'USD' }
export const localCurrencyOf = (countryCode) => COUNTRY_CURRENCY[countryCode] ?? 'TWD'

// 每筆記下當時的匯率（1 單位外幣可換多少台幣），之後匯率變動也不會改變已經記下的金額
export const twdOf = ({ amount, rate }) => Math.round(amount * rate)

const number = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 })
export const formatForeign = ({ amount, currency }) => `${currency} ${number.format(amount)}`

const pad = (value) => String(value).padStart(2, '0')
// 使用者當地的日期 YYYY-MM-DD
export const toDay = (date = new Date()) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

const other = (person) => (person === 'V' ? 'J' : 'V')

// 總花費、各自付了多少，以及誰該補誰多少。
// split 為 'shared' 時兩人平分；為 'V' 或 'J' 時是只算在那個人身上的花費。
export function summarizeExpenses(expenses) {
  const paid = { V: 0, J: 0 }
  let owedToV = 0 // 正數：J 該補給 V；負數：V 該補給 J
  for (const expense of expenses) {
    const twd = twdOf(expense)
    paid[expense.paidBy] += twd
    const share = expense.split === 'shared' ? twd / 2 : expense.split === expense.paidBy ? 0 : twd
    owedToV += expense.paidBy === 'V' ? share : -share
  }
  const creditor = owedToV > 0 ? 'V' : 'J'
  const amount = Math.round(Math.abs(owedToV))
  return { total: paid.V + paid.J, paid, settle: amount > 0 ? { debtor: other(creditor), creditor, amount } : null }
}

// 依日期分組，最近的日期在前；同一天內後記的在前
export function groupByDay(expenses) {
  const days = new Map()
  for (const expense of [...expenses].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)) {
    if (!days.has(expense.date)) days.set(expense.date, [])
    days.get(expense.date).push(expense)
  }
  return [...days].map(([date, items]) => ({ date, items, total: items.reduce((sum, item) => sum + twdOf(item), 0) }))
}

const toDate = (day) => {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(year, month - 1, date)
}
const dayText = new Intl.DateTimeFormat('zh-TW', { month: 'numeric', day: 'numeric', weekday: 'short' })

// span 為旅程期間 { start, end }；沒有日期時只顯示日期
export function dayLabel(date, span) {
  const text = dayText.format(toDate(date))
  if (!span || date > span.end) return { day: '', text }
  if (date < span.start) return { day: '行前', text }
  return { day: `Day ${Math.round((toDate(date) - toDate(span.start)) / 86_400_000) + 1}`, text }
}
