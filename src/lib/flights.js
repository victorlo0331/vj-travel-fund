// 航班與入境管家：去回程航班存在行程清單裡的 { kind: 'flight', dir: 'out' | 'back', ... }，
// 入境與通關備忘錄存在 { kind: 'guide', sections: [{ title, icon, items: [{ id, text, done }] }] }。
// 都不屬於任何一天，也不會出現在待排靈感池。
export const FLIGHT_FIELDS = ['no', 'from', 'fromTerminal', 'to', 'toTerminal', 'depart', 'arrive']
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
export function arrivalPlan(flight) {
  const { time } = splitDateTime(flight?.arrive)
  if (!time) return null
  const landed = addMinutes(time, ARRIVAL_BUFFER.immigration)
  return {
    arrive: time,
    landed,
    ready: addMinutes(landed, ARRIVAL_BUFFER.transfer),
    overnight: toMinutes(time) + ARRIVAL_BUFFER.immigration + ARRIVAL_BUFFER.transfer >= 1440,
  }
}

// 最後一天：起飛時間 − 提前報到 − 往機場車程 = 最晚出發往機場的時間
export function departurePlan(flight) {
  const { time } = splitDateTime(flight?.depart)
  if (!time) return null
  const checkIn = addMinutes(time, -DEPARTURE_BUFFER.checkIn)
  return { depart: time, checkIn, leave: addMinutes(checkIn, -DEPARTURE_BUFFER.transfer) }
}

// 依去回程日期算出旅程天數
export function tripDays(out, back) {
  const start = splitDateTime(out?.arrive || out?.depart).date
  const end = splitDateTime(back?.depart || back?.arrive).date
  if (!start || !end) return 0
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1
  return days >= 1 && days <= 30 ? days : 0
}

export const flightLabel = (flight) => [flight.no, [flight.from, flight.to].filter(Boolean).join(' → ')].filter(Boolean).join(' · ')

// ---- 貼上訂票文字自動填入 ----

// 航班編號：兩碼航空公司代碼＋數字（排除航廈寫法「T1 08」）
const FLIGHT_NO = /\b([A-Z][A-Z0-9]|[0-9][A-Z])\s?(\d{2,4})\b/g
const AIRPORT = /\b([A-Z]{3})\b(?:\s*(?:T|航廈|航站樓|第)\s*(\d)(?!\d))?|([\u4e00-\u9fff]{2,8}機場)(?:\s*(?:T|第)\s*(\d)(?!\d))?/g
const DATE = /(20\d{2})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})|(\d{1,2})\s*月\s*(\d{1,2})\s*日/g
const TIME = /(?<![\d:])([01]?\d|2[0-3])[:：]([0-5]\d)(?![\d:])/g
const IGNORE_CODES = new Set(['THE', 'AND', 'PNR', 'PDF', 'TWD', 'NTD', 'CNY', 'RMB', 'USD', 'JPY', 'HKD', 'KRW', 'THB', 'EUR'])

const pad = (value) => String(value).padStart(2, '0')

function flightNumbers(text) {
  return [...text.matchAll(FLIGHT_NO)].filter((match) => !/^T\d$/.test(match[1]) && !/^\d+$/.test(match[1]))
}

// 每段航班依序抓：航班編號、出發／抵達機場、日期與起降時間。只抓得到部分欄位時，其餘留空讓使用者補。
export function parseBooking(text, year = new Date().getFullYear()) {
  const numbers = flightNumbers(text)
  // 以航班編號切段；一段裡的日期若在編號前面（例如「去程 2027/03/12 CI501」）也算進來
  const starts = numbers.length ? numbers.map((match) => match.index) : [0]
  const segments = starts.flatMap((start, index) => {
    const begin = (at) => Math.max(text.lastIndexOf('\n', at) + 1, 0)
    // 前後航班在不同行時以行為界（日期常寫在航班編號前面），同一行時以航班編號為界
    const from = index === 0 ? 0 : begin(start) > starts[index - 1] ? begin(start) : start
    const next = starts[index + 1]
    const part = text.slice(from, next === undefined ? text.length : begin(next) > start ? begin(next) : next)
    const airports = [...part.matchAll(AIRPORT)]
      .map((match) => ({ code: match[1] && !IGNORE_CODES.has(match[1]) ? match[1] : (match[3] ?? ''), terminal: match[2] ?? match[4] ?? '' }))
      .filter((airport) => airport.code)
    const dates = [...part.matchAll(DATE)].map((match) =>
      match[1] ? `${match[1]}-${pad(match[2])}-${pad(match[3])}` : `${year}-${pad(match[4])}-${pad(match[5])}`,
    )
    const times = [...part.matchAll(TIME)].map((match) => `${pad(match[1])}:${match[2]}`)
    const no = numbers[index] ? `${numbers[index][1]}${numbers[index][2]}` : ''
    if (!no && !airports.length && !times.length) return []
    const date = dates[0] ?? ''
    const arriveDate = dates[1] ?? date
    return [
      {
        no,
        from: airports[0]?.code ?? '',
        fromTerminal: airports[0]?.terminal ?? '',
        to: airports[1]?.code ?? '',
        toTerminal: airports[1]?.terminal ?? '',
        depart: date && times[0] ? `${date}T${times[0]}` : '',
        arrive: arriveDate && times[1] ? `${arriveDate}T${times[1]}` : '',
      },
    ]
  })
  return { out: segments[0] ?? null, back: segments.length > 1 ? segments.at(-1) : null }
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
