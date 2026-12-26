import { CURRENCIES } from './currency.js'

// 旅費：tripExpenses/{id}，每筆屬於一個旅遊目標，和共同基金分開計算，不影響存款、代墊與出發結算。
// kind 為 'cash' 是帶去的現金（paidBy 是誰帶的）；為 'spend' 是當地的花費，method 為 'cash' 時從現金扣、'card' 不扣。
// 為 'settle' 是結清：paidBy 已經把 amount（台幣）補給對方，只影響「誰該補給誰」。
// 機票、住宿等出發前的花費在主頁目標的預算內項，不記在這裡。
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

export const isCash = ({ kind }) => kind === 'cash'
export const isSpend = ({ kind }) => kind === 'spend'
export const isSettle = ({ kind }) => kind === 'settle'

export const EXPENSE_CURRENCIES = [{ code: 'TWD', name: '台幣' }, ...CURRENCIES]
// 代號放前面，手機寬度不夠時被截掉的是名稱
export const currencyLabel = ({ code, name }) => `${code} ${name}`
export const currencyName = (code) => EXPENSE_CURRENCIES.find((item) => item.code === code)?.name ?? code

// 國家 → 當地幣別；沒列到的國家以台幣記
const EURO = ['IE', 'FR', 'DE', 'IT', 'ES', 'PT', 'AT', 'NL', 'BE', 'GR', 'HR', 'FI']
const COUNTRY_CURRENCY = {
  ...{ JP: 'JPY', KR: 'KRW', CN: 'CNY', HK: 'HKD', MO: 'MOP', TH: 'THB', VN: 'VND', SG: 'SGD', MY: 'MYR', PH: 'PHP', ID: 'IDR' },
  ...{ KH: 'KHR', LA: 'LAK', MM: 'MMK', IN: 'INR', NP: 'NPR', LK: 'LKR', MV: 'MVR', MN: 'MNT' },
  ...Object.fromEntries(EURO.map((code) => [code, 'EUR'])),
  ...{ GB: 'GBP', CH: 'CHF', CZ: 'CZK', HU: 'HUF', PL: 'PLN', DK: 'DKK', SE: 'SEK', NO: 'NOK', IS: 'ISK', RU: 'RUB' },
  ...{ US: 'USD', CA: 'CAD', MX: 'MXN', BR: 'BRL', AR: 'ARS', PE: 'PEN', CL: 'CLP' },
  ...{ AU: 'AUD', NZ: 'NZD', GU: 'USD', PW: 'USD', FJ: 'FJD', AE: 'AED', TR: 'TRY', EG: 'EGP', MA: 'MAD', ZA: 'ZAR', KE: 'KES' },
}
export const localCurrencyOf = (countryCode) => COUNTRY_CURRENCY[countryCode] ?? 'TWD'

// 每筆記下當時的匯率（1 單位外幣可換多少台幣），之後匯率變動也不會改變已經記下的金額
export const twdOf = ({ amount, rate }) => Math.round(amount * rate)

const number = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 })
export const formatForeign = ({ amount, currency }) => `${currency} ${number.format(amount)}`

const pad = (value) => String(value).padStart(2, '0')
// 使用者當地的日期 YYYY-MM-DD
export const toDay = (date = new Date()) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

export const other = (person) => (person === 'V' ? 'J' : 'V')

// 各幣別的現金：帶了多少、花掉多少、還剩多少，以及每個人身上各剩多少。
// 帶去的現金排前面；left 小於 0 代表花的比記下的多。rate 是換這些現金的平均匯率，沒有記帶多少時為 null。
export function cashWallets(records) {
  const wallets = new Map()
  const spending = records.filter((item) => isSpend(item) && item.method === 'cash')
  for (const item of [...records.filter(isCash), ...spending]) {
    if (!wallets.has(item.currency)) wallets.set(item.currency, { currency: item.currency, brought: 0, spent: 0, twd: 0, left: { V: 0, J: 0 } })
    const wallet = wallets.get(item.currency)
    if (isCash(item)) {
      wallet.brought += item.amount
      wallet.twd += item.amount * item.rate
      wallet.left[item.paidBy] += item.amount
    } else {
      wallet.spent += item.amount
      wallet.left[item.paidBy] -= item.amount
    }
  }
  // 小數相減會有誤差，統一到小數兩位
  return [...wallets.values()].map(({ twd, left, ...wallet }) => ({
    ...wallet,
    rate: wallet.brought > 0 ? Number((twd / wallet.brought).toPrecision(5)) : null,
    total: cents(wallet.brought - wallet.spent),
    left: { V: cents(left.V), J: cents(left.J) },
  }))
}
const cents = (value) => Math.round(value * 100) / 100

// 當地總花費、各自付了多少，以及誰該補誰多少。
// split 為 'shared' 時兩人平分；為 'V' 或 'J' 時是只算在那個人身上的花費。
// 結清紀錄不算花費，只抵掉欠對方的錢；差不到 1 元（平分的 0.5 元）視為互不相欠。
export function summarizeExpenses(records) {
  const paid = { V: 0, J: 0 }
  let owedToV = 0 // 正數：J 該補給 V；負數：V 該補給 J
  for (const expense of records) {
    if (isCash(expense)) continue
    const twd = twdOf(expense)
    if (isSettle(expense)) {
      owedToV += expense.paidBy === 'V' ? twd : -twd
      continue
    }
    paid[expense.paidBy] += twd
    const share = expense.split === 'shared' ? twd / 2 : expense.split === expense.paidBy ? 0 : twd
    owedToV += expense.paidBy === 'V' ? share : -share
  }
  const creditor = owedToV > 0 ? 'V' : 'J'
  const amount = Math.abs(owedToV) < 1 ? 0 : Math.round(Math.abs(owedToV))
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
