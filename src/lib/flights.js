// 航班與入境管家：去回程航班存在行程清單裡的 { kind: 'flight', dir: 'out' | 'back', ... }，
// 舊版的入境與通關備忘錄存在 { kind: 'guide', sections: [{ title, icon, items: [{ id, text, done }] }] }，現在改成行前任務（src/lib/entryTasks.js），打開旅行頁時自動搬過去。
// 都不屬於任何一天，也不會出現在待排靈感池。
export const FLIGHT_FIELDS = ['no', 'airline', 'from', 'fromTerminal', 'to', 'toTerminal', 'depart', 'arrive']
export const MAX_GUIDE_ITEMS = 8
export const MAX_GUIDE_TEXT = 80

// 抵達後：入境審查與領行李、再進市區；回程：國際線提前報到、再加上市區往機場的車程（分鐘）
export const ARRIVAL_BUFFER = { immigration: 60, transfer: 60 }
export const DEPARTURE_BUFFER = { checkIn: 180, transfer: 60 }

export const isMetaItem = (item) => item.kind === 'flight' || item.kind === 'guide'
export const flightOf = (items, dir) => items.find((item) => item.kind === 'flight' && item.dir === dir) ?? null
export const guideOf = (items) => items.find((item) => item.kind === 'guide') ?? null

// 'YYYY-MM-DDTHH:MM' → { date, time }
export const splitDateTime = (value) => {
  const [date = '', time = ''] = String(value ?? '').split('T')
  return { date, time: time.slice(0, 5) }
}

const toMinutes = (time) => {
  const [hours, minutes] = String(time).split(':').map(Number)
  return Number.isFinite(hours) && Number.isFinite(minutes) ? hours * 60 + minutes : null
}
export const timeToMinutes = toMinutes
export function addMinutes(time, delta) {
  const base = toMinutes(time)
  if (base === null) return ''
  const total = (((base + delta) % 1440) + 1440) % 1440
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

// Day 1：抵達時間＋入境領行李＋進市區 = 實際可開始行程的時間
// transfer：出關後到第一站的車程分鐘數（畫面上用 Day 1 第一段交通的估算，沒有時用預設值）
export function arrivalPlan(flight, transfer = ARRIVAL_BUFFER.transfer) {
  const { time } = splitDateTime(flight?.arrive)
  if (!time) return null
  const landed = addMinutes(time, ARRIVAL_BUFFER.immigration)
  // 從抵達那天午夜起算的分鐘數，超過 1440 就是隔天
  const readyAt = toMinutes(time) + ARRIVAL_BUFFER.immigration + transfer
  return {
    arrive: time,
    landed,
    transfer,
    ready: addMinutes(landed, transfer),
    readyAt,
    overnight: readyAt >= 1440,
  }
}

// 最後一天：起飛時間 − 提前報到 − 往機場車程 = 最晚出發往機場的時間（transfer 為估算的車程分鐘數）
export function departurePlan(flight, transfer = DEPARTURE_BUFFER.transfer) {
  const { time } = splitDateTime(flight?.depart)
  if (!time) return null
  const checkIn = addMinutes(time, -DEPARTURE_BUFFER.checkIn)
  // 從起飛那天午夜起算的分鐘數，負數就是前一天（凌晨起飛的航班）
  const checkInAt = toMinutes(time) - DEPARTURE_BUFFER.checkIn
  const leaveAt = checkInAt - transfer
  const leave = addMinutes(checkIn, -transfer)
  return {
    depart: time,
    checkIn,
    transfer,
    leave,
    checkInAt,
    leaveAt,
    previousDay: leaveAt < 0,
    checkInText: `${checkInAt < 0 ? '前一天 ' : ''}${checkIn}`,
    leaveText: `${leaveAt < 0 ? '前一天 ' : ''}${leave}`,
  }
}

// 凌晨的時間（例如 00:30）排在晚上班機那天時，算成隔天
const EARLY_MORNING = 360

// 行程時間和頭尾航班衝突時的提醒，沒有衝突時為空字串。
// arrival：這天抵達的 arrivalPlan；departure：這天起飛的 departurePlan；eve：隔天凌晨起飛、今晚就要去機場的 departurePlan
// airport 為 true 代表這張卡片就是前往機場，只看趕不趕得上報到
export function flightConflict({ time, duration, airport = false }, { arrival, departure, eve }) {
  const start = time ? toMinutes(time) : null
  if (start === null) return ''
  const night = start < EARLY_MORNING ? start + 1440 : start
  if (arrival && !airport) {
    if ((arrival.overnight ? night : start) < arrival.readyAt)
      return arrival.overnight ? `航班 ${arrival.arrive} 才抵達，進市區已經是隔天 ${arrival.ready}，這天來不及` : `早於 ${arrival.ready} 可開始行程的時間`
  }
  const late = (at, plan, offset) => (airport ? at > plan.checkInAt + offset : at + (duration ?? 0) > plan.leaveAt + offset)
  if (departure && late(start, departure, 0))
    return departure.previousDay ? `飛機 ${departure.depart} 就起飛，${departure.leaveText} 前要出發往機場` : `可能趕不上飛機，${departure.leave} 前要出發往機場`
  if (eve && late(night, eve, 1440)) return `可能趕不上飛機，今晚 ${eve.leave} 前要出發往機場`
  return ''
}

// 去程航班的出發日；和目標填的出發日不同時，倒數與行程日期會對不起來
export function flightDateOf(items) {
  const out = flightOf(items, 'out')
  return splitDateTime(out?.depart).date || splitDateTime(out?.arrive).date
}

// 機場的定位用名稱：去掉三碼代號與航廈（「PVG 上海浦東國際機場 T2」→「上海浦東國際機場」），只有代號時查「PVG Airport」
export function airportQuery(name) {
  const text = String(name ?? '').trim()
  const code = text.match(/^([A-Z]{3})\b/)?.[1]
  const bare = text
    .replace(/^[A-Z]{3}\b\s*/, '')
    .replace(/\s*[（(]?\s*(?:T\s*\d|第?\s*[一二三四1-4]\s*號?\s*(?:航廈|航站樓|航站楼|航站))\s*[)）]?/gi, '')
    .trim()
  return bare || (code ? `${code} Airport` : '')
}
// 航班機場顯示名稱（含航廈）
export const airportLabel = (name, terminal) => [name, terminal && `T${terminal}`].filter(Boolean).join(' ')

// Day N 的日期 YYYY-MM-DD：去程航班抵達日＋(N−1)，沒有航班時用出發日＋(N−1)，兩者都沒有時回傳空字串
export function tripDateOf(items, day, departureDate) {
  const base = splitDateTime(flightOf(items, 'out')?.arrive).date || departureDate || ''
  const match = base.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match || !(day >= 1)) return ''
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + day - 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

// 依去回程日期算出旅程天數
export function tripDays(out, back) {
  const start = splitDateTime(out?.arrive || out?.depart).date
  const end = splitDateTime(back?.depart || back?.arrive).date
  if (!start || !end) return 0
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1
  return days >= 1 && days <= 30 ? days : 0
}

export const flightLabel = (flight) =>
  [[flight.airline, flight.no].filter(Boolean).join(' '), [flight.from, flight.to].filter(Boolean).join(' → ')].filter(Boolean).join(' · ')

// ---- 貼上訂票文字自動填入 ----

// 航班編號：兩碼航空公司代碼＋數字（排除航廈寫法「T1 08」）
const FLIGHT_NO = /\b([A-Z][A-Z0-9]|[0-9][A-Z])\s?(\d{2,4})\b/g
const DATE = /(20\d{2})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?|(\d{1,2})\s*月\s*(\d{1,2})\s*日/g
const TIME = /(?<![\d:])([01]?\d|2[0-3])[:：]([0-5]\d)(?![\d:])/g
const IGNORE_CODES = new Set([
  'THE',
  'AND',
  'PNR',
  'PDF',
  'TWD',
  'NTD',
  'CNY',
  'RMB',
  'USD',
  'JPY',
  'HKD',
  'KRW',
  'THB',
  'EUR',
  'MON',
  'TUE',
  'WED',
  'THU',
  'FRI',
  'SAT',
  'SUN',
])
// 機場：三碼代號（可接中文機場名）或單獨的中文機場名，後面可接航廈
const AIRPORT_NAME = '[\\u4e00-\\u9fff]{2,12}?(?:國際機場|国际机场|機場|机场|空港|國際航空站)'
const AIRPORT = new RegExp(`(?<![A-Za-z])([A-Z]{3})(?![A-Za-z0-9])\\s*(${AIRPORT_NAME})?|(${AIRPORT_NAME})`, 'g')
const TERMINAL = /\s*[（(]?\s*(?:T\s*(\d)|第?\s*([一二三四1-4])\s*號?\s*(?:航廈|航厦|航站樓|航站楼|航站))/y
const CHINESE_DIGIT = { 一: '1', 二: '2', 三: '3', 四: '4' }

// 從訂票網站整段複製時常夾帶的雜訊：圖片替代文字、艙等、機型、飛行時間
const NOISE = [
  /airline\s*logo/gi,
  /(?:空中巴士|空客|波音|巴西航空|龐巴迪|Airbus|Boeing|Embraer)\s*[A-Z]?\d{3}[A-Za-z0-9-]*/gi,
  /\b(?:A3[0-8]\d|B7[0-8]7)(?:neo|NEO|-\d{1,3})?\b/g,
  /(?:豪華經濟艙|超級經濟艙|經濟艙|商務艙|頭等艙|经济舱|商务舱|头等舱)/g,
  /[（(]\s*(?:小型|中型|大型|窄體|寬體)\s*[)）]/g,
  /\d+\s*(?:小時|小时|h)\s*(?:\d+\s*(?:分鐘|分钟|分|m))?/gi,
]
export const cleanBookingText = (text) => NOISE.reduce((result, pattern) => result.replace(pattern, ' '), String(text ?? '').replace(/\r/g, ''))

// 去程／回程的分段標題
const LEG_MARK = /^\s*(?:(去程|啟程|出發航班|outbound|depart(?:ure)?)|(回程|返程|返回|回程航班|return|inbound))/i

const pad = (value) => String(value).padStart(2, '0')

function flightNumbers(text) {
  return [...text.matchAll(FLIGHT_NO)].filter((match) => !/^T\d$/.test(match[1]) && !/^\d+$/.test(match[1]))
}

function airportsOf(text) {
  const result = []
  for (const match of text.matchAll(AIRPORT)) {
    const code = match[1] && !IGNORE_CODES.has(match[1]) ? match[1] : ''
    const name = match[2] ?? match[3] ?? ''
    if (!code && !name) continue
    TERMINAL.lastIndex = match.index + match[0].length
    const terminal = TERMINAL.exec(text)
    const airport = {
      name: [code, name].filter(Boolean).join(' '),
      terminal: terminal ? (terminal[1] ?? CHINESE_DIGIT[terminal[2]] ?? terminal[2]) : '',
    }
    // 同一座機場連續出現（例如代號與名稱分兩行）只算一次
    const last = result.at(-1)
    if (last && (last.name.includes(airport.name) || airport.name.includes(last.name))) {
      if (airport.name.length > last.name.length) last.name = airport.name
      last.terminal ||= airport.terminal
    } else result.push(airport)
  }
  return result
}

const addDay = (date, days) => {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

// 一段航班：第一個航班編號、第一與最後一座機場、第一與最後一個時間（轉機時取頭尾）
function parseLeg(text, year) {
  const numbers = flightNumbers(text)
  const airports = airportsOf(text)
  const dates = [...text.matchAll(DATE)].map((match) =>
    match[1] ? `${match[1]}-${pad(match[2])}-${pad(match[3])}` : `${year}-${pad(match[4])}-${pad(match[5])}`,
  )
  const times = [...text.matchAll(TIME)].map((match) => ({ time: `${pad(match[1])}:${match[2]}`, end: match.index + match[0].length }))
  if (!numbers.length && !airports.length && !times.length) return null
  const date = dates[0] ?? ''
  const last = times.length > 1 ? times.at(-1) : null
  // 抵達時間後面的「+1」表示隔天抵達
  const plus = last && /^\s*[（(]?\s*\+\s*(\d)/.exec(text.slice(last.end))
  const arriveDate = dates.length > 1 ? dates.at(-1) : date && plus ? addDay(date, Number(plus[1])) : date
  const from = airports[0]
  const to = airports.length > 1 ? airports.at(-1) : null
  return {
    no: numbers[0] ? `${numbers[0][1]}${numbers[0][2]}` : '',
    airline: text.match(/([\u4e00-\u9fff]{2,6}航空)/)?.[1] ?? '',
    from: from?.name ?? '',
    fromTerminal: from?.terminal ?? '',
    to: to?.name ?? '',
    toTerminal: to?.terminal ?? '',
    depart: date && times[0] ? `${date}T${times[0].time}` : '',
    arrive: arriveDate && last ? `${arriveDate}T${last.time}` : '',
  }
}

// 把訂票文字切成一段一段的航班：有「去程／回程」標題就照標題切；
// 沒有時，日期與航班編號一樣多就以每個日期所在的行切；再不行就以航班編號切
function splitLegs(text) {
  const lines = text.split('\n')
  const marks = lines.flatMap((line, index) => {
    const match = LEG_MARK.exec(line)
    return match ? [{ index, dir: match[2] ? 'back' : 'out' }] : []
  })
  if (marks.length) return marks.map((mark, i) => ({ dir: mark.dir, text: lines.slice(mark.index, marks[i + 1]?.index ?? lines.length).join('\n') }))
  const numbers = flightNumbers(text)
  const dateLines = lines.flatMap((line, index) => (new RegExp(DATE.source).test(line) ? [index] : []))
  if (dateLines.length > 1 && dateLines.length === numbers.length)
    return dateLines.map((start, i) => ({ text: lines.slice(i === 0 ? 0 : start, dateLines[i + 1] ?? lines.length).join('\n') }))
  if (numbers.length < 2) return [{ text }]
  const begin = (at) => text.lastIndexOf('\n', at) + 1
  const starts = numbers.map((match) => match.index)
  return starts.map((start, index) => {
    // 前後航班在不同行時以行為界（日期常寫在航班編號前面），同一行時以航班編號為界
    const from = index === 0 ? 0 : begin(start) > starts[index - 1] ? begin(start) : start
    const next = starts[index + 1]
    return { text: text.slice(from, next === undefined ? text.length : begin(next) > start ? begin(next) : next) }
  })
}

// 有出發或抵達時間，而且有航班編號或機場，才算一筆有效的航班
export const isValidFlight = (flight) => Boolean(flight && (flight.depart || flight.arrive) && (flight.no || flight.from || flight.to))

// 貼上的訂票文字 → { out, back }。只抓得到部分欄位時，其餘留空讓使用者補。
export function parseBooking(text, year = new Date().getFullYear()) {
  const legs = splitLegs(cleanBookingText(text))
    .map((leg) => ({ dir: leg.dir, flight: parseLeg(leg.text, year) }))
    .filter((leg) => leg.flight)
  const out = legs.find((leg) => leg.dir === 'out')?.flight ?? legs.find((leg) => !leg.dir)?.flight ?? null
  const backLeg = legs.find((leg) => leg.dir === 'back') ?? (legs.length > 1 ? legs.findLast((leg) => !leg.dir) : null)
  return { out, back: backLeg && backLeg.flight !== out ? backLeg.flight : null }
}

// 寫入去回程航班（只寫有效的那幾筆，沿用原本的 id）
export function withFlights(items, flights) {
  const next = ['out', 'back'].flatMap((dir) => {
    const flight = flights?.[dir]
    if (!isValidFlight(flight)) return []
    const fields = Object.fromEntries(FLIGHT_FIELDS.map((key) => [key, String(flight[key] ?? '').trim()]).filter(([, value]) => value))
    return [{ id: flightOf(items, dir)?.id ?? `stop_${Date.now().toString(36)}${dir}`, kind: 'flight', dir, ...fields }]
  })
  if (!next.length) return items
  const dirs = new Set(next.map((flight) => flight.dir))
  return [...next, ...items.filter((item) => !(item.kind === 'flight' && dirs.has(item.dir)))]
}

// 依抵達機場判斷入境的國家（入境備忘錄用）
const AIRPORT_COUNTRY = {
  CN: 'PVG SHA PEK PKX CAN SZX CTU TFU HGH NKG XMN CKG XIY KMG WUH TAO DLC TSN FOC CSX SYX HAK NNG SHE HRB TNA CGO HFE KWE LHW URC',
  JP: 'NRT HND KIX ITM UKB NGO FUK CTS OKA SDJ KMJ HIJ KOJ KMQ TAK MYJ ISG',
  KR: 'ICN GMP PUS CJU TAE',
  HK: 'HKG',
  MO: 'MFM',
  TH: 'BKK DMK CNX HKT USM KBV',
  SG: 'SIN',
  MY: 'KUL BKI PEN',
  VN: 'SGN HAN DAD CXR PQC',
  PH: 'MNL CEB',
  TW: 'TPE TSA KHH RMQ',
}
const AIRPORT_WORDS = {
  CN: /浦東|浦东|虹橋|虹桥|首都|大興|大兴|白雲|白云|寶安|宝安|雙流|双流|天府|蕭山|萧山|祿口|禄口|高崎|上海|北京|廣州|深圳|成都|杭州|南京|廈門|重慶|西安/,
  JP: /成田|羽田|關西|关西|中部|福岡|新千歲|那霸|伊丹|仙台/,
  KR: /仁川|金浦|金海|濟州/,
  HK: /香港/,
  MO: /澳門/,
}
export function countryOfAirport(name) {
  const code = String(name ?? '').match(/\b[A-Z]{3}\b/)?.[0]
  const byCode = code && Object.entries(AIRPORT_COUNTRY).find(([, codes]) => codes.split(' ').includes(code))?.[0]
  return byCode || Object.entries(AIRPORT_WORDS).find(([, pattern]) => pattern.test(name ?? ''))?.[0] || ''
}

// ---- 入境與通關備忘錄的內建範本（AI 無法使用時） ----

const COMMON_CARRY = [
  '行動電源與鋰電池一律隨身、不可託運，容量標示要清楚（超過 100Wh 需航空公司同意）',
  '液體隨身每瓶 100ml 以內，裝進透明夾鏈袋',
  '肉類、蔬果、植物與未經加工的動物製品不要帶入境',
]

const GUIDES = {
  CN: [
    {
      icon: '🛂',
      title: '必備證件與申報',
      items: ['有效期限內的台胞證（卡式台胞證）與護照', '入境卡：落地後在入境大廳填寫，或依現場指示辦理', '訂房與回程機票資料存一份在手機離線可看'],
    },
    {
      icon: '🧳',
      title: '隨身／託運與海關禁忌',
      items: [...COMMON_CARRY, '中國大陸安檢對行動電源要求清楚的容量標示與 3C 認證，標示模糊可能被沒收', '高鐵與地鐵進站都要安檢，行動電源同樣須隨身'],
    },
    {
      icon: '🚇',
      title: '落地首站交通與當地必備',
      items: [
        '先綁好支付寶／微信支付（可綁台灣信用卡）並完成實名',
        '下載高德地圖、滴滴；上海浦東可搭磁浮接地鐵 2 號線進市區',
        '準備可在當地上網的 eSIM 或漫遊（部分台灣常用 App 需要 VPN 才能用）',
      ],
    },
  ],
  JP: [
    {
      icon: '🛂',
      title: '必備證件與申報',
      items: ['護照（效期需涵蓋停留期間）', '出發前在 Visit Japan Web 填好入境審查與海關申報，截圖 QR Code', '訂房與回程機票資料存一份在手機離線可看'],
    },
    { icon: '🧳', title: '隨身／託運與海關禁忌', items: [...COMMON_CARRY, '肉乾、肉鬆與含肉製品在日本罰則很重，一律不要帶'] },
    {
      icon: '🚇',
      title: '落地首站交通與當地必備',
      items: ['在機場購買或用手機綁定 Suica／ICOCA 交通卡', '查好機場快線（如成田 Skyliner、關西 Haruka）往市區的班次', '準備少量日圓現金，部分小店只收現金'],
    },
  ],
}
const GENERIC_GUIDE = [
  {
    icon: '🛂',
    title: '必備證件與申報',
    items: ['護照效期至少 6 個月以上', '確認目的地是否需要簽證、電子旅行許可或線上入境申報', '訂房與回程機票資料存一份在手機離線可看'],
  },
  { icon: '🧳', title: '隨身／託運與海關禁忌', items: COMMON_CARRY },
  {
    icon: '🚇',
    title: '落地首站交通與當地必備',
    items: ['查好機場往市區的機場快線、地鐵或計程車', '準備當地交通卡或可感應支付的信用卡', '準備可在當地上網的 eSIM 或漫遊'],
  },
]

let guideSeed = 0
const guideId = () => `chk_${Date.now().toString(36)}${(guideSeed++).toString(36)}`

// 把文字清單變成可勾選的備忘錄
export const toGuideSections = (sections) =>
  sections
    .map(({ icon, title, items }) => ({
      icon: icon || '📌',
      title: String(title ?? '').slice(0, 30),
      items: (items ?? [])
        .map((text) =>
          String(text ?? '')
            .trim()
            .slice(0, MAX_GUIDE_TEXT),
        )
        .filter(Boolean)
        .slice(0, MAX_GUIDE_ITEMS)
        .map((text) => ({ id: guideId(), text, done: false })),
    }))
    .filter((section) => section.title && section.items.length)

export const defaultGuide = (countryCode) => toGuideSections(GUIDES[countryCode] ?? GENERIC_GUIDE)
// 內建範本的提醒文字；用來分辨舊備忘錄裡哪些是範本、哪些是 AI 整理的
export const guideTexts = (countryCode) => (GUIDES[countryCode] ?? GENERIC_GUIDE).flatMap(({ items }) => items)
export const isBuiltInGuide = (text) => [...Object.values(GUIDES), GENERIC_GUIDE].some((guide) => guide.some(({ items }) => items.includes(text)))
