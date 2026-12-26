// 微縮導覽的日夜天色（純計算，不依賴 three，方便測試）：
// 依每一站的抵達時間決定太陽高度與方向、光的顏色、背景天空與建築物開燈的程度。
// 清晨與傍晚是低角度的暖橘色夕陽，中午太陽在正上方，入夜後天色變暗、窗戶與路燈亮起。

export const toMinutes = (time) => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time ?? '')
  return match ? (Number(match[1]) * 60 + Number(match[2])) % 1440 : null
}

const DAY_START = 8 * 60 + 30 // 完全沒有時間時，從早上 8:30 出發
const ORIGIN_LEAD = 45 // 起點（住宿）比第一站早 45 分鐘出發
const STEP = 90 // 沒有時間的站，與前一站相隔約 1.5 小時

// 每一站的時鐘（分鐘）：有時間用自己的；中間沒有時間的站在前後兩站之間平均分配；
// 起點沒有時間時比第一個有時間的站早 45 分鐘，後面沒有時間的站每站往後 1.5 小時（最晚 23:30）
export function stationClocks(times) {
  const known = times.map(toMinutes)
  const clocks = [...known]
  const firstKnown = known.findIndex((value) => value !== null)
  if (clocks[0] === null) clocks[0] = firstKnown > 0 ? Math.max(0, known[firstKnown] - ORIGIN_LEAD * firstKnown) : DAY_START
  for (let index = 1; index < clocks.length; index += 1) {
    if (clocks[index] !== null) continue
    const next = clocks.findIndex((value, at) => at > index && value !== null)
    const previous = clocks[index - 1]
    clocks[index] =
      next > 0 && clocks[next] > previous
        ? Math.round(previous + ((clocks[next] - previous) * 1) / (next - index + 1))
        : Math.min(previous + STEP, 23 * 60 + 30)
  }
  return clocks
}

// 依真實時間挑站：回傳時鐘不晚於 minutes 的最後一站（還沒到第一站的時間時是起點 0）
export function stationAtClock(clocks, minutes) {
  let index = 0
  clocks.forEach((clock, at) => {
    if (clock !== null && clock <= minutes) index = at
  })
  return index
}

// 現在幾點（分鐘）與今天的日期（YYYY-MM-DD），用這台裝置的時區
export function nowClock(date = new Date()) {
  const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  return { minutes: date.getHours() * 60 + date.getMinutes(), date: day }
}

// 關鍵時刻（小時）：light 為主光仰角（度，夜裡是月光），sky 為背景上下兩色，glow 為開燈程度（0～1）
const NIGHT = {
  light: 38,
  key: ['#AFC0FF', 0.5],
  hemi: ['#5E5C94', '#45375A', 0.32],
  env: 0.13,
  rim: ['#9C86FF', 0.7],
  sky: ['#2E2C4E', '#5E4870'],
  glow: 1,
}
const KEYFRAMES = [
  [0, NIGHT],
  [4.6, NIGHT],
  [5.5, { light: 4, key: ['#FF9C7C', 1.0], hemi: ['#D9AFCB', '#A77F9F', 0.45], env: 0.28, rim: ['#C49BFF', 0.9], sky: ['#76699F', '#FFB29A'], glow: 0.6 }],
  [6.4, { light: 9, key: ['#FFAD78', 1.8], hemi: ['#FFD8C8', '#F0B3C1', 0.55], env: 0.36, rim: ['#E3A6FF', 1.1], sky: ['#FFC2A8', '#FFE1D4'], glow: 0.12 }],
  [9, { light: 42, key: ['#FFF1E2', 2.25], hemi: ['#FFF6FA', '#F4C2D2', 0.6], env: 0.45, rim: ['#DDB6FF', 1.2], sky: ['#FFF5F7', '#FCE4EC'], glow: 0 }],
  [12, { light: 78, key: ['#FFF9F1', 2.45], hemi: ['#FFFAFC', '#F6CAD7', 0.66], env: 0.48, rim: ['#E2C0FF', 1.1], sky: ['#FFF9FB', '#FDEBF1'], glow: 0 }],
  [15, { light: 44, key: ['#FFEEDC', 2.25], hemi: ['#FFF4F6', '#F4C2D2', 0.6], env: 0.45, rim: ['#DDB6FF', 1.2], sky: ['#FFF4F2', '#FCE2E8'], glow: 0 }],
  [16.7, { light: 14, key: ['#FFB884', 2.0], hemi: ['#FFE0D2', '#F1B9C4', 0.56], env: 0.4, rim: ['#E0A8FF', 1.2], sky: ['#FFD3BC', '#FCDCE4'], glow: 0 }],
  [17.5, { light: 5, key: ['#FF8E6A', 1.55], hemi: ['#F6C0C4', '#D695AC', 0.5], env: 0.32, rim: ['#C79AFF', 1.0], sky: ['#F7A28C', '#C98AB4'], glow: 0.35 }],
  [18.6, { light: 8, key: ['#A291E2', 0.75], hemi: ['#8C7BA9', '#6B5175', 0.42], env: 0.24, rim: ['#A48BFF', 0.8], sky: ['#655891', '#C487A5'], glow: 0.85 }],
  [20, NIGHT],
  [24, NIGHT],
]

const hex = (color) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16))
const toHex = (rgb) => `#${rgb.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`
const mix = (a, b, t) => a + (b - a) * t
const mixColor = (a, b, t) => {
  const from = hex(a)
  const to = hex(b)
  return toHex(from.map((value, index) => mix(value, to[index], t)))
}

// 某個時刻的天色；回傳的顏色都是 #RRGGBB
export function daylightAt(minutes) {
  const hour = (((minutes ?? DAY_START) % 1440) + 1440) % 1440 / 60
  const next = KEYFRAMES.findIndex(([at]) => at > hour)
  const [fromAt, a] = KEYFRAMES[Math.max(next - 1, 0)]
  const [toAt, b] = KEYFRAMES[next < 0 ? KEYFRAMES.length - 1 : next]
  const t = toAt > fromAt ? (hour - fromAt) / (toAt - fromAt) : 0
  // 太陽由左（清晨）經過頭頂繞到右（傍晚）；入夜後的月光固定從左後方
  const daytime = Math.min(Math.max((hour - 5.5) / 13, 0), 1)
  const night = hour < 5 || hour > 19.5
  return {
    hour,
    lightElevation: mix(a.light, b.light, t),
    sunAcross: night ? 0.3 : daytime, // 0 左、1 右
    key: mixColor(a.key[0], b.key[0], t),
    keyIntensity: mix(a.key[1], b.key[1], t),
    hemiSky: mixColor(a.hemi[0], b.hemi[0], t),
    hemiGround: mixColor(a.hemi[1], b.hemi[1], t),
    hemiIntensity: mix(a.hemi[2], b.hemi[2], t),
    env: mix(a.env, b.env, t),
    rim: mixColor(a.rim[0], b.rim[0], t),
    rimIntensity: mix(a.rim[1], b.rim[1], t),
    skyTop: mixColor(a.sky[0], b.sky[0], t),
    skyBottom: mixColor(a.sky[1], b.sky[1], t),
    glow: mix(a.glow, b.glow, t),
  }
}

// 站名膠囊旁的小圖示
export function skyIcon(minutes) {
  const hour = (minutes ?? DAY_START) / 60
  if (hour < 5 || hour >= 19) return '🌙'
  if (hour < 7 || hour >= 16.5) return '🌇'
  return '☀️'
}

// 入夜後會亮的共用材質與亮度：窗戶、玻璃與燈具加上暖黃自發光（新模型有會發光的材質時加在這裡，微縮導覽與收藏櫃一起生效）
const GLOWS = { uniGlobe: 0.16, uniLand: 0.32, uniLetter: 0.36, pvgGlass: 0.95, pvgPane: 0.8, pvgBus: 0.6, window: 1.15, cabin: 1.7, glass: 0.6, glassPink: 0.75, skyGlass: 0.9, lanternRed: 0.7, suiteLit: 1, shoji: 0.7, tatami: 0.28, suiteDim: 0.12, neonRed: 0.6, neonPink: 0.95, neonGreen: 0.8, neonViolet: 0.85, expoPane: 0.75, pearlGem: 0.75, pearlGemDeep: 0.5, pearlGemLight: 0.9, pearlCopper: 0.22, pearlCopperLight: 0.42, ljGlass: 0.34, ljGlassLight: 0.62, ljGlassDeep: 0.16, ljPane: 0.2, ljPaneLight: 0.45, ljLit: 1.3, ljHall: 0.8, stationGlass: 0.4, stationRoof: 0.1, trainGlass: 0.9, wkLit: 1.25, wkPane: 0.12, shopInside: 0.5, shopGlow: 1.1, shopGlass: 0.1, mkLantern: 0.95, mkSign: 0.8, muLit: 0.85, mkEmber: 0.9 }
const NEON_GLOW = { neonRed: '#FF4A3C', neonPink: '#FF8E86', neonGreen: '#4FDDB4', neonViolet: '#8C82FF', pearlGem: '#F0457F', pearlGemDeep: '#C22E78', pearlGemLight: '#FF7FB0', mkLantern: '#FF6A4A', mkSign: '#FFA08E', mkEmber: '#FF6A2A' } // 霓虹燈維持自己的顏色，其他為暖黃光
export function applyGlow(kit, glow) {
  for (const [token, strength] of Object.entries(GLOWS)) {
    const material = kit.material(token)
    material.emissive.set(NEON_GLOW[token] ?? '#FFC27F')
    material.emissiveIntensity = glow * strength
  }
  kit.material('lamp').emissiveIntensity = 0.55 + glow * 1.8
  kit.material('aurora').opacity = 0.6 + glow * 0.4 // 極光：白天淡淡的，入夜才明亮
}
// 煙火與夜店燈光（DJ）只在天黑後出現（約 18:30 起淡入）：0～1
export const nightShowAt = (glow) => Math.min(Math.max((glow - 0.72) / 0.2, 0), 1)
