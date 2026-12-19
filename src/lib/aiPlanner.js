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
  addMinutes,
  timeToMinutes,
  tripDays,
  tripDateOf,
  withFlights,
  toGuideSections,
} from './flights.js'
import {
  MAX_ADDRESS,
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
  routeOrder,
  estimateLeg,
  isAirportStop,
  isLuggagePickup,
  pendingStayOf,
  newStopId,
  parsePool,
  placesOfDay,
  poolOf,
  stayOfDay,
  TIMING_KINDS,
  cleanTiming,
  formatRange,
  isoDate,
  pinLuggage,
  timeAwareOrder,
  timingStale,
  weekdayOf,
} from './itinerary.js'
import {
  alignRequests,
  describeRequests,
  isPlaceholderStop,
  isRequestPhrase,
  normalizeRequest,
  parseRequests,
  scheduleHighlights,
  stripIntent,
} from './requests.js'

const clip = (text, max) =>
  String(text ?? '')
    .trim()
    .slice(0, max)

// gemini-2.5-flash 已不開放給新專案，依 Google 的建議改用 gemini-3.5-flash-lite
// 模型降級鏈：預設用最省額度的 flash-lite；模型下架（404）或伺服器過載（5xx）時改用下一個
const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.6-flash']
let modelIndex = 0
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

// 已查過的網路評價時段，寫進提示詞：「【時段（網路評價）最佳 9:00-10:30；人少 …；避開 …；公休 週一】」
function timingText(timing) {
  if (!timing) return ''
  const parts = [
    timing.best && `最佳 ${formatRange(timing.best)}`,
    timing.quiet && `人少 ${formatRange(timing.quiet)}`,
    timing.avoid?.length && `避開 ${timing.avoid.map(formatRange).join('、')}`,
    timing.closed?.length && `公休 ${timing.closed.join('、')}`,
  ].filter(Boolean)
  return parts.length ? ` 【時段（${timing.grounded ? '網路評價' : 'AI 推測'}）${parts.join('；')}】` : ''
}
const TIMING_RULE =
  '- 標有【時段】的站點：抵達時間盡量落在「最佳」或「人少」區間、避開「避開」區間；遇到公休日的站點改排到其他天，沒辦法時在 summary 提醒。時段只是排序參考，仍要兼顧順路。'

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

function schedulePrompt({ goal, engine, places, dayCount, items, requests = [] }) {
  const list = places.map(
    (place, index) =>
      `${index + 1}. ${place.kind === 'stay' ? '🏨' : '📍'} ${place.name}${place.pending && place.note ? `（${place.note}）` : ''}${place.city ? `（${place.city}）` : ''}${place.day ? ` [目前在 Day ${place.day}]` : ''}${timingText(place.timing)}`,
  )
  const timed = places.some((place) => timingText(place.timing))
  return [
    '你是 V 與 J 這對情侶的在地旅遊顧問，擅長排出順路、錯峰的分天行程。',
    tripContext(goal, engine),
    flightContext(items),
    list.length ? `想去的地點與住宿（請全部排進行程，住宿放在 stay）：\n${list.join('\n')}` : '',
    dayCount ? `目前規劃了 ${dayCount} 天，除非使用者另外說明，請排成 ${dayCount} 天。` : '依使用者描述的天數排；沒有說明時依地點數量合理安排天數。',
    '【最高優先】使用者訊息裡的口語需求必須逐條落實到 days[].stops 的時間軸，不可只寫在 note、summary 或 hiddenGems：',
    '- 口語與錯字容錯：「低一天／底一天／地一天／弟一天」＝第一天（Day 1），「隔天」＝Day 2，「最後一天／回程那天」＝最後一天；「晚紹／晚上／晚餐／晚飯」＝晚間用餐時段（約 18:30～20:00）；「下午茶」＝約 15:00～16:30；「早午餐」＝約 10:00～11:30；「宵夜」＝約 21:00 以後；「特色美食／在地美食」＝當地具代表性的餐廳或小吃；「好吃的」＝評價好的人氣店家。',
    '- 使用者指定某天某時段要吃東西時，那一天的 stops 必須有一站 kind 為 food、time 落在該時段，name 寫該城市真實存在、具代表性的店家，note 寫「依需求安排：」加上推薦理由；不確定具體店名時 name 寫「{城市}特色晚餐（待選店家）」這類名稱，不可編造不存在的店。',
    requests.length ? `已整理的用餐需求清單（每條都要對應一站）：\n${describeRequests(requests).join('\n')}` : '',
    '- summary 要說明每條需求排在哪一天、幾點、哪一站。',
    '規則：',
    '- 自動分天與順路排序：依城市移動與住宿位置編排合理動線（例如 Day 1 上海市區 → Day 2 蘇州一日遊 → Day 3 回上海），同一天不走回頭路，跨城市移動以高鐵為主並在當天行程加一站 kind 為 transport 的車站。',
    '- 每天的 stay 是當晚住宿；同一家連住多晚時每天都寫同一個名稱；使用者說住宿待確認或還沒決定時寫「住宿待確認」，有方向時寫成「住宿待確認（預計機場旁邊）」；住宿只寫在 stay，絕對不要另外排成 stops 裡的行程卡片。一日遊當晚回原本的住宿。',
    `- detectedFlights：使用者的文字裡有航班（訂票資料）時，把去程與回程填進 detectedFlights，沒有就全部留空字串。${FLIGHT_RULE}航班與機場本身不要排成 stops 裡的景點；Day 1 從落地後的可開始時間排起，最後一天在最晚出發往機場的時間前結束。`,
    luggageRules(goal.countryCode),
    '- 使用者只說了類型（例如「想吃生煎」）時，可以推薦具體、真實存在的地點並在 note 註明「推薦」。',
    '- 每天 3～6 站為宜，travelHere 是從前一站到這一站的交通方式與分鐘數（第一站從住宿出發，落地首日從抵達機場出發）。有回程航班時，最後一天的 travelToAirport 寫從最後一站到回程機場的交通。',
    timed ? TIMING_RULE : '',
    timed && tripDateOf(items, 1, goal.departureDate)
      ? `- Day 1 的日期是 ${tripDateOf(items, 1, goal.departureDate)}（${weekdayOf(tripDateOf(items, 1, goal.departureDate))}），之後每天加一天，判斷公休日時以此為準。`
      : '',
    transitRules(goal.countryCode),
    '- entryGuide：依目的地與航班，列出入境與通關備忘錄三組（🛂 必備證件與申報，例如台胞證、Visit Japan Web、入境卡；🧳 隨身／託運與海關禁忌，例如行動電源須隨身且容量標示清楚、中國大陸安檢對 3C 標示的規定、肉類蔬果禁帶；🚇 落地首站交通與當地必備，例如抵達機場的機場快線／磁浮轉乘、支付寶／微信或交通卡準備），每組 3～5 項。旅客從台灣出發。',
    ...RULES,
  ]
    .filter(Boolean)
    .join('\n')
}

function optimizePrompt({ goal, engine, day, city, stay, places, items, date }) {
  const arrival = day === 1 ? arrivalPlan(flightOf(items, 'out')) : null
  const departure = day === dayCountOf(items) ? departurePlan(flightOf(items, 'back')) : null
  const timed = places.some((place) => timingText(place.timing))
  return [
    '你是 V 與 J 這對情侶的在地旅遊顧問。請把下面這一天的行程重新排成最順路、最能避開人潮的順序。',
    tripContext(goal, engine),
    arrival ? `這天搭飛機抵達，最早 ${arrival.ready} 才能開始行程，第一站時間不可早於它。` : '',
    departure ? `這天要搭飛機回程，最晚 ${departure.leave} 要出發往機場，所有行程須在這之前結束。` : '',
    `Day ${day}${date ? `（${date} ${weekdayOf(date)}）` : ''}${city ? `（${city}）` : ''}${stay ? `，當晚住宿：${stay}（從這裡出發、最後回到這裡）` : ''}。`,
    `目前的行程：\n${places.map((place, index) => `${index + 1}. ${place.kind === 'luggage' ? '🧳 ' : ''}${place.name}${timingText(place.timing)}`).join('\n')}`,
    '規則：',
    '- order 要包含每一個原本的編號剛好一次，依建議的造訪順序排列，並給每站建議抵達時間與停留分鐘數。',
    '- 🧳 是寄放或領取行李的節點，維持在原本的位置（寄放之前帶著大件行李，不能把景點排到寄放之前）。',
    timed ? TIMING_RULE.replace('改排到其他天，沒辦法時', '無法改天，') : '',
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

// 延遲載入 firebase/ai，第一次使用時才初始化。
// 兩種模型：JSON 模型（responseJsonSchema）與連網模型（tools: googleSearch，不設 JSON schema）。
// 兩者不可放在同一個請求：同時開啟時 JSON 的開頭可能被截斷，所以連網模型改輸出逐行文字、在本地解析。
function loadModel() {
  modelPromise ??= import('firebase/ai').then(({ getAI, getGenerativeModel, GoogleAIBackend }) => {
    const ai = getAI(app, { backend: new GoogleAIBackend() })
    return (model, systemInstruction, schema, { search = false, url = false } = {}) =>
      getGenerativeModel(
        ai,
        search
          ? { model, systemInstruction, tools: [{ googleSearch: {} }] }
          : url
            ? { model, systemInstruction, tools: [{ urlContext: {} }] }
            : { model, systemInstruction, generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema } },
      )
  })
  return modelPromise.catch((cause) => {
    modelPromise = null
    throw cause
  })
}

// 把錯誤分類成畫面上的提示
function reasonOf(cause) {
  if (cause instanceof SyntaxError) return 'parse'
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

// ---- 防 429 ----
// 1. 同一時間只允許一個 AI 請求（多的直接拒絕，不排隊重送），完成後冷卻 3 秒
// 2. 相同的提示（目的地、天數、需求文字、景點清單都一樣）直接用這台裝置的快取，不再消耗配額
// 3. 收到 429 不自動重試（重試只會再燒一次額度），改冷卻 60 秒；連續兩次 429 視為今日免費額度可能用完，冷卻 10 分鐘
//    冷卻期間的請求不送出，直接退回距離初稿；冷卻記在 localStorage，重新整理也不會解除
export const AI_COOLDOWN_MS = 3000
export const RATE_LIMIT_MS = 60_000
export const QUOTA_LIMIT_MS = 10 * 60_000
const QUOTA_STRIKES = 2
const STRIKE_RESET_MS = 15 * 60_000
const PENALTY_KEY = 'vj_ai_penalty'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function readPenalty() {
  try {
    const saved = JSON.parse(localStorage.getItem(PENALTY_KEY) ?? 'null')
    const until = Number(saved?.until) || 0
    if (Date.now() - until > STRIKE_RESET_MS) return { penaltyUntil: 0, strikes: 0 }
    return { penaltyUntil: until, strikes: Number(saved?.strikes) || 0 }
  } catch {
    return { penaltyUntil: 0, strikes: 0 }
  }
}

// 給畫面用的狀態：busy 為 AI 運算中，coolUntil 之前為短冷卻，penaltyUntil 之前為 429 冷卻（strikes 為連續 429 次數）
let aiStatus = { busy: false, coolUntil: 0, ...readPenalty() }
const listeners = new Set()
function setAiStatus(patch) {
  aiStatus = { ...aiStatus, ...patch }
  for (const listener of listeners) listener()
}
export const getAiStatus = () => aiStatus
export function subscribeAiStatus(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function setPenalty(strikes, until) {
  setAiStatus({ strikes, penaltyUntil: until })
  try {
    if (strikes) localStorage.setItem(PENALTY_KEY, JSON.stringify({ strikes, until }))
    else localStorage.removeItem(PENALTY_KEY)
  } catch {
    // 無痕模式寫不進 localStorage 時只記在記憶體
  }
}

const blocked = (reason, code) => Object.assign(new Error(code), { reason, code, local: true })

// 請求鎖：進行中就拒絕新的請求；冷卻中不送出
let running = false
async function exclusive(task) {
  if (running) throw blocked('locked', 'ai-in-progress')
  if (aiStatus.penaltyUntil > Date.now()) throw blocked(aiStatus.strikes >= QUOTA_STRIKES ? 'quota' : 'busy', 'cooldown')
  running = true
  setAiStatus({ busy: true })
  try {
    const rest = aiStatus.coolUntil - Date.now()
    if (rest > 0) await sleep(rest)
    const result = await task()
    if (aiStatus.strikes) setPenalty(0, 0)
    return result
  } catch (cause) {
    if (reasonOf(cause) === 'busy') {
      // 上一次冷卻結束超過 15 分鐘才又遇到 429，不算「連續」，從第一次重新計算
      const fresh = aiStatus.penaltyUntil && Date.now() - aiStatus.penaltyUntil > STRIKE_RESET_MS
      const strikes = (fresh ? 0 : aiStatus.strikes) + 1
      setPenalty(strikes, Date.now() + (strikes >= QUOTA_STRIKES ? QUOTA_LIMIT_MS : RATE_LIMIT_MS))
      cause.reason = strikes >= QUOTA_STRIKES ? 'quota' : 'busy'
    }
    throw cause
  } finally {
    running = false
    const coolUntil = Date.now() + AI_COOLDOWN_MS
    setAiStatus({ busy: false, coolUntil })
    setTimeout(() => aiStatus.coolUntil === coolUntil && setAiStatus({ coolUntil: 0 }), AI_COOLDOWN_MS)
  }
}

// ---- 結果快取：同一組提示的成功結果存在這台裝置 ----
// 排程類（最多 12 筆、7 天）；美食推薦（城市＋分類＋當天主要景點，最多 40 筆、30 天）
const DAY_MS = 24 * 60 * 60 * 1000
const CACHES = {
  plan: { key: 'vj_ai_cache', max: 12, ttl: 7 * DAY_MS },
  food: { key: 'vj_food_cache', max: 40, ttl: 30 * DAY_MS },
  // 網路評價時段：鍵為「城市｜名稱」，一個地點一筆
  timing: { key: 'vj_timing_cache', max: 200, ttl: 30 * DAY_MS },
}

// 53 位元的字串雜湊（cyrb53），當作快取鍵
function hashOf(text) {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    h1 = Math.imul(h1 ^ code, 2654435761)
    h2 = Math.imul(h2 ^ code, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

function readCache(store) {
  try {
    const entries = JSON.parse(localStorage.getItem(store.key) ?? '[]')
    return Array.isArray(entries) ? entries.filter((entry) => Date.now() - entry.at < store.ttl) : []
  } catch {
    return []
  }
}

const writeCache = (store, key, data) => writeEntries(store, [[key, data]])

// 一次寫入多筆 [key, data]（新的排在最前面，超過上限時捨棄最舊的）
function writeEntries(store, pairs) {
  const keys = new Set(pairs.map(([key]) => key))
  const entries = [...pairs.map(([key, data]) => ({ key, at: Date.now(), data })), ...readCache(store).filter((entry) => !keys.has(entry.key))]
  for (let count = Math.min(entries.length, store.max); count > 0; count -= 1) {
    try {
      return localStorage.setItem(store.key, JSON.stringify(entries.slice(0, count)))
    } catch {
      // 空間不足：少存幾筆再試
    }
  }
}

// 去掉多餘的空白與空行，減少送出的 token
const compact = (text) =>
  String(text ?? '')
    .replace(/[ \t\u3000]+/g, ' ')
    .replace(/ *\n[ \n]*/g, '\n')
    .trim()

const statusOf = (cause) => cause?.customErrorData?.status ?? Number(String(cause?.message ?? '').match(/\[(\d{3})\s/)?.[1])

// search 為 false 時回傳解析好的 JSON；為 true 時以 Google 搜尋連網，回傳 { text, grounding }（grounding 為 groundingMetadata，沒有實際搜尋時為 null）
// url 為 true 時以 URL context 讀取訊息裡的網址，回傳 { text, urlMeta }（urlMeta 為 urlContextMetadata）
// images 為 [{ mimeType, data(base64) }]：與文字一起送出（看圖整理行程截圖）
async function generate(systemInstruction, schema, text, { search = false, url = false, images = [] } = {}) {
  const factory = await loadModel()
  for (let index = modelIndex; ; index += 1) {
    try {
      const result = await factory(MODELS[index], compact(systemInstruction), search || url ? null : schema, { search, url }).generateContent(
        images.length ? [...images.map((inlineData) => ({ inlineData })), { text: compact(text) }] : compact(text),
      )
      if (url) return { text: result.response.text(), urlMeta: result.response.candidates?.[0]?.urlContextMetadata ?? null }
      if (!search) return JSON.parse(result.response.text())
      return { text: result.response.text(), grounding: result.response.candidates?.[0]?.groundingMetadata ?? null }
    } catch (cause) {
      const status = statusOf(cause)
      // 429 不換模型（交給冷卻機制）；只有模型不存在或伺服器過載才降級到下一個
      if (index >= MODELS.length - 1 || !(status === 404 || status >= 500)) throw cause
      console.warn(`[AI] ${MODELS[index]} 無法使用（${status}），改用 ${MODELS[index + 1]}`)
      if (status === 404) modelIndex = index + 1
    }
  }
}

// 回傳 { data, cached }：命中快取時不送出請求
async function askAi(systemInstruction, schema, text, { cache = 'plan' } = {}) {
  const store = CACHES[cache]
  const key = hashOf([compact(systemInstruction), JSON.stringify(schema), compact(text)].join('\u0000'))
  const hit = readCache(store).find((entry) => entry.key === key)
  if (hit) return { data: hit.data, cached: true }
  const data = await guarded(() => generate(systemInstruction, schema, text))
  writeCache(store, key, data)
  return { data, cached: false }
}

// 經過同一把請求鎖與 429 冷卻，失敗時把錯誤分類成畫面上的原因
async function guarded(task) {
  try {
    return await exclusive(task)
  } catch (cause) {
    if (!cause.reason) cause.reason = reasonOf(cause)
    if (cause.reason === 'appcheck') cause.detail = await diagnoseAppCheck(cause)
    throw cause
  }
}

function fallbackOf(cause) {
  const errorCode = cause.reason === 'empty' ? null : cause.local ? cause.code : errorCodeOf(cause)
  console.error('[AI 行程規劃]', cause.reason, errorCode, cause.message)
  return { reason: cause.reason ?? 'offline', errorCode }
}

// ---- 距離初稿：AI 不能用時的保底排程，本身就要能直接用 ----
const PER_DAY = 4
const DAY_START = '09:30'
const LATEST_START = '22:30'
const DEFAULT_STAY = { spot: 90, food: 60, luggage: 30 }
const isLuggage = (place) => place.kind === 'luggage'

// 把一條順路的路線切成 count 段，每段站數盡量平均（相鄰的站留在同一天）
function chunk(list, count) {
  const size = list.length / count
  return Array.from({ length: count }, (_, index) => list.slice(Math.round(index * size), Math.round((index + 1) * size)))
}

// 補上抵達時間與停留：從住宿（落地首日從可開始行程的時間）出發，依路網估算累加交通與停留
function timed(stops, start, from) {
  let clock = start
  let previous = from
  return stops.map((place) => {
    const leg = previous ? estimateLeg(previous, place, 'transit') : null
    const travel = previous ? (leg ? leg.minutes : 20) : 0
    const raw = clock && addMinutes(clock, travel)
    const time = raw && timeToMinutes(raw) <= timeToMinutes(LATEST_START) && timeToMinutes(raw) >= timeToMinutes(clock) ? roundUp(raw) : ''
    const duration = place.duration ?? DEFAULT_STAY[place.kind] ?? null
    clock = time && addMinutes(time, duration ?? 0)
    previous = place
    return {
      name: place.name,
      kind: place.kind,
      time,
      duration,
      bestTimeTip: place.bestTimeTip ?? '',
      note: place.note ?? '',
      leg: null,
    }
  })
}
const roundUp = (time) => addMinutes(time, (5 - (timeToMinutes(time) % 5)) % 5)

// 本機初稿：
// - 依城市（照原本行程出現的順序）分組，每個城市的景點用 routeOrder 串成一條順路路線再平均切成幾天，每天再從當晚住宿重新排順路
// - 已設定的天數比需要的多時，把多出的天數分給每天最滿的城市，讓每天輕鬆一點
// - 機場交通：排在第一天的放在當天最前面，其餘放在最後一天最後面；寄放行李放在當天一開始，領取行李放在當天最後（機場之前）
// - 依路網估算補上抵達時間與停留，保留原本的錯峰提示與備註
function localSchedule(places, goal, dayCount = 0, items = []) {
  const cityOf = (place) => place.city || goal.cities?.[0] || ''
  const special = (place) => isLuggage(place) || isAirportStop(place)
  const normal = places.filter((place) => !special(place))
  const groups = [...new Set(normal.map(cityOf))].map((city) => {
    const group = normal.filter((place) => cityOf(place) === city)
    const stays = group.filter((place) => place.kind === 'stay')
    const spots = group.filter((place) => place.kind !== 'stay')
    return { city, stays, spots, days: Math.max(1, Math.ceil(spots.length / PER_DAY), stays.length) }
  })
  // 多出的天數：先分給每天站數最多的城市（每天超過 2 站才分），其餘補在最後回到第一個城市（通常也是回程機場所在）
  let total = groups.reduce((sum, group) => sum + group.days, 0)
  while (total < dayCount) {
    const busiest = groups.reduce((best, group) => (!best || group.spots.length / group.days > best.spots.length / best.days ? group : best), null)
    if (!busiest || busiest.spots.length / busiest.days <= 2) break
    busiest.days += 1
    total += 1
  }
  const days = []
  for (const { city, stays, spots, days: count } of groups) {
    const route = routeOrder(stays[0], spots)
    chunk(route, count).forEach((part, index) => {
      const stay = stays[Math.min(index, stays.length - 1)] ?? null
      days.push({ day: days.length + 1, city, stayPlace: stay, stops: routeOrder(stay, part) })
    })
  }
  while (days.length < dayCount) days.push({ day: days.length + 1, city: days[0]?.city ?? '', stayPlace: days[0]?.stayPlace ?? null, stops: [] })
  if (!days.length && places.some(special)) days.push({ day: 1, city: goal.cities?.[0] ?? '', stayPlace: null, stops: [] })

  // 機場與行李卡片放回合理的位置
  const last = days.length
  const dayOf = (place, fallback) => (place.day >= 1 && place.day <= last ? place.day : fallback)
  const lists = days.map(() => ({ arrive: [], drop: [], pickup: [], leave: [] }))
  for (const place of places.filter(special)) {
    if (isAirportStop(place)) {
      const day = dayOf(place, last)
      lists[day - 1][day === 1 && last > 1 ? 'arrive' : 'leave'].push(place)
    } else if (isLuggagePickup(place)) lists[dayOf(place, last) - 1].pickup.push(place)
    else lists[dayOf(place, 1) - 1].drop.push(place)
  }

  const outFlight = flightOf(items, 'out')
  const arrival = arrivalPlan(outFlight)
  return {
    summary: days.length
      ? `先依城市分成 ${days.length} 天，每天從住宿出發串成最順路的順序，並依路網估算補上時間；之後可以再用「🪄 本日順路最佳化」細調。`
      : '',
    days: days.map(({ day, city, stayPlace, stops }) => {
      const { arrive, drop, pickup, leave } = lists[day - 1]
      const start = day === 1 && arrival ? (arrival.overnight ? '' : arrival.ready) : DAY_START
      return {
        day,
        city,
        stay: stayPlace?.name ?? '',
        stops: timed([...arrive, ...drop, ...stops, ...pickup, ...leave], start, day === 1 && arrival ? null : stayPlace),
        gems: [],
      }
    }),
  }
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
    const { data: result, cached } = await askAi(
      ['你負責從訂票文字抽出航班資料，旅客從台灣出發，時間一律是當地時間。', FLIGHT_RULE, '只回傳文字裡真的有的資料，沒有的欄位留空字串，不要猜。'].join('\n'),
      FLIGHTS_SCHEMA,
      cleanBookingText(text),
    )
    const merged = mergeFlights(local, result?.detectedFlights)
    return merged ? { ...merged, source: 'ai', cached } : { ...local, source: 'local' }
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
  // 口語需求（第幾天、下午茶、晚上特色美食…）；距離初稿時只把看起來像地點的片段當成行程卡片
  const requests = parseRequests(localFlights ? withoutBooking(text) : (text ?? ''))
  const typed = parsePool(localFlights ? withoutBooking(text) : (text ?? ''), { cities: goal.cities, countryCode: goal.countryCode })
    .filter((place) => !isRequestPhrase(place.name))
    .map((place) => ({ ...place, name: stripIntent(place.name) || place.name, id: newStopId() }))
    .filter((place) => place.name.length >= 2)
  const places = [...items.filter((item) => isPlanItem(item) && item.day).sort((a, b) => a.day - b.day), ...poolOf(items)]
  // 還沒有天數時，依航班的去回程日期決定天數
  const dayCount = dayCountOf(planned) || tripDays(flightOf(planned, 'out'), flightOf(planned, 'back'))
  try {
    const { data: raw, cached } = await askAi(
      schedulePrompt({ goal, engine, places, dayCount, items: planned, requests }),
      SCHEDULE_SCHEMA,
      userMessage(localFlights ? cleanBookingText(text) : text),
    )
    const plan = cleanSchedule(raw)
    const flights = mergeFlights(localFlights, raw?.detectedFlights)
    if (plan.days.length === 0) throw Object.assign(new Error('empty'), { reason: 'empty', flights })
    return { source: 'ai', cached, ...withRequests(plan, requests), flights }
  } catch (cause) {
    const draft = localSchedule([...places, ...typed], goal, dayCount, planned)
    return { source: 'local', ...fallbackOf(cause), ...withRequests(draft, requests), flights: cause.flights ?? localFlights }
  }
}

// 送給 AI 的使用者訊息：有錯字時附上校正後的版本
function userMessage(text) {
  const raw = String(text ?? '').trim()
  if (!raw) return '請把清單裡的地點排成分天行程。'
  const fixed = normalizeRequest(raw)
  return fixed === raw ? raw : `${raw}\n\n（錯字校正後：${fixed}）`
}

// 逐條對齊口語需求：漏排的用餐時段補上待選店家卡片，並產生「本次排程重點」
function withRequests(plan, requests) {
  const { days, checks } = alignRequests(plan.days, requests)
  return { ...plan, days, checks, highlights: scheduleHighlights(days, checks) }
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

// 本日順路最佳化：AI 重排當天順序並補上時間與錯峰建議（帶入各站的網路評價時段）；
// 不能用時以 timeAwareOrder 兼顧距離與時段排序，並補上推算出的抵達時間。
// 回傳 { source, summary, items（整份新的 items）, gems, reason?, errorCode? }
export async function optimizeDay(items, day, { goal, engine, mode }) {
  const places = placesOfDay(items, day)
  const { stay } = stayOfDay(items, day)
  const city = cityOfDay(items, day)
  const date = tripDateOf(items, day, goal.departureDate)
  let ordered
  let summary
  let gems = []
  let fallback = null
  let cached = false
  try {
    const answer = await askAi(
      optimizePrompt({ goal, engine, day, city, stay: stay?.pending ? '' : stay?.name, places, items, date }),
      OPTIMIZE_SCHEMA,
      '請排出這一天最順路、避開人潮的順序。',
    )
    const result = answer.data
    cached = answer.cached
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
    const arrival = day === 1 ? arrivalPlan(flightOf(items, 'out')) : null
    const startTime = arrival ? (arrival.overnight ? '' : arrival.ready) : DAY_START
    const timed = places.some((place) => place.timing && (place.timing.best || place.timing.avoid?.length || place.timing.closed?.length))
    ordered = timeAwareOrder(stay?.pending ? null : stay, places, { mode, startTime: startTime || DAY_START, date })
    // 落地已經過午夜時不推算時間，保留原本的時間
    if (arrival?.overnight) {
      const original = new Map(places.map((place) => [place.id, place.time]))
      ordered = ordered.map((place) => ({ ...place, time: original.get(place.id) }))
    }
    const located = places.filter(hasPoint).length
    const from = stay && hasPoint(stay) ? '住宿' : '第一站'
    summary =
      located > 1
        ? timed
          ? `依距離與網路評價時段從${from}出發排序（避開人多與公休時段），並推算好抵達時間。`
          : `依距離從${from}出發，排成最順路的順序，並推算好抵達時間。`
        : '地點還在定位中，定位完成後就能依距離排序。'
  }
  ordered = pinLuggage(places, ordered)
  const fromCache = !fallback && cached
  let index = 0
  const next = items.map((item) => (item.day === day && PLACE_KINDS.includes(item.kind) ? ordered[index++] : item))
  return { source: fallback ? 'local' : 'ai', cached: fromCache, summary, items: next, gems, ...fallback }
}

// 入境與通關備忘錄：AI 依目的地與航班產生；不能用時改用內建範本。
// 回傳 { source, sections, reason?, errorCode? }
export async function generateEntryGuide(items, { goal, engine }) {
  try {
    const { data: result, cached } = await askAi(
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
    return { source: 'ai', cached, sections }
  } catch (cause) {
    return { source: 'local', ...fallbackOf(cause), sections: defaultGuide(goal.countryCode) }
  }
}

// ---- 一鍵找美食：依當天城市與主要景點推薦 4～6 間真實存在的店 ----
const FOOD_SCHEMA = {
  type: 'object',
  properties: {
    picks: {
      type: 'array',
      maxItems: 6,
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '店家正式名稱（繁體中文）；只有確定存在的分店才寫分店名' },
          signature: { type: 'string', description: '招牌特色或必點，15 字以內，例如「蟹黃麵」' },
          area: { type: 'string', description: '所在行政區與商圈／路名，例如「黃浦區 · 南京東路」' },
          near: { type: 'string', description: '靠近當天哪個景點，例如「近豫園」；不確定就留空字串，不要寫步行分鐘數' },
          address: { type: 'string', description: '地圖查得到的路名與門牌；不確定就留空字串' },
        },
        required: ['name', 'signature', 'area', 'near', 'address'],
      },
    },
  },
  required: ['picks'],
}

// 回傳 { source: 'ai' | 'local', cached?, picks: [{ name, signature, area, near, address }], reason?, errorCode? }
// AI 不能用時不自己湊店家（picks 為空），畫面改提供地圖搜尋
export async function exploreFood({ goal, engine, city, anchors, category }) {
  try {
    const { data, cached } = await askAi(
      [
        `你是熟悉${city || '當地'}在地美食的導遊，旅客是從台灣出發的情侶 V 與 J。`,
        tripContext(goal, engine),
        `這天在「${city || (goal.cities ?? []).join('、')}」${anchors.length ? `，行程會經過：${anchors.join('、')}` : ''}。`,
        `請推薦 4～6 間「${category.label}」：${category.hint}。優先選靠近這些景點的店。`,
        '【嚴格防幻覺】只能推薦這個城市真實存在、可查證、在地圖或大眾點評／Google 地圖找得到的知名餐廳、老字號小吃或甜點店：',
        '- 嚴禁編造不存在的店名、假分店、營業時間或價格；不確定分店時只寫店名。',
        '- area 寫正確的行政區與商圈／路名，方便地圖定位；address 只在確定時填。',
        '- 沒有把握的店寧可少推薦，不要湊數。',
        '- 所有文字使用繁體中文。',
      ].join('\n'),
      FOOD_SCHEMA,
      `請推薦${city}的${category.label}。`,
      { cache: 'food' },
    )
    const seen = new Set()
    const picks = (Array.isArray(data?.picks) ? data.picks : [])
      .map((pick) => ({
        name: clip(pick?.name, MAX_STOP_NAME),
        signature: clip(pick?.signature, 30),
        area: clip(pick?.area, 30),
        near: clip(pick?.near, 30),
        address: clip(pick?.address, MAX_ADDRESS),
      }))
      .filter((pick) => pick.name && !seen.has(pick.name) && seen.add(pick.name))
      .slice(0, 6)
    if (picks.length === 0) throw Object.assign(new Error('empty'), { reason: 'empty' })
    return { source: 'ai', cached, picks }
  } catch (cause) {
    return { source: 'local', ...fallbackOf(cause), picks: [] }
  }
}

// ---- 🔎 網路評價時段分析：用 Google 搜尋查各站的最佳、人少、不建議時段與公休日 ----
// 連網模型不設 JSON schema（同時使用會讓 JSON 開頭被截斷），改要求固定的逐行格式，在本地解析；一天只送一個請求。
// 不支援連網（Gemini API 免費方案、400／403）時改用不連網的 JSON 請求產生同格式的 AI 推測（grounded: false）。
const timingKey = (place, city) => `${(place.city || city || '').trim()}|${String(place.name).trim()}`.toLowerCase()
// 這次開啟網頁期間已確認不能連網查詢，之後直接用 AI 推測，不再白送一次會失敗的請求
let groundingOff = false

const TIMING_LINE = '#編號|best=HH:MM-HH:MM|quiet=HH:MM-HH:MM|avoid=HH:MM-HH:MM,HH:MM-HH:MM|closed=週一,週二|tip=30字內'
const TIMING_FIELDS = ['best', 'quiet', 'avoid', 'closed', 'tip']
const TIMING_SCHEMA = {
  type: 'object',
  properties: {
    places: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          index: { type: 'integer', description: '清單中的編號' },
          best: { type: 'string', description: '最推薦的造訪時段 HH:MM-HH:MM；沒有把握留空字串' },
          quiet: { type: 'string', description: '人比較少的時段 HH:MM-HH:MM；沒有把握留空字串' },
          avoid: { type: 'array', items: { type: 'string' }, description: '人潮最多或不建議的時段 HH:MM-HH:MM；沒有把握給空陣列' },
          closed: { type: 'array', items: { type: 'string' }, description: '固定公休的星期，例如「週一」；沒有把握或全年無休給空陣列' },
          tip: { type: 'string', description: '30 字以內的具體建議，繁體中文；沒有把握留空字串' },
        },
        required: ['index', ...TIMING_FIELDS],
      },
    },
  },
  required: ['places'],
}

function timingPrompt({ goal, city, date, places, search }) {
  const country = countryOf(goal.countryCode)
  const list = places.map(
    (place, index) => `#${index + 1} ${place.name}（${place.city || city || goal.cities?.[0] || '城市未填'}${country ? `，${country.name}` : ''}）${place.address ? ` 地址：${place.address}` : ''}`,
  )
  return [
    search
      ? '你是幫 V 與 J 查證景點造訪時段的旅遊研究助理。請用 Google 搜尋查詢下列每個地點的網路評價、官方網站或旅遊網站，整理最佳造訪時段、人少時段、不建議的時段與固定公休日。'
      : '你是幫 V 與 J 整理景點造訪時段的旅遊顧問。這次無法上網查詢，只能依你確定知道的資訊回答。',
    date ? `造訪日期：${date}（${weekdayOf(date)}）。` : '',
    `地點清單（括號內是城市）：\n${list.join('\n')}`,
    '欄位：best＝最推薦的造訪時段；quiet＝人比較少的時段；avoid＝人潮最多或不建議的時段，可以有多段；closed＝固定公休的星期（週一～週日）；tip＝30 字以內的具體建議（繁體中文）。時間一律 24 小時制 HH:MM-HH:MM。',
    '【嚴格防幻覺】',
    search ? '- 只根據這次搜尋到的評價、官方網站或旅遊網站整理；沒有找到依據的欄位一律留空。' : '- 沒有把握的欄位一律留空，不要猜。',
    '- 不可編造營業時間、公休日或排隊時間；沒有固定公休時 closed 留空。',
    '- 同名景點要以城市區分，只採用該城市的那一個地點。',
    ...(search
      ? [
          '輸出格式：每個地點剛好一行，只輸出這些行，不要標題、說明、空行或 Markdown：',
          TIMING_LINE,
          '查不到的欄位等號後面留空，例如「#2|best=|quiet=|avoid=|closed=|tip=」。',
        ]
      : ['index 用清單中的編號。']),
  ]
    .filter(Boolean)
    .join('\n')
}

// 解析逐行格式 → Map(編號 → { fields, raw })；看不懂的行略過
export function parseTimingLines(text, count) {
  const rows = new Map()
  for (const line of String(text ?? '').split('\n')) {
    const match = line
      .trim()
      .replace(/^[-*•`>\s]+/, '')
      .match(/^#\s*(\d+)[^|｜]*[|｜](.*)$/)
    const index = Number(match?.[1])
    if (!match || index < 1 || index > count || rows.has(index)) continue
    const fields = {}
    const parts = match[2].split(/[|｜]/)
    for (let part = 0; part < parts.length; part += 1) {
      const pair = parts[part].match(/^\s*(best|quiet|avoid|closed|tip)\s*[=:：]\s*(.*)$/i)
      if (!pair) continue
      const key = pair[1].toLowerCase()
      // tip 是最後一欄，裡面若出現直線也一併保留
      fields[key] = (key === 'tip' ? [pair[2], ...parts.slice(part + 1)].join('|') : pair[2]).trim()
      if (key === 'tip') break
    }
    rows.set(index, { fields, raw: line })
  }
  return rows
}

// 每個編號對應到的來源（groundingSupports 的片段落在哪一行，就把它的 groundingChunkIndices 給那一行）
function sourcesByRow(text, grounding) {
  const result = new Map()
  const add = (index, chunkIndices) => result.set(index, [...new Set([...(result.get(index) ?? []), ...(chunkIndices ?? [])])])
  // 片段位置以 UTF-8 位元組計算；先算出每一行的位元組範圍，比對不到文字時備用
  const encoder = new TextEncoder()
  const lines = []
  let offset = 0
  for (const line of String(text).split('\n')) {
    const bytes = encoder.encode(line).length
    const index = Number(
      line
        .trim()
        .replace(/^[-*•`>\s]+/, '')
        .match(/^#\s*(\d+)/)?.[1],
    )
    if (index) lines.push({ index, line, start: offset, end: offset + bytes })
    offset += bytes + 1
  }
  for (const support of grounding?.groundingSupports ?? []) {
    const segment = support?.segment ?? {}
    const piece = String(segment.text ?? '').trim()
    const byText = new Set([...piece.matchAll(/#\s*(\d+)\s*[|｜]/g)].map((match) => Number(match[1])))
    // 片段只出現在唯一一行時才算（太短的片段，例如「best=」，每一行都有）
    const containing = piece.length >= 4 ? lines.filter(({ line }) => line.includes(piece)) : []
    if (containing.length === 1) byText.add(containing[0].index)
    if (!byText.size && !segment.partIndex)
      for (const { index, start, end } of lines) if ((segment.startIndex ?? 0) < end && (segment.endIndex ?? 0) > start) byText.add(index)
    for (const index of byText) add(index, support.groundingChunkIndices)
  }
  return result
}

const fieldsOf = (entry) => Object.fromEntries(TIMING_FIELDS.map((key) => [key, entry?.[key]]))
const webOf = (chunk) => (chunk?.web?.uri ? { title: chunk.web.title ?? '', uri: chunk.web.uri } : null)

async function groundedTiming(places, { today, ...context }) {
  const { text, grounding } = await generate(timingPrompt({ ...context, places, search: true }), null, `請查詢這 ${places.length} 個地點的造訪時段。`, {
    search: true,
  })
  const rows = parseTimingLines(text, places.length)
  if (rows.size === 0) throw Object.assign(new SyntaxError('時段格式無法解析'), { reason: 'parse' })
  const chunks = grounding?.groundingChunks ?? []
  const searched = Boolean(grounding && (chunks.length || grounding.webSearchQueries?.length || grounding.searchEntryPoint?.renderedContent))
  const supported = searched ? sourcesByRow(text, grounding) : new Map()
  // 有提供片段對應時，只有找得到來源的地點才算有網路依據；完全沒有片段資訊時以整次回應是否有搜尋為準
  const hasSupports = (grounding?.groundingSupports?.length ?? 0) > 0
  const timings = places.map((_, index) => {
    const sources = (supported.get(index + 1) ?? []).map((chunk) => webOf(chunks[chunk])).filter(Boolean)
    return cleanTiming({ ...fieldsOf(rows.get(index + 1)?.fields), sources, grounded: searched && (sources.length > 0 || !hasSupports), checkedAt: today })
  })
  const seen = new Set()
  return {
    source: searched ? 'grounded' : 'ai',
    timings,
    evidence: {
      grounded: searched,
      renderedContent: grounding?.searchEntryPoint?.renderedContent ?? '',
      queries: (grounding?.webSearchQueries ?? []).slice(0, 8),
      sources: chunks
        .map(webOf)
        .filter((web) => web && !seen.has(web.uri) && seen.add(web.uri))
        .slice(0, 10),
    },
  }
}

async function jsonTiming(places, { today, ...context }) {
  const data = await generate(timingPrompt({ ...context, places, search: false }), TIMING_SCHEMA, `請整理這 ${places.length} 個地點的造訪時段。`)
  const byIndex = new Map((Array.isArray(data?.places) ? data.places : []).map((entry) => [Math.round(Number(entry?.index)), entry]))
  return {
    source: 'ai',
    timings: places.map((_, index) => cleanTiming({ ...fieldsOf(byIndex.get(index + 1)), grounded: false, checkedAt: today })),
    evidence: { grounded: false, renderedContent: '', queries: [], sources: [] },
  }
}

// 不支援 Google 搜尋連網（免費方案或專案未開啟）時的錯誤：400／403，App Check 與 API 未啟用除外
function isNoGrounding(cause) {
  const status = statusOf(cause)
  const message = String(cause?.message ?? '')
  if (/App Check|SERVICE_DISABLED|has not been used/i.test(message)) return false
  return status === 400 || status === 403 || (status !== 429 && /google[_ ]?search|grounding/i.test(message))
}

async function timingTask(places, context) {
  if (!groundingOff) {
    try {
      return await groundedTiming(places, context)
    } catch (cause) {
      if (!isNoGrounding(cause)) throw cause
      console.warn('[網路評價] 無法使用 Google 搜尋，改用 AI 推測：', errorCodeOf(cause), cause.message)
      const result = await jsonTiming(places, context)
      groundingOff = true
      return { ...result, reason: 'nogrounding', errorCode: errorCodeOf(cause) }
    }
  }
  return { ...(await jsonTiming(places, context)), reason: 'nogrounding' }
}

// 查詢當天還沒有 timing 或超過 30 天的站點（景點與美食；交通、寄放行李、待選店家不查），一天只送一個請求。
// 回傳 { source: 'grounded' | 'ai' | 'cache' | 'none' | 'local', updates: { [id]: { name, timing } }, evidence?, asked, fromCache, reason?, errorCode? }
// updates 交給 withTiming 寫回；evidence 為 Google 搜尋建議（renderedContent）、搜尋字詞與來源，畫面必須原樣顯示搜尋建議。
export async function analyzeTiming(items, day, { goal }) {
  const today = isoDate()
  const city = cityOfDay(items, day)
  const date = tripDateOf(items, day, goal.departureDate)
  const targets = placesOfDay(items, day).filter(
    (place) => TIMING_KINDS.includes(place.kind) && !isAirportStop(place) && !isPlaceholderStop(place) && timingStale(place, today),
  )
  if (targets.length === 0) return { source: 'none', updates: {}, asked: 0, fromCache: 0 }
  const store = CACHES.timing
  const cache = readCache(store)
  const updates = {}
  const ask = []
  for (const place of targets) {
    const hit = cache.find((entry) => entry.key === timingKey(place, city))
    const timing = hit && cleanTiming(hit.data)
    if (timing) updates[place.id] = { name: place.name, timing }
    else ask.push(place)
  }
  const fromCache = targets.length - ask.length
  if (ask.length === 0) return { source: 'cache', cached: true, updates, asked: 0, fromCache }
  try {
    const result = await guarded(() => timingTask(ask, { goal, city, date, today }))
    writeEntries(
      store,
      ask.map((place, index) => [timingKey(place, city), result.timings[index]]),
    )
    ask.forEach((place, index) => {
      updates[place.id] = { name: place.name, timing: result.timings[index] }
    })
    return {
      source: result.source,
      updates,
      evidence: { ...result.evidence, day, date, at: Date.now() },
      asked: ask.length,
      fromCache,
      ...(result.reason && { reason: result.reason, errorCode: result.errorCode ?? null }),
    }
  } catch (cause) {
    return { source: 'local', ...fallbackOf(cause), updates, asked: 0, fromCache }
  }
}

// 網路評價查詢失敗時的說明（沒有距離初稿可用，所以和 FALLBACK_REASONS 分開）
export const TIMING_REASONS = {
  nogrounding: '網路評價查詢需要在 Firebase 後台開啟付費方案，先改用 AI 推測 🤖',
  notready: 'AI 顧問還沒啟用，暫時查不了網路評價。',
  appcheck: 'AI 顧問還差最後一步設定，暫時查不了網路評價。',
  model: 'AI 模型暫時無法使用，晚點再查網路評價。',
  busy: 'AI 請求太頻繁，先暫停 1 分鐘再查網路評價。',
  quota: '連續遇到使用上限，可能是今日 AI 額度已用完，晚點再查網路評價。',
  locked: 'AI 正在處理上一個請求，稍候再查。',
  parse: 'AI 回傳的時段格式讀不懂，這次沒有更新，請再試一次。',
  offline: 'AI 暫時連不上，請確認網路後再查。',
  unavailable: '網路評價這次沒有查成功，請稍後再試。',
  empty: '網路評價這次沒有查到資料。',
}

export const FALLBACK_REASONS = {
  nogrounding: TIMING_REASONS.nogrounding,
  notready: 'AI 顧問還沒啟用，先用距離幫你排好初稿 🧭',
  appcheck: 'AI 顧問還差最後一步設定，先用距離幫你排好初稿 🧭',
  model: 'AI 模型暫時無法使用，先用距離幫你排好初稿 🧭',
  busy: 'AI 請求太頻繁，先暫停 1 分鐘再試。已先用距離排好順路初稿，可以直接編輯、套用與使用地圖導航 🧭',
  quota: '連續遇到使用上限，可能是今日 AI 免費額度已用完（通常隔天恢復）。距離排好的初稿可以直接編輯、套用與使用地圖導航 🧭',
  locked: 'AI 正在處理上一個請求，先用距離幫你排好初稿 🧭',
  parse: 'AI 回傳的排程格式不完整，沒辦法讀取，先用距離幫你排好初稿 🧭',
  offline: 'AI 暫時連不上，先用距離幫你排好初稿 🧭',
  unavailable: 'AI 這次沒有順利完成，先用距離幫你排好初稿 🧭',
  empty: 'AI 沒有找到可以安排的地點，先用距離幫你排好初稿 🧭',
}

// ---- 🔗 Trip.com 行程連結：用 URL context 讀取分享頁面，整理成可以排程的文字 ----
// 不可與 responseJsonSchema 放在同一個請求，改要求逐行格式在本地解析。只整理頁面上實際寫的內容，讀不到就回報，不編造。
export const TRIP_LINK = /https?:\/\/(?:[\w-]+\.)*trip\.com\/[^\s"'<>]+/i
export const tripLinkOf = (text) => (String(text ?? '').match(TRIP_LINK)?.[0] ?? '').replace(/&amp;/g, '&')
const MAX_TRIP_PLACES = 40

export const TRIP_REASONS = {
  urlfail: '讀不到這個 Trip.com 連結的內容（可能需要登入、連結已失效或頁面擋住讀取）。可以在 Trip.com 打開行程，把每天的景點複製貼上 ✍️',
  urlempty: '有讀到頁面，但沒有找到每天的行程內容。可以在 Trip.com 打開行程，把每天的景點複製貼上 ✍️',
  nourl: '目前的 AI 方案沒辦法讀取網址內容。可以在 Trip.com 打開行程，把每天的景點複製貼上 ✍️',
  parse: 'AI 回傳的格式不完整，沒辦法整理成行程，請再試一次 🙏',
}

const TRIP_PROMPT = `你是行程資料擷取器。請用 URL context 讀取使用者提供的 Trip.com 行程規劃頁面，只整理頁面上實際寫出的內容。
嚴格禁止自行補充、推薦或編造任何地點、飯店、城市、天數或順序；看不到就不要寫。
讀不到頁面，或頁面上沒有行程內容時，只輸出一行：NONE
輸出純文字，不要 Markdown、不要任何說明，每行一筆，依頁面順序：
TITLE|行程名稱
DAY|天數數字|當天城市（頁面沒寫就留空）
STAY|當晚住宿名稱（頁面有寫才輸出）
SPOT|地點名稱（保留頁面原文，繁簡皆可）`

// 解析逐行格式 → { title, days: [{ day, city, stay, spots: [] }] }
export function parseTripLines(text) {
  const days = []
  let title = ''
  let count = 0
  let current = null
  const ensure = () => (current ??= (days.push({ day: days.length + 1, city: '', stay: '', spots: [] }), days.at(-1)))
  for (const raw of String(text ?? '').split('\n')) {
    const [tag, ...rest] = raw.replace(/^[\s*\-•]+/, '').split('|').map((part) => part.trim())
    const key = tag?.toUpperCase()
    if (key === 'TITLE') title = clip(rest[0], 60)
    else if (key === 'DAY') {
      current = { day: days.length + 1, city: clip(rest[1], 20), stay: '', spots: [] }
      days.push(current)
    } else if (key === 'STAY' && rest[0]) ensure().stay = clip(rest[0], 60)
    else if (key === 'SPOT' && rest[0] && count < MAX_TRIP_PLACES) {
      ensure().spots.push(clip(rest[0], 60))
      count += 1
    }
  }
  return { title, days: days.filter((day) => day.spots.length || day.stay) }
}

// 整理成排程輸入框的文字：AI 看得懂天數與順序；距離初稿也能從「城市：地點、地點」拆出地點
export function tripText({ title, days }) {
  const lines = [`【Trip.com 行程${title ? `：${title}` : ''}，共 ${days.length} 天，請照每天的地點與順序排程】`]
  for (const day of days) {
    lines.push(`第${day.day}天${day.city ? `（${day.city}）` : ''}${day.stay ? `住宿 ${day.stay}` : ''}`)
    const places = [...day.spots, ...(day.stay ? [`${day.stay}(飯店)`] : [])]
    if (places.length) lines.push(`${day.city ? `${day.city}：` : ''}${places.join('、')}`)
  }
  return lines.join('\n')
}

// 回傳 { ok: true, title, days, text, places } 或 { ok: false, reason, reasonText, errorCode }
export async function importTripLink(url) {
  try {
    const { text, urlMeta } = await guarded(() => generate(TRIP_PROMPT, null, `請讀取這個 Trip.com 行程連結並整理：${url}`, { url: true }))
    const fetched = urlMeta?.urlMetadata ?? []
    if (fetched.length && fetched.every((entry) => entry.urlRetrievalStatus !== 'URL_RETRIEVAL_STATUS_SUCCESS')) throw blocked('urlfail', 'url-retrieval-error')
    if (/^\s*NONE\s*$/im.test(text) && !/SPOT\|/i.test(text)) throw blocked(fetched.length ? 'urlempty' : 'urlfail', 'no-itinerary')
    const trip = parseTripLines(text)
    if (trip.days.length === 0) throw blocked('parse', 'trip-parse')
    const places = trip.days.reduce((sum, day) => sum + day.spots.length, 0)
    return { ok: true, ...trip, places, text: tripText(trip) }
  } catch (cause) {
    if (!cause.local && statusOf(cause) === 400) cause.reason = 'nourl'
    const { reason, errorCode } = fallbackOf(cause)
    return { ok: false, reason, errorCode, reasonText: TRIP_REASONS[reason] ?? (FALLBACK_REASONS[reason] ?? '').replace(/，?先用距離幫你排好初稿 🧭/, '，請稍後再試 🙏') }
  }
}

// ---- 📸 行程截圖：AI 看圖整理每天的景點與住宿（不受網站防機器人限制） ----
export const MAX_TRIP_IMAGES = 6
const TRIP_IMAGE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    days: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          day: { type: 'integer' },
          city: { type: 'string' },
          stay: { type: 'string' },
          spots: { type: 'array', items: { type: 'string' } },
        },
        required: ['day', 'spots'],
      },
    },
  },
  required: ['days'],
}
const TRIP_IMAGE_PROMPT = `你是行程資料擷取器。使用者上傳的是旅遊行程（例如 Trip.com 行程規劃）的手機截圖，可能有好幾張、彼此接續。
只整理截圖上實際看得到的文字：每天的天數、城市、當晚住宿與依序造訪的地點名稱（保留原文，繁簡皆可）。
嚴格禁止自行補充、推薦或編造任何地點、飯店、城市、天數或順序；看不清楚的就不要寫。交通方式、時間、票價、評分、廣告與按鈕文字不要列入。
截圖重複出現的同一天請合併、不要重複列出地點。截圖裡沒有行程時回傳空的 days。`

export const TRIP_IMAGE_REASONS = {
  empty: '截圖裡沒有找到每天的行程，請截到有「第 1 天、景點名稱」的畫面再試一次 📸',
  parse: 'AI 回傳的格式不完整，沒辦法整理成行程，請再試一次 🙏',
}

// images：[{ mimeType, data }]；回傳 { ok: true, title, days, text, places } 或 { ok: false, reason, reasonText, errorCode }
export async function importTripImages(images) {
  try {
    const data = await guarded(() =>
      generate(TRIP_IMAGE_PROMPT, TRIP_IMAGE_SCHEMA, `請整理這 ${images.length} 張行程截圖。`, { images: images.slice(0, MAX_TRIP_IMAGES) }),
    )
    let count = 0
    const days = (Array.isArray(data?.days) ? data.days : [])
      .map((day) => ({
        city: clip(day?.city, 20),
        stay: clip(day?.stay, 60),
        spots: (Array.isArray(day?.spots) ? day.spots : [])
          .map((spot) => clip(spot, 60))
          .filter(Boolean)
          .filter(() => (count += 1) <= MAX_TRIP_PLACES),
      }))
      .filter((day) => day.spots.length || day.stay)
      .map((day, index) => ({ ...day, day: index + 1 }))
    if (days.length === 0) throw blocked('empty', 'no-itinerary')
    const trip = { title: clip(data?.title, 60), days }
    const places = days.reduce((sum, day) => sum + day.spots.length, 0)
    return { ok: true, ...trip, places, text: tripText(trip) }
  } catch (cause) {
    const { reason, errorCode } = fallbackOf(cause)
    return { ok: false, reason, errorCode, reasonText: TRIP_IMAGE_REASONS[reason] ?? (FALLBACK_REASONS[reason] ?? '').replace(/，?先用距離幫你排好初稿 🧭/, '，請稍後再試 🙏') }
  }
}

// 把使用者選的圖片縮到長邊 1600px、轉成 JPEG base64，減少送出的資料量
export async function imagePartOf(file, max = 1600) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close?.()
  const url = canvas.toDataURL('image/jpeg', 0.85)
  return { mimeType: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) }
}
