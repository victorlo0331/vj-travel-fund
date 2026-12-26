import { toSimplified } from './address.js'
import { cityOptions, sameCity } from './cities.js'
import { RIDE_TYPES, cleanRide, rideBetween, rideMinutes } from './rides.js'

// 行程規劃器：每個旅遊目標一份分天行程，存在 tripItineraries/{goalId}.items（上限需與 firestore.rules 一致）。
// items 是一個平面清單，順序就是畫面順序：
// - { kind: 'day', day, city? }：天數標記，讓空白的天與當天城市也能保存
// - { kind: 'stay', day, nights?, pending? }：住宿，nights 為連住晚數（自動顯示在後續天數）
// - { kind: 'spot' | 'food' | 'shop' | 'fun' | 'transport' | 'luggage', day, time?, duration?, bestTimeTip? }：當天的行程卡片（shop 為購物，fun 為樂園、動物園等娛樂，luggage 為寄放／領取行李）
// - 沒有 day 的住宿與行程卡片放在「待排靈感池」
// - { kind: 'flight' } 與 { kind: 'guide' }：航班與入境備忘錄，見 src/lib/flights.js
// 共同欄位：id、name、note?、city?、address?（詳細地址，定位與導航優先使用）、lat?、lng?
// 行程卡片可帶 transit?: { from, route, schedule?, payment?, fare? }：AI 給的「從 from 這一站到這裡」的大眾運輸資訊，from 對不上（順序變了）時不顯示
// 行程卡片可帶 ride?／rideOut?：使用者自己安排的火車、地鐵等交通，格式見 src/lib/rides.js
// 行程卡片可帶 skipped?: true：旅行回來後在「出發回憶」標的「沒去」，回顧不計算，行程與收藏櫃的解鎖不受影響
// 行程卡片可帶 timing?: 網路評價時段（最佳、人少、避開、公休、來源），格式見下方「網路評價時段」；名稱或城市改了就清掉
export const MAX_STOPS = 150
export const MAX_STOP_NAME = 40
export const MAX_STOP_NOTE = 60
export const MAX_TIP = 60
export const MAX_TRANSIT_TEXT = 60
export const MAX_ADDRESS = 100
export const MAX_DAYS = 30

// 每種分類一個代表色（色票在 index.css）：card 為卡片底色、外框與左側色條，dot 為時間軸編號，text 為時間與分類文字
export const STOP_KINDS = {
  spot: { icon: '📍', label: '景點', card: 'border-spot-line bg-spot-soft border-l-spot', dot: 'bg-spot', text: 'text-spot' },
  food: { icon: '🍜', label: '美食', card: 'border-food-line bg-food-soft border-l-food', dot: 'bg-food', text: 'text-food' },
  shop: { icon: '🛍️', label: '購物', card: 'border-shop-line bg-shop-soft border-l-shop', dot: 'bg-shop', text: 'text-shop' },
  fun: { icon: '🎡', label: '娛樂', card: 'border-fun-line bg-fun-soft border-l-fun', dot: 'bg-fun', text: 'text-fun' },
  transport: { icon: '🚄', label: '交通', card: 'border-ride-line bg-ride-soft border-l-ride', dot: 'bg-ride', text: 'text-ride' },
  luggage: { icon: '🧳', label: '寄放行李', card: 'border-bag-line bg-bag-soft border-l-bag', dot: 'bg-bag', text: 'text-bag' },
  stay: { icon: '🏨', label: '住宿', card: 'border-stay-line bg-stay-soft border-l-stay', dot: 'bg-stay', text: 'text-stay' },
}
export const PLACE_KINDS = ['spot', 'food', 'shop', 'fun', 'transport', 'luggage']
// 去逛去玩的地方（景點、購物、娛樂）：找附近美食、列必拍清單時一起算
export const isSight = (place) => ['spot', 'shop', 'fun'].includes(place.kind)
// 順路私房推薦只會是一般地點
export const GEM_KINDS = ['spot', 'food', 'transport']

// 交通方式：detour 是直線距離換算成實際路程的倍率，speed 為市區／長途的平均時速（km/h），wait 為等車或叫車的分鐘數
export const TRAVEL_MODES = {
  // speed：[市區前 15 公里, 之後] 的平均時速（以道路距離計）；wait：步行進站、等車與出站的緩衝
  transit: { icon: '🚇', label: '大眾運輸／地鐵', detour: 1.3, speed: [27, 60], wait: 11, google: 'transit', amap: 'bus' },
  driving: { icon: '🚗', label: '打車／自駕', detour: 1.35, speed: [24, 60], wait: 5, google: 'driving', amap: 'car' },
  walking: { icon: '🚶', label: '步行', detour: 1.2, speed: [4.5, 4.5], wait: 0, google: 'walking', amap: 'walk' },
}
export const DEFAULT_MODE = 'transit'

// 外部地圖連結的文字：大眾運輸在高德查看真實班次，其他為一般路線
export const routeLinkText = (engine, modeKey) => (engine === 'amap' ? (modeKey === 'transit' ? '高德查看真實班次 ↗' : '高德路線 ↗') : 'Google 路線 ↗')

export const MAP_ENGINES = {
  amap: { label: '高德地圖', short: '高德' },
  google: { label: 'Google 地圖', short: 'Google' },
}

// 中國的行程預設用高德地圖，其他國家（含港澳台）用 Google 地圖
export const autoEngine = (countryCode) => (countryCode === 'CN' ? 'amap' : 'google')

export const newStopId = () => `stop_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

export const hasPoint = (stop) => Number.isFinite(stop?.lat) && Number.isFinite(stop?.lng)

// ---- 分天結構 ----

// 共有幾天：天數標記與已排項目中最大的天數
export const dayCountOf = (items) => Math.max(0, ...items.filter((item) => item.day).map((item) => item.day))

export const cityOfDay = (items, day) =>
  items.find((item) => item.kind === 'day' && item.day === day)?.city || items.find((item) => item.day === day && item.kind !== 'day' && item.city)?.city || ''

// 當晚的住宿：當天設定的住宿，或前幾天設定、連住到今晚的住宿
export function stayOfDay(items, day) {
  const own = items.find((item) => item.kind === 'stay' && item.day === day)
  if (own) return { stay: own, carried: false }
  const carried = items.find((item) => item.kind === 'stay' && item.day < day && item.day + (item.nights ?? 1) > day)
  return carried ? { stay: carried, carried: true } : { stay: null, carried: false }
}

// 當天早上的出發點：前一晚的住宿（第二天從第一天的住宿出發，以此類推）；
// Day 1 或前一晚沒有設定住宿時用當晚住宿。待確認的住宿照樣回傳，由呼叫端決定是否當作起點
export function startStayOf(items, day) {
  return (day > 1 && stayOfDay(items, day - 1).stay) || stayOfDay(items, day).stay
}

export const placesOfDay = (items, day) => items.filter((item) => item.day === day && PLACE_KINDS.includes(item.kind))
// 住宿與行程卡片（不含天數標記、航班與入境備忘錄）
export const isPlanItem = (item) => Boolean(STOP_KINDS[item.kind])
export const poolOf = (items) => items.filter((item) => !item.day && isPlanItem(item))

// 刪除某一天：當天的項目移回待排靈感池，後面的天數往前補
// 刪除某天：當天的天數標記、住宿與行程卡片一起刪除，後面的天數往前補
export function removeDay(items, day) {
  return items.flatMap((item) => {
    if (!item.day) return [item]
    if (item.day === day) return []
    return [item.day > day ? { ...item, day: item.day - 1 } : item]
  })
}

// 依 ids 順序重排某一天的行程卡片，其他項目位置不變
export function reorderDay(items, day, ids) {
  const position = (item) => ids.indexOf(item.id)
  const sorted = placesOfDay(items, day).sort((a, b) => position(a) - position(b))
  let index = 0
  return items.map((item) => (item.day === day && PLACE_KINDS.includes(item.kind) ? sorted[index++] : item))
}

// 依時間插入新的行程卡片：放在當天第一張時間比它晚的卡片前面，沒有就放在當天最後；其他卡片的順序與時間都不動
export function insertByTime(items, day, place) {
  const at = (time) => (/^\d{2}:\d{2}$/.test(time ?? '') ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) : null)
  const places = placesOfDay(items, day)
  const later = at(place.time) === null ? null : places.find((other) => at(other.time) !== null && at(other.time) > at(place.time))
  const anchor = later ? items.indexOf(later) : places.length ? items.indexOf(places.at(-1)) + 1 : items.length
  return withDays([...items.slice(0, anchor), { ...place, day }, ...items.slice(anchor)], day)
}

// 移到某一天的最後（day 為 null 時移回待排靈感池）
export function moveToDay(items, id, day) {
  const target = items.find((item) => item.id === id)
  if (!target) return items
  const { day: _, nights: __, time: ___, ...rest } = target
  const moved = day ? { ...rest, day, ...(target.kind === 'stay' && target.nights && { nights: target.nights }) } : rest
  const others = items.filter((item) => item.id !== id)
  // 住宿每天只有一筆，移入時取代原本的住宿（畫面已沒有待排靈感池，不再把舊住宿移回去）
  const cleaned = moved.kind === 'stay' && day ? others.filter((item) => !(item.kind === 'stay' && item.day === day)) : others
  return withDays([...cleaned, moved], day ?? 0)
}

// 確保 1～upTo 天都有天數標記（新增天數、連住延長到後面的天數時使用）
export function withDays(items, upTo) {
  const missing = []
  for (let day = 1; day <= upTo; day += 1) {
    if (!items.some((item) => item.kind === 'day' && item.day === day))
      missing.push({ id: newStopId(), kind: 'day', day, ...(cityOfDay(items, day) && { city: cityOfDay(items, day) }) })
  }
  return missing.length ? [...missing, ...items] : items
}

// ---- 行李狀態 ----

const LUGGAGE_WORDS = /寄放|寄存|行李|置物櫃|置物柜|寄物|coin\s*locker|luggage|baggage/i
const PICKUP_WORDS = /領取|领取|取回|取行李|拿行李|領行李/
export const isLuggagePickup = (place) => place?.kind === 'luggage' && PICKUP_WORDS.test(place.name ?? '')
export const CHECKOUT_TIME = '11:00'
export const LUGGAGE_WARNING = '此時段可能隨身攜帶大件行李，建議先安排飯店或車站寄放'

// 是不是同一家住宿：每晚分開設定時 id 不同，名稱相同就算同一家；城市不同（例如兩地都叫「民宿」）或還沒確認時不算
export function isSameStay(a, b) {
  if (!a || !b) return false
  if (a.id === b.id) return true
  if (a.pending || b.pending || (a.city && b.city && !sameCity(a.city, b.city))) return false
  const name = plainName(a.name)
  return Boolean(name) && name === plainName(b.name)
}

// 這天要換住宿：前一晚與今晚的住宿不同（兩晚都還沒確認時不算）
export function stayChanges(items, day) {
  if (day <= 1) return false
  const before = stayOfDay(items, day - 1).stay
  const tonight = stayOfDay(items, day).stay
  return Boolean(before && tonight && !isSameStay(before, tonight) && !(before.pending && tonight.pending))
}

// 一天之中哪些卡片可能還帶著大件行李（回傳卡片 id 的 Set）：
// - 搭飛機抵達的第一天、換住宿的那天：一開始就帶著行李，直到第一張寄放行李卡片
// - 搭飛機回程的最後一天：行李先放在飯店，11:00 退房後沒有寄放就算帶著；「領取行李」之後也帶著
// 交通卡片本來就是帶著行李移動，不提醒。
export function luggageRisks(items, day, { arriving = false, departing = false } = {}) {
  const risks = new Set()
  let carrying = arriving || stayChanges(items, day)
  let atHotel = departing && !carrying
  for (const place of placesOfDay(items, day)) {
    if (place.kind === 'luggage') {
      carrying = isLuggagePickup(place)
      atHotel = false
      continue
    }
    if (atHotel && place.time && place.time >= CHECKOUT_TIME) {
      carrying = true
      atHotel = false
    }
    if (carrying && place.kind !== 'transport') risks.add(place.id)
  }
  return risks
}

// 寄放／領取行李在飯店時，位置直接用飯店的：當晚住宿，沒有時用前一晚的住宿（回程日退房寄放）。
// 名稱寫明車站、機場或置物櫃的寄放點照常用自己的名稱定位。
const LUGGAGE_AT_STATION = /站|機場|机场|置物櫃|置物柜|寄存櫃|寄存柜|locker/i
const LUGGAGE_AT_HOTEL = /(?:飯店|酒店|旅館|民宿|住宿).*(?:寄放|入住|退房)|辦理入住|寄放行李/
export function luggageHome(items, place) {
  if (!place?.day) return null
  // 中途飯店停靠（stayId 指定哪一間住宿）：直接用那間，不看名稱
  if (place.stayId) {
    const pinned = items.find((item) => item.kind === 'stay' && item.id === place.stayId)
    if (pinned && !pinned.pending) return pinned
  }
  if (place.kind !== 'luggage' && !LUGGAGE_AT_HOTEL.test(place.name ?? '')) return null
  if (LUGGAGE_AT_STATION.test(place.name ?? '')) return null
  const home = stayOfDay(items, place.day).stay ?? stayOfDay(items, place.day - 1).stay
  return home && !home.pending ? home : null
}

// 飯店模型的款式跟著哪一筆住宿（微縮導覽用）：住宿本身 → 綁定的住宿 → 名稱相同的住宿（今晚、昨晚優先）→ 今晚或昨晚的住宿。
// 名稱就是飯店的卡片（「上海宜必思酒店」「返回酒店休息」）也會畫成飯店，切換款式時要一起換；只決定款式，不影響定位
const plainName = (name) => toSimplified(String(name ?? '')).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
export function styleStayOf(items, place) {
  if (!place || place.kind === 'stay') return place ?? null
  if (!place.day) return null
  const stays = items.filter((item) => item.kind === 'stay' && item.day)
  const pinned = place.stayId && stays.find(({ id }) => id === place.stayId)
  if (pinned) return pinned
  const tonight = stayOfDay(items, place.day).stay
  const before = stayOfDay(items, place.day - 1).stay
  const name = plainName(place.name)
  const named = [tonight, before, ...stays].find((stay) => stay && !stay.pending && plainName(stay.name) && name.includes(plainName(stay.name)))
  return named ?? tonight ?? before
}

// 中途飯店停靠：在時間軸中間加一張「到飯店寄放行李／辦理入住」卡片（stayId 綁定住宿，位置沿用飯店）。
// 換飯店的那天放在當天最後一張交通卡片（例如高鐵）之後，沒有交通卡片時放在最前面；其他天放在當天最後
export const HOTEL_STOP_ACTIONS = {
  luggage: { name: '到飯店寄放行李', duration: 30 },
  checkin: { name: '到飯店辦理入住', duration: 20 },
}
export function withHotelStop(items, day, stayId, action = 'luggage') {
  const stay = items.find((item) => item.kind === 'stay' && item.id === stayId)
  if (!stay) return items
  const { name, duration } = HOTEL_STOP_ACTIONS[action] ?? HOTEL_STOP_ACTIONS.luggage
  const card = { id: newStopId(), kind: 'luggage', name, day, stayId, duration, ...(stay.city && { city: stay.city }) }
  const places = placesOfDay(items, day)
  const lastTransport = places.findLast((place) => place.kind === 'transport')
  const anchor = stayChanges(items, day)
    ? lastTransport
      ? items.indexOf(lastTransport) + 1
      : places.length
        ? items.indexOf(places[0])
        : items.length
    : places.length
      ? items.indexOf(places.at(-1)) + 1
      : items.length
  return withDays([...items.slice(0, anchor), card, ...items.slice(anchor)], day)
}

// 跨城市移動：前一站和這一站在不同城市、距離又遠時，提醒補上出發城市的車站（例如上海→蘇州只寫了「蘇州站」）。
// 只列真實存在的主要車站供點選，不寫車次或時刻；沒有收錄的城市讓使用者自己輸入
export const CITY_STATIONS = {
  上海: ['上海虹橋站', '上海站', '上海南站'],
  蘇州: ['蘇州站', '蘇州北站', '蘇州園區站'],
  杭州: ['杭州東站', '杭州站', '杭州西站'],
  南京: ['南京南站', '南京站'],
  北京: ['北京南站', '北京站', '北京西站'],
  無錫: ['無錫站', '無錫東站'],
  東京: ['東京站', '品川站', '新宿站'],
  大阪: ['新大阪站', '大阪站'],
  京都: ['京都站'],
  名古屋: ['名古屋站'],
}
const SIMPLE_CITY = { 苏州: '蘇州', 无锡: '無錫', 东京: '東京' }
export function stationsOfCity(city) {
  const key = String(city ?? '').replace(/[市縣县]$/, '')
  return CITY_STATIONS[SIMPLE_CITY[key] ?? key] ?? []
}
export const CROSS_CITY_KM = 30
// km 為 null（兩端還沒都定位、算不出距離）時，只要城市不同就提示；有距離時才用 30 公里排除同一都會區的不同寫法
export function needsDepartureStation(fromCity, place, km) {
  if (!fromCity || !place?.city || sameCity(fromCity, place.city)) return false
  return km == null || km > CROSS_CITY_KM
}
// 在某張卡片前面插入出發車站（交通卡片，城市為出發城市）
export function withStationBefore(items, beforeId, name, city) {
  const target = items.find((item) => item.id === beforeId)
  if (!target?.day || !name.trim()) return items
  const at = items.indexOf(target)
  const card = { id: newStopId(), kind: 'transport', name: name.trim().slice(0, MAX_STOP_NAME), day: target.day, duration: 30, ...(city && { city }) }
  return [...items.slice(0, at), card, ...items.slice(at)]
}

// 車站所在城市：名稱裡有旅程城市就用，其次查已收錄的主要車站，都沒有時用 fallback
export function cityOfStation(name, cities, fallback = '') {
  const known = Object.keys(CITY_STATIONS).find((city) => CITY_STATIONS[city].includes(name.trim()))
  return guessCity(name, cities) ?? known ?? fallback
}

// 加一段火車或船：在時間軸加上「上車站、下車站」兩張相連的交通卡片，車次與時間記在下車站的 ride。
// trip：{ type, board, alight, line?, depart?, arrive? }；after：'auto'（依出發時間，沒填就放最後）、'first' 或某張卡片的 id。
// 前後已經有同名的車站卡片時直接沿用，不重複新增
export function withRailTrip(items, day, trip, { after = 'auto', cityOf = (_, fallback) => fallback } = {}) {
  const [board, alight] = [trip.board, trip.alight].map((name) => name.trim().slice(0, MAX_STOP_NAME))
  const places = placesOfDay(items, day)
  const isStation = (place, name) => place?.kind === 'transport' && place.name.trim() === name
  const pair = places.findIndex((place, index) => isStation(place, board) && isStation(places[index + 1], alight) && !places[index + 1].ride)
  const later = trip.depart ? places.findIndex((place) => place.time && place.time > trip.depart) : -1
  const picked = places.findIndex((place) => place.id === after)
  const index = pair >= 0 ? pair + 1 : after === 'first' ? 0 : picked >= 0 ? picked + 1 : later >= 0 ? later : places.length
  const previous = places[index - 1]
  const next = places[index]
  const today = cityOfDay(items, day)
  const station = (name, time, fallback) => {
    const city = cityOf(name, fallback)
    return { id: newStopId(), kind: 'transport', name, day, ...(time && { time }), ...(city && { city }) }
  }
  const start = isStation(previous, board)
    ? { ...previous, ...(!previous.time && trip.depart && { time: trip.depart }) }
    : station(board, trip.depart, previous?.city || (index === 0 && cityOfDay(items, day - 1)) || today)
  const end = {
    ...(isStation(next, alight) ? next : station(alight, trip.arrive, today)),
    ride: cleanRide({ ...trip, board: '', alight: '', from: start.id }, 'from'),
  }
  if (!end.time && trip.arrive) end.time = trip.arrive
  const kept = items.map((item) => (item.id === start.id ? start : item.id === end.id ? end : item))
  const added = [start, end].filter(({ id }) => !items.some((item) => item.id === id))
  const at = next ? items.indexOf(next) : previous ? items.indexOf(previous) + 1 : items.length
  return withDays([...kept.slice(0, at), ...added, ...kept.slice(at)], day)
}

// 手動定位（貼上經緯度或地圖網址）：寫入該項目，並同步給同名、還沒定位的住宿與行程卡片；
// 寄放行李／辦理入住的卡片會透過 resolvePlace 自動沿用住宿的新座標
export function locateItems(items, id, point) {
  const target = items.find((item) => item.id === id)
  if (!target) return items
  return items.map((item) =>
    item.id === id || (isPlanItem(item) && !item.pending && !hasPoint(item) && item.name === target.name) ? withPoint(item, point) : item,
  )
}
// 寫入經緯度；approx 代表只查到鄉鎮中心的約略位置，手動貼上的座標會清掉它
function withPoint(item, point) {
  const { approx, ...rest } = item
  return { ...rest, lat: point.lat, lng: point.lng, ...(point.approx && { approx: true }) }
}

// 畫面、地圖與導航用的位置：繼承飯店時帶入飯店的經緯度、地址與名稱（at）
export function resolvePlace(items, place) {
  const home = luggageHome(items, place)
  if (!home) return place
  const { lat, lng, address, approx, ...rest } = place
  return {
    ...rest,
    at: home.name,
    ...(home.city && { city: home.city }),
    ...(home.address && { address: home.address }),
    ...(hasPoint(home) && { lat: home.lat, lng: home.lng, ...(home.approx && { approx: true }) }),
  }
}

// 依目的地的行李寄放小提示（給 AI 寫進寄放節點的備註）
export function luggageTip(countryCode) {
  if (countryCode === 'CN')
    return '高鐵站與大型地鐵站（如上海虹橋站、蘇州站）進站口附近有行李寄存處，也可以先寄放飯店櫃台；帶大件行李叫滴滴選「專車」或「六座」較寬敞'
  if (countryCode === 'JP') return '車站 Coin Locker 的大型櫃位早上就會滿，也可以用 Yamato 等「行李當日配送」直接送到下一間飯店'
  return '先寄放飯店櫃台最省力，或使用車站、機場的行李寄存服務'
}

// ---- 交通估算 ----

// 兩點的球面直線距離（公里）
export function haversine(a, b) {
  const rad = (deg) => (deg * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

export function formatMinutes(minutes) {
  if (minutes < 60) return `約 ${Math.max(1, minutes)} 分鐘`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `約 ${hours} 小時 ${rest} 分` : `約 ${hours} 小時`
}

export const formatKm = (km) => (km < 1 ? `約 ${Math.max(10, Math.round((km * 1000) / 10) * 10)} m` : `約 ${km < 100 ? km.toFixed(1) : Math.round(km)} km`)

export function formatDuration(minutes) {
  if (!minutes) return ''
  if (minutes < 60) return `${minutes} 分鐘`
  const hours = minutes / 60
  return Number.isInteger(hours) ? `${hours} 小時` : `${hours.toFixed(1)} 小時`
}

// 兩站在 100 公尺內視為同一地點（例如今晚住宿與「飯店寄放行李」），不另算交通
export const SAME_PLACE_KM = 0.1
export const isSamePlace = (from, to) => hasPoint(from) && hasPoint(to) && haversine(from, to) < SAME_PLACE_KM
// 大眾運輸模式下，這個距離以內建議直接步行
const WALK_KM = 1.2

// 估算相鄰兩站的路程。roadKm 為真實道路距離（OSRM，可省略，省略時以直線距離 × 繞路倍率估算）。
// 還沒定位的站點回傳 null，畫面改顯示提示；同一地點回傳 { same: true, minutes: 0 }。
// 使用者安排了這一段的交通（ride）時改用它的交通方式，填了出發與抵達時間就以實際時間為準（還沒定位時 km 為 null）。
export function estimateLeg(from, to, dayMode, roadKm) {
  const ride = rideBetween(from, to)
  if (ride) {
    const planned = rideMinutes(ride)
    const guess = estimatePath(from, to, RIDE_TYPES[ride.type].mode, roadKm, true)
    if (planned === null) return guess && { ...guess, ride, tip: '' }
    return { km: null, road: false, ...guess, minutes: planned, planned: true, ride, tip: '' }
  }
  return estimatePath(from, to, dayMode, roadKm)
}
function estimatePath(from, to, modeKey, roadKm, chosen = false) {
  if (!hasPoint(from) || !hasPoint(to)) return null
  const straight = haversine(from, to)
  if (straight < SAME_PLACE_KM && !chosen) return { km: straight, minutes: 0, same: true, tip: '' }
  const mode = TRAVEL_MODES[modeKey] ?? TRAVEL_MODES[DEFAULT_MODE]
  const road = Number.isFinite(roadKm) && roadKm > 0
  const km = road ? roadKm : straight * mode.detour
  if (modeKey === 'transit' && km < WALK_KM && !chosen) {
    const minutes = Math.max(1, Math.round((km / TRAVEL_MODES.walking.speed[0]) * 60))
    return { km, minutes, road, walk: true, tip: '距離很近，建議直接步行 🌸' }
  }
  // 前 15 公里以市區時速計算，超過的部分以長途時速計算
  const hours = Math.min(km, 15) / mode.speed[0] + Math.max(km - 15, 0) / mode.speed[1]
  const raw = Math.round(hours * 60 + mode.wait)
  const minutes = raw > 30 ? Math.round(raw / 5) * 5 : raw
  // 往返機場本來就遠，不提示「跨城市」
  const airport = [from, to].some((stop) => stop.air || isAirportStop(stop))
  return { km, minutes, road, tip: airport && km > 50 ? '' : legTip(modeKey, km) }
}

// ---- 當地支付方式：純前端查不到即時班次，不自己湊路線、班距或車資，只列各地實際通用的付款工具 ----

const TRANSIT_PAY = {
  CN: '市區地鐵與公車使用支付寶／微信「出行乘車碼」或支援感應的海外信用卡',
  JP: 'Suica／ICOCA 等 IC 交通卡（可加進手機錢包），部分路線可感應信用卡',
  KR: 'T-money 交通卡，或支援感應的海外信用卡',
  TW: '悠遊卡／一卡通，或支援感應的信用卡',
  HK: '八達通，或支援感應的信用卡、手機錢包',
  TH: 'BTS／MRT 可感應信用卡，或購買 Rabbit 卡／單程票',
}
const RAIL_PAY = {
  CN: '高鐵於 Trip.com／12306 實名購票・刷台胞證進站',
  JP: '新幹線與特急需另購車票（售票機、JR 官網或 App），IC 卡不能直接搭新幹線',
}

// 回傳實際通用的支付方式；跨城（超過 50 公里）時加上鐵路購票方式。同一地點或步行即可時回傳空字串
export function transitPayment(countryCode, estimate) {
  if (!estimate || estimate.same || estimate.walk) return ''
  const pay = TRANSIT_PAY[countryCode] ?? '當地交通卡或支援感應的信用卡'
  return estimate.km > 50 && RAIL_PAY[countryCode] ? `${RAIL_PAY[countryCode]}；${pay}` : pay
}

function legTip(modeKey, km) {
  if (km < 0.15) return '就在附近，走幾步就到 👣'
  if (km > 50) return '跨城市的長途移動，建議改搭高鐵或飛機 🚄'
  if (modeKey === 'walking' && km > 3) return '走路有點遠，可以改搭地鐵或打車 🚕'
  if (modeKey !== 'walking' && km < 1) return `距離很近，散步過去大約 ${Math.max(1, Math.round((km / 4.5) * 60))} 分鐘 🌸`
  return ''
}

// 從住宿出發，每次走向最近的下一站（還沒定位的站點維持原本的相對順序，排在最後）
export function nearestOrder(start, places) {
  const located = places.filter(hasPoint)
  const rest = places.filter((place) => !hasPoint(place))
  const ordered = []
  let current = hasPoint(start) ? start : located[0]
  const remaining = [...located]
  while (remaining.length) {
    remaining.sort((a, b) => haversine(current, a) - haversine(current, b))
    current = remaining.shift()
    ordered.push(current)
  }
  return [...ordered, ...rest]
}

// 順路排序：先從起點每次走向最近的一站，再用 2-opt 把交叉、繞回頭的路段反轉，直到總距離不再變短。
// 還沒定位的站點跟在原本排在它前面的那一站後面（第一個就沒定位時維持在最前面），保留使用者原本的相對順序。
export function routeOrder(start, places) {
  const origin = hasPoint(start) ? start : null
  let path = nearestOrder(origin, places.filter(hasPoint))
  const gap = (a, b) => (a && b ? haversine(a, b) : 0)
  for (let improved = true, round = 0; improved && round < 30; round += 1) {
    improved = false
    for (let i = 0; i < path.length - 1; i += 1) {
      for (let j = i + 1; j < path.length; j += 1) {
        const before = i === 0 ? origin : path[i - 1]
        const after = path[j + 1]
        const delta = gap(before, path[j]) + gap(path[i], after) - gap(before, path[i]) - gap(path[j], after)
        if (delta < -1e-6) {
          path = [...path.slice(0, i), ...path.slice(i, j + 1).reverse(), ...path.slice(j + 1)]
          improved = true
        }
      }
    }
  }
  places.forEach((place, index) => {
    if (hasPoint(place)) return
    const anchor = places
      .slice(0, index)
      .reverse()
      .find((other) => path.includes(other))
    path.splice(anchor ? path.indexOf(anchor) + 1 : 0, 0, place)
  })
  return path
}

// ---- 網路評價時段（timing） ----
// 行程卡片的選填欄位 timing：{ best?, quiet?, avoid?: string[], closed?: string[], tip?, sources?: [{ title, uri }], grounded, checkedAt }
// 時間一律 'HH:MM-HH:MM'（結束早於開始代表跨夜），closed 為「週一」～「週日」，checkedAt 為查詢日期 YYYY-MM-DD。
// grounded 為 true 才是有網路依據的評價；false 是 AI 推測。
export const MAX_TIMING_TIP = 30
export const MAX_SOURCE_TITLE = 60
export const MAX_TIMING_SOURCES = 3
export const WEEKDAYS = ['週日', '週一', '週二', '週三', '週四', '週五', '週六']

const pad2 = (value) => String(value).padStart(2, '0')
const clockOf = (time) => {
  const match = String(time ?? '').match(/^(\d{1,2}):(\d{2})$/)
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

// 這台裝置的當地日期 YYYY-MM-DD
export const isoDate = (date = new Date()) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`

// 'YYYY-MM-DD' → 「週一」；格式不對時回傳空字串
export function weekdayOf(date) {
  const match = String(date ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return ''
  return WEEKDAYS[new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getDay()]
}

// 各種寫法的時段 → 'HH:MM-HH:MM'（9:00～10:30、09：00 - 10：30 都可以）；看不懂時回傳空字串
export function normalizeRange(text) {
  const match = String(text ?? '')
    .replace(/：/g, ':')
    .replace(/\s/g, '')
    .replace(/[～~〜–—至到]/g, '-')
    .match(/^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/)
  if (!match) return ''
  const [h1, m1, h2, m2] = match.slice(1).map(Number)
  if (h1 > 23 || m1 > 59 || h2 > 24 || m2 > 59 || (h2 === 24 && m2 > 0)) return ''
  if (h1 * 60 + m1 === (h2 % 24) * 60 + m2) return ''
  return `${pad2(h1)}:${pad2(m1)}-${pad2(h2)}:${pad2(m2)}`
}

// 分鐘數是否落在時段內（含開始、不含結束；結束早於開始時視為跨夜）
export function inRange(range, minutes) {
  const [start, end] = String(range ?? '')
    .split('-')
    .map(clockOf)
  if (start === null || end === null || !Number.isFinite(minutes)) return false
  const value = ((minutes % 1440) + 1440) % 1440
  return end > start ? value >= start && value < end : value >= start || value < end
}

// 畫面顯示：'09:00-10:30' → '9:00-10:30'
export const formatRange = (range) =>
  String(range ?? '')
    .split('-')
    .map((time) => time.replace(/^0(\d)/, '$1'))
    .join('-')

const DAY_CHARS = { 日: 0, 天: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 }
const EN_DAYS = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 }
// 「週一／周一／星期一／Mon」→「週一」；「無」「不定休」等回傳空字串
export function normalizeWeekday(text) {
  const value = String(text ?? '')
    .trim()
    .toLowerCase()
  const zh = value.match(/^(?:週|周|星期|禮拜|礼拜)?([日天一二三四五六])$/)
  if (zh) return WEEKDAYS[DAY_CHARS[zh[1]]]
  const en = EN_DAYS[value.slice(0, 3)]
  return en === undefined ? '' : WEEKDAYS[en]
}

const httpUrl = (value) => /^https?:\/\/\S+$/i.test(String(value ?? '')) && String(value).length <= 1000
const hostOf = (uri) => {
  try {
    return new URL(uri).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

// 清洗 timing：只留格式正確、有填的欄位；不是物件時回傳 null
export function cleanTiming(timing) {
  if (!timing || typeof timing !== 'object') return null
  const list = (value) => (Array.isArray(value) ? value : String(value ?? '').split(/[,，、;；]/))
  const best = normalizeRange(timing.best)
  const quiet = normalizeRange(timing.quiet)
  const avoid = [...new Set(list(timing.avoid).map(normalizeRange).filter(Boolean))].slice(0, 4)
  const closed = [...new Set(list(timing.closed).map(normalizeWeekday).filter(Boolean))].sort((a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b))
  const tip = String(timing.tip ?? '')
    .trim()
    .slice(0, MAX_TIMING_TIP)
  const seen = new Set()
  const sources = (Array.isArray(timing.sources) ? timing.sources : [])
    .filter((source) => httpUrl(source?.uri) && !seen.has(source.uri) && seen.add(source.uri))
    .slice(0, MAX_TIMING_SOURCES)
    .map((source) => ({ title: String(source.title || hostOf(source.uri) || '來源').slice(0, MAX_SOURCE_TITLE), uri: String(source.uri) }))
  const checkedAt = /^\d{4}-\d{2}-\d{2}$/.test(timing.checkedAt ?? '') ? timing.checkedAt : isoDate()
  return {
    ...(best && { best }),
    ...(quiet && { quiet }),
    ...(avoid.length && { avoid }),
    ...(closed.length && { closed }),
    ...(tip && { tip }),
    ...(sources.length && { sources }),
    grounded: Boolean(timing.grounded),
    checkedAt,
  }
}

// 有沒有任何時段資料（全部留空代表查不到）
export const hasTimingData = (timing) => Boolean(timing && (timing.best || timing.quiet || timing.avoid?.length || timing.closed?.length || timing.tip))

// 卡片的提醒：排定時間落在 avoid（crowded），或那天是公休日（closed；date 為空時不判斷）
export function timingAlerts(place, date) {
  const timing = place?.timing
  if (!timing) return { crowded: false, closed: false }
  const start = clockOf(place.time)
  const weekday = weekdayOf(date)
  return {
    crowded: start !== null && (timing.avoid ?? []).some((range) => inRange(range, start)),
    closed: Boolean(weekday && timing.closed?.includes(weekday)),
  }
}

// ---- 地圖連結 ----

// 地點的搜尋字串：有詳細地址就用地址，否則用名稱加上城市；at 是繼承來的地點名稱（例如寄放行李的飯店）
const nameOf = (stop) => stop.at || stop.name
const placeText = (stop) => stop.address || [nameOf(stop), stop.city].filter(Boolean).join(' ')

export function routeUrl(engine, from, to, modeKey) {
  const mode = TRAVEL_MODES[modeKey] ?? TRAVEL_MODES[DEFAULT_MODE]
  if (engine === 'amap') {
    if (hasPoint(from) && hasPoint(to)) {
      const point = (stop) => `${stop.lng},${stop.lat},${nameOf(stop)}`
      const params = new URLSearchParams({ from: point(from), to: point(to), mode: mode.amap, coordinate: 'wgs84', callnative: '1', src: 'vj-travel-fund' })
      return `https://uri.amap.com/navigation?${params}`
    }
    // 還沒定位時，改用高德搜尋終點
    return placeUrl('amap', to)
  }
  // 已定位的站點帶精準經緯度，Google 一打開就是兩點之間當下的真實路線
  const point = (stop) => (hasPoint(stop) ? `${stop.lat},${stop.lng}` : placeText(stop))
  const params = new URLSearchParams({ api: '1', origin: point(from), destination: point(to), travelmode: mode.google })
  return `https://www.google.com/maps/dir/?${params}`
}

// 從目前位置導航到某一站
export function navigateUrl(engine, stop, modeKey) {
  const mode = TRAVEL_MODES[modeKey] ?? TRAVEL_MODES[DEFAULT_MODE]
  if (engine === 'amap' && hasPoint(stop)) {
    const params = new URLSearchParams({
      to: `${stop.lng},${stop.lat},${nameOf(stop)}`,
      mode: mode.amap,
      coordinate: 'wgs84',
      callnative: '1',
      src: 'vj-travel-fund',
    })
    return `https://uri.amap.com/navigation?${params}`
  }
  if (engine === 'amap') return placeUrl('amap', stop)
  // 有詳細地址時交給 Google 用地址導航，否則用經緯度或名稱
  const destination = stop.address || (hasPoint(stop) ? `${stop.lat},${stop.lng}` : placeText(stop))
  return `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination, travelmode: mode.google })}`
}

// 用外部地圖開啟整天的路線：Google 依序經過每一站；高德的網址只支援起訖兩點，開啟第一站到最後一站
export function dayRouteUrl(engine, stops, modeKey) {
  if (stops.length < 2) return stops[0] ? placeUrl(engine, stops[0]) : ''
  if (engine === 'amap') return routeUrl('amap', stops[0], stops.at(-1), modeKey)
  return `https://www.google.com/maps/dir/${stops.map((stop) => (hasPoint(stop) ? `${stop.lat},${stop.lng}` : encodeURIComponent(placeText(stop)))).join('/')}`
}

export function placeUrl(engine, stop) {
  if (engine === 'amap') {
    if (hasPoint(stop)) {
      const params = new URLSearchParams({
        position: `${stop.lng},${stop.lat}`,
        name: nameOf(stop),
        coordinate: 'wgs84',
        callnative: '1',
        src: 'vj-travel-fund',
      })
      return `https://uri.amap.com/marker?${params}`
    }
    const params = new URLSearchParams({ keyword: stop.address || nameOf(stop), callnative: '1', src: 'vj-travel-fund' })
    if (stop.city) params.set('city', stop.city)
    return `https://uri.amap.com/search?${params}`
  }
  return `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: placeText(stop) })}`
}

// ---- 待排靈感池的快速輸入 ----

// 名稱看起來是住宿、美食或交通就自動分類，其餘為景點
const STAY_WORDS = /飯店|酒店|旅館|民宿|旅店|客棧|賓館|饭店|旅馆|客栈|宾馆|青旅|青年旅舍|\b(?:hotel|inn|resort|hostel|ryokan|guesthouse)\b/i
const FOOD_WORDS =
  /餐廳|餐厅|小吃|美食|麵|面館|面馆|小籠|生煎|火鍋|火锅|咖啡|cafe|茶館|茶馆|酒吧|\bbar\b|甜品|甜點|燒烤|烧烤|夜市|飯館|饭馆|食堂|老店|本幫菜|本帮菜|早餐|點心|点心/i
const TRANSPORT_WORDS = /機場|机场|火車站|火车站|高鐵站|高铁站|車站|车站|虹橋站|虹桥站|地鐵站|地铁站|碼頭|码头|\bairport\b|\bstation\b/i

// 「住宿待確認（預計機場旁邊）」這類描述：是待確認的住宿，括號內容當備註
const PENDING_STAY = /住宿?\s*(?:待確認|待确认|待定|未定|還沒訂|还没订)|(?:待確認|待确认|待定|未定)的?住宿/
export const isPendingStayName = (name) => PENDING_STAY.test(name ?? '')
export function pendingStayNote(name) {
  const inside = (name ?? '').match(/[（(]\s*([^()（）]+?)\s*[)）]/)?.[1] ?? ''
  const rest = inside || (name ?? '').replace(PENDING_STAY, '').replace(/^[\s:：,，、-]+|[\s:：,，、-]+$/g, '')
  return rest.replace(/^備註[:：]\s*/, '').slice(0, MAX_STOP_NOTE)
}
// 待確認住宿的項目內容（名稱固定為「住宿待確認」，描述放備註）
export function pendingStayOf(name) {
  const note = pendingStayNote(name)
  return { kind: 'stay', name: '住宿待確認', pending: true, ...(note && { note }) }
}

// 前往機場登機的交通卡片：不顯示停留時間，改提醒提前報到
const AIRPORT_WORDS = /機場|机场|航廈|航厦|航站樓|航站楼|\bairport\b|\bterminal\b/i
export const isAirportStop = (stop) => stop?.kind === 'transport' && AIRPORT_WORDS.test(stop.name ?? '')

// 定位用：去掉航廈後綴（「上海浦東國際機場 T2」→「上海浦東國際機場」）
const TERMINAL_SUFFIX =
  /\s*[（(]?\s*(?:T\s*\d+|第?\s*[一二三四1-4]\s*號?\s*(?:航廈|航厦|航站樓|航站楼|航站)|(?:航廈|航厦|航站樓|航站楼)\s*\d*|terminal\s*\d*)\s*[)）]?\s*/gi
export const stripTerminal = (name) => (name ?? '').replace(TERMINAL_SUFFIX, ' ').replace(/\s+/g, ' ').trim()

export function guessKind(name) {
  if (LUGGAGE_WORDS.test(name)) return 'luggage'
  if (isPendingStayName(name)) return 'stay'
  if (STAY_WORDS.test(name)) return 'stay'
  if (TRANSPORT_WORDS.test(name)) return 'transport'
  if (FOOD_WORDS.test(name)) return 'food'
  return 'spot'
}

// 名稱裡提到旅程中的某個城市時，歸到那個城市（例如「蘇州拙政園」）
export function guessCity(name, cities) {
  const bare = (city) => city.replace(/[市縣县省]$/, '')
  return cities.find((city) => name.includes(city) || (bare(city).length >= 2 && name.includes(bare(city))))
}

const SEPARATORS = new Set(['、', ',', '，', '/', '／', '；', ';'])
const OPEN = new Set(['(', '（'])
const CLOSE = new Set([')', '）'])

// 一行裡的多個地點：括號裡的分隔符號不拆
function splitLine(line) {
  const parts = []
  let current = ''
  let depth = 0
  for (const char of line) {
    if (OPEN.has(char)) depth += 1
    if (CLOSE.has(char)) depth = Math.max(0, depth - 1)
    if (depth === 0 && SEPARATORS.has(char)) {
      parts.push(current)
      current = ''
    } else current += char
  }
  return [...parts, current]
}

const LIST_MARK = /^\s*(?:\d+\s*[.)．、]|[-•*・●▪︎#>])\s*/
// 括號裡只是類別標記，例如「(飯店)」「（美食）」
const KIND_TAGS = {
  飯店: 'stay',
  酒店: 'stay',
  旅館: 'stay',
  民宿: 'stay',
  住宿: 'stay',
  hotel: 'stay',
  景點: 'spot',
  景点: 'spot',
  美食: 'food',
  餐廳: 'food',
  商店: 'shop',
  購物: 'shop',
  娛樂: 'fun',
  樂園: 'fun',
  交通: 'transport',
}
const TRAILING_TAG = /\s*[（(]\s*([^()（）]{1,6})\s*[)）]\s*$/

// 待排靈感池的快速輸入：每行或用「、，/；」分隔一個地點；括號裡的分店名保留，「(飯店)」這類標記用來分類。
// 單獨一行的城市名稱（可加冒號）會套用到下面的地點。
export function parsePool(text, { cities = [], countryCode } = {}) {
  const known = [...cities, ...cityOptions(countryCode).filter((name) => !cities.some((city) => sameCity(name, city)))]
  const seen = new Set()
  const result = []
  let section = ''
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.replace(LIST_MARK, '').trim()
    const heading = line.replace(/[：:]\s*$/, '').trim()
    const city = known.find((name) => sameCity(heading, name))
    if (city) {
      section = city
      continue
    }
    // 「蘇州：拙政園、平江路」同一行寫城市與地點
    const inline = line.match(/^([^：:、,，]{2,8})[：:]\s*(.+)$/)
    const inlineCity = inline && known.find((name) => sameCity(inline[1].trim(), name))
    if (inlineCity) {
      section = inlineCity
      line = inline[2]
    }
    for (const part of splitLine(line)) {
      let name = part.replace(LIST_MARK, '').trim()
      let kind = null
      const tag = name.match(TRAILING_TAG)
      if (tag && KIND_TAGS[tag[1].toLowerCase()]) {
        kind = KIND_TAGS[tag[1].toLowerCase()]
        name = name.slice(0, tag.index).trim()
      }
      name = name.slice(0, MAX_STOP_NAME)
      const key = name.toLowerCase()
      if (name.length < 2 || seen.has(key)) continue
      seen.add(key)
      if (isPendingStayName(name)) {
        result.push({ ...pendingStayOf(name), city: guessCity(name, cities) ?? section ?? '' })
        continue
      }
      result.push({ name, kind: kind ?? guessKind(name), city: guessCity(name, cities) ?? section ?? '' })
    }
  }
  return result
}

// 當天最後一張卡片已經是今晚的飯店（到飯店辦理入住／寄放行李，或名稱就是這家飯店）：不再重複畫一次回飯店
export function endsAtStayOn(items, places, stay) {
  const last = places.at(-1)
  return Boolean(stay && last && (isSameStay(luggageHome(items, last), stay) || last.name?.trim() === stay.name?.trim()))
}
