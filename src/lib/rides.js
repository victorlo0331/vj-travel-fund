// 使用者自己安排的交通（火車、地鐵、公車…）。資料存在行程卡片上：
// - ride: { from, type, line?, board?, alight?, depart?, arrive? }：從 from 這一站（前一張卡片、早上的住宿或抵達機場的 id）到這張卡片
// - rideOut: { to, … }：從這張卡片到 to（今晚住宿或回程航班的 id），只用在當天最後一段
// from／to 對不上目前的前後站（順序改過）時不套用，畫面提供「沿用到這段」。
// 車次、路線與時刻一律由使用者填寫，程式不可自行產生或猜測。
export const RIDE_TYPES = {
  // mode：沒填時間時估算用的交通方式；cards：要在時間軸加上「上車站、下車站」兩張卡片；fields：是否有路線與上下車站
  train: { icon: '🚄', label: '火車／高鐵', mode: 'transit', cards: true, fields: true, line: '車次', stop: '車站' },
  metro: { icon: '🚇', label: '地鐵', mode: 'transit', fields: true, line: '幾號線', stop: '站' },
  bus: { icon: '🚌', label: '公車／客運', mode: 'transit', fields: true, line: '路線', stop: '站' },
  ferry: { icon: '⛴️', label: '船', mode: 'transit', cards: true, fields: true, line: '航線', stop: '碼頭' },
  taxi: { icon: '🚕', label: '計程車／包車', mode: 'driving' },
  walk: { icon: '🚶', label: '步行', mode: 'walking' },
}
export const MAX_RIDE_LINE = 30
export const MAX_RIDE_STOP = 40

const isTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value ?? '')
const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

// 只留有填、格式正確的欄位；link 為 'from'（ride）或 'to'（rideOut）
export function cleanRide(ride, link) {
  if (!ride?.[link] || !RIDE_TYPES[ride.type]) return null
  const text = (value, max) => String(value ?? '').trim().slice(0, max)
  const { fields } = RIDE_TYPES[ride.type]
  return Object.fromEntries(
    [
      [link, text(ride[link], 40)],
      ['type', ride.type],
      ['line', fields && text(ride.line, MAX_RIDE_LINE)],
      ['board', fields && text(ride.board, MAX_RIDE_STOP)],
      ['alight', fields && text(ride.alight, MAX_RIDE_STOP)],
      ['depart', isTime(ride.depart) && ride.depart],
      ['arrive', isTime(ride.arrive) && ride.arrive],
    ].filter(([, value]) => value),
  )
}

// 這兩站之間安排好的交通；沒有安排時回傳 null
export function rideBetween(from, to) {
  if (!from || !to) return null
  if (to.ride?.from === from.id) return to.ride
  return from.rideOut?.to === to.id ? from.rideOut : null
}

// 填了出發與抵達時間時的實際分鐘數（抵達比出發早視為隔天到），沒填齊時回傳 null
export function rideMinutes(ride) {
  if (!isTime(ride?.depart) || !isTime(ride?.arrive)) return null
  return (toMinutes(ride.arrive) - toMinutes(ride.depart) + 1440) % 1440
}

// 一行文字，例如「地鐵 2 號線 · 人民廣場 → 陸家嘴 · 09:10 → 09:25」
export function rideText(ride) {
  const { label } = RIDE_TYPES[ride.type]
  const route = ride.board && ride.alight ? `${ride.board} → ${ride.alight}` : ride.board ? `${ride.board} 上車` : ride.alight ? `${ride.alight} 下車` : ''
  const time = ride.depart && ride.arrive ? `${ride.depart} → ${ride.arrive}` : ride.depart ? `${ride.depart} 出發` : ride.arrive ? `${ride.arrive} 抵達` : ''
  return [[label, ride.line].filter(Boolean).join(' '), route, time].filter(Boolean).join(' · ')
}
