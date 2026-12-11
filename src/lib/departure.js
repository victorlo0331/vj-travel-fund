// departureDate 是 'YYYY-MM-DD' 字串，一律以使用者當地的日期計算。
export function daysUntil(departureDate, now = new Date()) {
  const [year, month, day] = departureDate.split('-').map(Number)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  // 有日光節約的地區，一天不一定剛好 24 小時，所以用四捨五入
  return Math.round((new Date(year, month - 1, day) - today) / 86_400_000)
}

export function countdownLabel(departureDate, now) {
  const days = daysUntil(departureDate, now)
  if (days > 0) return `距離出發還有 ${days} 天 🗓️`
  if (days === 0) return '就是今天！準備出發 ✈️'
  return `預計出發日已過 ${-days} 天 🗓️`
}
