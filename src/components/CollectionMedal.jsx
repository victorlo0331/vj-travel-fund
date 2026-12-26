import { imageOf } from '../lib/collectionImages.js'

// 集滿一組的徽章：中間是這一組的第一款模型：外圈是進度，集滿後變成玫瑰金並繫上緞帶
const RADIUS = 34
const LENGTH = 2 * Math.PI * RADIUS

export default function CollectionMedal({ set, share, className = 'w-20' }) {
  const full = share >= 1
  return (
    <span aria-hidden="true" className={`relative block ${className}`}>
      <svg viewBox="0 0 80 96" className="block w-full">
        <path d="M26 62 18 94l12-6 8 8 4-30z" className={full ? 'fill-rose-deep' : 'fill-blush-100'} />
        <path d="M54 62l8 32-12-6-8 8-4-30z" className={full ? 'fill-rose-deeper' : 'fill-blush-200'} />
        <circle cx="40" cy="40" r="38" className={full ? 'fill-gold-light' : 'fill-blush-100'} />
        <circle cx="40" cy="40" r={RADIUS} fill="none" strokeWidth="5" className="stroke-white/80" />
        <circle
          cx="40"
          cy="40"
          r={RADIUS}
          fill="none"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={`${LENGTH * Math.min(share, 1)} ${LENGTH}`}
          transform="rotate(-90 40 40)"
          className={share ? (full ? 'stroke-gold' : 'stroke-blush-300') : 'stroke-transparent'}
        />
        <circle cx="40" cy="40" r="28" className={full ? 'fill-cream' : 'fill-white'} />
      </svg>
      <span className={`absolute top-[41%] left-1/2 flex w-[66%] -translate-1/2 justify-center text-[1.75rem] leading-none ${full ? '' : 'opacity-45 grayscale'}`}>
        {imageOf(set.models[0].key) ? <img src={imageOf(set.models[0].key)} alt="" className="w-full" /> : set.icon}
      </span>
    </span>
  )
}
