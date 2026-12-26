// 收藏：把所有微縮模型擺在收藏櫃上，依分類分櫃、住宿依各洲分成獨立的櫃位；行程有安排的上色，還沒安排的反灰，都可以點開看 3D
import { useEffect, useMemo, useState } from 'react'
import { CABINETS, COLLECTION, missingOf, stampOf, visitedModels, withStatus } from '../lib/collection.js'
import { imageOf } from '../lib/collectionImages.js'
import { readCopy, useCopyVersion } from '../lib/offline.js'
import CollectionBadges, { MedalCelebration, useNewMedals } from './CollectionBadges.jsx'
import CollectionMap from './CollectionMap.jsx'
import CollectionPreview from './CollectionPreview.jsx'
import CollectionShowcase from './CollectionShowcase.jsx'
import CollectionStamp from './CollectionStamp.jsx'
import './collection.css'

// 展示圖由 npm run thumbs 產生；還沒有圖的模型先用圖示代替
const DAY_POSTERS = import.meta.glob('../assets/collection-day/*.webp', { eager: true, query: '?url', import: 'default' })
const NIGHT_POSTERS = import.meta.glob('../assets/collection-night/*.webp', { eager: true, query: '?url', import: 'default' })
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

// stamp：真的去過的年份，還沒去過為 null
function Exhibit({ model, unlocked, stamp, onOpen }) {
  const image = imageOf(model.key)
  return (
    <li className="flex min-w-0">
      <button type="button" onClick={onOpen} aria-label={`${model.title}，${model.place}，${stamp !== null ? `去過 ${stamp}` : unlocked ? '已收藏' : '未解鎖'}，看 3D 模型`} className={`collection-cell group ${unlocked ? 'is-unlocked' : ''}`}>
        <span className="collection-niche">
          {image ? (
            <img src={image} alt="" width="440" height="440" loading="lazy" decoding="async" draggable="false" className={`collection-model ${unlocked ? '' : 'is-locked'}`} />
          ) : (
            <span aria-hidden="true" className={`mb-3 text-4xl ${unlocked ? '' : 'opacity-50 grayscale'}`}>
              {model.icon}
            </span>
          )}
          {stamp !== null && <CollectionStamp year={stamp} className="absolute top-1 left-1" />}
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
          <section key={name} id={`set-${cabinet.key}-${name}`} aria-label={name || cabinet.label} className={`collection-tier scroll-mt-4 ${REGION_TONES[name] ?? ''}`}>
            {name && (
              <header className="collection-tag">
                <h3>{name}</h3>
                <span className="text-xs tabular-nums">
                  <span className="sr-only">已收藏 </span>
                  {models.filter(({ key }) => visits[key]).length} / {models.length}
                  {missingOf({ models }, visits) ? `・還差 ${missingOf({ models }, visits)} 款` : '・集滿 🏅'}
                </span>
              </header>
            )}
            <ul className="collection-grid">
              {models.map((model) => (
                <Exhibit key={model.key} model={model} unlocked={Boolean(visits[model.key])} stamp={stampOf(visits[model.key])} onOpen={() => onOpen(model.key)} />
              ))}
              <EmptySpots count={models.length} />
            </ul>
          </section>
        ))}
      </div>
    </section>
  )
}

const VIEWS = [
  ['cabinet', '🗄️', '收藏櫃'],
  ['map', '🗺️', '世界地圖'],
  ['badges', '🏅', '徽章'],
]

// active：正在看收藏分頁（分頁會先在背景準備好，慶祝要等看得到時才跳出）
export default function CollectionCabinet({ goals, spans, finished, role, active, onOpenMemory, onOpenTrip }) {
  const version = useCopyVersion()
  const [filter, setFilter] = useState('all')
  const [view, setView] = useState('cabinet')
  const [jump, setJump] = useState(null) // 從徽章跳過來要看的那一組
  const [open, setOpen] = useState(null) // { key, models }：打開哪一款、可以左右切換哪些
  // version 改變代表這台裝置存的行程有更新
  const planned = useMemo(() => visitedModels(goals, itemsOf), [goals, version])
  const visits = useMemo(() => withStatus(planned, goals, spans, finished), [planned, goals, spans, finished])
  const [medals, setMedals] = useNewMedals(visits, !active || Boolean(open))
  const been = COLLECTION.filter(({ key }) => stampOf(visits[key]) !== null).length
  const owned = COLLECTION.filter(({ key }) => visits[key]).length
  const percent = Math.round((owned / COLLECTION.length) * 100)
  const shown = CABINETS.filter(({ key }) => filter === 'all' || key === filter)
  // 左右切換時只在目前篩選出的櫃子裡走
  const models = shown.flatMap((cabinet) => cabinet.models)
  const show = (key, list) => setOpen({ key, models: list })

  useEffect(() => {
    if (!jump) return
    document.getElementById(`set-${jump}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    setJump(null)
  }, [jump])

  return (
    <div className="mx-auto max-w-4xl">
      <header className="px-2 pt-4 text-center">
        <h1 className="font-display text-3xl text-rose-deeper sm:text-4xl">旅行收藏櫃</h1>
        <p className="mt-2 text-sm text-pretty text-ink-soft">排進行程就會點亮，真的去過再蓋上郵戳</p>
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
          {been > 0 && (
            <p className="mt-1.5 text-right text-sm text-ink-soft tabular-nums">
              真的去過 <strong className="text-map-departed">{been}</strong> 款
            </p>
          )}
        </div>
      </header>

      <CollectionShowcase role={role} visits={visits} onOpen={show} />

      <div role="group" aria-label="收藏的看法" className="mx-auto mt-5 flex max-w-md rounded-full border border-blush-100 bg-white p-1 shadow-soft">
        {VIEWS.map(([key, icon, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={view === key}
            onClick={() => setView(key)}
            className={`min-h-11 flex-1 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${view === key ? 'bg-blush-100 font-bold text-rose-deeper' : 'text-ink-soft hover:text-rose-deep'}`}
          >
            <span aria-hidden="true">{icon}</span> {label}
          </button>
        ))}
      </div>

      {view === 'map' && (
        <div className="mt-4">
          <CollectionMap visits={visits} onOpen={show} />
        </div>
      )}
      {view === 'badges' && (
        <div className="mt-4">
          <CollectionBadges
            visits={visits}
            onJump={(set) => {
              setFilter(set.cabinet)
              setView('cabinet')
              setJump(set.key)
            }}
            onReplay={(set) => setMedals([set])}
          />
        </div>
      )}
      <div hidden={view !== 'cabinet'}>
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
            <Cabinet key={cabinet.key} cabinet={cabinet} visits={visits} onOpen={(key) => show(key, models)} />
          ))}
        </div>
      </div>

      {open && (
        <CollectionPreview
          models={open.models}
          openKey={open.key}
          visits={visits}
          posterOf={posterOf}
          onGo={({ goalId, status }) => (status === 'went' || status === 'skipped' ? onOpenMemory(goalId) : onOpenTrip(goalId))}
          onClose={() => setOpen(null)}
        />
      )}
      {medals && <MedalCelebration sets={medals} onClose={() => setMedals(null)} />}
    </div>
  )
}
