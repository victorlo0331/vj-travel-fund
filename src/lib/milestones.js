// 稱號依「淨存入」（自己存入 − 自己取出）升級；完成出發的旅費不計入，去旅行不會掉級。
export const TITLES = [
  { min: 0, name: '旅遊存錢新手', icon: '🌱' },
  { min: 5000, name: '穩健存錢小能手', icon: '✨' },
  { min: 15000, name: '神隊友助攻王', icon: '💕' },
  { min: 30000, name: '頭等艙大富翁', icon: '👑' },
  { min: 100000, name: '環球旅人', icon: '🧭' },
  { min: 200000, name: '跳島探險家', icon: '🏝️' },
  { min: 500000, name: '機票自由人', icon: '🛫' },
  { min: 1000000, name: '寰宇收藏家', icon: '🌐' },
  { min: 5000000, name: '環遊世界傳奇', icon: '🏆' },
  { min: 10000000, name: '千萬旅神', icon: '✨👑' },
]

// 依存入次數解鎖的小獎章，顯示在稱號後面。
export const MEDALS = [
  { min: 5, name: '存錢有儀式感', icon: '🎀' },
  { min: 15, name: '固定存錢達人', icon: '💌' },
  { min: 30, name: '持之以恆冠軍', icon: '🏅' },
]

const reached = (levels, value) => levels.filter((level) => value >= level.min).at(-1)
const upcoming = (levels, value) => levels.find((level) => value < level.min)

export function milestonesOf(person, transactions) {
  let net = 0
  let count = 0
  for (const { type, by, creditor, amount } of transactions) {
    // 還款後，這筆存款改算在還款人名下
    if (type === 'repay') net += by === person ? amount : creditor === person ? -amount : 0
    if (by !== person) continue
    if (type === 'deposit') {
      net += amount
      count += 1
    } else if (type === 'withdraw') net -= amount
  }
  const value = Math.max(net, 0)
  return { net, count, title: reached(TITLES, value), nextTitle: upcoming(TITLES, value), medal: reached(MEDALS, count), nextMedal: upcoming(MEDALS, count) }
}
