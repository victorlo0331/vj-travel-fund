import { sameCity } from './cities.js'
import { countryOfAirport, flightOf, splitDateTime, tripDateOf } from './flights.js'
import { ENTRY_KEY, ENTRY_TITLE, coveredByEntry, entryReminders } from './entryTasks.js'
import { cityOfDay, dayCountOf, hasPoint, isLuggagePickup, isSameStay, isSight, placesOfDay, stayChanges, stayOfDay } from './itinerary.js'
import { isPlaceholderStop } from './requests.js'
import { MAX_ADDRESS, MAX_ITEM_NAME, MAX_ITEM_NOTE, MAX_TASK_ITEMS, signatureOf } from './tripTasks.js'

// 依行程一鍵建立行前任務：從航班、住宿、城市與每天的行程卡片在本地推算，不使用 AI。
// 規定會變動的內容（證件、行動電源、預約）查證於 2026-12；沒有把握的一律寫「先查官方公告」，不寫死票價與日期。
// 細項 id 由來源決定（auto_…），再按一次時只會列出還沒加入的項目，以及行程改過後要更新或已經用不到的項目。

const TICKETED =
  /迪士尼|迪斯尼|disney|環球影城|环球影城|樂園|乐园|拙政園|拙政园|留園|留园|獅子林|狮子林|豫園|豫园|園林|园林|動物園|动物园|水族|海洋公園|博物|美術館|美术馆|科技館|科技馆|紀念館|纪念馆|展覽|展览|寺|塔|神社|故宮|故宫|城堡|觀景|观景|展望台|東方明珠|东方明珠|中心大廈|中心大厦|環球金融|环球金融|遊船|游船|搖櫓|摇橹|纜車|缆车|劇場|剧场|劇院|剧院|音樂會|演出|museum|tower|castle/i
const DISNEY = /迪士尼|迪斯尼|disney/i
const HUMBLE_GARDEN = /拙政園|拙政园/
// 具有代表性的在地小吃，讓美食還沒排滿時也有靈感
const SPECIALTIES = {
  上海: '生煎包、小籠包、蔥油拌麵',
  蘇州: '蘇式湯麵、松鼠鱖魚、蟹黃麵',
}

const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

function item(source, name, { note = '', address } = {}) {
  const task = {
    id: `auto_${source}`,
    name: cut(name, MAX_ITEM_NAME),
    note: cut(note, MAX_ITEM_NOTE),
    address: (address ?? '').slice(0, MAX_ADDRESS),
    owner: 'shared',
    done: false,
  }
  return { ...task, auto: signatureOf(task) }
}

function flightTask(flight, label) {
  const { date, time } = splitDateTime(flight.depart)
  const when = [date.slice(5).replace('-', '/'), time].filter(Boolean).join(' ')
  const route = [flight.from, flight.to].filter(Boolean).join(' → ')
  return item(`flight_${flight.dir}`, `存好${label}機票${flight.no ? ` ${flight.no}` : ''}`, { note: [when && `${when} 起飛`, route].filter(Boolean).join(' · ') })
}

function documents(items, days, country) {
  const list = []
  if (country === 'CN')
    list.push(item('permit', '檢查兩人的台胞證效期', { note: '入境要用效期內的台胞證；過期要重辦，旅行社代辦約需 7～10 個工作天。護照也一起帶著。' }))
  else if (country !== 'TW') list.push(item('passport', '檢查兩人的護照效期與入境規定', { note: '是否需要簽證、電子許可或線上申報，先查目的地的官方公告。' }))
  const out = flightOf(items, 'out')
  const back = flightOf(items, 'back')
  if (out) list.push(flightTask(out, '去程'))
  if (back) list.push(flightTask(back, '回程'))
  if (!out || !back) list.push(item('book_flight', out ? '確認回程機票' : back ? '確認去程機票' : '確認來回機票'))

  // 最後一天不過夜；同一家飯店分成好幾晚設定時只列一項
  const booked = [] // [{ stay, runs: [{ day, nights }] }]
  for (let day = 1; day < days; day += 1) {
    const { stay, carried } = stayOfDay(items, day)
    if (carried) continue
    if (!stay) list.push(item(`stay_day_${day}`, `訂好 Day ${day} 的住宿`, { note: cityOfDay(items, day) }))
    else if (stay.pending) list.push(item(`stay_${stay.id}`, `確認 Day ${day} 的住宿`, { note: [cityOfDay(items, day), stay.note].filter(Boolean).join(' · ') }))
    else {
      const nights = stay.nights > 1 ? stay.nights : 1
      const same = booked.find((other) => isSameStay(other.stay, stay))
      const last = same?.runs.at(-1)
      if (!same) booked.push({ stay, runs: [{ day, nights }] })
      else if (last.day + last.nights === day) last.nights += nights
      else same.runs.push({ day, nights })
    }
  }
  for (const { stay, runs } of booked)
    list.push(
      item(`stay_${stay.id}`, `存好訂房確認：${stay.name}`, {
        note: runs.map(({ day, nights }) => `Day ${day} 入住${nights > 1 ? `，連住 ${nights} 晚` : ''}`).join('；'),
        address: stay.address,
      }),
    )
  for (let day = 2; day <= days; day += 1) {
    const from = cityOfDay(items, day - 1)
    const to = cityOfDay(items, day)
    if (from && to && !sameCity(from, to))
      list.push(
        item(`move_${day}`, `訂 ${from} → ${to} 的車票`, {
          note: `Day ${day} 出發${country === 'CN' ? '。大陸火車票為實名制，用台胞證購票，搭車也要帶正本。' : ''}`,
        }),
      )
  }
  return list
}

function ticketNote(place, country) {
  if (country === 'CN' && DISNEY.test(place.name)) return '實名購票，入園要帶購票時用的證件正本。先查當天營業時間與門票。'
  if (country === 'CN' && HUMBLE_GARDEN.test(place.name)) return '實名分時段預約，當天要帶台胞證正本；開放預約的時間以官方公告為準。'
  return '先查官方公告：是否要買票或預約、當天有沒有開放。'
}

function essentials(country) {
  const online = item('offline', '出發前連網打開一次這個網站', { note: '行程與任務會存在手機裡，到當地沒網路也看得到。兩支手機都要開。' })
  if (country === 'CN')
    return [
      item('esim', '買好漫遊或 eSIM', { note: '購買前確認在大陸能使用 Google、LINE 等服務。' }),
      item('alipay', '支付寶綁好信用卡並完成實名', { note: '用台胞證認證。境外卡單筆超過人民幣 200 元會加收 3% 手續費。' }),
      item('wechat', '微信支付也綁好當備用', { note: '驗證碼會傳到發卡行留存的手機號碼，在台灣先綁好比較順。' }),
      item('amap', '下載高德地圖', { note: '行程裡的導航會直接開啟高德地圖。' }),
      item('cash', '換一點人民幣現金備用'),
      online,
    ]
  return [
    item('esim', '買好漫遊或 eSIM'),
    item('card', '確認信用卡可以海外刷卡', { note: '順便查好海外手續費與回饋。' }),
    item('cash', '換好當地現金'),
    item('maps', '下載 Google 地圖離線地圖'),
    online,
  ]
}

// 依出發月份與緯度判斷季節；沒有日期或座標、或在熱帶時回傳空字串，不亂猜
function seasonOf(items, departureDate) {
  const month = Number(tripDateOf(items, 1, departureDate).slice(5, 7))
  const lat = items.find((entry) => entry.day && hasPoint(entry))?.lat
  if (!month || lat === undefined || Math.abs(lat) < 23.5) return ''
  const north = lat > 0 ? month : ((month + 5) % 12) + 1
  return north === 12 || north <= 2 ? 'winter' : north >= 6 && north <= 8 ? 'summer' : 'mild'
}
const CLOTHES = { winter: '帶保暖外套、圍巾與手套', summer: '帶防曬用品、帽子與雨傘', mild: '帶薄外套，方便洋蔥式穿搭' }

function luggage(items, days, country, departureDate) {
  const list = [
    item('clothes', CLOTHES[seasonOf(items, departureDate)] ?? '依天氣準備衣物', { note: '出發前三天再看一次當地天氣預報。' }),
    item('shoes', '準備一雙好走的鞋'),
    item('powerbank', '行動電源放隨身行李', {
      note: `不能託運，超過 100Wh 要先問航空公司。${country === 'CN' ? '大陸國內線須有清楚的 3C 標誌，國際線規定出發前再查一次。' : ''}`,
    }),
    item('plug', '充電線與轉接頭'),
    item('medicine', '常備藥與個人用品'),
  ]
  for (let day = 2; day <= days; day += 1) {
    if (!stayChanges(items, day)) continue
    const planned = placesOfDay(items, day).some((place) => place.kind === 'luggage' && !isLuggagePickup(place))
    if (!planned) list.push(item(`luggage_${day}`, `想好 Day ${day} 換飯店時行李放哪裡`, { note: '可以先問飯店能不能寄放行李。' }))
  }
  return list
}

// 回傳 [{ key, title, items }]；沒有內容的卡片不列出
export function suggestTaskCards(goal, items) {
  const days = dayCountOf(items)
  const country = goal.countryCode || countryOfAirport(flightOf(items, 'out')?.to)
  const places = Array.from({ length: days }, (_, index) => placesOfDay(items, index + 1)).flat()
  const dayNote = (place, extra) => [`Day ${place.day}`, extra].filter(Boolean).join(' · ')
  // 同一個地點排了好幾次時只列一次
  const unique = (list) => list.filter((place, index) => list.findIndex((other) => other.name === place.name) === index)
  const spots = unique(places.filter(isSight))
  const foods = unique(places.filter((place) => place.kind === 'food'))
  const cities = Array.from({ length: days }, (_, index) => cityOfDay(items, index + 1)).filter(Boolean)
  if (!cities.length) cities.push(...(goal.cities ?? []))

  return [
    { key: 'documents', title: '🛂 證件與訂位', items: documents(items, days, country) },
    {
      key: ENTRY_KEY,
      title: ENTRY_TITLE,
      items: entryReminders(country).map(({ id, name, note }) => item(id.slice(5), name, { note })),
    },
    {
      key: 'tickets',
      title: '🎫 門票與預約',
      items: spots
        .filter((place) => place.kind === 'fun' || TICKETED.test(place.name))
        .map((place) => item(`ticket_${place.id}`, `查門票與預約：${place.name}`, { note: dayNote(place, ticketNote(place, country)), address: place.address })),
    },
    { key: 'essentials', title: '📱 網路與支付', items: essentials(country) },
    { key: 'luggage', title: '🧳 行李', items: luggage(items, days, country, goal.departureDate) },
    {
      key: 'food',
      title: '🥟 必吃清單',
      items: [
        ...foods.map((place) =>
          isPlaceholderStop(place)
            ? item(`food_${place.id}`, `選好店家：${place.name.replace(/[（(]待選店家[)）]/, '')}`, { note: dayNote(place) })
            : item(`food_${place.id}`, `吃 ${place.name}`, { note: dayNote(place, place.note), address: place.address }),
        ),
        ...Object.entries(SPECIALTIES)
          .filter(([city]) => cities.some((name) => sameCity(city, name)))
          .map(([city, dishes]) => item(`taste_${city}`, `嚐嚐${city}的${dishes}`)),
      ],
    },
    {
      key: 'photos',
      title: '📸 兩人必拍',
      items: spots.map((place) => item(`photo_${place.id}`, `${place.name}合照`, { note: dayNote(place), address: place.address })),
    },
  ].filter((card) => card.items.length > 0)
}

// 每趟旅程的每張自動卡片固定用同一個文件 id，兩人同時按也不會重複建立
export const suggestedCardId = (goalId, key) => `${goalId}_auto_${key}`

const savedItems = (goalId, key, cards) => cards.find((card) => card.id === suggestedCardId(goalId, key))?.items ?? []

// 去掉已經加入的細項；卡片放不下的也不列出
export function newSuggestions(goalId, suggestions, cards) {
  const entry = savedItems(goalId, ENTRY_KEY, cards)
  const covered = coveredByEntry(entry)
  // 入境卡片已經有 AI 或自己寫的內容時，不再補內建的提醒
  const ownEntry = entry.some(({ id }) => !id.startsWith('auto_'))
  return suggestions
    .filter(({ key }) => key !== ENTRY_KEY || !ownEntry)
    .map((suggestion) => {
      const saved = savedItems(goalId, suggestion.key, cards)
      const items = suggestion.items.filter(({ id }) => !covered.has(id) && !saved.some((other) => other.id === id)).slice(0, Math.max(0, MAX_TASK_ITEMS - saved.length))
      return { ...suggestion, items }
    })
    .filter((suggestion) => suggestion.items.length > 0)
}

// 使用者決定保留「行程裡已經沒有」的細項時記下的標記，之後不再詢問
export const KEPT = '-'

const NIGHTS = 'Day \\d+ 入住(，連住 \\d+ 晚)?'
const STAY_NOTE = new RegExp(`^${NIGHTS}(；${NIGHTS})*$`)
const isStayTask = (item) => item.name.startsWith('存好訂房確認：') && STAY_NOTE.test(item.note ?? '')
const sameButDay = (a, b) => (a ?? '').replace(/Day \d+/, '') === (b ?? '').replace(/Day \d+/, '')

// 使用者沒有改過的細項才預先勾選。舊資料沒有記下當時的文字，只有看得出和自動產生的格式完全一樣時才算
function isUntouched(item, suggested) {
  if (item.auto) return item.auto === signatureOf(item)
  if (isStayTask(item)) return true
  if (!suggested) return /^確認(來回|回程|去程)機票$/.test(item.name) && !item.note
  if (item.id.startsWith('auto_flight_')) {
    const route = suggested.note.split(' · ').at(-1)
    return /^存好[去回]程機票( [A-Z0-9]+)?$/.test(item.name) && /^(\d\d\/\d\d( \d\d:\d\d)? 起飛)?( · )?$/.test((item.note ?? '').replace(route, ''))
  }
  return item.name === suggested.name && (item.address ?? '') === suggested.address && sameButDay(item.note, suggested.note)
}

// 已經加入、但和現在的行程對不上的細項 [{ key, item, next?, untouched }]：
// 有 next 的是內容要更新，沒有 next 的是行程裡已經沒有。還沒排天數時不比對，避免把全部當成用不到
export function staleTasks(goalId, suggestions, cards, items) {
  if (dayCountOf(items) === 0) return []
  const keys = ['documents', ENTRY_KEY, 'tickets', 'essentials', 'luggage', 'food', 'photos']
  return keys.flatMap((key) => {
    const suggested = suggestions.find((card) => card.key === key)?.items ?? []
    return savedItems(goalId, key, cards).flatMap((item) => {
      if (!item.id.startsWith('auto_')) return []
      const next = suggested.find(({ id }) => id === item.id)
      if (!next) return item.auto === KEPT || key === ENTRY_KEY ? [] : [{ key, item, untouched: isUntouched(item) && !item.done }]
      const signature = signatureOf(next)
      return signatureOf(item) === signature || item.auto === signature ? [] : [{ key, item, next, untouched: isUntouched(item, next) }]
    })
  })
}
