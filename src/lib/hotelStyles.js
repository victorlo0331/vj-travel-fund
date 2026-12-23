// 住宿的微縮模型風格：依住宿所在的國家決定可選的款式，預設用當地風格，可在住宿卡片切換成其他款式
// - 中國（含港澳台）→ 中式旅館、日本 → 日式旅館、美國 → 美式旅館
// - 其他國家只有都市飯店（原本的飯店模型 cat_hotel）
// - 美洲各國（countries.js 的「美洲」）的都市飯店一律用美式都市酒店（使用者指定）：美國可選美式旅館／美式都市酒店，加拿大、墨西哥等預設美式都市酒店
// - 歐洲各國（countries.js 的「歐洲」）的都市飯店一律用歐式都市酒店（使用者指定，預設；款式代號沿用 european）
// - 美式特色住宿（山林木屋）是美洲各國都可以選的另一款（使用者指定）
// - 歐式特色住宿（法式城堡）是歐洲各國都可以選的另一款（使用者指定）
// - 東南亞式特色住宿（泰式木樓與峇里島庭園）是東南亞各國都可以選的另一款，預設仍為都市飯店（使用者指定）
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
}

const BY_COUNTRY = { CN: 'chinese', HK: 'chinese', MO: 'chinese', TW: 'chinese', JP: 'japanese', US: 'american' }
const codesOf = (name) => new Set(COUNTRIES.filter(({ region }) => region === name).map(({ code }) => code))
const EUROPE = codesOf('歐洲')
const AMERICAS = codesOf('美洲')
const SOUTHEAST_ASIA = new Set(['TH', 'VN', 'SG', 'MY', 'PH', 'ID', 'KH', 'LA', 'MM']) // countries.js 都歸在「亞洲」，另外列出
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

// 可選的款式，第一個是預設：當地風格＋都市飯店，沒有當地風格時只有都市飯店；美洲各國再加上美式特色住宿、歐洲各國再加上歐式特色住宿、東南亞各國再加上東南亞式特色住宿
export function hotelStylesFor(countryCode) {
  const regional = regionStyleOf(countryCode)
  const city = cityStyleOf(countryCode)
  const styles = regional ? [regional, city] : [city]
  if (city === 'americanCity') return [...styles, 'lodge']
  if (SOUTHEAST_ASIA.has(String(countryCode ?? '').toUpperCase())) return [...styles, 'tropical']
  return city === 'european' ? [...styles, 'chateau'] : styles
}

// 這間住宿實際用的款式（以前選過「都市飯店」的，換成這個國家的都市飯店款式）
export function hotelStyleOf(stay, countryCode) {
  const choices = hotelStylesFor(countryCode)
  const saved = CITY_STYLES.includes(stay?.hotelStyle) ? cityStyleOf(countryCode) : stay?.hotelStyle
  return choices.includes(saved) ? saved : choices[0]
}
