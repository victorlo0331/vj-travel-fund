// 住宿的微縮模型風格：依住宿所在的國家決定可選的款式，預設用當地風格，可在住宿卡片切換回都市飯店
// - 中國（含港澳台）→ 中式旅館、日本 → 日式旅館、美國 → 美式旅館、歐洲各國（countries.js 的「歐洲」）→ 歐式旅館
// - 其他國家只有都市飯店（原本的飯店模型 cat_hotel）
// - 住宿項目的 hotelStyle 存使用者選的款式；不在該國可選清單內（例如換了國家）時回到當地預設
import { COUNTRIES } from './countries.js'

export const HOTEL_STYLES = {
  city: { label: '都市飯店', icon: '🏙️', placeholder: 'cat_hotel' },
  chinese: { label: '中式旅館', icon: '🏯', placeholder: 'hotel_chinese' },
  japanese: { label: '日式旅館', icon: '♨️', placeholder: 'hotel_japanese' },
  american: { label: '美式旅館', icon: '🌵', placeholder: 'hotel_american' },
  european: { label: '歐式旅館', icon: '🏰', placeholder: 'hotel_european' },
}

const BY_COUNTRY = { CN: 'chinese', HK: 'chinese', MO: 'chinese', TW: 'chinese', JP: 'japanese', US: 'american' }
const EUROPE = new Set(COUNTRIES.filter(({ region }) => region === '歐洲').map(({ code }) => code))

// 這個國家的當地風格（沒有就是 null）
export function regionStyleOf(countryCode) {
  const code = String(countryCode ?? '').toUpperCase()
  if (BY_COUNTRY[code]) return BY_COUNTRY[code]
  return EUROPE.has(code) ? 'european' : null
}

// 可選的款式：當地風格（預設）＋都市飯店；沒有當地風格時只有都市飯店
export function hotelStylesFor(countryCode) {
  const regional = regionStyleOf(countryCode)
  return regional ? [regional, 'city'] : ['city']
}

// 這間住宿實際用的款式
export function hotelStyleOf(stay, countryCode) {
  const choices = hotelStylesFor(countryCode)
  return choices.includes(stay?.hotelStyle) ? stay.hotelStyle : choices[0]
}
