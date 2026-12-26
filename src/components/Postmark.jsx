import { useId } from 'react'

// 明信片右上角的旅行郵戳。stamp 會蓋在郵戳中央（例如國旗徽章），取代飛機圖示。
export default function Postmark({ date, stamp }) {
  const arcId = `arc${useId().replace(/\W/g, '')}`

  return (
    <span className="relative block w-26 shrink-0 rotate-6 sm:w-30">
    <svg viewBox="0 0 150 110" role="img" aria-label={`已完成出發${date ? `，${date}` : ''}`} className="block w-full text-gold opacity-85">
      {/* 郵戳旁的波浪線 */}
      <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.55">
        {[38, 48, 58, 68].map((y) => (
          <path key={y} d={`M2 ${y}q6-6 12 0t12 0t12 0t12 0`} />
        ))}
      </g>
      <circle cx="95" cy="55" r="51" fill="#fff9f5" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="95" cy="55" r="46.500" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="2.500 2.500" />
      <circle cx="95" cy="55" r="30" fill="none" stroke="currentColor" strokeWidth="1" />
      <defs>
        <path id={arcId} d="M60 55a35 35 0 0 1 70 0" />
      </defs>
      <g fill="currentColor" textAnchor="middle">
        <text fontSize="10" fontWeight="700" letterSpacing="0.6">
          <textPath href={`#${arcId}`} startOffset="50%">
            V & J · 已完成出發
          </textPath>
        </text>
        {!stamp && (
          <text x="95" y="53" fontSize="18">
            ✈️
          </text>
        )}
        <text x="95" y="69" fontSize="10.5" fontWeight="700">
          {date}
        </text>
        <text x="95" y="97" fontSize="9">
          ♥ ♥ ♥
        </text>
      </g>
    </svg>
      {stamp && <span className="absolute top-[38%] left-[63.3%] -translate-1/2">{stamp}</span>}
    </span>
  )
}
