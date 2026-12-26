import { imageOf } from '../lib/collectionImages.js'

// 收藏徽章：中間是這一組的第一款模型，外圈是收集進度；底色依拿到的那一階（銅、銀、金），還沒拿到為淡粉
const RADIUS = 34
const LENGTH = 2 * Math.PI * RADIUS
const METALS = {
  bronze: { ring: '#e6bd9d', line: '#b5703f' },
  silver: { ring: '#d5d8e2', line: '#8188a0' },
  gold: { ring: '#f7d98b', line: '#d2922a' },
}
const PLAIN = { ring: 'var(--color-blush-100)', line: 'var(--color-blush-300)' }

export default function CollectionMedal({ set, tier, share, className = 'w-20' }) {
  const { ring, line } = METALS[tier?.key] ?? PLAIN
  return (
    <span aria-hidden="true" className={`relative block ${className}`}>
      <svg viewBox="0 0 80 96" className="block w-full">
        <path d="M26 62 18 94l12-6 8 8 4-30z" className={tier ? 'fill-rose-deep' : 'fill-blush-100'} />
        <path d="M54 62l8 32-12-6-8 8-4-30z" className={tier ? 'fill-rose-deeper' : 'fill-blush-200'} />
        <circle cx="40" cy="40" r="39" fill={ring} />
        <circle cx="40" cy="40" r={RADIUS} fill="none" strokeWidth="5" className="stroke-white/80" />
        {share > 0 && (
          <circle cx="40" cy="40" r={RADIUS} fill="none" stroke={line} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${LENGTH * share} ${LENGTH}`} transform="rotate(-90 40 40)" />
        )}
        <circle cx="40" cy="40" r="28" className={tier ? 'fill-cream' : 'fill-white'} />
      </svg>
      <span className={`absolute top-[41%] left-1/2 flex w-[66%] -translate-1/2 justify-center text-[1.75rem] leading-none ${tier ? '' : 'opacity-45 grayscale'}`}>
        {imageOf(set.models[0].key) ? <img src={imageOf(set.models[0].key)} alt="" className="w-full" /> : set.icon}
      </span>
    </span>
  )
}
