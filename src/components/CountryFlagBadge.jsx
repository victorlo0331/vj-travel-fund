import { placeLabel } from '../lib/cities.js'
import { countryOf } from '../lib/countries.js'

// 正方形向量國旗（flag-icons，MIT），只打包清單中的國家
const FLAGS = import.meta.glob('/node_modules/flag-icons/flags/1x1/{tw,jp,kr,cn,hk,mo,th,vn,sg,my,ph,id,kh,la,mm,in,np,lk,mv,mn,gb,ie,fr,de,it,es,pt,ch,at,nl,be,cz,hu,pl,gr,hr,dk,se,no,fi,is,ru,us,ca,mx,br,ar,pe,cl,au,nz,gu,pw,fj,ae,tr,eg,ma,za,ke}.svg', { eager: true, query: '?url', import: 'default' })
export const flagUrl = (code) => code && FLAGS[`/node_modules/flag-icons/flags/1x1/${code.toLowerCase()}.svg`]

const SIZES = { sm: 'size-4', md: 'size-[18px]', stamp: 'size-[18px]', lg: 'size-7', xl: 'size-10', hero: 'size-20' }

// 這個國家有沒有內建國旗（沒有時呼叫端自行顯示預設圖示）
export const hasFlag = (code) => Boolean(flagUrl(code))

// 琺瑯徽章般的圓形國旗：細金邊、內光澤與微陰影。名稱由旁邊的文字提供，所以圖片本身不朗讀。
export default function CountryFlagBadge({ code, size = 'md', className = '' }) {
  const url = flagUrl(code)
  if (!url) return null
  return (
    <span
      aria-hidden="true"
      className={`relative inline-block shrink-0 overflow-hidden rounded-full bg-white align-middle shadow-[0_1px_2px_rgb(150_55_79/0.25)] ring-1 ring-gold-light ${SIZES[size]} ${className}`}
    >
      <img src={url} alt="" draggable="false" className="block size-full object-cover" />
      <span className="absolute inset-0 rounded-full bg-linear-to-br from-white/45 via-transparent to-black/10 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.35)]" />
    </span>
  )
}

// 國旗＋國家名稱的小膠囊；有城市時顯示「中國 · 上海、蘇州」
export function CountryTag({ code, cities, className = '' }) {
  const country = countryOf(code)
  if (!country) return null
  return (
    <span
      className={`inline-flex min-h-6 max-w-full min-w-0 items-center gap-1.5 rounded-full border border-gold-light/70 bg-white/80 py-0.5 pr-2.5 pl-1 text-xs font-medium whitespace-nowrap text-rose-deeper ${className}`}
    >
      <CountryFlagBadge code={country.code} size="sm" />
      <span className="truncate">{placeLabel(country.name, cities)}</span>
    </span>
  )
}
