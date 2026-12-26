// 收藏櫃的世界地圖：點亮的模型釘在行程排的地方，去過的國家莓果紅、還在計畫的琥珀金，空白的就是還沒安排過
import { Suspense, lazy, useMemo, useState } from 'react'
import { COLLECTION, stampOf } from '../lib/collection.js'
import { imageOf } from '../lib/collectionImages.js'
import { COUNTRIES, REGIONS, countryOf } from '../lib/countries.js'
import CollectionStamp from './CollectionStamp.jsx'

const WorldMap = lazy(() => import('./WorldMap.jsx'))
const NONE = []
const nothing = () => {}

export default function CollectionMap({ visits, onOpen }) {
  const [chosen, setChosen] = useState(null) // { keys: 大頭針 key 清單, country? }

  // 每款模型在每個地方一根大頭針；去過的排前面，疊在一起時顯示去過的那款
  const pins = useMemo(() => {
    const list = []
    for (const model of COLLECTION) {
      for (const visit of visits[model.key] ?? []) {
        const country = countryOf(visit.code)
        if (!visit.at && !country) continue
        const key = `${model.key}|${visit.at ? visit.at.map((value) => value.toFixed(1)) : visit.code}`
        const went = visit.status === 'went'
        const same = list.find((pin) => pin.key === key)
        if (same) {
          same.went ||= went
          continue
        }
        list.push({ key, model, code: visit.code, at: visit.at, image: imageOf(model.key), label: model.title, place: [country?.name, visit.city].filter(Boolean).join(' '), went })
      }
    }
    return list.sort((a, b) => b.went - a.went)
  }, [visits])

  const stats = useMemo(() => {
    const result = {}
    for (const { code, went } of pins) {
      const country = countryOf(code)
      if (!country) continue
      const stat = (result[code] ??= { country, trips: NONE, unlocked: true, departed: false, saving: false })
      stat.departed ||= went
    }
    return result
  }, [pins])

  const lit = Object.values(stats)
  const picked = chosen ? pins.filter((pin) => chosen.includes(pin.key)) : NONE
  const models = [...new Map(picked.map((pin) => [pin.model.key, pin.model])).values()]
  const placeless = COLLECTION.filter(({ key }) => visits[key] && !pins.some((pin) => pin.model.key === key)).length

  return (
    <section aria-label="收藏地圖">
      <div className="overflow-hidden rounded-3xl border border-blush-100 bg-linear-to-br from-cream to-blush-50 p-1 shadow-card">
        <div className="relative aspect-[800/440] overflow-hidden rounded-[1.25rem]">
          <Suspense fallback={<div className="size-full animate-pulse bg-blush-50" />}>
            <WorldMap
              stats={stats}
              selected={null}
              focus={null}
              features={NONE}
              states={NONE}
              cities={NONE}
              onSelect={nothing}
              onPrefetch={nothing}
              onOpen={(code) => setChosen(pins.filter((pin) => pin.code === code).map(({ key }) => key))}
              pins={pins}
              pinned={chosen ?? NONE}
              onPin={setChosen}
              labelOf={({ code, name }) => `${name}，${stats[code].departed ? '去過' : '計畫中'}，看這裡的模型`}
              title="收藏地圖，模型釘在行程排的地方；拖曳可以轉動，點模型看是哪幾款"
            />
          </Suspense>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 px-3 py-2 text-xs text-ink-soft">
          {[
            ['bg-map-departed', '去過'],
            ['bg-map-saving', '計畫中'],
            ['bg-blush-200', '還是空的'],
          ].map(([tone, label]) => (
            <span key={label} className="flex items-center gap-1.5">
              <span aria-hidden="true" className={`size-2.5 rounded-[3px] ${tone}`} />
              {label}
            </span>
          ))}
        </div>
      </div>

      <div role="status" className="mt-3 rounded-3xl bg-white px-4 py-3 shadow-soft">
        {models.length ? (
          <>
            <p className="text-sm font-bold text-rose-deeper">{[...new Set(picked.map(({ place }) => place).filter(Boolean))].join('、') || '這裡的模型'}</p>
            <ul className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
              {models.map((model) => {
                const stamp = stampOf(visits[model.key])
                return (
                  <li key={model.key} className="flex">
                    <button type="button" className="relative flex w-full flex-col items-center rounded-2xl bg-blush-50 px-1 pt-1 pb-2 text-center text-xs font-medium transition-colors hover:bg-blush-100" onClick={() => onOpen(model.key, models)}>
                      {imageOf(model.key) ? <img src={imageOf(model.key)} alt="" className="w-full max-w-24" /> : <span className="py-4 text-3xl">{model.icon}</span>}
                      {stamp !== null && <CollectionStamp year={stamp} className="absolute top-1 left-1" />}
                      {model.title}
                    </button>
                  </li>
                )
              })}
            </ul>
          </>
        ) : (
          <p className="text-sm text-pretty text-ink-soft">{pins.length ? '點地圖上的模型或下面的洲，看看是哪幾款 🧸 疊在一起的點一下就會放大分開。' : '還沒有模型可以放上地圖，先把想去的地方排進行程吧 🗺️'}</p>
        )}
      </div>

      <ul aria-label="各洲收藏的國家" className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {REGIONS.map((region) => {
          const total = COUNTRIES.filter((country) => country.region === region).length
          const count = lit.filter(({ country }) => country.region === region).length
          return (
            <li key={region} className="flex">
              <button
                type="button"
                disabled={!count}
                className={`w-full rounded-2xl px-3 py-2 text-left text-sm ${count ? 'bg-blush-100 text-rose-deeper hover:bg-blush-200' : 'border border-dashed border-gold-light text-ink-soft'}`}
                onClick={() => setChosen(pins.filter(({ code }) => countryOf(code)?.region === region).map(({ key }) => key))}
              >
                <span className="block font-bold">{region}</span>
                <span className="text-xs tabular-nums">{count ? `${count} / ${total} 個國家與地區 ›` : '還是空的'}</span>
              </button>
            </li>
          )
        })}
      </ul>
      {placeless > 0 && <p className="mt-3 text-center text-xs text-ink-soft">另有 {placeless} 款不知道在哪裡，旅程填上國家後就會出現在地圖上</p>}
    </section>
  )
}
