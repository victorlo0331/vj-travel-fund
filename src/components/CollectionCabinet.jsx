// 收藏：把所有微縮模型擺在收藏櫃上，依分類分櫃、住宿依各洲分成獨立的櫃位；去過的上色，還沒去過的反灰，都可以點開看 3D
import { useMemo, useState } from 'react'
import { CABINETS, COLLECTION, visitedModels } from '../lib/collection.js'
import { nowClock } from '../lib/daylight.js'
import { readCopy, useCopyVersion } from '../lib/offline.js'
import { useToday } from '../lib/useQuickSettings.js'
import CollectionPreview from './CollectionPreview.jsx'
import './collection.css'

// 展示圖由 npm run thumbs 產生；還沒有圖的模型先用圖示代替
const IMAGES = import.meta.glob('../assets/collection/*.webp', { eager: true, query: '?url', import: 'default' })
const DAY_POSTERS = import.meta.glob('../assets/collection-day/*.webp', { eager: true, query: '?url', import: 'default' })
const NIGHT_POSTERS = import.meta.glob('../assets/collection-night/*.webp', { eager: true, query: '?url', import: 'default' })
const imageOf = (key) => IMAGES[`../assets/collection/${key}.webp`]
const posterOf = (key, night) => (night ? NIGHT_POSTERS[`../assets/collection-night/${key}.webp`] : DAY_POSTERS[`../assets/collection-day/${key}.webp`])

const itemsOf = (goalId) => readCopy(`trip_${goalId}`)?.data.items ?? []

function LockIcon() {
  return (
    <svg viewBox="0 0 16 16" className="size-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <rect x="3" y="7" width="10" height="7" rx="2" fill="currentColor" stroke="none" />
      <path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7" />
    </svg>
  )
}

function Exhibit({ model, unlocked, onOpen }) {
  const image = imageOf(model.key)
  return (
    <li className="flex min-w-0">
      <button type="button" onClick={onOpen} aria-label={`${model.title}，${model.place}，${unlocked ? '已收藏' : '未解鎖'}，看 3D 模型`} className={`collection-cell group ${unlocked ? 'is-unlocked' : ''}`}>
        <span className="collection-niche">
          {image ? (
            <img src={image} alt="" width="440" height="440" loading="lazy" decoding="async" draggable="false" className={`collection-model ${unlocked ? '' : 'is-locked'}`} />
          ) : (
            <span aria-hidden="true" className={`mb-3 text-4xl ${unlocked ? '' : 'opacity-50 grayscale'}`}>
              {model.icon}
            </span>
          )}
          {!unlocked && (
            <span className="absolute top-2 right-1.5 flex size-5.5 items-center justify-center rounded-full border border-white/80 bg-white/75 text-ink-soft shadow-soft">
              <LockIcon />
            </span>
          )}
        </span>
        <span className="collection-plate">
          <span className="block text-[11px] text-balance leading-snug font-bold sm:text-xs">{model.title}</span>
          <span className="block text-[10px] text-balance leading-snug sm:text-[11px]">
            {/* 太長要換行時只在「・」後面換，不把國名拆開 */}
            {model.place.split('・').map((part, index, parts) => (
              <span key={part} className="inline-block">
                {part}
                {index < parts.length - 1 && '・'}
              </span>
            ))}
          </span>
        </span>
      </button>
    </li>
  )
}

// 每列剩下的空位畫成空格子，櫃子才完整（手機 3 格、平板 4 格、電腦 5 格）
function EmptySpots({ count }) {
  const spare = (columns) => (columns - (count % columns)) % columns
  return Array.from({ length: 4 }, (_, index) => (
    <li key={index} aria-hidden="true" className={`collection-empty ${index < spare(3) ? '' : 'max-sm:hidden'} ${index < spare(4) ? '' : 'sm:max-lg:hidden'} ${index < spare(5) ? '' : 'lg:hidden'}`} />
  ))
}

// 各洲的代表色（collection.css 的 is-*），其他分層沿用預設的玫瑰色
const REGION_TONES = { 亞洲: 'is-asia', 歐洲: 'is-europe', 美洲: 'is-america', 大洋洲: 'is-oceania', 中東與非洲: 'is-africa' }

function Cabinet({ cabinet, visits, onOpen }) {
  const owned = cabinet.models.filter(({ key }) => visits[key]).length
  return (
    <section aria-labelledby={`cabinet-${cabinet.key}`} className="collection-cabinet">
      <header className="collection-crown">
        <h2 id={`cabinet-${cabinet.key}`} className="flex min-w-0 items-center gap-2 font-display text-lg font-bold text-rose-deeper sm:text-xl">
          <span aria-hidden="true">{cabinet.icon}</span>
          {cabinet.label}
        </h2>
        <span className="shrink-0 rounded-full border border-gold-light/80 bg-white/80 px-2.5 py-0.5 text-xs font-bold text-rose-deep tabular-nums">
          <span className="sr-only">已收藏 </span>
          {owned} / {cabinet.models.length}
        </span>
      </header>
      <div className="collection-inside">
        {cabinet.shelves.map(({ name, models }) => (
          <section key={name} aria-label={name || cabinet.label} className={`collection-tier ${REGION_TONES[name] ?? ''}`}>
            {name && (
              <header className="collection-tag">
                <h3>{name}</h3>
                <span className="text-xs tabular-nums">
                  <span className="sr-only">已收藏 </span>
                  {models.filter(({ key }) => visits[key]).length} / {models.length}
                </span>
              </header>
            )}
            <ul className="collection-grid">
              {models.map((model) => (
                <Exhibit key={model.key} model={model} unlocked={Boolean(visits[model.key])} onOpen={() => onOpen(model.key)} />
              ))}
              <EmptySpots count={models.length} />
            </ul>
          </section>
        ))}
      </div>
    </section>
  )
}

export default function CollectionCabinet({ goals }) {
  const version = useCopyVersion()
  const today = useToday()
  const [filter, setFilter] = useState('all')
  const [open, setOpen] = useState(null)
  // version 改變代表這台裝置存的行程有更新；today 讓跨過午夜時重新計算
  const visits = useMemo(() => visitedModels(goals, itemsOf, nowClock().date), [goals, version, today])
  const owned = COLLECTION.filter(({ key }) => visits[key]).length
  const percent = Math.round((owned / COLLECTION.length) * 100)
  const shown = CABINETS.filter(({ key }) => filter === 'all' || key === filter)
  // 左右切換時只在目前篩選出的櫃子裡走
  const models = shown.flatMap((cabinet) => cabinet.models)

  return (
    <div className="mx-auto max-w-4xl">
      <header className="px-2 pt-4 text-center">
        <h1 className="font-display text-3xl text-rose-deeper sm:text-4xl">旅行收藏櫃</h1>
        <p className="mt-2 text-sm text-pretty text-ink-soft">去過的地方會點亮，還沒去過的也能先逛逛</p>
        <div className="mx-auto mt-4 max-w-sm">
          <div className="flex items-baseline justify-between text-sm text-ink-soft">
            <span>已收藏</span>
            <span className="tabular-nums">
              <strong className="text-lg text-rose-deep">{owned}</strong> / {COLLECTION.length} 款
            </span>
          </div>
          <div role="progressbar" aria-label="收藏進度" aria-valuenow={owned} aria-valuemin={0} aria-valuemax={COLLECTION.length} className="mt-1.5 h-2 overflow-hidden rounded-full bg-blush-100">
            <div className="h-full rounded-full bg-linear-to-r from-blush-300 to-rose-deep transition-[width] duration-700" style={{ width: `${percent}%` }} />
          </div>
        </div>
      </header>

      <div role="group" aria-label="收藏分類" className="collection-filters">
        {[{ key: 'all', label: '全部', icon: '✨' }, ...CABINETS].map(({ key, label, icon }) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
            className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors ${
              filter === key ? 'border-rose-deep bg-rose-deep text-white shadow-glow' : 'border-blush-200 bg-white text-ink-soft shadow-soft hover:text-rose-deep'
            }`}
          >
            <span aria-hidden="true">{icon}</span>
            {label}
          </button>
        ))}
      </div>

      <div className="space-y-8">
        {shown.map((cabinet) => (
          <Cabinet key={cabinet.key} cabinet={cabinet} visits={visits} onOpen={setOpen} />
        ))}
      </div>

      {open && <CollectionPreview models={models} openKey={open} visits={visits} posterOf={posterOf} onClose={() => setOpen(null)} />}
    </div>
  )
}
