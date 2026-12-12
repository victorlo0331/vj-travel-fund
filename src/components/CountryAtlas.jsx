import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { matchRegions } from '../lib/cities.js'
import { COUNTRIES, countryOf } from '../lib/countries.js'
import { formatMoney } from '../lib/format.js'
import { prefetchAdmin1, useAdmin1 } from '../lib/useAdmin1.js'
import CountryFlagBadge from './CountryFlagBadge.jsx'

// 地圖資料較大，打開里程碑時才載入；各國城市界線再於背景預載
const WorldMap = lazy(() => import('./WorldMap.jsx'))

// 與 WorldMap 的 viewBox 一致
const MAP_ASPECT = '800 / 440'
// 同一組區塊（例如兩趟都去沖繩，或蘇州與南京都在江蘇省）只算一個地圖城市
const cityKeyOf = (regions) => regions.join(',')

const StateChip = ({ departed }) =>
  departed ? (
    <span className="rounded-full bg-rose-deep px-2 py-0.5 text-[0.6875rem] font-medium whitespace-nowrap text-white">已出發 ✈️</span>
  ) : (
    <span className="rounded-full bg-amber-soft px-2 py-0.5 text-[0.6875rem] font-medium whitespace-nowrap text-amber-deep">存錢中 🐷</span>
  )

// 圖例用方塊，代表區塊填色
const Swatch = ({ className }) => <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-[3px] ${className}`} />

// 全景時的圖例與地圖一致：存錢中的國家會呼吸，已出發的穩定不動，去過又在存的莓果紅也會呼吸
function Legend({ zoomed, cities, again }) {
  const pulse = zoomed ? '' : 'motion-safe:animate-country-breathe'
  return (
    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 px-2 text-xs text-ink-soft">
      <span className="flex items-center gap-1.5">
        <Swatch className="bg-map-departed" />
        已出發
      </span>
      <span className="flex items-center gap-1.5">
        <Swatch className={`bg-map-saving text-map-saving ${pulse}`} />
        存錢中
      </span>
      {!zoomed && again && (
        <span className="flex items-center gap-1.5">
          <Swatch className={`bg-map-departed text-map-departed ${pulse}`} />
          去過・再次存錢中
        </span>
      )}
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
            <span className="relative size-2.5 rounded-full border-[1.5px] border-white bg-map-departed shadow-[0_0_0_1px_rgb(184_51_88/0.25)]" />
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

// 點一下城市，地圖飛到那裡；再點一次回到整個國家
function TripRow({ trip, city, focused, onFly }) {
  const percent = trip.target > 0 ? Math.min(100, Math.floor((Math.max(trip.balance, 0) / trip.target) * 100)) : 0
  return (
    <li>
      <button
        type="button"
        aria-pressed={focused}
        className={`-mx-2 flex w-[calc(100%+1rem)] items-start gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors ${
          focused ? 'bg-white shadow-card ring-1 ring-gold-light' : 'hover:bg-white/70'
        }`}
        onClick={onFly}
      >
        <Swatch className={`mt-1.5 ${trip.departed ? 'bg-map-departed' : 'bg-map-saving'}`} />
        <div className="min-w-0 flex-1">
          <p className="flex items-baseline gap-1 text-sm break-words">
            <span className="min-w-0 flex-1">
              <strong className="text-rose-deeper">{city}</strong>
              <span className="text-ink-soft">・{trip.name}</span>
            </span>
            <span aria-hidden="true" className="shrink-0 text-xs text-gold">
              {focused ? '↩ 全國' : '📍 聚焦'}
            </span>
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
      </button>
    </li>
  )
}

// 放大後的摘要：已著色的城市與對應目標進度，以及還沒能上色的原因
function CitySummary({ stat, trips, status, focusCity, onFly }) {
  const ready = status === 'ready'
  // 每個目標的每一座城市各一列
  const places = trips.flatMap((trip) => trip.places.map((place) => ({ ...place, trip, key: `${trip.id}:${place.city}` })))
  const colored = places.filter(({ trip, regions }) => trip.unlocked && regions.length > 0)
  const departed = colored.filter(({ trip }) => trip.departed)
  const saving = colored.filter(({ trip }) => !trip.departed)
  const unmatched = ready ? places.filter(({ regions }) => regions.length === 0) : []
  const waiting = trips.filter((trip) => !trip.unlocked && trip.places.some(({ regions }) => regions.length > 0))
  const noCity = trips.filter((trip) => trip.places.length === 0)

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
            已著色 {departed.length + saving.length} 座城市・出發過 {departed.length} 座
          </p>
        </div>
      </div>
      {departed.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-medium text-rose-deep">已出發</p>
          <ul className="space-y-2">
            {departed.map(({ key, trip, city, regions }) => (
              <TripRow key={key} trip={trip} city={city} focused={focusCity === cityKeyOf(regions)} onFly={() => onFly(cityKeyOf(regions))} />
            ))}
          </ul>
        </div>
      )}
      {saving.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-medium text-amber-deep">存錢中</p>
          <ul className="space-y-2">
            {saving.map(({ key, trip, city, regions }) => (
              <TripRow key={key} trip={trip} city={city} focused={focusCity === cityKeyOf(regions)} onFly={() => onFly(cityKeyOf(regions))} />
            ))}
          </ul>
        </div>
      )}
      {(waiting.length > 0 || unmatched.length > 0 || noCity.length > 0) && (
        <ul className="space-y-1 border-t border-dashed border-gold-light pt-2 text-xs leading-relaxed text-ink-soft">
          {waiting.map((trip) => (
            <li key={trip.id}>
              🐷 {trip.name}：存入第一筆就會幫{trip.cities.join('、')}上色
            </li>
          ))}
          {unmatched.map(({ key, trip, city }) => (
            <li key={key}>
              🔎 {trip.name}：地圖上找不到「{city}」，可以改填所在的縣市或省份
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
  const [focusCity, setFocusCity] = useState(null)
  const mapRef = useRef(null)
  const departedCount = unlocked.filter((stat) => stat.departed).length
  const visitedCities = unlocked.some((stat) => stat.trips.some((trip) => trip.departed && trip.cities.length > 0))
  const admin1 = useAdmin1(zoomed)
  const zoomedStat = zoomed ? stats[zoomed] : null

  // 打開圖鑑後，趁空檔把點亮國家的城市界線先載入記憶體，點進去時就不必等待
  const unlockedCodes = unlocked.map((stat) => stat.country.code).join(',')
  useEffect(() => {
    const codes = unlockedCodes ? unlockedCodes.split(',') : []
    const idle = window.requestIdleCallback ?? ((callback) => setTimeout(callback, 300))
    const cancel = window.cancelIdleCallback ?? clearTimeout
    const handle = idle(() => codes.forEach(prefetchAdmin1))
    return () => cancel(handle)
  }, [unlockedCodes])

  const trips = useMemo(
    () =>
      (zoomedStat?.trips ?? []).map((trip) => {
        const places = trip.cities.map((city) => ({ city, regions: matchRegions(admin1.features, zoomed, city) }))
        return { ...trip, places, regions: [...new Set(places.flatMap(({ regions }) => regions))] }
      }),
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
  // 已著色的城市：給地圖畫微型城市光暈、名牌與飛躍聚焦
  const cities = useMemo(() => {
    const result = new Map()
    for (const trip of trips) {
      if (!trip.unlocked) continue
      for (const { city, regions } of trip.places) {
        if (regions.length === 0) continue
        const key = cityKeyOf(regions)
        const saved = result.get(key)
        const labels = saved?.labels.includes(city) ? saved.labels : [...(saved?.labels ?? []), city]
        result.set(key, { key, labels, label: labels.join('、'), state: trip.departed || saved?.state === 'departed' ? 'departed' : 'saving', regions })
      }
    }
    return [...result.values()]
  }, [trips])

  function open(code) {
    setSelected(code)
    setFocusCity(null)
    setZoomed(code)
  }
  function back() {
    setFocusCity(null)
    setZoomed(null)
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
        <div className="-mx-1 overflow-hidden rounded-2xl border border-blush-100 bg-linear-to-br from-cream to-blush-50 p-1 sm:mx-0">
          <div ref={mapRef} className="relative overflow-hidden rounded-xl" style={{ aspectRatio: MAP_ASPECT }}>
            <Suspense fallback={<div className="size-full animate-pulse rounded-xl bg-blush-50" />}>
              <WorldMap
                stats={stats}
                selected={selected}
                focus={zoomed}
                features={admin1.features}
                states={states}
                cities={cities}
                focusCity={focusCity}
                onSelect={setSelected}
                onOpen={open}
                onPrefetch={prefetchAdmin1}
              />
            </Suspense>
            {zoomed && (
              <button
                type="button"
                className="absolute top-2 left-2 flex min-h-9 items-center gap-1 rounded-full border border-gold-light/70 bg-white/90 px-3 text-xs font-medium text-rose-deep shadow-card backdrop-blur-sm transition-colors hover:bg-blush-50"
                onClick={back}
              >
                <span aria-hidden="true">←</span> 返回世界地圖
              </button>
            )}
            {zoomed && (admin1.status === 'missing' || admin1.status === 'error') && (
              <div className="absolute bottom-3 left-3 right-14 rounded-2xl bg-white/90 px-3 py-2 text-center text-xs leading-relaxed text-ink-soft shadow-card">
                {admin1.status === 'missing' ? '這裡暫時還沒有細分的城市圖資，先看看國家輪廓 🌸' : '城市地圖暫時載入不了，先看看國家輪廓 🌸'}
                {admin1.status === 'error' && (
                  <button type="button" className="ml-2 font-medium text-rose-deep underline underline-offset-2" onClick={admin1.retry}>
                    再試一次
                  </button>
                )}
              </div>
            )}
          </div>
          <Legend zoomed={Boolean(zoomed)} cities={visitedCities && !zoomed} again={unlocked.some((stat) => stat.departed && stat.saving)} />
          <p className="mt-1 px-2 pb-1 text-[0.6875rem] text-ink-soft">
            {zoomed ? '可以用滾輪或兩指縮放、拖曳地圖看細節 🔍' : '拖曳可以轉動世界、滾輪或兩指縮放，點亮起的國家就能放大看城市 🌍'}
          </p>
        </div>
        <div role="status" className="mt-2 min-h-16 rounded-2xl bg-blush-50 px-4 py-3">
          {zoomedStat ? (
            <CitySummary
              stat={zoomedStat}
              trips={trips}
              status={admin1.status}
              focusCity={focusCity}
              onFly={(key) => {
                setFocusCity((current) => (current === key ? null : key))
                // 手機上列表在地圖下方，確保看得到飛過去的鏡頭
                mapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
              }}
            />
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
                    back()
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
