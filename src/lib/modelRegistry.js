// 微縮導覽框的模型設定表：「特殊地標優先＋類別通用 Fallback」
// 使用者選了「購物」「娛樂」分類時直接用 cat_shop、cat_park；「景點」才用名稱關鍵字猜
// 判斷順序：0. byId 指定 → 1. 客製地標（名稱關鍵字＋分類限制）→ 2. 類別通用（美食與景點先看名稱 nameRules，再依行程項目的 kind，spot 另用 spotRules 細分）
// 擴充：類別模型照 key 命名（例如 cat_park.glb）放進 public/models/ 就自動生效；新地標在 landmarks 補一行並放入 {key}.glb
// 檔案不存在或讀取失敗時一律使用 placeholder（placeholders.js 的 PLACEHOLDERS）
import { toSimplified } from './address.js'
import { HOTEL_STYLES } from './hotelStyles.js'
import { STATION_STYLES } from './stationStyles.js'
import { railPairs, railRoute } from './miniature.js'

export const MODEL_DIR = `${import.meta.env.BASE_URL}models/`

export const modelRegistry = {
  // 第 0 層：指定某一張行程卡片（項目 id → 地標或類別的 key），最優先
  byId: {
    // 'stop_abc123': 'oriental_pearl',
    // 'stop_def456': 'cat_park',
  },

  // 第 1 層：客製地標。kinds 省略時只比對景點、購物與娛樂，避免「豫園南翔饅頭店」被畫成豫園
  // file 省略時為 `${key}.glb`；tune 可微調 { scale, rotateY（弧度）, lift }；icon 省略時用所屬類別的圖示；place 是所在城市，收藏櫃依此分層（省略時放在「世界各地」）
  landmarks: [
    { key: 'oriental_pearl', label: '東方明珠', place: '上海', match: ['東方明珠', 'Oriental Pearl'], placeholder: 'tower' },
    { key: 'yuyuan', label: '豫園', place: '上海', match: ['豫園', '城隍廟', 'Yu Garden', 'Yuyuan'], placeholder: 'garden' },
    { key: 'lujiazui', label: '陸家嘴', place: '上海', match: ['陸家嘴', '上海中心', '環球金融中心', '金茂', 'Lujiazui'], placeholder: 'skyline' },
    { key: 'wukang', label: '武康大樓', place: '上海', match: ['武康大樓', '武康大楼', '諾曼底公寓', 'Wukang'], placeholder: 'wukang' },
    { key: 'shantang', label: '七里山塘', place: '蘇州', match: ['七里山塘', '山塘街', '山塘', 'Shantang'], kinds: ['spot', 'food'], placeholder: 'shantang' },
    { key: 'xiyuan', label: '西園寺', place: '蘇州', match: ['西園寺', '西园寺', '戒幢律寺', 'Xiyuan'], placeholder: 'xiyuan' },
    { key: 'hanshan', label: '寒山寺', place: '蘇州', match: ['寒山寺', 'Hanshan'], placeholder: 'hanshan' },
    { key: 'disneyland', label: '迪士尼樂園', icon: '🏰', match: ['迪士尼', '迪斯尼', '迪士尼樂園', 'Disney', 'Disneyland'], placeholder: 'disneyland' },
    { key: 'universal', label: '環球影城', icon: '🎬', match: ['環球影城', '環球影視城', '環球度假區', 'Universal Studios', 'Universal Beijing Resort'], pattern: /\bUSJ\b/, placeholder: 'universal' },
    { key: 'airport_pvg', label: '浦東機場', place: '上海', icon: '✈️', match: ['浦東機場', '浦東國際機場', 'PVG', 'Pudong'], kinds: ['airport', 'transport'], placeholder: 'airport_pvg' },
    { key: 'airport', label: '機場', icon: '✈️', match: ['機場', '航站', '航廈', 'airport'], kinds: ['airport', 'transport'], placeholder: 'airport' },
  ],

  // 第 2 層：類別通用（每類都有占位模型）
  categories: {
    cat_hotel: { label: '住宿', icon: '🏨', placeholder: 'cat_hotel' },
    cat_food: { label: '餐廳', icon: '🍜', placeholder: 'cat_food' },
    cat_cafe: { label: '咖啡甜點', icon: '☕', placeholder: 'cat_cafe' },
    cat_market: { label: '夜市', icon: '🏮', placeholder: 'cat_market' },
    cat_museum: { label: '美術館和博物館', icon: '🏛️', placeholder: 'cat_museum' },
    cat_beach: { label: '海灘', icon: '🏖️', placeholder: 'cat_beach' },
    cat_onsen: { label: '溫泉', icon: '♨️', placeholder: 'cat_onsen' },
    cat_garden: { label: '公園花園', icon: '🌷', placeholder: 'cat_garden' },
    cat_trail: { label: '山林步道', icon: '🥾', placeholder: 'cat_trail' },
    cat_bar: { label: '夜景酒吧', icon: '🍸', placeholder: 'cat_bar' },
    cat_park: { label: '娛樂', icon: '🎡', placeholder: 'cat_park' },
    cat_shop: { label: '商圈・購物', icon: '🛍️', placeholder: 'cat_shop' },
    cat_transit: { label: '交通站', icon: '🚆', placeholder: 'cat_transit' },
    cat_luggage: { label: '寄放行李', icon: '🧳', placeholder: 'cat_luggage' },
    cat_default: { label: '其他', icon: '📍', placeholder: 'cat_default' },
  },

  // 依名稱判斷的類型：kinds 裡的卡片，名稱含有任一個字就用這款（依順序，先命中的為準；字的比對忽略大小寫、空白與繁簡）
  // not 為例外（名稱含有這些字就不算）；英文短字用 pattern（完整單字，避免 Bar 誤中 Barcelona）
  nameRules: [
    { category: 'cat_bar', kinds: ['food', 'spot'], words: ['酒吧'], pattern: /\b(bars?|lounge|rooftop)\b/i, not: ['Sushi', 'Oyster', 'Coffee', 'Snack', 'Juice', 'Salad', 'Airport'] },
    { category: 'cat_market', kinds: ['food', 'spot'], words: ['夜市', 'Night Market'] },
    { category: 'cat_museum', kinds: ['spot'], words: ['博物館', '博物院', '美術館', '藝術館', '藝術中心', 'Museum', 'Art Gallery', 'Gallery of Art'] },
    { category: 'cat_beach', kinds: ['spot'], words: ['海灘', '沙灘', '海水浴場', '海邊', 'Beach'] },
    { category: 'cat_onsen', kinds: ['spot'], words: ['溫泉', '泡湯', '湯屋', 'Onsen', 'Hot Spring'] },
    { category: 'cat_trail', kinds: ['spot'], words: ['步道', '登山', '瀑布', '古道', '國家公園', '國家森林', 'Trail', 'Trails', 'Hiking', 'Waterfall', 'Waterfalls', 'Falls', 'National Park'], pattern: /森林(?!公園)/, not: ['樂園', '動物園'] },
    { category: 'cat_garden', kinds: ['spot'], words: ['公園', '花園', '植物園', '花海', '花田', 'Garden'], pattern: /\bparks?\b/i, not: ['國家公園', '國家森林', '海洋公園', '主題公園', '遊樂', '水上', '動物', 'Theme Park', 'Water Park', 'Ocean Park', 'National Park'] },
    { category: 'cat_cafe', kinds: ['food', 'spot'], words: ['咖啡', '星巴克', '甜點', '甜品', '蛋糕', '下午茶', '烘焙', '鬆餅', '冰淇淋', 'Cafe', 'Café', 'Coffee', 'Starbucks', 'Bakery', 'Patisserie', 'Dessert'] },
  ],

  // 景點（spot）細分：依順序比對，先命中的為準；一般公園不算遊樂園，沒命中為 cat_default
  spotRules: [
    { category: 'cat_food', words: ['美食街', '小吃街'] },
    { category: 'cat_park', words: ['樂園', '迪士尼', 'Disney', '環球影城', 'Universal Studios', '動物園', '海洋公園', '水族館', '摩天輪'] },
    { category: 'cat_shop', words: ['商圈', '步行街', '老街', '商場', '百貨', '購物', 'Outlet', 'Mall', '新天地', '市集'] },
  ],
}

// 行程項目的 kind 直接對應的類別（spot 另外細分）
const KIND_CATEGORY = { airport: 'cat_transit', stay: 'cat_hotel', food: 'cat_food', shop: 'cat_shop', fun: 'cat_park', transport: 'cat_transit', luggage: 'cat_luggage' }

const normalize = (text) => toSimplified(String(text ?? '')).toLowerCase().replace(/\s+/g, '')

// 模型看的是「地點」不是「做什麼」：在飯店寄放行李／辦理入住用飯店模型（與 itinerary.js 的 luggageHome 同一套判斷），
// 在車站或機場寄放用交通站模型，只有地點不明的置物櫃才用行李箱
const AT_TRANSIT = /站|機場|机场/
const AT_STATION = /站|機場|机场|置物櫃|置物柜|寄存櫃|寄存柜|locker/i
const AT_HOTEL = /(?:飯店|酒店|旅館|民宿|住宿).*(?:寄放|入住|退房)|辦理入住|办理入住|寄放行李/
const atHotel = (station) => (station.kind === 'luggage' || AT_HOTEL.test(station.name ?? '')) && !AT_STATION.test(station.name ?? '')
// 名稱本身就是飯店（「宜必思尚品上海浦東機場飯店」）：不論卡片分類是交通、寄放行李或景點，地點都是飯店；
// 名稱裡的「機場」「站」只是飯店的位置，不可因此畫成機場或車站。置物櫃與美食卡片除外
const HOTEL_NAME = /飯店|酒店|旅館|旅店|民宿|賓館|宾馆|客棧|客栈|hotel|hostel|\binn\b/i
const LOCKER = /置物櫃|置物柜|寄存櫃|寄存柜|locker/i
// 使用者自己選的購物、娛樂也以分類為準（例如「酒店購物中心」）
const CHOSEN = ['shop', 'fun']
const isHotelPlace = (station) => !['food', ...CHOSEN].includes(station.kind) && HOTEL_NAME.test(station.name ?? '') && !LOCKER.test(station.name ?? '')

function namedAs({ words = [], not = [], pattern }, name) {
  const text = normalize(name)
  if (not.some((word) => text.includes(normalize(word)))) return false
  return words.some((word) => text.includes(normalize(word))) || Boolean(pattern?.test(String(name ?? '')))
}

export function categoryOf(station) {
  if (CHOSEN.includes(station.kind)) return KIND_CATEGORY[station.kind]
  if (station.kind !== 'airport' && isHotelPlace(station)) return 'cat_hotel'
  if (station.kind !== 'stay' && station.kind !== 'airport' && atHotel(station)) return 'cat_hotel'
  if (station.kind === 'luggage' && AT_TRANSIT.test(station.name ?? '')) return 'cat_transit'
  const named = modelRegistry.nameRules.find((rule) => rule.kinds.includes(station.kind) && namedAs(rule, station.name))
  if (named) return named.category
  if (KIND_CATEGORY[station.kind]) return KIND_CATEGORY[station.kind]
  if (station.kind === 'spot') {
    const name = normalize(station.name)
    const rule = modelRegistry.spotRules.find(({ words }) => words.some((word) => name.includes(normalize(word))))
    if (rule) return rule.category
  }
  return 'cat_default'
}

// 名稱是一間店（「迪士尼商店」「Disney Store」）：去的是店，不是那個地標
const STORE_NAME = /(?:店|賣場|卖场|store|shop)\s*(?:[（(].*)?$/i

// 名稱命中的地標；多個命中時取關鍵字最長的。購物與娛樂和景點一樣比對，專屬地標優先於類別模型
function landmarkOf(station) {
  if (station.kind !== 'airport' && isHotelPlace(station)) return null // 飯店名稱裡的地名（例如「浦東機場飯店」）不算地標
  if (station.kind === 'shop' && STORE_NAME.test(station.name ?? '')) return null
  const kind = CHOSEN.includes(station.kind) ? 'spot' : station.kind
  const name = normalize(station.name)
  let best = null
  let length = 0
  for (const landmark of modelRegistry.landmarks) {
    if (!(landmark.kinds ?? ['spot']).includes(kind)) continue
    for (const word of landmark.match) {
      const key = normalize(word)
      if (key.length > length && name.includes(key)) {
        best = landmark
        length = key.length
      }
    }
    // 英文縮寫用 pattern 比對完整單字，避免誤中其他名稱的一部分
    if (!best && landmark.pattern?.test(station.name ?? '')) best = landmark
  }
  return best
}

// 建置時由 vite.config.js 掃描 public/models/ 得到的檔名清單；不在清單裡的檔案不發出請求
const AVAILABLE = new Set(typeof __MODEL_FILES__ === 'undefined' ? [] : __MODEL_FILES__)
const urlOf = (file) => (AVAILABLE.has(file) ? `${MODEL_DIR}${file}` : '')

function entryOf(key) {
  const landmark = modelRegistry.landmarks.find((entry) => entry.key === key)
  if (landmark) return { ...landmark, layer: 'landmark' }
  const category = modelRegistry.categories[key]
  if (category) return { key, ...category, layer: 'category' }
  return null
}

// 住宿的地區風格（hotelStyles.js）：中式／日式／美式旅館與美式／歐式都市酒店、各地特色住宿（美式、歐式、東南亞式、韓式）各自一個模型，檔名為 {placeholder}.glb；都市飯店就是 cat_hotel
function styledHotel(style) {
  if (!style || style === 'city' || !HOTEL_STYLES[style]) return null
  const { label, placeholder } = HOTEL_STYLES[style]
  return { key: placeholder, label, placeholder, layer: 'category' }
}

// 一個站點要用的模型：{ key, layer: 'id' | 'landmark' | 'category', category, icon, placeholder, url, tune }
export function resolveModel(station) {
  const category = categoryOf(station)
  const forced = modelRegistry.byId[station.id] && entryOf(modelRegistry.byId[station.id])
  const landmark = !forced && landmarkOf(station)
  const entry = forced || (landmark && { ...landmark, layer: 'landmark' }) || (category === 'cat_hotel' && styledHotel(station.hotelStyle)) || entryOf(category)
  return {
    key: entry.key,
    layer: forced ? 'id' : entry.layer,
    category,
    icon: entry.icon ?? modelRegistry.categories[category].icon,
    placeholder: entry.placeholder,
    url: urlOf(entry.file ?? `${entry.key}.glb`),
    tune: entry.tune ?? {},
  }
}

// 每一站實際畫出來的占位模型。車站卡片指定過款式（stationStyle）時照指定的；
// 沒指定的相連車站：出發站小火車站、抵達站（最後一站）現代火車站，中間的車站兩款輪流，起訖兩站不會長得一樣
export function stationPlaceholders(stations) {
  const entries = stations.map(resolveModel)
  const flipped = new Set(railPairs(entries.map(({ key }) => key)).filter((index) => railRoute(stations[index].name, stations[index + 1].name).flip))
  const transit = (index) => entries[index]?.placeholder === 'cat_transit'
  const chosen = (index) => (transit(index) ? STATION_STYLES[stations[index].stationStyle]?.placeholder : undefined)
  const automatic = (index) => {
    let run = 0
    while (transit(index - run - 1)) run += 1
    // 只有兩座車站相連、而且是回程：造型跟著站名走（去程的小火車站回程仍是小火車站），所以出發站現代款、抵達站小火車站
    const first = index - run
    if (!transit(first + 2) && transit(first + 1) && flipped.has(first)) return run === 0 ? 'cat_transit_modern' : 'cat_transit'
    if (run === 0) return 'cat_transit'
    return !transit(index + 1) || run % 2 ? 'cat_transit_modern' : 'cat_transit'
  }
  return entries.map(({ placeholder }, index) => {
    if (!transit(index)) return placeholder
    if (chosen(index)) return chosen(index)
    // 隔壁的車站指定了款式：自動的這一座換成另一款
    const beside = chosen(index - 1) ?? chosen(index + 1)
    if (beside) return beside === 'cat_transit' ? 'cat_transit_modern' : 'cat_transit'
    return automatic(index)
  })
}

// 待替換清單：還沒放 .glb、目前用幾何占位模型的地標與類別（開發模式會在 console 列出）
export function pendingModels() {
  const landmarks = modelRegistry.landmarks.map(({ key, label, file }) => ({ 層級: '地標', key, 名稱: label, 檔案: file ?? `${key}.glb` }))
  const categories = Object.entries(modelRegistry.categories).map(([key, { label }]) => ({ 層級: '類別', key, 名稱: label, 檔案: `${key}.glb` }))
  const hotels = Object.values(HOTEL_STYLES)
    .filter(({ placeholder }) => placeholder !== 'cat_hotel')
    .map(({ label, placeholder }) => ({ 層級: '類別', key: placeholder, 名稱: label, 檔案: `${placeholder}.glb` }))
  return [...landmarks, ...categories, ...hotels].filter(({ 檔案 }) => !AVAILABLE.has(檔案))
}
