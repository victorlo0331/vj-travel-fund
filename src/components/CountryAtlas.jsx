import { Suspense, lazy, useState } from 'react'
import { COUNTRIES, countryOf } from '../lib/countries.js'
import { formatMoney } from '../lib/format.js'
import CountryFlagBadge from './CountryFlagBadge.jsx'

// 地圖資料較大，打開里程碑時才載入
const WorldMap = lazy(() => import('./WorldMap.jsx'))

const StateChip = ({ departed }) =>
  departed ? (
    <span className="rounded-full bg-rose-deep px-2 py-0.5 text-[0.6875rem] font-medium whitespace-nowrap text-white">已出發 ✈️</span>
  ) : (
    <span className="rounded-full bg-amber-soft px-2 py-0.5 text-[0.6875rem] font-medium whitespace-nowrap text-amber-deep">存錢中 🐷</span>
  )

function Detail({ stat }) {
  if (!stat) {
    return <p className="text-sm text-ink-soft">點一下地圖上亮起的國家，看看你們在那裡的旅程 💕</p>
  }
  return (
    <div className="flex items-center gap-3">
      <CountryFlagBadge code={stat.country.code} size="lg" />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-bold text-rose-deeper">
          {stat.country.name}
          <StateChip departed={stat.departed} />
        </p>
        <p className="text-sm break-words text-ink-soft">
          {stat.goals.join('、')}・累積存入 <strong className="text-rose-deep tabular-nums">{formatMoney(stat.deposited)}</strong>
        </p>
      </div>
    </div>
  )
}

// 里程碑中的世界地圖與國家獎章牆。只有目標選了國家，且存過錢或已出發才會點亮。
export default function CountryAtlas({ stats }) {
  const unlocked = Object.values(stats).filter((stat) => stat.unlocked)
  const planned = Object.values(stats).filter((stat) => !stat.unlocked)
  const [selected, setSelected] = useState(unlocked[0]?.country.code ?? null)
  const departedCount = unlocked.filter((stat) => stat.departed).length

  return (
    <>
      <section>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
          <h3 className="text-sm font-medium text-ink-soft">世界地圖 🌍</h3>
          <p className="text-xs text-ink-soft tabular-nums">
            已點亮 <strong className="text-rose-deep">{unlocked.length}</strong> / {COUNTRIES.length} 個國家・出發過 {departedCount} 個
          </p>
        </div>
        <div className="overflow-hidden rounded-2xl border border-blush-100 bg-linear-to-br from-cream to-blush-50 p-2">
          <Suspense fallback={<div className="aspect-[800/390] animate-pulse rounded-xl bg-blush-50" />}>
            <WorldMap stats={stats} selected={selected} onSelect={setSelected} />
          </Suspense>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 px-2 text-xs text-ink-soft">
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 rounded-full bg-rose-deep" />
              已出發
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 rounded-full bg-amber" />
              存錢中
            </span>
          </div>
        </div>
        <div role="status" className="mt-2 min-h-16 rounded-2xl bg-blush-50 px-4 py-3">
          <Detail stat={stats[selected]} />
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-medium text-ink-soft">國家獎章</h3>
        {unlocked.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-gold-light px-4 py-5 text-center text-sm leading-relaxed text-ink-soft">
            還沒有點亮的國家。編輯旅遊目標選擇「國家／地區」，存入第一筆就能解鎖獎章 🎖️
          </p>
        ) : (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {unlocked.map(({ country, departed, deposited }) => (
              <li key={country.code}>
                <button
                  type="button"
                  aria-pressed={selected === country.code}
                  className={`flex w-full flex-col items-center gap-1 rounded-2xl border px-1 py-3 transition-colors ${
                    selected === country.code ? 'border-gold bg-blush-50' : 'border-blush-100 bg-white hover:bg-blush-50'
                  }`}
                  onClick={() => setSelected(country.code)}
                >
                  <span className={`rounded-full p-0.5 ring-2 ${departed ? 'ring-rose-deep/60' : 'ring-amber/70'}`}>
                    <CountryFlagBadge code={country.code} size="xl" />
                  </span>
                  <span className="text-sm font-medium">{country.name}</span>
                  <span className="text-[0.6875rem] text-ink-soft tabular-nums">{departed ? '已出發 ✈️' : formatMoney(deposited)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {planned.length > 0 && (
          <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-ink-soft">
            存入第一筆就能點亮：
            {planned.map(({ country }) => (
              <span key={country.code} className="inline-flex items-center gap-1 opacity-60 grayscale">
                <CountryFlagBadge code={country.code} size="sm" />
                {countryOf(country.code).name}
              </span>
            ))}
          </p>
        )}
      </section>
    </>
  )
}
