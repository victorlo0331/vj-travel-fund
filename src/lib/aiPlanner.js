// AI 智慧排程與在地顧問：用 Firebase AI Logic（firebase/ai，Gemini Developer API）直接呼叫 Gemini，
// 不需要自己的 Gemini 金鑰或 Cloud Functions。輸出分天的時間軸、錯峰建議（bestTimeTip）與順路私房推薦（hiddenGems）。
// AI 暫時無法使用時，改用 localSchedule 依城市與距離排出初稿。
import { app } from '../firebase.js'
import { countryOf } from './countries.js'
import {
  DEPARTURE_BUFFER,
  arrivalPlan,
  departurePlan,
  defaultGuide,
  flightLabel,
  flightOf,
  cleanBookingText,
  guideOf,
  isMetaItem,
  isValidFlight,
  parseBooking,
  splitDateTime,
  tripDays,
  withFlights,
  toGuideSections,
} from './flights.js'
import {
  MAX_STOP_NAME,
  MAX_STOP_NOTE,
  MAX_STOPS,
  MAX_TIP,
  MAX_TRANSIT_TEXT,
  CHECKOUT_TIME,
  GEM_KINDS,
  PLACE_KINDS,
  dayCountOf,
  luggageTip,
  cityOfDay,
  hasPoint,
  isPendingStayName,
  isPlanItem,
  nearestOrder,
  pendingStayOf,
  newStopId,
  parsePool,
  placesOfDay,
  poolOf,
  stayOfDay,
} from './itinerary.js'

const clip = (text, max) =>
  String(text ?? '')
    .trim()
    .slice(0, max)

// gemini-2.5-flash 已不開放給新專案，依 Google 的建議改用 gemini-3.5-flash-lite
const MODEL = 'gemini-3.5-flash-lite'
const MODES = ['transit', 'driving', 'walking']
export const AI_LOGIC_CONSOLE = 'https://console.firebase.google.com/project/vj-travel-fund/ailogic'
export const APP_CHECK_CONSOLE = 'https://console.firebase.google.com/project/vj-travel-fund/appcheck'

const TIME = { type: 'string', description: '建議抵達時間，24 小時制 HH:MM，例如 08:30' }
// AI 不確定實際轉乘時填這句，請旅客開外部地圖查即時路線
const UNSURE_ROUTE = (map) => `建議點擊右側${map}查看即時地鐵／公車轉乘方案`

// 一段交通：方式、分鐘數與大眾運輸資訊
const TRAVEL = {
  type: 'object',
  properties: {
    mode: { type: 'string', enum: [...MODES, 'none'] },
    minutes: { type: 'integer' },
    transitDetail: {
      type: 'object',
      description: 'mode 為 transit 時才填；其他交通方式全部留空字串。只寫確定真實存在的資訊，嚴禁編造路線、車次、出口或時刻',
      properties: {
        routeSummary: { type: 'string', description: `只寫確定真實存在的交通方式，30 字以內；不確定實際轉乘時一律填「${UNSURE_ROUTE('高德地圖')}」或對應的地圖名稱` },
        scheduleHint: { type: 'string', description: '不確定就留空字串；嚴禁虛構發車時刻、班距或營運時間' },
        paymentGuide: { type: 'string', description: '當地實際通用的支付與購票方式，30 字以內，例如「支付寶／微信出行乘車碼或感應海外信用卡」' },
        fareEstimate: { type: 'string', description: '不確定就留空字串，不要猜測車資' },
      },
      required: ['routeSummary', 'scheduleHint', 'paymentGuide', 'fareEstimate'],
    },
  },
  required: ['mode', 'minutes', 'transitDetail'],
}

const PLACE = {
  type: 'object',
  properties: {
    name: { type: 'string', description: '地點完整名稱；使用者寫的名稱（含括號分店名）原樣保留' },
    kind: { type: 'string', enum: PLACE_KINDS, description: 'luggage 為寄放或領取行李的節點' },
    time: TIME,
    duration: { type: 'integer', description: '建議停留分鐘數' },
    bestTimeTip: { type: 'string', description: '⏰ 最佳錯峰時段與避坑提示，30 字以內，例如「8:30 開門就進，避開 10 點後的團客」' },
    note: { type: 'string', description: '小備註，20 字以內，可為空字串' },
    travelHere: { ...TRAVEL, description: '從前一站到這一站的交通；當天第一站為從住宿出發，落地首日的第一站從抵達機場出發' },
  },
  required: ['name', 'kind', 'time', 'duration', 'bestTimeTip', 'note', 'travelHere'],
}
const GEM = {
  type: 'object',
  properties: {
    name: { type: 'string', description: '真實存在、地圖搜得到的小眾地點或在地老店' },
    kind: { type: 'string', enum: GEM_KINDS },
    reason: { type: 'string', description: '推薦理由與怎麼順路過去，30 字以內，例如「從豫園步行 5 分鐘，在地人吃的生煎」' },
  },
  required: ['name', 'kind', 'reason'],
}

// 入境與通關備忘錄：必備證件與申報、隨身／託運與海關禁忌、落地首站交通與當地必備
const GUIDE_SECTION = {
  type: 'object',
  properties: {
    icon: { type: 'string', description: '一個 emoji，依序為 🛂、🧳、🚇' },
    title: { type: 'string', description: '依序為「必備證件與申報」「隨身／託運與海關禁忌」「落地首站交通與當地必備」' },
    items: { type: 'array', maxItems: 6, items: { type: 'string', description: '一項可勾選的具體提醒，40 字以內' } },
  },
  required: ['icon', 'title', 'items'],
}
const GUIDE_SCHEMA = { type: 'object', properties: { entryGuide: { type: 'array', items: GUIDE_SECTION } }, required: ['entryGuide'] }

// 訂票文字裡的一段航班（時間一律是當地時間）
const FLIGHT = {
  type: 'object',
  properties: {
    no: { type: 'string', description: '航班編號，例如 9C8952；沒有時為空字串' },
    airline: { type: 'string', description: '航空公司中文名稱，例如春秋航空；沒有時為空字串' },
    from: { type: 'string', description: '出發機場：三碼代號＋中文名稱，例如「TPE 臺灣桃園國際機場」' },
    fromTerminal: { type: 'string', description: '出發航廈數字，例如 1；沒有時為空字串' },
    to: { type: 'string', description: '抵達機場：三碼代號＋中文名稱，例如「PVG 上海浦東國際機場」' },
    toTerminal: { type: 'string', description: '抵達航廈數字，例如 2；沒有時為空字串' },
    departDate: { type: 'string', description: '起飛日期 YYYY-MM-DD' },
    departTime: { type: 'string', description: '當地起飛時間 HH:MM（24 小時制）' },
    arriveDate: { type: 'string', description: '抵達日期 YYYY-MM-DD（隔天抵達時要加一天）' },
    arriveTime: { type: 'string', description: '當地抵達時間 HH:MM（24 小時制）' },
  },
  required: ['no', 'airline', 'from', 'fromTerminal', 'to', 'toTerminal', 'departDate', 'departTime', 'arriveDate', 'arriveTime'],
}
const DETECTED_FLIGHTS = {
  type: 'object',
  description: '使用者文字裡的去程與回程航班；沒有航班時所有欄位都是空字串',
  properties: { out: FLIGHT, back: FLIGHT },
  required: ['out', 'back'],
}
const FLIGHTS_SCHEMA = { type: 'object', properties: { detectedFlights: DETECTED_FLIGHTS }, required: ['detectedFlights'] }
const FLIGHT_RULE =
  '從訂票網站或航空公司訂單頁複製的文字常夾帶雜訊，例如「airline logo」、艙等（經濟艙）、機型（空中巴士 A320、波音 737）、飛行時間（2 小時 5 分）、星期，全部忽略；機型不是航班編號。'

// 整趟排程：每一天的城市、住宿、時間軸與私房推薦
const SCHEDULE_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: '一兩句話說明整體動線，繁體中文' },
    days: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          day: { type: 'integer' },
          city: { type: 'string', description: '當天主要城市，繁體中文' },
          stay: {
            type: 'string',
            description: '當晚住宿完整名稱；還沒決定時為「住宿待確認」，有方向時寫在括號內，例如「住宿待確認（預計機場旁邊）」；不需要住宿時為空字串',
          },
          stops: { type: 'array', items: PLACE },
          hiddenGems: { type: 'array', maxItems: 3, items: GEM },
          travelToAirport: {
            ...TRAVEL,
            description: '最後一天且有回程航班時：從最後一站到回程機場的交通；其他天 mode 為 none、minutes 為 0、transitDetail 全部空字串',
          },
        },
        required: ['day', 'city', 'stay', 'stops', 'hiddenGems', 'travelToAirport'],
      },
    },
    entryGuide: { type: 'array', description: '入境與通關備忘錄，固定三組', items: GUIDE_SECTION },
    detectedFlights: DETECTED_FLIGHTS,
  },
  required: ['summary', 'days', 'entryGuide', 'detectedFlights'],
}

// 單日順路最佳化：回傳新的順序（用原本的編號）與每站的時間、錯峰建議
const OPTIMIZE_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: '一句話說明調整重點，繁體中文' },
    order: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          index: { type: 'integer', description: '原本清單中的編號（從 1 開始）' },
          time: TIME,
          duration: { type: 'integer' },
          bestTimeTip: PLACE.properties.bestTimeTip,
        },
        required: ['index', 'time', 'duration', 'bestTimeTip'],
      },
    },
    hiddenGems: { type: 'array', maxItems: 3, items: GEM },
  },
  required: ['summary', 'order', 'hiddenGems'],
}

function tripContext(goal, engine) {
  const country = countryOf(goal.countryCode)
  const cities = goal.cities ?? []
  return [
    `旅程：「${goal.name}」${country ? `，國家：${country.name}` : ''}${cities.length ? `，城市：${cities.join('、')}` : ''}${goal.departureDate ? `，出發日 ${goal.departureDate}` : ''}。`,
    engine === 'amap'
      ? '這是中國行程：交通以地鐵、打車（滴滴）與高鐵為主，時間參考高德地圖；景點常需要提前在公眾號或小程序預約，人潮尖峰多在 10:00～16:00 與假日。'
      : '交通時間參考 Google 地圖，依當地習慣選擇大眾運輸、計程車或步行。',
  ].join('\n')
}

// 航班帶來的頭尾日限制
function flightContext(items) {
  const out = flightOf(items, 'out')
  const back = flightOf(items, 'back')
  const arrival = arrivalPlan(out)
  const departure = departurePlan(back)
  return [
    out ? `去程航班：${flightLabel(out)}${out.toTerminal ? ` T${out.toTerminal}` : ''}，${splitDateTime(out.arrive).date} ${arrival?.arrive ?? ''} 抵達。` : '',
    arrival
      ? `Day 1 入境領行李與進市區後，最早 ${arrival.ready} 才能開始行程；Day 1 的第一站時間不可早於 ${arrival.ready}，並以入住或順路的輕鬆行程為主。`
      : '',
    back
      ? `回程航班：${flightLabel(back)}${back.fromTerminal ? ` T${back.fromTerminal}` : ''}，${splitDateTime(back.depart).date} ${departure?.depart ?? ''} 起飛。`
      : '',
    departure
      ? `最後一天國際線需提前 ${DEPARTURE_BUFFER.checkIn / 60} 小時報到，最晚 ${departure.leave} 出發往機場；最後一天的行程必須在 ${departure.leave} 前結束，不要排超時的景點。`
      : '',
  ]
    .filter(Boolean)
    .join('\n')
}

const RULES = [
  '- 錯峰：每個景點都要給 bestTimeTip，具體說明人潮尖峰、開門時間、光線或夜景最美的時段，並把它排進當天最合適的時間（例如熱門景點排開門時段，夜景排傍晚以後，美食避開正餐尖峰）。',
  '- 順路私房推薦 hiddenGems：每天 2～3 個步行或順路可達的小眾地點、在地老店或避開人潮的拍攝點，必須真實存在，不要與行程中已有的地點重複。',
  '- name 保留使用者寫的完整名稱，包括括號裡的分店名稱；使用者沒寫完整名稱時用地圖搜得到的正式名稱（繁體中文）。不要編造不存在的地點。',
  '- 所有文字使用繁體中文，語氣溫暖簡潔。',
]

// 大眾運輸資訊：嚴格防幻覺，只寫確定真實存在的路線與當地實際通用的支付方式
function transitRules(countryCode) {
  const map = countryCode === 'CN' ? '高德地圖' : 'Google 地圖'
  const payment =
    countryCode === 'CN'
      ? [
          '市區地鐵與公車：「支付寶／微信 → 出行乘車碼」，或支援感應的海外信用卡。',
          '高鐵／火車：「高鐵於 Trip.com／12306 實名購票・刷台胞證進站」。',
        ]
      : countryCode === 'JP'
        ? [
            '地鐵與 JR：Suica／ICOCA 等交通卡（可加進 iPhone 錢包）或感應信用卡進站。',
            '新幹線與特急：寫明需另外買指定席或自由席車票（售票機、App 或綠色窗口）。',
            '公車：交通卡感應或投現，多數後門上車、下車付款。',
          ]
        : ['依當地實際規則寫可照著做的支付方式（交通卡、感應信用卡、乘車 App 或現金），需要另外購票的列車要寫明。']
  return [
    '- 【嚴格防幻覺 Zero-Hallucination】transitDetail 的所有內容必須真實存在：',
    '  · 絕對禁止編造或猜測具體的公車路號、地鐵線號與出口號碼、火車車次編號或虛構發車時刻；不可為了填滿欄位而瞎掰交通資訊。',
    `  · 不確定實際轉乘路線時，routeSummary 必須誠實填寫「${UNSURE_ROUTE(map)}」。`,
    '  · scheduleHint 與 fareEstimate 不確定時一律留空字串。',
    '  · paymentGuide 只寫當地實際通用的支付工具，不編造不存在的票種：',
    ...payment.map((line) => `  · ${line}`),
    '  步行、打車或自駕的段落 transitDetail 全部留空字串。',
  ].join('\n')
}

// 大件行李限制：落地、換飯店與回程日都要先安排寄放行李，不能帶著行李逛景點
function luggageRules(countryCode) {
  return [
    '- 大件行李限制（強制）：帶著大件行李時不可以安排景點、逛街或用餐，寄放或領取行李的節點 kind 一律為 luggage，停留 30～45 分鐘，note 寫順路的寄放建議。',
    '  1. 落地首日：落地後約 60～90 分鐘通關領行李，接著第一站必須是 luggage 節點；入住時間 15:00 前抵達時，name 寫「前往飯店寄放行李（先放行李再出發）」，15:00 後寫「前往飯店辦理入住」。放完行李才排第一個景點。',
    '  2. 換飯店：今天的 stay 與前一天不同時，上午退房後第一站必須是「攜帶行李移動至新飯店寄放」（或寫明車站置物櫃寄放）的 luggage 節點，之後才排景點；跨城市時可先搭高鐵（transport）再寄放。',
    `  3. 回程最後一天：預設 ${CHECKOUT_TIME} 退房。退房到「最晚出發往機場」之間有 2 小時以上空檔時，${CHECKOUT_TIME} 先排「退房並寄放行李（原飯店櫃台或順路交通樞紐置物櫃）」，最後一站排「領取行李並前往機場」，中間才排景點；沒有空檔（早班機）時只排一站「退房攜帶行李前往機場」。`,
    `  4. 寄放建議：${luggageTip(countryCode)}。`,
  ].join('\n')
}

function schedulePrompt({ goal, engine, places, dayCount, items }) {
  const list = places.map(
    (place, index) =>
      `${index + 1}. ${place.kind === 'stay' ? '🏨' : '📍'} ${place.name}${place.pending && place.note ? `（${place.note}）` : ''}${place.city ? `（${place.city}）` : ''}${place.day ? ` [目前在 Day ${place.day}]` : ''}`,
  )
  return [
    '你是 V 與 J 這對情侶的在地旅遊顧問，擅長排出順路、錯峰的分天行程。',
    tripContext(goal, engine),
    flightContext(items),
    list.length ? `想去的地點與住宿（請全部排進行程，住宿放在 stay）：\n${list.join('\n')}` : '',
    dayCount ? `目前規劃了 ${dayCount} 天，除非使用者另外說明，請排成 ${dayCount} 天。` : '依使用者描述的天數排；沒有說明時依地點數量合理安排天數。',
    '規則：',
    '- 自動分天與順路排序：依城市移動與住宿位置編排合理動線（例如 Day 1 上海市區 → Day 2 蘇州一日遊 → Day 3 回上海），同一天不走回頭路，跨城市移動以高鐵為主並在當天行程加一站 kind 為 transport 的車站。',
    '- 每天的 stay 是當晚住宿；同一家連住多晚時每天都寫同一個名稱；使用者說住宿待確認或還沒決定時寫「住宿待確認」，有方向時寫成「住宿待確認（預計機場旁邊）」；住宿只寫在 stay，絕對不要另外排成 stops 裡的行程卡片。一日遊當晚回原本的住宿。',
    `- detectedFlights：使用者的文字裡有航班（訂票資料）時，把去程與回程填進 detectedFlights，沒有就全部留空字串。${FLIGHT_RULE}航班與機場本身不要排成 stops 裡的景點；Day 1 從落地後的可開始時間排起，最後一天在最晚出發往機場的時間前結束。`,
    luggageRules(goal.countryCode),
    '- 使用者只說了類型（例如「想吃生煎」）時，可以推薦具體、真實存在的地點並在 note 註明「推薦」。',
    '- 每天 3～6 站為宜，travelHere 是從前一站到這一站的交通方式與分鐘數（第一站從住宿出發，落地首日從抵達機場出發）。有回程航班時，最後一天的 travelToAirport 寫從最後一站到回程機場的交通。',
    transitRules(goal.countryCode),
    '- entryGuide：依目的地與航班，列出入境與通關備忘錄三組（🛂 必備證件與申報，例如台胞證、Visit Japan Web、入境卡；🧳 隨身／託運與海關禁忌，例如行動電源須隨身且容量標示清楚、中國大陸安檢對 3C 標示的規定、肉類蔬果禁帶；🚇 落地首站交通與當地必備，例如抵達機場的機場快線／磁浮轉乘、支付寶／微信或交通卡準備），每組 3～5 項。旅客從台灣出發。',
    ...RULES,
  ]
    .filter(Boolean)
    .join('\n')
}

function optimizePrompt({ goal, engine, day, city, stay, places, items }) {
  const arrival = day === 1 ? arrivalPlan(flightOf(items, 'out')) : null
  const departure = day === dayCountOf(items) ? departurePlan(flightOf(items, 'back')) : null
  return [
    '你是 V 與 J 這對情侶的在地旅遊顧問。請把下面這一天的行程重新排成最順路、最能避開人潮的順序。',
    tripContext(goal, engine),
    arrival ? `這天搭飛機抵達，最早 ${arrival.ready} 才能開始行程，第一站時間不可早於它。` : '',
    departure ? `這天要搭飛機回程，最晚 ${departure.leave} 要出發往機場，所有行程須在這之前結束。` : '',
    `Day ${day}${city ? `（${city}）` : ''}${stay ? `，當晚住宿：${stay}（從這裡出發、最後回到這裡）` : ''}。`,
    `目前的行程：\n${places.map((place, index) => `${index + 1}. ${place.kind === 'luggage' ? '🧳 ' : ''}${place.name}`).join('\n')}`,
    '規則：',
    '- order 要包含每一個原本的編號剛好一次，依建議的造訪順序排列，並給每站建議抵達時間與停留分鐘數。',
    '- 🧳 是寄放或領取行李的節點，維持在原本的位置（寄放之前帶著大件行李，不能把景點排到寄放之前）。',
    ...RULES,
  ]
    .filter(Boolean)
    .join('\n')
}

const clipTime = (time) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(time ?? '').trim()) ? String(time).trim() : '')
const clipDuration = (minutes) => {
  const value = Math.round(Number(minutes))
  return value >= 10 && value <= 720 ? value : null
}
const cleanGems = (gems) =>
  (Array.isArray(gems) ? gems : [])
    .map((gem) => ({ name: clip(gem?.name, MAX_STOP_NAME), kind: GEM_KINDS.includes(gem?.kind) ? gem.kind : 'spot', reason: clip(gem?.reason, MAX_TIP) }))
    .filter((gem) => gem.name)
    .slice(0, 3)

const cleanGuide = (sections) =>
  toGuideSections(
    (Array.isArray(sections) ? sections : []).slice(0, 4).map((section) => ({ icon: clip(section?.icon, 4), title: section?.title, items: section?.items })),
  )

// 大眾運輸的路線、班距、支付與車資；不是大眾運輸或沒有路線時為 null
function cleanTransit(travel) {
  const detail = travel?.transitDetail
  if (travel?.mode !== 'transit' || !detail) return null
  const transit = {
    route: clip(detail.routeSummary, MAX_TRANSIT_TEXT),
    schedule: clip(detail.scheduleHint, MAX_TRANSIT_TEXT),
    payment: clip(detail.paymentGuide, MAX_TRANSIT_TEXT),
    fare: clip(detail.fareEstimate, 20),
  }
  return transit.route ? Object.fromEntries(Object.entries(transit).filter(([, value]) => value)) : null
}

function cleanSchedule(plan) {
  const days = (Array.isArray(plan?.days) ? plan.days : [])
    .map((day, index) => ({
      day: index + 1,
      city: clip(day?.city, 30),
      stay: clip(day?.stay, MAX_STOP_NAME),
      stops: (Array.isArray(day?.stops) ? day.stops : [])
        .map((stop) => ({
          name: clip(stop?.name, MAX_STOP_NAME),
          kind: PLACE_KINDS.includes(stop?.kind) ? stop.kind : 'spot',
          time: clipTime(stop?.time),
          duration: clipDuration(stop?.duration),
          bestTimeTip: clip(stop?.bestTimeTip, MAX_TIP),
          note: clip(stop?.note, MAX_STOP_NOTE),
          leg: MODES.includes(stop?.travelHere?.mode)
            ? { mode: stop.travelHere.mode, minutes: Math.max(1, Math.round(Number(stop.travelHere.minutes)) || 1), transit: cleanTransit(stop.travelHere) }
            : null,
        }))
        .filter((stop) => stop.name),
      gems: cleanGems(day?.hiddenGems),
      toAirport: MODES.includes(day?.travelToAirport?.mode) ? { mode: day.travelToAirport.mode, transit: cleanTransit(day.travelToAirport) } : null,
    }))
    .filter((day) => day.stops.length || day.stay)
  return { summary: clip(plan?.summary, 200), days, entryGuide: cleanGuide(plan?.entryGuide) }
}

let modelPromise = null

// 延遲載入 firebase/ai，第一次使用時才初始化
function loadModel() {
  modelPromise ??= import('firebase/ai').then(({ getAI, getGenerativeModel, GoogleAIBackend }) => {
    const ai = getAI(app, { backend: new GoogleAIBackend() })
    return (systemInstruction, schema) =>
      getGenerativeModel(ai, {
        model: MODEL,
        systemInstruction,
        generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema },
      })
  })
  return modelPromise.catch((cause) => {
    modelPromise = null
    throw cause
  })
}

// 把錯誤分類成畫面上的提示
function reasonOf(cause) {
  if (cause instanceof SyntaxError) return 'unavailable'
  const message = String(cause?.message ?? '')
  const status = cause?.customErrorData?.status ?? Number(message.match(/\[(\d{3})\s/)?.[1])
  if (cause?.code === 'api-not-enabled' || /SERVICE_DISABLED|has not been used|is disabled/i.test(message)) return 'notready'
  if (status === 401 || /App Check/i.test(message)) return 'appcheck'
  if (status === 404) return 'model'
  if (status === 429 || /quota|RESOURCE_EXHAUSTED/i.test(message)) return 'busy'
  if (status === 403) return 'notready'
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 'offline'
  return cause?.code === 'fetch-error' ? 'offline' : 'unavailable'
}

// 精簡的錯誤代碼，顯示在畫面提示裡方便排查，例如「401 · appCheck/recaptcha-error」
function errorCodeOf(cause) {
  const message = String(cause?.message ?? '')
  const status = cause?.customErrorData?.status ?? Number(message.match(/\[(\d{3})\s/)?.[1])
  return (
    [status || null, cause?.code && cause.code !== 'fetch-error' ? cause.code : null, cause?.detail].filter(Boolean).join(' · ') || cause?.name || 'unknown'
  )
}

// App Check 驗證失敗時找出真正原因（reCAPTCHA 設定、App Check 未登記金鑰…）並印在 console。
// SDK 第一次失敗後只會回報 appCheck/throttled，所以優先使用 firebase.js 記下的第一次錯誤與其 HTTP 狀態。
async function diagnoseAppCheck(cause) {
  try {
    const [{ getToken }, { appCheck, appCheckFailure }] = await Promise.all([import('firebase/app-check'), import('../firebase.js')])
    if (!appCheck) return 'appcheck-not-initialized'
    try {
      const { token } = await getToken(appCheck, false)
      console.error(
        '[App Check] 已取得權杖但被 AI Logic 拒絕：請確認 App Check 登記的網頁應用程式與 reCAPTCHA Enterprise 網站金鑰相符。',
        token ? `（權杖長度 ${token.length}）` : '',
      )
      return 'token-rejected'
    } catch (error) {
      const first = appCheckFailure.error ?? error
      const status = first?.customData?.httpStatus ?? error?.customData?.httpStatus
      console.error('[App Check] 取得權杖失敗：', first?.code, first?.message, first?.customData ?? '', '｜AI 錯誤：', cause?.message)
      return [first?.code ?? error?.code ?? 'token-error', status ? `HTTP ${status}` : ''].filter(Boolean).join(' ')
    }
  } catch (error) {
    console.error('[App Check] 無法診斷：', error)
    return 'diagnose-failed'
  }
}

// ---- 防 429：同一時間只送一個請求、完成後冷卻 3 秒、遇到 429 自動等 3 秒重試一次 ----
export const AI_COOLDOWN_MS = 3000
const RETRY_DELAY_MS = 3000
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// 給畫面用的狀態：busy 為 AI 運算中，coolUntil 之前為冷卻中（按鈕都先停用）
let aiStatus = { busy: false, coolUntil: 0 }
const listeners = new Set()
function setAiStatus(next) {
  aiStatus = next
  for (const listener of listeners) listener()
}
export const getAiStatus = () => aiStatus
export function subscribeAiStatus(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// 所有 AI 請求排成一列依序送出，絕不並發
let queue = Promise.resolve()
function exclusive(task) {
  const job = queue.then(async () => {
    // 排隊中的下一個請求也等冷卻結束，兩次請求之間至少隔 3 秒
    const rest = aiStatus.coolUntil - Date.now()
    if (rest > 0) await sleep(rest)
    setAiStatus({ busy: true, coolUntil: 0 })
    try {
      return await task()
    } finally {
      const coolUntil = Date.now() + AI_COOLDOWN_MS
      setAiStatus({ busy: false, coolUntil })
      setTimeout(() => aiStatus.coolUntil === coolUntil && setAiStatus({ busy: false, coolUntil: 0 }), AI_COOLDOWN_MS)
    }
  })
  queue = job.catch(() => {})
  return job
}

// 去掉多餘的空白與空行，減少送出的 token
const compact = (text) =>
  String(text ?? '')
    .replace(/[ \t\u3000]+/g, ' ')
    .replace(/ *\n[ \n]*/g, '\n')
    .trim()

async function generate(systemInstruction, schema, text) {
  const model = (await loadModel())(compact(systemInstruction), schema)
  const result = await model.generateContent(compact(text))
  return JSON.parse(result.response.text())
}

function askAi(systemInstruction, schema, text) {
  return exclusive(async () => {
    try {
      try {
        return await generate(systemInstruction, schema, text)
      } catch (cause) {
        // 429（請求太頻繁或額度用完）：背景等 3 秒再試一次，仍是 429 才放棄
        if (reasonOf(cause) !== 'busy') throw cause
        console.warn('[AI] 429，3 秒後重試一次', cause?.message)
        await sleep(RETRY_DELAY_MS)
        return await generate(systemInstruction, schema, text)
      }
    } catch (cause) {
      if (!cause.reason) cause.reason = reasonOf(cause)
      if (cause.reason === 'appcheck') cause.detail = await diagnoseAppCheck(cause)
      throw cause
    }
  })
}

function fallbackOf(cause) {
  const errorCode = cause.reason === 'empty' ? null : errorCodeOf(cause)
  console.error('[AI 行程規劃]', cause.reason, errorCode, cause.message)
  return { reason: cause.reason ?? 'offline', errorCode }
}

// 本機初稿：依城市分組，每天最多 4 站並依距離排序，住宿連住該城市的天數
function localSchedule(places, goal, dayCount = 0) {
  const cityOf = (place) => place.city || goal.cities?.[0] || ''
  const cities = [...new Set(places.map(cityOf))]
  const days = []
  for (const city of cities) {
    const group = places.filter((place) => cityOf(place) === city)
    const stays = group.filter((place) => place.kind === 'stay')
    const spots = group.filter((place) => place.kind !== 'stay')
    const count = Math.max(1, Math.ceil(spots.length / 4))
    const ordered = nearestOrder(stays[0], spots)
    for (let index = 0; index < count; index += 1) {
      days.push({
        day: days.length + 1,
        city,
        stay: (stays[Math.min(index, stays.length - 1)] ?? {}).name ?? '',
        stops: ordered
          .slice(index * 4, index * 4 + 4)
          .map((place) => ({ name: place.name, kind: place.kind, time: '', duration: null, bestTimeTip: '', note: place.note ?? '', leg: null })),
        gems: [],
      })
    }
    // 同城市多間住宿時，多出來的也排進最後一天之後的天數
    for (const stay of stays.slice(count)) days.push({ day: days.length + 1, city, stay: stay.name, stops: [], gems: [] })
  }
  // 已經設好的天數（例如依航班建立）比初稿多時補上空白的天，回到第一天的城市與住宿（通常也是回程機場所在）
  while (days.length < dayCount) days.push({ day: days.length + 1, city: days[0]?.city ?? '', stay: days[0]?.stay ?? '', stops: [], gems: [] })
  return { summary: days.length ? `先依城市分成 ${days.length} 天、每天依距離排好順序，之後可以再用「🪄 本日順路最佳化」細調。` : '', days }
}

// AI 回傳的航班 → 行程清單用的格式；日期或時間格式不對的欄位捨棄
const DATE_RE = /^20\d{2}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
function cleanFlight(flight) {
  if (!flight) return null
  const text = (key, max) => clip(flight[key], max)
  const at = (date, time) => (DATE_RE.test(date) && TIME_RE.test(time) ? `${date}T${time}` : '')
  const departDate = text('departDate', 10)
  const result = {
    no: text('no', 10).replace(/\s/g, '').toUpperCase(),
    airline: text('airline', 12),
    from: text('from', 20),
    fromTerminal: text('fromTerminal', 4).replace(/^T/i, ''),
    to: text('to', 20),
    toTerminal: text('toTerminal', 4).replace(/^T/i, ''),
    depart: at(departDate, text('departTime', 5)),
    arrive: at(text('arriveDate', 10) || departDate, text('arriveTime', 5)),
  }
  return isValidFlight(result) ? result : null
}

// 本地解析優先，缺的欄位用 AI 補
function mergeFlight(local, ai) {
  if (!isValidFlight(local)) return ai
  if (!ai) return local
  return { ...ai, ...Object.fromEntries(Object.entries(local).filter(([, value]) => value)) }
}
const mergeFlights = (local, ai) => {
  const out = mergeFlight(local?.out, cleanFlight(ai?.out))
  const back = mergeFlight(local?.back, cleanFlight(ai?.back))
  return out || back ? { out: out ?? null, back: back ?? null } : null
}

// 欄位齊全才算完整（不用再問 AI）
const COMPLETE = ['no', 'from', 'to', 'depart', 'arrive']
const isComplete = (flight) => Boolean(flight && COMPLETE.every((key) => flight[key]))
// 文字裡看得出有回程（有回程標題，或兩個以上的航班編號）
const expectsBack = (text) =>
  /回程|返程|return|inbound/i.test(text) || (cleanBookingText(text).match(/\b(?:[A-Z][A-Z0-9]|[0-9][A-Z])\s?\d{2,4}\b/g) ?? []).length > 1

// 訂票文字 → { out, back, source }：先用本地規則解析，缺欄位時請 Gemini 以結構化 JSON 補齊。
export async function extractFlights(text) {
  const local = parseBooking(text)
  if (isComplete(local.out) && (isComplete(local.back) || !expectsBack(text))) return { ...local, source: 'local' }
  try {
    const result = await askAi(
      ['你負責從訂票文字抽出航班資料，旅客從台灣出發，時間一律是當地時間。', FLIGHT_RULE, '只回傳文字裡真的有的資料，沒有的欄位留空字串，不要猜。'].join('\n'),
      FLIGHTS_SCHEMA,
      cleanBookingText(text),
    )
    const merged = mergeFlights(local, result?.detectedFlights)
    return merged ? { ...merged, source: 'ai' } : { ...local, source: 'local' }
  } catch (cause) {
    fallbackOf(cause)
    return { ...local, source: 'local' }
  }
}

// 排程時只把地點交給靈感池：去掉貼上的訂票文字那幾行（日期、時間、機場、航班編號、雜訊與分段標題）
function withoutBooking(text) {
  return cleanBookingText(text)
    .split('\n')
    .filter(
      (line) =>
        !/^\s*(?:去程|回程|返程|啟程|出發航班|回程航班)\s*$/.test(line) &&
        !/(?:20\d{2}\s*[-/.年]|\d{1,2}\s*月\s*\d{1,2}\s*日)/.test(line) &&
        !/^\s*(?:[01]?\d|2[0-3])[:：][0-5]\d\s*(?:[（(]?\s*\+\s*\d\s*[)）]?)?\s*$/.test(line) &&
        !/(?<![A-Za-z])[A-Z]{3}(?![A-Za-z0-9]).*(?:機場|机场|空港)|(?:國際機場|国际机场)/.test(line) &&
        !/\b(?:[A-Z][A-Z0-9]|[0-9][A-Z])\s?\d{2,4}\b/.test(line) &&
        !/^\s*[\u4e00-\u9fff]{2,6}\s*[-–→]\s*[\u4e00-\u9fff]{2,6}\s*$/.test(line),
    )
    .join('\n')
}

// 整趟排程。places 為目前所有行程項目與待排靈感池，text 為口語需求。
// 回傳 { source: 'ai' | 'local', summary, days, reason?, errorCode? }
// 文字裡有航班時一併回傳 flights（{ out, back }），呼叫端要寫回「航班與入境資訊」。
export async function planSchedule({ text, items }, { goal, engine }) {
  // 先在本地解析貼上的航班，讓 AI 排程時就用這組航班的落地與起飛時間
  const local = parseBooking(text ?? '')
  const localFlights = isValidFlight(local.out) || isValidFlight(local.back) ? local : null
  const planned = localFlights ? withFlights(items, localFlights) : items
  const typed = parsePool(localFlights ? withoutBooking(text) : (text ?? ''), { cities: goal.cities, countryCode: goal.countryCode }).map((place) => ({
    ...place,
    id: newStopId(),
  }))
  const places = [...items.filter((item) => isPlanItem(item) && item.day).sort((a, b) => a.day - b.day), ...poolOf(items)]
  // 還沒有天數時，依航班的去回程日期決定天數
  const dayCount = dayCountOf(planned) || tripDays(flightOf(planned, 'out'), flightOf(planned, 'back'))
  try {
    const raw = await askAi(
      schedulePrompt({ goal, engine, places, dayCount, items: planned }),
      SCHEDULE_SCHEMA,
      // 貼了訂票文字時，先去掉 airline logo、艙等、機型等雜訊再送出
      (localFlights ? cleanBookingText(text) : text)?.trim() || '請把清單裡的地點排成分天行程。',
    )
    const plan = cleanSchedule(raw)
    const flights = mergeFlights(localFlights, raw?.detectedFlights)
    if (plan.days.length === 0) throw Object.assign(new Error('empty'), { reason: 'empty', flights })
    return { source: 'ai', ...plan, flights }
  } catch (cause) {
    return { source: 'local', ...fallbackOf(cause), ...localSchedule([...places, ...typed], goal, dayCount), flights: cause.flights ?? localFlights }
  }
}

// 把排程換成行程項目：沿用同名地點原本的 id 與經緯度；同一家住宿連續出現就合併成連住 N 晚。
// 回傳新的完整 items（沒排進去的待排地點留在靈感池）與每天的私房推薦。
export function applySchedule(items, plan) {
  const sources = items.filter(isPlanItem)
  const used = new Set()
  const reuse = (name, kind) => {
    const key = name.toLowerCase()
    const found = sources.find((item) => !used.has(item.id) && item.name.toLowerCase() === key)
    if (found) used.add(found.id)
    const { day: _, nights: __, time: ___, duration: ____, bestTimeTip: _____, pending: ______, transit: _______, ...base } = found ?? {}
    return { id: newStopId(), ...base, name, kind }
  }
  const next = []
  let lastStay = null
  for (const day of plan.days) {
    next.push({ id: newStopId(), kind: 'day', day: day.day, ...(day.city && { city: day.city }) })
    // 「住宿待確認（預計機場旁邊）」被排成一般行程卡片時，改成當晚的待確認住宿，不重複產生卡片
    const pendingStop = day.stops.find((stop) => isPendingStayName(stop.name))
    const stops = day.stops.filter((stop) => !isPendingStayName(stop.name))
    const stayText = day.stay || pendingStop?.name || ''
    const pending = !stayText || /待確認|待确认|待定|未定/.test(stayText)
    if (stayText && !pending && lastStay && lastStay.name === stayText && lastStay.day + (lastStay.nights ?? 1) === day.day) {
      lastStay.nights = (lastStay.nights ?? 1) + 1
    } else if (stayText) {
      lastStay = pending ? { id: newStopId(), ...pendingStayOf(stayText), day: day.day } : { ...reuse(stayText, 'stay'), day: day.day }
      if (day.city && !lastStay.city) lastStay.city = day.city
      next.push(lastStay)
      if (pending) lastStay = null
    }
    for (const stop of stops) {
      const place = reuse(stop.name, stop.kind)
      next.push({
        ...place,
        day: day.day,
        city: place.city || day.city,
        ...(stop.time && { time: stop.time }),
        ...(stop.duration && { duration: stop.duration }),
        ...(stop.bestTimeTip && { bestTimeTip: stop.bestTimeTip }),
        ...(stop.note && !place.note && { note: stop.note }),
        ...(stop.leg?.transit && { transit: stop.leg.transit }),
      })
    }
  }
  // 交通資訊記下起點（前一站；第一站為當晚住宿，落地首日為去程航班），之後順序變了就不會顯示過時的路線
  const outFlight = flightOf(items, 'out')
  let backFlight = flightOf(items, 'back')
  const lastDay = plan.days.at(-1)?.day
  for (const day of plan.days) {
    const places = placesOfDay(next, day.day)
    const { stay } = stayOfDay(next, day.day)
    const start = day.day === 1 && outFlight ? outFlight.id : stay && !stay.pending ? stay.id : null
    places.forEach((place, index) => {
      if (!place.transit) return
      const from = index === 0 ? start : places[index - 1].id
      if (from) place.transit = { ...place.transit, from }
      else delete place.transit
    })
    // 最後一天往回程機場的交通，存在回程航班上
    const last = places.at(-1) ?? (stay && !stay.pending ? stay : null)
    if (day.day === lastDay && backFlight && last) {
      const { transit: _, ...flight } = backFlight
      backFlight = day.toAirport?.transit ? { ...flight, transit: { ...day.toAirport.transit, from: last.id } } : flight
    }
  }
  const leftovers = sources.filter((item) => !used.has(item.id) && !item.day)
  // 航班保留；AI 有產生入境備忘錄、而且還沒有備忘錄時一併加入（已有的勾選紀錄不覆蓋）
  const meta = items.filter(isMetaItem).map((item) => (backFlight && item.id === backFlight.id ? backFlight : item))
  const guide = !guideOf(items) && plan.entryGuide?.length ? [{ id: newStopId(), kind: 'guide', sections: plan.entryGuide }] : []
  const all = [...meta, ...guide, ...next, ...leftovers]
  return { items: all.slice(0, MAX_STOPS), dropped: Math.max(0, all.length - MAX_STOPS), gems: Object.fromEntries(plan.days.map((day) => [day.day, day.gems])) }
}

// 寄放／領取行李的卡片固定在原本的位置，其他卡片依新的順序填進剩下的位置
function pinLuggage(original, ordered) {
  const byId = new Map(ordered.map((place) => [place.id, place]))
  const rest = ordered.filter((place) => place.kind !== 'luggage')
  return original.map((place) => (place.kind === 'luggage' ? (byId.get(place.id) ?? place) : rest.shift())).filter(Boolean)
}

// 本日順路最佳化：AI 重排當天順序並補上時間與錯峰建議；不能用時依距離從住宿出發排序。
// 回傳 { source, summary, items（整份新的 items）, gems, reason?, errorCode? }
export async function optimizeDay(items, day, { goal, engine }) {
  const places = placesOfDay(items, day)
  const { stay } = stayOfDay(items, day)
  const city = cityOfDay(items, day)
  let ordered
  let summary
  let gems = []
  let fallback = null
  try {
    const result = await askAi(
      optimizePrompt({ goal, engine, day, city, stay: stay?.pending ? '' : stay?.name, places, items }),
      OPTIMIZE_SCHEMA,
      '請排出這一天最順路、避開人潮的順序。',
    )
    const seen = new Set()
    ordered = (Array.isArray(result?.order) ? result.order : []).flatMap((entry) => {
      const place = places[Math.round(Number(entry?.index)) - 1]
      if (!place || seen.has(place.id)) return []
      seen.add(place.id)
      const time = clipTime(entry.time)
      const duration = clipDuration(entry.duration)
      const bestTimeTip = clip(entry.bestTimeTip, MAX_TIP)
      return [{ ...place, ...(time && { time }), ...(duration && { duration }), ...(bestTimeTip && { bestTimeTip }) }]
    })
    if (ordered.length === 0) throw Object.assign(new Error('empty'), { reason: 'empty' })
    ordered.push(...places.filter((place) => !seen.has(place.id)))
    summary = clip(result.summary, 200)
    gems = cleanGems(result.hiddenGems)
  } catch (cause) {
    fallback = fallbackOf(cause)
    ordered = nearestOrder(stay, places)
    const located = places.filter(hasPoint).length
    summary = located > 1 ? `依距離從${stay && hasPoint(stay) ? '住宿' : '第一站'}出發，排成最近的下一站順序。` : '地點還在定位中，定位完成後就能依距離排序。'
  }
  ordered = pinLuggage(places, ordered)
  let index = 0
  const next = items.map((item) => (item.day === day && PLACE_KINDS.includes(item.kind) ? ordered[index++] : item))
  return { source: fallback ? 'local' : 'ai', summary, items: next, gems, ...fallback }
}

// 入境與通關備忘錄：AI 依目的地與航班產生；不能用時改用內建範本。
// 回傳 { source, sections, reason?, errorCode? }
export async function generateEntryGuide(items, { goal, engine }) {
  try {
    const result = await askAi(
      [
        '你是熟悉各國入境規定的旅遊顧問，旅客是從台灣出發的 V 與 J。',
        tripContext(goal, engine),
        flightContext(items),
        '請列出入境與通關備忘錄三組：🛂 必備證件與申報（例如台胞證、Visit Japan Web、入境卡）；🧳 隨身／託運與海關禁忌（例如行動電源須隨身且容量標示清楚、中國大陸安檢對 3C 標示的規定、肉類蔬果禁帶）；🚇 落地首站交通與當地必備（依抵達機場給機場快線、磁浮或地鐵轉乘建議，以及支付寶／微信或交通卡準備）。',
        '每組 3～5 項，每項是一句可勾選的具體提醒，繁體中文、40 字以內。規定可能變動的項目請加上「出發前再確認」。',
      ]
        .filter(Boolean)
        .join('\n'),
      GUIDE_SCHEMA,
      '請產生入境與通關備忘錄。',
    )
    const sections = cleanGuide(result?.entryGuide)
    if (sections.length === 0) throw Object.assign(new Error('empty'), { reason: 'empty' })
    return { source: 'ai', sections }
  } catch (cause) {
    return { source: 'local', ...fallbackOf(cause), sections: defaultGuide(goal.countryCode) }
  }
}

export const FALLBACK_REASONS = {
  notready: 'AI 顧問還沒啟用，先用距離幫你排好初稿 🧭',
  appcheck: 'AI 顧問還差最後一步設定，先用距離幫你排好初稿 🧭',
  model: 'AI 模型暫時無法使用，先用距離幫你排好初稿 🧭',
  busy: '目前使用人數較多，請約 1 分鐘後再試。先用距離幫你排好初稿 🧭',
  offline: 'AI 暫時連不上，先用距離幫你排好初稿 🧭',
  unavailable: 'AI 這次沒有順利完成，先用距離幫你排好初稿 🧭',
  empty: 'AI 沒有找到可以安排的地點，先用距離幫你排好初稿 🧭',
}
