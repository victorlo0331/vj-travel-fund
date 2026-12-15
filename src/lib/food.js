// 一鍵找美食：分類、預設時間與「參考當天空檔」的建議時間（只建議，不改動任何已排好的行程）

export const FOOD_CATEGORIES = {
  dessert: {
    icon: '🍰',
    label: '甜點・下午茶',
    hint: '老字號西餅店、甜品店、特色下午茶或知名糕點鋪',
    search: '甜點 下午茶',
    times: ['15:30', '14:30', '16:30'],
    duration: 60,
  },
  local: {
    icon: '🍜',
    label: '在地正餐・小吃',
    hint: '在地人也會去的正餐與小吃名店（例如上海的蟹黃麵、本幫菜、生煎、小籠包；依城市換成當地代表性的料理）',
    search: '小吃 美食',
    times: ['12:30', '18:30', '11:30', '19:30'],
    duration: 60,
  },
  restaurant: {
    icon: '🍽️',
    label: '特色餐廳',
    hint: '具代表性的特色餐廳、景觀餐廳、米其林或黑珍珠餐廳等適合情侶慢慢吃的晚餐',
    search: '特色餐廳',
    times: ['18:30', '19:30', '12:30'],
    duration: 90,
  },
  cafe: {
    icon: '☕',
    label: '咖啡・宵夜',
    hint: '有特色的咖啡館，或晚上營業的宵夜、夜市小吃與酒館',
    search: '咖啡 宵夜',
    times: ['10:30', '21:30', '15:00', '22:00'],
    duration: 60,
  },
}
export const FOOD_KEYS = Object.keys(FOOD_CATEGORIES)

const toMinutes = (time) => (/^\d{2}:\d{2}$/.test(time ?? '') ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) : null)
const toTime = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
const busyOf = (places) =>
  places
    .filter((place) => toMinutes(place.time) !== null)
    .map((place) => ({ place, start: toMinutes(place.time), end: toMinutes(place.time) + (place.duration || 60) }))

// 和當天已排的卡片時間重疊的第一張（沒有時回傳 null）
export function overlapOf(places, time, duration = 60) {
  const start = toMinutes(time)
  if (start === null) return null
  return busyOf(places).find((slot) => start < slot.end && start + duration > slot.start)?.place ?? null
}

// 建議時間：依分類的偏好時段，找當天沒有被佔用的時間（前後半小時、一小時微調），都滿了就用第一個偏好時段
export function suggestTime(places, key) {
  const { times, duration } = FOOD_CATEGORIES[key]
  for (const offset of [0, 30, -30, 60, -60, 90]) {
    for (const time of times) {
      const start = toMinutes(time) + offset
      if (start < 7 * 60 || start > 23 * 60) continue
      if (!overlapOf(places, toTime(start), duration)) return toTime(start)
    }
  }
  return times[0]
}
