import { rideBetween } from './rides.js'
import { timeToMinutes } from './flights.js'

// 時間衝突：上一站的時間＋停留＋交通，趕不上下一站排定的時間。只提醒、只建議，不自動改動行程。
const SLACK = 5 // 交通時間是估算，差不到 5 分鐘不提醒
const LONG_KM = 50 // 跨城的長途（高鐵、飛機）估算差很多，沒有填實際時間就不拿來判斷
const toTime = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

// 可以拿來判斷的交通分鐘數；還沒定位、跨城長途或車站之間沒填時間時回傳 null
function travelMinutes(from, to, leg) {
  if (!leg) return null
  if (leg.planned) return leg.minutes
  return leg.km > LONG_KM || (from.kind === 'transport' && to.kind === 'transport') ? null : leg.minutes
}

// places：當天依序的行程卡片；legOf(from, to) 回傳 estimateLeg 的結果。
// 回傳 { [id]: { earliest, suggest, reason, fixed } }：earliest 為最快到達時間，suggest 為建議改成的時間
//（已過午夜或 fixed 時為空字串），fixed 代表這一站是填了發車時間的上車站，時間不能往後改
export function timeConflicts(places, legOf) {
  const conflicts = {}
  let free = null // 可以離開上一站的時間（分鐘，跨夜後大於 1440）
  let lastTime = null
  places.forEach((place, index) => {
    const from = places[index - 1]
    const clock = timeToMinutes(place.time)
    // 晚上排到凌晨（例如 22:00 之後的 00:30）算隔天
    const start = clock !== null && lastTime !== null && lastTime - clock > 720 ? clock + 1440 : clock
    if (free !== null) {
      const travel = travelMinutes(from, place, legOf(from, place))
      const ride = rideBetween(from, place)
      // 填了發車時間的車要等到發車才走
      const depart = travel !== null && ride?.depart && ride.arrive ? timeToMinutes(ride.depart) : null
      const leave = from.kind === 'transport' && depart !== null ? depart : Math.max(free, depart ?? 0)
      const arrive = leave + (travel ?? 0)
      if (start !== null && arrive - start >= SLACK) {
        const rounded = Math.ceil(arrive / 5) * 5
        const next = places[index + 1]
        const fixed = Boolean(next && rideBetween(place, next)?.depart)
        conflicts[place.id] = {
          earliest: toTime(arrive % 1440),
          suggest: fixed || rounded >= 1440 ? '' : toTime(rounded),
          reason: [`${from.time ? `上一站 ${from.time}` : '上一站'}${from.duration ? ` 停留 ${from.duration} 分` : ''}`, travel ? `交通約 ${travel} 分` : ''].filter(Boolean).join('＋'),
          fixed,
        }
      }
      if (start === null) free = arrive
    }
    if (start !== null) {
      free = start
      lastTime = start
    }
    if (free !== null) free += place.duration ?? 0
  })
  return conflicts
}
