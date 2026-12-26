import { collection, doc, getDocsFromServer, onSnapshot, runTransaction } from 'firebase/firestore'
import { db } from '../firebase.js'
import { FLIGHT_FIELDS } from '../lib/flights.js'
import { cleanRide } from '../lib/rides.js'
import { MAX_ADDRESS, MAX_STOPS, MAX_TRANSIT_TEXT, STOP_KINDS, cleanTiming, locateItems } from '../lib/itinerary.js'
import { HOTEL_STYLES } from '../lib/hotelStyles.js'
import { STATION_STYLES } from '../lib/stationStyles.js'
import { TRAIN_STYLES } from '../lib/trainStyles.js'
import { clearCopies, requireOnline, saveCopy, withCopy } from '../lib/offline.js'

// tripItineraries/{goalId} = { items, mode?, engine? }；items 的格式見 src/lib/itinerary.js。
// 修改時用 transaction 讀取最新內容再寫入，兩人同時編輯也不會互相覆蓋。
const itinerariesRef = collection(db, 'tripItineraries')

const copyName = (goalId) => `trip_${goalId}`
const toPlan = (data = {}) => ({ items: data.items ?? [], mode: data.mode ?? null, engine: data.engine ?? null })

export function subscribeItinerary(goalId, onData, onError) {
  return withCopy(
    copyName(goalId),
    (next, fail) =>
      onSnapshot(doc(itinerariesRef, goalId), { includeMetadataChanges: true }, (snapshot) => next(toPlan(snapshot.data()), snapshot.metadata.fromCache), fail),
    onData,
    onError,
  )
}

// 先把每趟旅程的行程存在這台裝置，沒打開過的旅程也能離線看；已經不存在的一併清掉
const storeAll = (docs) => {
  docs.forEach((item) => saveCopy(copyName(item.id), toPlan(item.data())))
  clearCopies('trip_', docs.map((item) => copyName(item.id)))
}
export async function storeItineraries() {
  storeAll((await getDocsFromServer(itinerariesRef)).docs)
}

// 收藏櫃開著時即時跟上所有旅程的行程：對方剛排或刪掉的，兩人的收藏櫃馬上一樣。只採用伺服器的最新內容
export const followItineraries = (onError) =>
  onSnapshot(itinerariesRef, { includeMetadataChanges: true }, ({ docs, metadata }) => !metadata.fromCache && storeAll(docs), onError)

const dayNumber = (day) => Number.isInteger(day) && day >= 1 && day <= 99

// 大眾運輸資訊 { from, route, schedule?, payment?, fare? }：from 與 route 都有才保存
function cleanTransit(transit) {
  if (!transit?.from || !transit?.route) return null
  const text = (value, max) => String(value ?? '').slice(0, max)
  return Object.fromEntries(
    [
      ['from', text(transit.from, 40)],
      ['route', text(transit.route, MAX_TRANSIT_TEXT)],
      ['schedule', text(transit.schedule, MAX_TRANSIT_TEXT)],
      ['payment', text(transit.payment, MAX_TRANSIT_TEXT)],
      ['fare', text(transit.fare, 20)],
    ].filter(([, value]) => value),
  )
}

// 只存有填的欄位
function cleanItem(item) {
  const transit = cleanTransit(item.transit)
  const timing = item.kind !== 'stay' && cleanTiming(item.timing)
  const ride = item.kind !== 'stay' && cleanRide(item.ride, 'from')
  const rideOut = item.kind !== 'stay' && cleanRide(item.rideOut, 'to')
  if (item.kind === 'day') return { id: item.id, kind: 'day', day: item.day, ...(item.city && { city: item.city }) }
  if (item.kind === 'flight')
    return {
      id: item.id,
      kind: 'flight',
      dir: item.dir === 'back' ? 'back' : 'out',
      ...Object.fromEntries(FLIGHT_FIELDS.filter((key) => item[key]).map((key) => [key, String(item[key])])),
      ...(transit && { transit }),
    }
  if (item.kind === 'guide')
    return {
      id: item.id,
      kind: 'guide',
      sections: (item.sections ?? []).map(({ icon, title, items }) => ({
        icon,
        title,
        items: items.map(({ id, text, done }) => ({ id, text, done: Boolean(done) })),
      })),
    }
  return {
    id: item.id,
    kind: STOP_KINDS[item.kind] ? item.kind : 'spot',
    name: item.name,
    ...(dayNumber(item.day) && { day: item.day }),
    ...(item.kind === 'stay' && Number.isInteger(item.nights) && item.nights > 1 && { nights: item.nights }),
    ...(item.kind === 'stay' && item.pending && { pending: true }),
    ...(item.kind === 'stay' && HOTEL_STYLES[item.hotelStyle] && { hotelStyle: item.hotelStyle }),
    ...(item.kind !== 'stay' && STATION_STYLES[item.stationStyle] && { stationStyle: item.stationStyle }),
    ...(item.kind !== 'stay' && TRAIN_STYLES[item.trainStyle] && { trainStyle: item.trainStyle }),
    ...(item.kind !== 'stay' && item.skipped === true && { skipped: true }),
    ...(item.time && { time: item.time }),
    ...(Number.isInteger(item.duration) && item.duration > 0 && { duration: item.duration }),
    ...(item.bestTimeTip && { bestTimeTip: item.bestTimeTip }),
    ...(item.note && { note: item.note }),
    ...(item.city && { city: item.city }),
    ...(item.address && { address: String(item.address).slice(0, MAX_ADDRESS) }),
    ...(item.kind !== 'stay' && typeof item.stayId === 'string' && item.stayId && { stayId: item.stayId }),
    ...(transit && { transit }),
    ...(timing && { timing }),
    ...(ride && { ride }),
    ...(rideOut && { rideOut }),
    ...(Number.isFinite(item.lat) && Number.isFinite(item.lng) && { lat: item.lat, lng: item.lng, ...(item.approx === true && { approx: true }) }),
  }
}

// 舊版安全規則的項目上限；後台還沒發布新版規則時，超過的行程會被拒絕，要說清楚原因
const OLD_MAX_STOPS = 50

async function change(goalId, update) {
  requireOnline()
  const ref = doc(itinerariesRef, goalId)
  let count = 0
  return runTransaction(db, async (transaction) => {
    const saved = (await transaction.get(ref)).data() ?? {}
    const next = {
      items: saved.items ?? [],
      ...(saved.mode && { mode: saved.mode }),
      ...(saved.engine && { engine: saved.engine }),
      ...update(saved),
    }
    if (!next.mode) delete next.mode
    if (!next.engine) delete next.engine
    next.items = next.items.map(cleanItem)
    if (next.items.length > MAX_STOPS)
      throw Object.assign(new Error('行程已滿'), { userMessage: `行程最多 ${MAX_STOPS} 個項目（含天數），先刪掉一些再新增吧。` })
    count = next.items.length
    transaction.set(ref, next)
  }).catch((cause) => {
    if (cause.code !== 'permission-denied' || count <= OLD_MAX_STOPS) throw cause
    throw Object.assign(new Error(cause.message), { code: 'rules-outdated', userMessage: `行程有 ${count} 個項目，要先到 Firebase 後台發布新版規則，才能超過 ${OLD_MAX_STOPS} 個。這次沒有儲存。` })
  })
}

// 以最新的 items 套用 transform（純函式，見 src/lib/itinerary.js），兩人同時編輯也不會互相覆蓋
export const changeItems = (goalId, transform) => change(goalId, (saved) => ({ items: transform(saved.items ?? []) }))

// 修改一個項目；名稱、城市或地址改了就清掉舊的經緯度重新定位（同時給了新的 lat／lng 時直接採用）。
// 名稱或城市改了也清掉網路評價時段（timing），之後重新查詢。
export const updateItem = (goalId, id, changes) => changeItems(goalId, (items) => items.map((item) => (item.id === id ? applyChanges(item, changes) : item)))

export function applyChanges(item, changes) {
  const next = { ...item, ...changes }
  for (const [key, value] of Object.entries(changes)) if (value === undefined || value === '' || value === null) delete next[key]
  const renamed = next.name !== item.name || (next.city ?? '') !== (item.city ?? '')
  const moved = renamed || (next.address ?? '') !== (item.address ?? '')
  if (moved && !Number.isFinite(changes.lat)) {
    delete next.lat
    delete next.lng
  }
  // 約略位置只跟著自動查到的那組座標：座標被清掉或換成手動的座標時一起移除
  if (!Number.isFinite(next.lat) || (Number.isFinite(changes.lat) && changes.approx !== true)) delete next.approx
  if (renamed && !changes.timing) delete next.timing
  return next
}

export const removeItem = (goalId, id) => changeItems(goalId, (items) => items.filter((item) => item.id !== id))

// 定位完成後記下經緯度（同名、還沒定位的住宿與卡片一起更新）；名稱或地址已被改掉、項目已刪除時不寫入
export const saveStopPoint = (goalId, stop, point) =>
  changeItems(goalId, (items) => {
    const item = items.find(({ id }) => id === stop.id)
    return item && item.name === stop.name && (item.address ?? '') === (stop.address ?? '') ? locateItems(items, stop.id, point) : items
  })

export const setTravelMode = (goalId, mode) => change(goalId, () => ({ mode }))
