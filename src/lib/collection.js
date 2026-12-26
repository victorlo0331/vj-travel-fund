// 收藏櫃：把所有微縮模型依分類整理成一座座櫃子，並從旅程行程算出哪些已經解鎖
// 清單由 hotelStyles.js、modelRegistry.js 與 placeholders.js 用到的模型自動產生：新增住宿款式、地標或類別後不必改這裡，
// 只要執行 npm run thumbs 產生展示圖（src/assets/collection/{key}.webp）
import { COUNTRIES, REGIONS } from './countries.js'
import { cityPoint } from './cities.js'
import { daysUntil, startDateOf, travelDay } from './departure.js'
import { countryOfAirport, flightOf, tripDateOf } from './flights.js'
import { HOTEL_STYLES, hotelStylesFor } from './hotelStyles.js'
import { cityOfDay, dayCountOf } from './itinerary.js'
import { modelRegistry, stationPlaceholders } from './modelRegistry.js'
import { stationsOfTripDay } from './tripStations.js'

const EVERYWHERE = '世界各地'

// 住宿款式會出現在哪些國家 → 放在哪一層、牌子上寫什麼地區
function hotelPlace(style) {
  const countries = COUNTRIES.filter(({ code }) => hotelStylesFor(code).includes(style))
  const regions = REGIONS.filter((region) => countries.some((country) => country.region === region))
  if (!countries.length) return { shelf: EVERYWHERE, place: EVERYWHERE }
  // 牌子上寫不下全部國家時，另外帶上完整名單給預覽的「查看」用
  const codes = countries.length > 3 ? countries.map(({ code }) => code) : undefined
  if (countries.length > 20 && regions.length > 1) return { shelf: EVERYWHERE, place: `${countries.length} 個國家與地區`, codes }
  const whole = countries.length === COUNTRIES.filter(({ region }) => region === regions[0]).length
  const names = countries.map(({ name }) => name)
  return { shelf: regions.length > 1 ? EVERYWHERE : regions[0], place: whole && regions.length === 1 ? `${regions[0]}各國` : names.length <= 3 ? names.join('・') : `${names.slice(0, 2).join('・')}等 ${names.length} 地`, codes }
}

// 類別模型在櫃上的名稱與說明，比行程裡的類別名稱更具體；沒列到的沿用 modelRegistry 的 label
const DETAILS = {
  cat_transit: ['小火車站', '火車與地鐵'],
  cat_transit_modern: ['現代火車站', '火車與地鐵'],
  cat_food: ['轉角餐館', '餐廳與小吃'],
  cat_cafe: ['花漾咖啡館', '咖啡與甜點'],
  cat_market: ['燈籠夜市', '夜市'],
  cat_museum: ['圓頂博物館', '美術館與博物館'],
  cat_beach: ['海風沙灘', '海灘與海水浴場'],
  cat_onsen: ['花見溫泉', '溫泉與湯屋'],
  cat_garden: ['花漾花園', '公園、花園與植物園'],
  cat_trail: ['溪谷山林步道', '步道、瀑布與國家公園'],
  cat_bar: ['霓虹夜景酒吧', '酒吧與高空酒吧'],
  cat_park: ['遊樂園', '娛樂與樂園'],
  cat_shop: ['街角小店', '商圈與購物'],
  cat_default: ['山丘觀景亭', '其他景點'],
}
const detail = (key, label = '') => ({ title: DETAILS[key]?.[0] ?? label, place: DETAILS[key]?.[1] ?? EVERYWHERE })

function build() {
  const hotels = Object.entries(HOTEL_STYLES).map(([style, { label, icon, placeholder }]) => ({ key: placeholder, title: label, icon, ...hotelPlace(style) }))
  const sights = []
  const transport = []
  for (const { label, icon, place, placeholder, kinds } of modelRegistry.landmarks) {
    const airport = kinds?.includes('airport')
    const model = { key: placeholder, title: label, icon: icon ?? (airport ? '✈️' : '🏯'), shelf: airport ? '' : (place ?? EVERYWHERE), place: place ?? (airport ? '各地機場' : EVERYWHERE) }
    ;(airport ? transport : sights).push(model)
  }
  const daily = []
  for (const [key, { label, icon, placeholder }] of Object.entries(modelRegistry.categories)) {
    // 住宿在自己的櫃子；寄放行李不收藏（使用者指定），行李箱模型只出現在微縮導覽
    if (key === 'cat_hotel' || key === 'cat_luggage') continue
    const model = { key: placeholder, icon, shelf: '', ...detail(key, label) }
    if (key === 'cat_transit') transport.push(model, { ...model, key: 'cat_transit_modern', ...detail('cat_transit_modern') })
    else daily.push(model)
  }
  const seen = new Set()
  return [
    { key: 'hotels', label: '各地住宿', icon: '🏨', order: [...REGIONS, EVERYWHERE], models: hotels },
    { key: 'sights', label: '景點地標', icon: '🏯', models: sights },
    { key: 'transport', label: '機場與車站', icon: '✈️', models: transport },
    { key: 'daily', label: '旅途日常', icon: '🍜', models: daily },
  ].map(({ order, models, ...cabinet }) => {
    // 兩個設定用到同一個模型時只展示一次
    const unique = models.filter(({ key }) => !seen.has(key) && seen.add(key))
    const names = [...new Set(unique.map(({ shelf }) => shelf))]
    // 「世界各地」一律放在最下層
    names.sort((a, b) => (order ? order.indexOf(a) - order.indexOf(b) : (a === EVERYWHERE) - (b === EVERYWHERE)))
    return { ...cabinet, models: names.flatMap((name) => unique.filter(({ shelf }) => shelf === name)), shelves: names.map((name) => ({ name, models: unique.filter(({ shelf }) => shelf === name) })) }
  })
}

export const CABINETS = build()
export const COLLECTION = CABINETS.flatMap(({ key, label, models }) => models.map((model) => ({ ...model, cabinet: key, cabinetLabel: label })))

// 徽章（使用者指定：集滿一整洲太難，改以主題為主）。主題每組 3～5 款、可以跨國家湊，全部點亮就拿到
const THEMES = [
  ['food', '🍜', '吃喝小確幸', ['cat_food', 'cat_cafe', 'cat_market', 'cat_bar']],
  ['park', '🎡', '樂園玩家', ['cat_park', 'disneyland', 'universal']],
  ['shanghai', '🌆', '上海摩登', ['tower', 'skyline', 'wukang']],
  ['jiangnan', '🏮', '江南漫步', ['shantang', 'garden', 'xiyuan', 'hanshan']],
  ['nature', '🍃', '大自然充電', ['cat_trail', 'cat_beach', 'cat_onsen', 'cat_garden', 'cat_default']],
  ['eastasia', '🏯', '東亞住一輪', ['hotel_japanese', 'hotel_chinese', 'hotel_korean', 'hotel_taiwan', 'hotel_hongkong']],
  ['island', '🏝️', '海島度假', ['hotel_overwater', 'hotel_tropical', 'hotel_aegean']],
  ['snow', '🏔️', '雪山秘境', ['hotel_alpine', 'hotel_nordic', 'hotel_himalaya', 'hotel_canadian']],
  ['castle', '🏰', '城堡與宮殿', ['hotel_chateau', 'hotel_british', 'hotel_rajasthan']],
]
const byKey = new Map(COLLECTION.map((model) => [model.key, model]))
export const THEME_SETS = THEMES.map(([key, icon, label, keys]) => ({
  key: `theme-${key}`,
  icon,
  label,
  models: keys.map((item) => byKey.get(item)),
  tiers: [{ key: 'gold', name: '徽章', need: keys.length }],
}))

// 長期目標：各洲住宿、機場與車站、旅途日常，分三階：約五分之一得銅牌、一半得銀牌、全部才是金牌。
// 款數少的組門檻會重疊，只留最高的那一階（例如只有 1 款的直接是金牌）
const tiersOf = (length) =>
  [
    { key: 'bronze', name: '銅牌', need: Math.ceil(length / 5) },
    { key: 'silver', name: '銀牌', need: Math.ceil(length / 2) },
    { key: 'gold', name: '金牌', need: length },
  ].filter(({ need }, index, tiers) => need !== tiers[index + 1]?.need)
export const LONG_SETS = CABINETS.filter(({ key }) => key !== 'sights').flatMap((cabinet) =>
  cabinet.shelves.map(({ name, models }) => ({
    key: `${cabinet.key}-${name}`,
    icon: cabinet.icon,
    label: name ? `${name}住宿` : cabinet.label,
    models,
    tiers: tiersOf(models.length),
  })),
)

// count 為點亮幾款；tier 為目前拿到的那一階（還沒有為 null）；next 為下一階與還差幾款（已是金牌為 null）
export function medalOf(set, visits) {
  const count = set.models.filter(({ key }) => visits[key]).length
  const next = set.tiers.find(({ need }) => need > count)
  return { count, tier: set.tiers.findLast(({ need }) => need <= count) ?? null, next: next ? { ...next, missing: next.need - count } : null }
}

// 已解鎖的模型 { [模型 key]: [{ goalId, trip, name, days, date, year, skipped, code, city, at }] }（日期新的在前）：
// 任何旅程（不論出發了沒）的行程裡有安排，微縮導覽裡出現的模型就解鎖；旅程結束後仍維持，行程刪掉後才恢復上鎖。
// 待確認的住宿還不知道住哪裡，不算。itemsOf(goalId) 回傳行程項目。
// days 為排在第幾天（可能好幾天），date 為其中第一天；skipped 代表在出發回憶標了「沒去」；
// at 為經緯度 [經度, 緯度]：這個地點 → 當天城市 → 當天其他地點，都不知道時為 null
export function visitedModels(goals, itemsOf) {
  const visits = {}
  for (const goal of goals) {
    const items = itemsOf(goal.id)
    const byId = new Map(items.map((item) => [item.id, item]))
    const pending = new Set(items.filter((item) => item.kind === 'stay' && item.pending).map(({ id }) => id))
    const code = goal.countryCode || countryOfAirport(flightOf(items, 'out')?.to) || ''
    for (let today = 1; today <= dayCountOf(items); today += 1) {
      const stations = stationsOfTripDay(items, today, goal)
      const models = stationPlaceholders(stations)
      stations.forEach((station, index) => {
        if (station.kind === 'stay' && pending.has(station.stayId)) return
        // 早上從前一晚的住宿出發，那一晚算在前一天
        const day = station.origin && station.kind === 'stay' && today > 1 ? today - 1 : today
        const item = byId.get(station.kind === 'stay' ? station.stayId : station.id)
        const skipped = Boolean(item?.skipped)
        const list = (visits[models[index]] ??= [])
        // 同一趟旅程的同一個地點（例如連住幾晚的飯店）只列一筆，記下所有天數；有一次真的去了就算去過
        const same = list.find(({ goalId, name }) => goalId === goal.id && name === station.name)
        if (same) {
          if (!same.days.includes(day)) same.days.push(day)
          same.skipped &&= skipped
          return
        }
        const date = tripDateOf(items, day, goal.departureDate)
        const city = (station.kind !== 'airport' && item?.city) || cityOfDay(items, day)
        const near = pointOf(item) ?? cityPoint(code, city) ?? pointOf(items.find((other) => other.day === day && pointOf(other)))
        list.push({ goalId: goal.id, trip: goal.name, name: station.name, days: [day], date, year: (date || startDateOf(goal)).slice(0, 4), skipped, code, city, at: near })
      })
    }
  }
  for (const list of Object.values(visits)) list.sort((a, b) => b.date.localeCompare(a.date))
  return visits
}
const pointOf = (item) => (Number.isFinite(item?.lat) && Number.isFinite(item?.lng) ? [item.lng, item.lat] : null)

// 替每一筆加上 status：'went' 真的去過（按過「完成旅行」，而且沒有標「沒去」）、'skipped' 沒去成、
// 'during' 旅行中、'after' 回來了但還沒按「完成旅行」、'planned' 還在計畫；finished 還沒讀到（null）時，已出發的先不判斷（''）
export function withStatus(visits, goals, spans, finished) {
  const statusOf = (goal) => {
    if (finished && goal.id in finished) return 'went'
    if (!finished && goal.status === 'completed') return ''
    const span = spans[goal.id]
    if (travelDay(span)) return 'during'
    return span && daysUntil(span.end) < 0 ? 'after' : 'planned'
  }
  const byGoal = new Map(goals.map((goal) => [goal.id, statusOf(goal)]))
  return Object.fromEntries(
    Object.entries(visits).map(([key, list]) => [
      key,
      list.map((visit) => {
        const status = byGoal.get(visit.goalId)
        return { ...visit, status: status === 'went' && visit.skipped ? 'skipped' : status }
      }),
    ]),
  )
}

// 郵戳：真的去過時回傳最近一次的年份（不知道年份時為空字串），還沒去過為 null
export function stampOf(list) {
  const went = list?.filter(({ status }) => status === 'went') ?? []
  return went.length ? went.map(({ year }) => year).sort().at(-1) : null
}
