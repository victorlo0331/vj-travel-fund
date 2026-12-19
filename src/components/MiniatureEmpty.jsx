// 3D 導覽框的「尚未規劃」空狀態：選定的這天沒有行程時顯示，不載入 3D、不建立 WebGL
// 國旗依序取旅程國家、去程抵達機場的國家；都沒有（或沒有內建國旗）時顯示粉色地球徽章，不猜國家
import { countryOf } from '../lib/countries.js'
import CountryFlagBadge, { hasFlag } from './CountryFlagBadge.jsx'
import './miniature.css'

function GlobeBadge() {
  return (
    <span aria-hidden="true" className="relative inline-flex size-20 items-center justify-center overflow-hidden rounded-full bg-white shadow-[0_1px_2px_rgb(150_55_79/0.25)] ring-1 ring-gold-light">
      <svg viewBox="0 0 64 64" className="size-full">
        <defs>
          <radialGradient id="miniature-globe" cx="38%" cy="32%" r="75%">
            <stop offset="0" stopColor="#FFF5F7" />
            <stop offset="1" stopColor="#F8C9D6" />
          </radialGradient>
        </defs>
        <circle cx="32" cy="32" r="32" fill="url(#miniature-globe)" />
        <g fill="none" stroke="#D8668A" strokeWidth="1.6" strokeLinecap="round" opacity="0.75">
          <circle cx="32" cy="32" r="21" />
          <ellipse cx="32" cy="32" rx="9" ry="21" />
          <path d="M11 32h42M14.5 21h35M14.5 43h35" />
        </g>
      </svg>
      <span className="absolute inset-0 rounded-full bg-linear-to-br from-white/45 via-transparent to-black/5" />
    </span>
  )
}

export default function MiniatureEmpty({ code, day, city, hasDays }) {
  const country = countryOf(code)
  const flag = country && hasFlag(country.code)
  const detail = [day ? `Day ${day}` : '', [country?.name, city].filter(Boolean).join(' ')].filter(Boolean).join(' · ')
  return (
    <div
      role="status"
      className="miniature-frame relative isolate flex h-[calc(18rem+2px)] min-w-0 flex-col items-center justify-center overflow-hidden rounded-3xl border border-white/80 px-6 text-center shadow-card sm:h-[calc(24rem+2px)]"
    >
      <span aria-hidden="true" className="miniature-halo absolute top-1/2 left-1/2 -z-10 size-64 -translate-x-1/2 -translate-y-[62%] rounded-full" />
      <div className="miniature-float">{flag ? <CountryFlagBadge code={country.code} size="hero" /> : <GlobeBadge />}</div>
      <span aria-hidden="true" className="mt-2 h-3 w-24 rounded-[50%] border border-dashed border-blush-300/80 bg-white/40" />
      <p className="mt-4 text-lg font-bold tracking-wide text-rose-deeper">尚未規劃</p>
      {detail && <p className="mt-1 text-xs text-ink-soft">{detail}</p>}
      <p className="mt-2 max-w-64 text-xs leading-relaxed text-ink-soft">
        {hasDays ? '在行程規劃的「＋ 新增行程」加入景點，或用 AI 一鍵排程 ✨' : '到下方行程規劃用 AI 一鍵排程，或新增 Day 1 開始安排 ✨'}
      </p>
    </div>
  )
}
