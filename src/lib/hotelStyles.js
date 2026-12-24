// 住宿的微縮模型風格：依住宿所在的國家決定可選的款式，預設用當地風格，可在住宿卡片切換成其他款式
// - 中國（含港澳台）→ 中式旅館、日本 → 日式旅館、美國 → 美式旅館
// - 其他國家只有都市飯店（原本的飯店模型 cat_hotel）
// - 美洲各國（countries.js 的「美洲」）的都市飯店一律用美式都市酒店（使用者指定）：美國可選美式旅館／美式都市酒店，加拿大、墨西哥等預設美式都市酒店
// - 歐洲各國（countries.js 的「歐洲」）的都市飯店一律用歐式都市酒店（使用者指定，預設；款式代號沿用 european）
// - 美式特色住宿（山林木屋）是美洲各國都可以選的另一款（使用者指定）
// - 歐式特色住宿（法式城堡）是歐洲各國都可以選的另一款（使用者指定）
// - 東南亞式特色住宿（泰式木樓與峇里島庭園）是東南亞各國都可以選的另一款，預設仍為都市飯店（使用者指定）
// - 韓式特色住宿（韓屋）是韓國可以選的另一款，預設仍為都市飯店（使用者指定）
// - 海島水上屋是馬爾地夫、帛琉、斐濟、關島與東南亞各國都可以選的另一款，不取代東南亞式特色住宿（使用者指定）
// - 中東北非特色住宿（玫瑰宮殿與沙漠營地）是阿聯酋、土耳其、埃及、摩洛哥都可以選的另一款，預設仍為都市飯店（使用者指定）
// - 澳洲、紐西蘭：預設仍為都市飯店，多一款紐澳式特色住宿可選（使用者指定）
// - 印度、尼泊爾、斯里蘭卡：預設仍為都市飯店，多一款南亞式特色住宿可選（使用者指定）
// - 蒙古：預設仍為都市飯店，多一款蒙古式特色住宿可選（使用者指定）
// - 南非、肯亞：預設仍為都市飯店，多一款非洲式特色住宿可選（使用者指定；埃及、摩洛哥為中東北非）
// - 台灣：預設仍為中式旅館，多一款台灣式特色住宿可選（使用者指定；中國、香港、澳門不加）
// - 北歐（丹麥、瑞典、挪威、芬蘭、冰島）：預設仍為歐式都市酒店，多一款北歐式特色住宿可選（使用者指定）
// - 南歐地中海（希臘、義大利、西班牙、葡萄牙、克羅埃西亞）：預設仍為歐式都市酒店，多一款希臘式特色住宿可選（使用者指定）
// - 瑞士、奧地利：預設仍為歐式都市酒店，多一款瑞士式特色住宿可選（使用者指定）
// - 中南美（墨西哥、巴西、阿根廷、秘魯、智利）：預設仍為美式都市酒店，多一款中南美式特色住宿可選（使用者指定；美國、加拿大不加）
// - 土耳其：預設不變，多一款土耳其式特色住宿可選（使用者指定；中東北非特色住宿保留）
// - 荷蘭：預設仍為歐式都市酒店，多一款荷蘭特色住宿可選（使用者指定；歐式特色住宿保留）
// - 英國：預設仍為歐式都市酒店，多一款英式特色住宿可選（使用者指定；歐式特色住宿保留）
// - 秘魯：預設仍為美式都市酒店，中南美式特色住宿保留，再多一款秘魯式特色住宿（馬丘比丘）可選（使用者指定）
// - 俄羅斯：預設仍為歐式都市酒店，歐式特色住宿照舊，再多一款俄式特色住宿可選（使用者指定）
// - 尼泊爾：預設不變、南亞式特色住宿保留，再多一款尼泊爾特色住宿（喜馬拉雅山）可選（使用者指定）
// - 香港、澳門：中式旅館與都市飯店、預設都不變，再多一款港式特色住宿可選（使用者指定）
// - 加拿大：美式都市酒店（預設）與美式特色住宿不變，再多一款加式特色住宿可選（使用者指定）
// - 住宿項目的 hotelStyle 存使用者選的款式；不在該國可選清單內（例如換了國家）時回到當地預設
import { COUNTRIES } from './countries.js'

export const HOTEL_STYLES = {
  city: { label: '都市飯店', icon: '🏙️', placeholder: 'cat_hotel' },
  americanCity: { label: '美式都市酒店', icon: '🌆', placeholder: 'hotel_american_city' },
  lodge: { label: '美式特色住宿', icon: '🌲', placeholder: 'hotel_lodge' },
  chinese: { label: '中式旅館', icon: '🏯', placeholder: 'hotel_chinese' },
  japanese: { label: '日式旅館', icon: '♨️', placeholder: 'hotel_japanese' },
  american: { label: '美式旅館', icon: '🌵', placeholder: 'hotel_american' },
  european: { label: '歐式都市酒店', icon: '🏛️', placeholder: 'hotel_european' },
  chateau: { label: '歐式特色住宿', icon: '🏰', placeholder: 'hotel_chateau' },
  tropical: { label: '東南亞式特色住宿', icon: '🌴', placeholder: 'hotel_tropical' },
  korean: { label: '韓式特色住宿', icon: '🏡', placeholder: 'hotel_korean' },
  overwater: { label: '海島水上屋', icon: '🏝️', placeholder: 'hotel_overwater' },
  moorish: { label: '中東北非特色住宿', icon: '🕌', placeholder: 'hotel_moorish' },
  oceania: { label: '紐澳式特色住宿', icon: '🌿', placeholder: 'hotel_tasman' },
  rajasthan: { label: '南亞式特色住宿', icon: '🦚', placeholder: 'hotel_rajasthan' },
  ger: { label: '蒙古式特色住宿', icon: '🐎', placeholder: 'hotel_mongolian' },
  savanna: { label: '非洲式特色住宿', icon: '🦒', placeholder: 'hotel_savanna' },
  taiwan: { label: '台灣式特色住宿', icon: '🏮', placeholder: 'hotel_taiwan' },
  nordic: { label: '北歐式特色住宿', icon: '❄️', placeholder: 'hotel_nordic' },
  aegean: { label: '希臘式特色住宿', icon: '🌊', placeholder: 'hotel_aegean' },
  alpine: { label: '瑞士式特色住宿', icon: '🏔️', placeholder: 'hotel_alpine' },
  andean: { label: '中南美式特色住宿', icon: '🌺', placeholder: 'hotel_andean' },
  cappadocia: { label: '土耳其式特色住宿', icon: '🎈', placeholder: 'hotel_cappadocia' },
  dutch: { label: '荷蘭特色住宿', icon: '🌷', placeholder: 'hotel_dutch' },
  british: { label: '英式特色住宿', icon: '🐑', placeholder: 'hotel_british' },
  czech: { label: '捷克特色住宿', icon: '🎻', placeholder: 'hotel_czech' },
  irish: { label: '愛爾蘭特色住宿', icon: '☘️', placeholder: 'hotel_irish' },
  hungarian: { label: '匈牙利特色住宿', icon: '⛲', placeholder: 'hotel_hungarian' },
  belgian: { label: '比利時特色住宿', icon: '🧇', placeholder: 'hotel_belgian' },
  polish: { label: '波蘭特色住宿', icon: '🥟', placeholder: 'hotel_polish' },
  nile: { label: '埃及特色住宿', icon: '🐪', placeholder: 'hotel_nile' },
  mexican: { label: '墨西哥特色住宿', icon: '🪅', placeholder: 'hotel_mexican' },
  tulou: { label: '中式特色住宿', icon: '🥮', placeholder: 'hotel_tulou' },
  german: { label: '德式特色住宿', icon: '🍺', placeholder: 'hotel_german' },
  inca: { label: '秘魯式特色住宿', icon: '🦙', placeholder: 'hotel_inca' },
  russian: { label: '俄式特色住宿', icon: '🪆', placeholder: 'hotel_russian' },
  himalaya: { label: '尼泊爾特色住宿', icon: '🏔️', placeholder: 'hotel_himalaya' },
  hongkong: { label: '港式特色住宿', icon: '🚋', placeholder: 'hotel_hongkong' },
  canadian: { label: '加式特色住宿', icon: '🍁', placeholder: 'hotel_canadian' },
}

const BY_COUNTRY = { CN: 'chinese', HK: 'chinese', MO: 'chinese', TW: 'chinese', JP: 'japanese', US: 'american' }
const codesOf = (name) => new Set(COUNTRIES.filter(({ region }) => region === name).map(({ code }) => code))
const EUROPE = codesOf('歐洲')
const AMERICAS = codesOf('美洲')
const SOUTHEAST_ASIA = new Set(['TH', 'VN', 'SG', 'MY', 'PH', 'ID', 'KH', 'LA', 'MM']) // countries.js 都歸在「亞洲」，另外列出
// 各地區在當地風格與都市飯店之外，還可以選的特色住宿
const SPECIAL_STYLES = [
  ['lodge', AMERICAS],
  ['chateau', EUROPE],
  ['tropical', SOUTHEAST_ASIA],
  ['korean', new Set(['KR'])],
  ['overwater', new Set([...SOUTHEAST_ASIA, 'MV', 'PW', 'FJ', 'GU'])],
  ['moorish', new Set(['AE', 'TR', 'EG', 'MA'])],
  ['oceania', new Set(['AU', 'NZ'])],
  ['rajasthan', new Set(['IN', 'NP', 'LK'])],
  ['ger', new Set(['MN'])],
  ['savanna', new Set(['ZA', 'KE'])],
  ['taiwan', new Set(['TW'])],
  ['nordic', new Set(['DK', 'SE', 'NO', 'FI', 'IS'])],
  ['aegean', new Set(['GR', 'IT', 'ES', 'PT', 'HR'])],
  ['alpine', new Set(['CH', 'AT'])],
  ['andean', new Set(['MX', 'BR', 'AR', 'PE', 'CL'])],
  ['cappadocia', new Set(['TR'])],
  ['dutch', new Set(['NL'])],
  ['british', new Set(['GB'])],
  ['german', new Set(['DE'])],
  ['tulou', new Set(['CN'])],
  ['mexican', new Set(['MX'])],
  ['nile', new Set(['EG'])],
  ['polish', new Set(['PL'])],
  ['belgian', new Set(['BE'])],
  ['hungarian', new Set(['HU'])],
  ['irish', new Set(['IE'])],
  ['czech', new Set(['CZ'])],
  ['inca', new Set(['PE'])],
  ['russian', new Set(['RU'])],
  ['himalaya', new Set(['NP'])],
  ['hongkong', new Set(['HK', 'MO'])],
  ['canadian', new Set(['CA'])],
]
const CITY_STYLES = ['city', 'americanCity', 'european']

// 這個國家的當地風格（沒有就是 null）
export function regionStyleOf(countryCode) {
  return BY_COUNTRY[String(countryCode ?? '').toUpperCase()] ?? null
}

// 這個國家的都市飯店款式：美洲用美式都市酒店、歐洲用歐式都市酒店，其他地區用原本的都市飯店
export function cityStyleOf(countryCode) {
  const code = String(countryCode ?? '').toUpperCase()
  if (AMERICAS.has(code)) return 'americanCity'
  return EUROPE.has(code) ? 'european' : 'city'
}

// 可選的款式，第一個是預設：當地風格（沒有就跳過）→ 都市飯店 → 這個國家的特色住宿（SPECIAL_STYLES）
export function hotelStylesFor(countryCode) {
  const code = String(countryCode ?? '').toUpperCase()
  const regional = regionStyleOf(code)
  const special = SPECIAL_STYLES.filter(([, countries]) => countries.has(code)).map(([style]) => style)
  return [...(regional ? [regional] : []), cityStyleOf(code), ...special]
}

// 這間住宿實際用的款式（以前選過「都市飯店」的，換成這個國家的都市飯店款式）
export function hotelStyleOf(stay, countryCode) {
  const choices = hotelStylesFor(countryCode)
  const saved = CITY_STYLES.includes(stay?.hotelStyle) ? cityStyleOf(countryCode) : stay?.hotelStyle
  return choices.includes(saved) ? saved : choices[0]
}
