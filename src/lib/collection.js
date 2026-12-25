// 收藏櫃：把所有微縮模型依分類整理成一座座櫃子，並從旅程行程算出哪些已經解鎖
// 清單由 hotelStyles.js、modelRegistry.js 與 placeholders.js 用到的模型自動產生：新增住宿款式、地標或類別後不必改這裡，
// 只要執行 npm run thumbs 產生展示圖（src/assets/collection/{key}.webp）
import { COUNTRIES, REGIONS } from './countries.js'
import { tripDateOf } from './flights.js'
import { HOTEL_STYLES, hotelStylesFor } from './hotelStyles.js'
import { dayCountOf } from './itinerary.js'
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

// 已解鎖的模型 { [模型 key]: [{ goalId, trip, name, day, date }] }（日期新的在前）：
// 任何旅程（不論出發了沒）的行程裡有安排，微縮導覽裡出現的模型就解鎖；旅程結束後仍維持，行程刪掉後才恢復上鎖。
// 待確認的住宿還不知道住哪裡，不算。itemsOf(goalId) 回傳行程項目
export function visitedModels(goals, itemsOf) {
  const visits = {}
  for (const goal of goals) {
    const items = itemsOf(goal.id)
    const pending = new Set(items.filter((item) => item.kind === 'stay' && item.pending).map(({ id }) => id))
    for (let day = 1; day <= dayCountOf(items); day += 1) {
      const date = tripDateOf(items, day, goal.departureDate)
      const stations = stationsOfTripDay(items, day, goal)
      const models = stationPlaceholders(stations)
      stations.forEach((station, index) => {
        if (station.kind === 'stay' && pending.has(station.stayId)) return
        const list = (visits[models[index]] ??= [])
        // 同一趟旅程的同一個地點（例如連住幾晚的飯店）只記第一次
        if (!list.some(({ goalId, name }) => goalId === goal.id && name === station.name)) list.push({ goalId: goal.id, trip: goal.name, name: station.name, day, date })
      })
    }
  }
  for (const list of Object.values(visits)) list.sort((a, b) => b.date.localeCompare(a.date))
  return visits
}
