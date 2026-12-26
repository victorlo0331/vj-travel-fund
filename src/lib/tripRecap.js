// 出發回憶的回顧：按下「完成旅行」後，用已經存在的行程、旅費、基金明細與收藏櫃整理成一頁。
// 全部即時計算，不另外存資料；沒有紀錄的項目就不顯示，不推測。
import { sameCity } from './cities.js'
import { COLLECTION, visitedModels } from './collection.js'
import { daysUntil } from './departure.js'
import { EXPENSE_CATEGORIES, groupByDay, isSpend, summarizeExpenses, toDay, twdOf } from './expenses.js'
import { countryOfAirport, flightLabel, flightOf, splitDateTime, tripDateOf } from './flights.js'
import { tripIdOf } from './fund.js'
import { cityOfDay, dayCountOf, placesOfDay, stayOfDay } from './itinerary.js'
import { categoryOf } from './modelRegistry.js'
import { isPlaceholderStop } from './requests.js'

const dateOf = ({ departureDate, completedAt }) => departureDate || (completedAt ? toDay(new Date(completedAt)) : '')

// 去逛、去吃的地方；交通、寄放行李、回飯店與還沒決定的店家不算
const VISIT_KINDS = ['spot', 'food', 'shop', 'fun']
const isVisit = (place) => !place.skipped && VISIT_KINDS.includes(place.kind) && !isPlaceholderStop(place) && categoryOf(place) !== 'cat_hotel'
const sameName = (a, b) => a.name.trim() === b.name.trim()

function uniqueCities(names) {
  const list = []
  for (const name of names) if (name && !list.some((city) => sameCity(city, name))) list.push(name)
  return list
}

// 當地花費。records 為 null 代表這台裝置還沒讀到旅費，和「沒有記」分開
function spendingOf(records) {
  if (!records) return null
  const spends = records.filter(isSpend)
  const { total, paid, settle } = summarizeExpenses(records)
  const sum = (list) => list.reduce((value, item) => value + twdOf(item), 0)
  const categories = Object.entries(EXPENSE_CATEGORIES)
    .map(([key, { icon, label }]) => ({ key, icon, label, amount: sum(spends.filter(({ category }) => (EXPENSE_CATEGORIES[category] ? category : 'other') === key)) }))
    .filter(({ amount }) => amount > 0)
    .sort((a, b) => b.amount - a.amount)
  const biggest = spends.reduce((best, item) => (!best || twdOf(item) > twdOf(best) ? item : best), null)
  const topDay = groupByDay(spends).reduce((best, day) => (!best || day.total > best.total ? day : best), null)
  return { count: spends.length, total, paid, settle, categories, biggest, topDay }
}

// 為這趟旅程存的錢：出發時的結算金額；舊資料沒有結算明細時用存入減取出
function savingOf(goal, transactions) {
  const deposits = { V: 0, J: 0 }
  let count = 0
  let left = 0
  for (const { type, by, creditor, amount, goalId } of transactions) {
    if (goalId !== goal.id) continue
    if (type === 'deposit') {
      deposits[by] += amount
      left += amount
      count += 1
    } else if (type === 'repay') {
      // 還款後，這筆存款改算在還款人名下
      deposits[by] += amount
      deposits[creditor] -= amount
    } else if (type === 'withdraw') left -= amount
  }
  const settled = transactions.find(({ id }) => id === tripIdOf(goal.id))?.amount
  return { total: settled ?? left, deposits, count }
}

const MODEL_ORDER = ['sights', 'hotels', 'daily', 'transport']

// items：行程項目；expenses：所有旅程的旅費，還沒讀到時為 null
export function recapOf({ goal, span, items, expenses, transactions }) {
  const dayCount = dayCountOf(items)
  const back = flightOf(items, 'back')
  const flyingHome = Boolean(back)
  // 頭尾兩天各多一列航班
  const flightRow = (flight, time) => (flight ? [{ id: flight.id, kind: 'flight', name: flightLabel(flight), time: splitDateTime(time).time }] : [])
  const days = Array.from({ length: dayCount }, (_, index) => {
    const day = index + 1
    const { stay } = stayOfDay(items, day)
    return {
      day,
      date: tripDateOf(items, day, goal.departureDate),
      city: cityOfDay(items, day),
      stops: [
        ...(day === 1 ? flightRow(flightOf(items, 'out'), flightOf(items, 'out')?.depart) : []),
        ...placesOfDay(items, day).filter((place) => !isPlaceholderStop(place)),
        ...(day === dayCount ? flightRow(back, back?.depart) : []),
      ],
      stay: stay && !stay.pending && !(flyingHome && day === dayCount) ? stay.name : '',
    }
  }).filter(({ stops, stay }) => stops.length || stay)

  // 同一個地方去了兩次只算一次
  const places = days.flatMap((day) => day.stops.filter(isVisit)).filter((place, index, list) => list.findIndex((other) => sameName(place, other)) === index)
  // 整天都標「沒去」、當晚也沒住那裡的城市不算
  const missed = (day) => days.some((item) => item.day === day && !item.stay && item.stops.length > 0 && item.stops.every(({ skipped }) => skipped))
  const planned = uniqueCities(Array.from({ length: dayCount }, (_, index) => (missed(index + 1) ? '' : cityOfDay(items, index + 1))))
  const went = items.filter(({ skipped }) => !skipped)
  const visits = visitedModels([goal], () => went)
  const models = COLLECTION.filter(({ key }) => visits[key]).sort((a, b) => MODEL_ORDER.indexOf(a.cabinet) - MODEL_ORDER.indexOf(b.cabinet))
  const length = span ? daysUntil(span.end, toDate(span.start)) + 1 : dayCount

  return {
    goal,
    country: goal.countryCode || countryOfAirport(flightOf(items, 'out')?.to) || '',
    cities: planned.length ? planned : goal.cities,
    dates: span ? dateRange(span) : dateOf(goal).replaceAll('-', '/'),
    // 只有出發日、沒有排天數時不知道去了幾天
    length: length > 0 ? `${length} 天${length > 1 ? ` ${length - 1} 夜` : ''}` : '',
    days,
    places,
    foods: places.filter(({ kind }) => kind === 'food').length,
    models,
    spending: spendingOf(expenses && expenses.filter(({ goalId }) => goalId === goal.id)),
    saving: savingOf(goal, transactions),
  }
}

const toDate = (day) => {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(year, month - 1, date)
}

function dateRange({ start, end }) {
  const [from, to] = [start.replaceAll('-', '/'), end.replaceAll('-', '/')]
  if (from === to) return from
  return `${from} – ${from.slice(0, 5) === to.slice(0, 5) ? to.slice(5) : to}`
}

// 畫面與分享圖共用的數字；數量是 0 的不列
export const recapStats = ({ places, foods, cities, models }) =>
  [
    { icon: '📍', value: places.length - foods, label: '景點與逛街' },
    { icon: '🍜', value: foods, label: '美食' },
    { icon: '🏙️', value: cities.length, label: '城市' },
    { icon: '🧸', value: models.length, label: '點亮模型' },
  ].filter(({ value }) => value > 0)
