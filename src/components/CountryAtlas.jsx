import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { matchRegions, placeLabel } from '../lib/cities.js'
import { COUNTRIES, countryOf } from '../lib/countries.js'
import { formatMoney } from '../lib/format.js'
import { useAdmin1 } from '../lib/useAdmin1.js'
import CountryFlagBadge from './CountryFlagBadge.jsx'

// 地圖資料較大，打開里程碑時才載入；城市地圖再等點進國家時才載入
const WorldMap = lazy(() => import('./WorldMap.jsx'))
const CityMap = lazy(() => import('./CityMap.jsx'))

const WORLD_ASPECT = '800 / 390'
// 與 CityMap 的 viewBox 一致
const CITY_SIZE = { width: 800, height: 520 }
// 與 WorldMap 的放大動畫時間一致，放大完才換成城市地圖
const ZOOM_MS = 700

const StateChip = ({ departed }) =>
  departed ? (
    <span className="rounded-full bg-rose-deep px-2 py-0.5 text-[0.6875rem] font-medium whitespace-nowrap text-white">已出發 ✈️</span>
  ) : (
    <span className="rounded-full bg-amber-soft px-2 py-0.5 text-[0.6875rem] font-medium whitespace-nowrap text-amber-deep">存錢中 🐷</span>
  )

// 圖例用方塊，代表區塊填色
const Swatch = ({ className }) => <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-[3px] ${className}`} />

function Legend({ zoomed, cities }) {
  return (
    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 px-2 text-xs text-ink-soft">
      <span className="flex items-center gap-1.5">
        <Swatch className="bg-rose-deep" />
        已出發
      </span>
      <span className="flex items-center gap-1.5">
        <Swatch className="bg-amber" />
        存錢中
      </span>
      {zoomed && (
        <span className="flex items-center gap-1.5">
          <Swatch className="border border-rose-deep/35 bg-blush-100" />
          還沒列入目標
        </span>
      )}
      {cities && (
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="relative flex size-2.5 shrink-0">
            <span className="absolute inset-0 animate-breathe rounded-full bg-blush-300" />
            <span className="relative size-2.5 rounded-full border-[1.5px] border-white bg-rose-deep shadow-[0_0_0_1px_rgb(177_70_96/0.25)]" />
          </span>
          去過的城市
        </span>
      )}
    </div>
  )
}

function Detail({ stat, onZoom }) {
  if (!stat) {
    return <p className="text-sm text-ink-soft">點一下地圖上亮起的國家，放大看看你們在那裡的城市 💕</p>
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
      <button type="button" className="btn btn-secondary min-h-10 shrink-0 px-3 text-sm" onClick={onZoom}>
        看城市 🔍
      </button>
    </div>
  )
}

function TripRow({ trip }) {
  const percent = trip.target > 0 ? Math.min(100, Math.floor((Math.max(trip.balance, 0) / trip.target) * 100)) : 0
  return (
    <li className="flex items-start gap-2.5">
      <Swatch className={`mt-1.5 ${trip.departed ? 'bg-rose-deep' : 'bg-amber'}`} />
      <div className="min-w-0 flex-1">
        <p className="text-sm break-words">
          <strong className="text-rose-deeper">{trip.city}</strong>
          <span className="text-ink-soft">・{trip.name}</span>
        </p>
        {trip.departed ? (
          <p className="text-xs text-ink-soft tabular-nums">
            已出發 ✈️ 一起存了 <strong className="text-rose-deep">{formatMoney(trip.deposited)}</strong>
          </p>
        ) : (
          <div className="mt-1 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white">
              <div className="h-full rounded-full bg-linear-to-r from-amber to-gold-light" style={{ width: `${percent}%` }} />
            </div>
            <span className="shrink-0 text-xs text-ink-soft tabular-nums">
              {formatMoney(Math.max(trip.balance, 0))} / {formatMoney(trip.target)}・{percent}%
            </span>
          </div>
        )}
      </div>
    </li>
  )
}

// 放大後的摘要：已著色的城市與對應目標進度，以及還沒能上色的原因
function CitySummary({ stat, trips, status }) {
  const ready = status === 'ready'
  const colored = trips.filter((trip) => trip.unlocked && trip.regions.length > 0)
  const departed = colored.filter((trip) => trip.departed)
  const saving = colored.filter((trip) => !trip.departed)
  const unmatched = ready ? trips.filter((trip) => trip.city && trip.regions.length === 0) : []
  const waiting = trips.filter((trip) => !trip.unlocked && trip.regions.length > 0)
  const noCity = trips.filter((trip) => !trip.city)

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <CountryFlagBadge code={stat.country.code} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-bold text-rose-deeper">
            {stat.country.name}
            <StateChip departed={stat.departed} />
          </p>
          <p className="text-xs text-ink-soft tabular-nums">
            {status === 'loading' ? '正在展開城市地圖…' : `已著色 ${departed.length + saving.length} 個城市目標・出發過 ${departed.length} 個`}
          </p>
        </div>
      </div>
      {departed.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-medium text-rose-deep">已出發</p>
          <ul className="space-y-2">
            {departed.map((trip) => (
              <TripRow key={trip.id} trip={trip} />
            ))}
          </ul>
        </div>
      )}
      {saving.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-medium text-amber-deep">存錢中</p>
          <ul className="space-y-2">
            {saving.map((trip) => (
              <TripRow key={trip.id} trip={trip} />
            ))}
          </ul>
        </div>
      )}
      {(waiting.length > 0 || unmatched.length > 0 || noCity.length > 0) && (
        <ul className="space-y-1 border-t border-dashed border-gold-light pt-2 text-xs leading-relaxed text-ink-soft">
          {waiting.map((trip) => (
            <li key={trip.id}>
              🐷 {placeLabel(trip.name, trip.city)}：存入第一筆就會幫{trip.city}上色
            </li>
          ))}
          {unmatched.map((trip) => (
            <li key={trip.id}>
              🔎 {trip.name}：地圖上找不到「{trip.city}」，可以改填所在的縣市或省份
            </li>
          ))}
          {noCity.length > 0 && <li>🏙️ {noCity.map((trip) => trip.name).join('、')}：還沒填城市，編輯旅遊目標就能幫城市上色</li>}
        </ul>
      )}
    </div>
  )
}

// 里程碑中的世界地圖與國家獎章牆。只有目標選了國家，且存過錢或已出發才會點亮。
// 點亮的國家可以放大，改看城市／行政區的界線與填色。
export default function CountryAtlas({ stats }) {
  const unlocked = Object.values(stats).filter((stat) => stat.unlocked)
  const planned = Object.values(stats).filter((stat) => !stat.unlocked)
  const [selected, setSelected] = useState(unlocked[0]?.country.code ?? null)
  const [zoomed, setZoomed] = useState(null)
  const [settled, setSettled] = useState(null)
  const departedCount = unlocked.filter((stat) => stat.departed).length
  const visitedCities = unlocked.some((stat) => stat.trips.some((trip) => trip.departed && trip.city.trim()))
  const admin1 = useAdmin1(zoomed)
  const zoomedStat = zoomed ? stats[zoomed] : null

  // 放大動畫播完才換上城市地圖
  useEffect(() => {
    if (!zoomed) return
    const timer = setTimeout(() => setSettled(zoomed), ZOOM_MS)
    return () => clearTimeout(timer)
  }, [zoomed])
  const revealed = Boolean(zoomed) && settled === zoomed && admin1.status !== 'loading'

  const trips = useMemo(
    () => (zoomedStat?.trips ?? []).map((trip) => ({ ...trip, regions: matchRegions(admin1.features, zoomed, trip.city) })),
    [zoomedStat, admin1.features, zoomed],
  )
  // 每個區塊的填色：已出發優先，其次存錢中；還沒存過錢的目標不上色
  const states = useMemo(() => {
    const result = admin1.features.map(() => undefined)
    for (const trip of trips) {
      if (!trip.unlocked) continue
      for (const index of trip.regions) {
        if (result[index] !== 'departed') result[index] = trip.departed ? 'departed' : 'saving'
      }
    }
    return result
  }, [trips, admin1.features])

  function open(code) {
    setSelected(code)
    setSettled(null)
    setZoomed(code)
  }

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
          <div
            className="relative overflow-hidden rounded-xl transition-[aspect-ratio] duration-500 ease-out"
            style={{ aspectRatio: revealed ? `${CITY_SIZE.width} / ${CITY_SIZE.height}` : WORLD_ASPECT }}
          >
            <div aria-hidden={revealed} className={`absolute inset-0 transition-opacity duration-300 ${revealed ? 'pointer-events-none opacity-0' : ''}`}>
              <Suspense fallback={<div className="size-full animate-pulse rounded-xl bg-blush-50" />}>
                <WorldMap stats={stats} selected={selected} focus={zoomed} onSelect={setSelected} onOpen={open} />
              </Suspense>
            </div>
            {zoomed && admin1.status !== 'loading' && (
              <div className={`absolute inset-0 transition-opacity duration-500 ${revealed ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
                <Suspense fallback={null}>
                  <CityMap key={zoomed} code={zoomed} countryName={zoomedStat?.country.name} features={admin1.features} states={states} />
                </Suspense>
              </div>
            )}
            {zoomed && (
              <button
                type="button"
                className="absolute top-2 left-2 flex min-h-9 items-center gap-1 rounded-full border border-gold-light/70 bg-white/90 px-3 text-xs font-medium text-rose-deep shadow-card backdrop-blur-sm transition-colors hover:bg-blush-50"
                onClick={() => setZoomed(null)}
              >
                <span aria-hidden="true">←</span> 返回世界地圖
              </button>
            )}
            {zoomed && !revealed && (
              <p className="absolute inset-x-0 bottom-2 mx-auto w-fit animate-pulse rounded-full bg-white/85 px-3 py-1 text-xs text-ink-soft">
                正在飛往{zoomedStat?.country.name}… ✈️
              </p>
            )}
            {revealed && (admin1.status === 'missing' || admin1.status === 'error') && (
              <div className="absolute inset-x-3 bottom-3 rounded-2xl bg-white/90 px-3 py-2 text-center text-xs leading-relaxed text-ink-soft shadow-card">
                {admin1.status === 'missing' ? '這裡暫時還沒有細分的城市圖資，先看看國家輪廓 🌸' : '城市地圖暫時載入不了，先看看國家輪廓 🌸'}
                {admin1.status === 'error' && (
                  <button type="button" className="ml-2 font-medium text-rose-deep underline underline-offset-2" onClick={admin1.retry}>
                    再試一次
                  </button>
                )}
              </div>
            )}
          </div>
          <Legend zoomed={revealed} cities={visitedCities && !zoomed} />
        </div>
        <div role="status" className="mt-2 min-h-16 rounded-2xl bg-blush-50 px-4 py-3">
          {zoomedStat ? (
            <CitySummary stat={zoomedStat} trips={trips} status={admin1.status} />
          ) : (
            <Detail stat={stats[selected]?.unlocked ? stats[selected] : null} onZoom={() => open(selected)} />
          )}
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
                  onClick={() => {
                    setSelected(country.code)
                    setZoomed(null)
                  }}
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
