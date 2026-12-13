import { useEffect, useRef, useState } from 'react'
import { countryOf } from '../lib/countries.js'
import { forgetGeocode, geocode } from '../lib/geocode.js'
import {
  DEFAULT_MODE,
  MAP_ENGINES,
  MAX_STOP_NAME,
  MAX_STOP_NOTE,
  MAX_STOPS,
  STOP_KINDS,
  TRAVEL_MODES,
  autoEngine,
  estimateLeg,
  formatKm,
  formatMinutes,
  newStopId,
  placeUrl,
  routeUrl,
} from '../lib/itinerary.js'
import { addStop, removeStop, reorderStops, saveStopPoint, setMapEngine, setTravelMode, subscribeItinerary } from '../services/itinerary.js'
import { ChevronDownIcon, ChevronUpIcon, PlusIcon, TrashIcon } from './Icons.jsx'
import SortableList, { useSortableItem } from './SortableList.jsx'

const errorText = (cause, fallback) =>
  cause.code === 'permission-denied' ? '沒有儲存成功：Firebase 後台的安全規則不允許這個動作（permission-denied）。' : (cause.userMessage ?? fallback)

function Segmented({ label, options, value, onChange, name }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full gap-1 rounded-full border border-white/70 bg-blush-50/80 p-1 shadow-[inset_0_1px_2px_rgb(150_55_79/0.06)]">
      {options.map(({ key, text }) => (
        <label
          key={key}
          className="flex min-h-9 min-w-0 cursor-pointer items-center justify-center rounded-full px-3 text-xs font-medium whitespace-nowrap text-ink-soft transition-all duration-300 has-checked:bg-white has-checked:text-rose-deeper has-checked:shadow-card has-focus-visible:outline-2 has-focus-visible:outline-rose-deep sm:text-sm"
        >
          <input type="radio" name={name} className="sr-only" checked={value === key} onChange={() => onChange(key)} />
          {text}
        </label>
      ))}
    </div>
  )
}

function AddStopForm({ goal, count, onAdd }) {
  const cities = goal.cities ?? []
  const [kind, setKind] = useState('spot')
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [city, setCity] = useState(cities[0] ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const country = countryOf(goal.countryCode)
  const full = count >= MAX_STOPS

  // 換旅程時重設城市
  useEffect(() => setCity(goal.cities?.[0] ?? ''), [goal.id, goal.cities])

  async function submit(event) {
    event.preventDefault()
    const text = name.trim()
    if (!text) return setError(`請輸入${STOP_KINDS[kind].label}名稱。`)
    setBusy(true)
    setError('')
    try {
      await onAdd({ id: newStopId(), kind, name: text, note: note.trim(), city })
      setName('')
      setNote('')
    } catch (cause) {
      console.error(cause)
      setError(errorText(cause, '沒有新增成功，請確認網路後再試一次。'))
    }
    setBusy(false)
  }

  return (
    <form className="space-y-2.5 rounded-2xl border border-white/80 bg-white/60 p-3 backdrop-blur-sm sm:p-4" onSubmit={submit}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented
          label="類別"
          name={`stop-kind-${goal.id}`}
          value={kind}
          onChange={setKind}
          options={Object.entries(STOP_KINDS).map(([key, { icon, label }]) => ({ key, text: `${icon} ${label}` }))}
        />
        {country && (
          <span className="min-w-0 truncate text-xs text-ink-soft" title="新增的地點會在這個範圍內搜尋">
            🔎 搜尋範圍：{country.name}
            {city && ` · ${city}`}
          </span>
        )}
      </div>
      {cities.length > 1 && (
        <div role="radiogroup" aria-label="所在城市" className="flex flex-wrap gap-1.5">
          {cities.map((item) => (
            <label
              key={item}
              className="flex min-h-8 cursor-pointer items-center rounded-full border border-blush-200 bg-white px-3 text-xs text-ink-soft transition-colors has-checked:border-rose-deep has-checked:bg-blush-100 has-checked:text-rose-deeper has-focus-visible:outline-2 has-focus-visible:outline-rose-deep"
            >
              <input type="radio" name={`stop-city-${goal.id}`} className="sr-only" checked={city === item} onChange={() => setCity(item)} />
              {item}
            </label>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          className="field min-h-11 min-w-0 flex-[3]"
          aria-label={`${STOP_KINDS[kind].label}名稱`}
          maxLength={MAX_STOP_NAME}
          placeholder={kind === 'stay' ? '例如：外灘華爾道夫酒店' : '例如：豫園、拙政園'}
          value={name}
          disabled={full}
          onChange={(event) => {
            setName(event.target.value)
            setError('')
          }}
        />
        <input
          className="field min-h-11 min-w-0 flex-[2] text-sm"
          aria-label="備註或停留時間（選填）"
          maxLength={MAX_STOP_NOTE}
          placeholder={kind === 'stay' ? '💬 例如：住 2 晚' : '💬 例如：停留 2 小時'}
          value={note}
          disabled={full}
          onChange={(event) => setNote(event.target.value)}
        />
        <button type="submit" className="btn btn-primary shrink-0 px-5" disabled={busy || full}>
          <PlusIcon />
          加入行程
        </button>
      </div>
      <p role="alert" className="text-sm font-medium text-rose-deep empty:hidden">
        {error || (full ? `行程最多 ${MAX_STOPS} 站，先刪掉一些再新增吧。` : '')}
      </p>
    </form>
  )
}

function LocateStatus({ stop, status, onRetry }) {
  if (Number.isFinite(stop.lat)) return null
  if (status === 'loading')
    return (
      <span role="status" className="text-[11px] text-ink-soft">
        📡 定位中…
      </span>
    )
  if (status === 'miss' || status === 'error')
    return (
      <button type="button" className="min-h-7 text-[11px] font-medium text-amber-deep underline decoration-dotted underline-offset-2 hover:text-rose-deep" onClick={onRetry}>
        {status === 'miss' ? '找不到精確位置，換個名稱或點此重試' : '定位失敗，點此重試'}
      </button>
    )
  return <span className="text-[11px] text-ink-soft">⏳ 等待定位</span>
}

function StopItem({ stop, index, total, engine, status, leg, onMove, onRemove, onRetry }) {
  const { itemProps, handle, isDragging } = useSortableItem({ id: stop.id, name: stop.name, handleClassName: 'h-10 w-7 hover:bg-white [&_svg]:size-4' })
  const kind = STOP_KINDS[stop.kind] ?? STOP_KINDS.spot

  return (
    <li {...itemProps} className={`relative rounded-2xl ${isDragging ? 'z-10 bg-white shadow-lift' : ''}`}>
      {leg}
      <div
        className={`flex items-center gap-1 rounded-2xl border py-1.5 pr-1 ${
          stop.kind === 'stay' ? 'border-gold-light/70 bg-linear-to-r from-amber-soft/60 to-white' : 'border-blush-100 bg-linear-to-r from-blush-50 to-white'
        }`}
      >
        {handle}
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-rose-deep tabular-nums shadow-card">{index + 1}</span>
        <div className="min-w-0 flex-1 pl-1.5">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span aria-hidden="true">{kind.icon}</span>
            <span className="sr-only">{kind.label}：</span>
            <a
              href={placeUrl(engine, stop)}
              target="_blank"
              rel="noreferrer"
              className="min-w-0 font-medium break-words hover:text-rose-deep hover:underline"
              title={`在${MAP_ENGINES[engine].label}查看`}
            >
              {stop.name}
            </a>
            {stop.city && <span className="rounded-full bg-white/80 px-1.5 text-[11px] text-ink-soft">{stop.city}</span>}
          </div>
          <div className="flex flex-wrap items-center gap-x-2">
            {stop.note && <span className="text-xs break-words text-ink-soft">💬 {stop.note}</span>}
            <LocateStatus stop={stop} status={status} onRetry={onRetry} />
          </div>
        </div>
        <div className="flex shrink-0 items-center [&_.btn-icon]:size-9 [&_svg]:size-4">
          <button type="button" className="btn-icon disabled:opacity-30" aria-label={`上移：${stop.name}`} disabled={index === 0} onClick={() => onMove(-1)}>
            <ChevronUpIcon />
          </button>
          <button type="button" className="btn-icon disabled:opacity-30" aria-label={`下移：${stop.name}`} disabled={index === total - 1} onClick={() => onMove(1)}>
            <ChevronDownIcon />
          </button>
          <button type="button" className="btn-icon" aria-label={`刪除：${stop.name}`} onClick={onRemove}>
            <TrashIcon />
          </button>
        </div>
      </div>
    </li>
  )
}

function Leg({ from, to, mode, engine, pending }) {
  const estimate = estimateLeg(from, to, mode)
  const travel = TRAVEL_MODES[mode]

  return (
    <div role="group" className="relative my-1 ml-[3.1rem] border-l-2 border-dashed border-blush-200 py-1.5 pl-4" aria-label={`${from.name} 到 ${to.name} 的交通`}>
      <div className="rounded-xl bg-white/70 px-3 py-2 text-xs shadow-[0_1px_2px_rgb(150_55_79/0.05)] backdrop-blur-sm">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium text-rose-deeper">
            <span aria-hidden="true">{travel.icon}</span> {travel.label}
          </span>
          {estimate ? (
            <span className="font-medium text-ink tabular-nums">
              {formatMinutes(estimate.minutes)} · {formatKm(estimate.km)}
            </span>
          ) : (
            <span className="text-ink-soft">{pending ? '📡 定位完成後顯示預估時間' : '📍 這兩站還沒定位成功，可直接開地圖查路線'}</span>
          )}
          <a
            href={routeUrl(engine, from, to, mode)}
            target="_blank"
            rel="noreferrer"
            className="ml-auto inline-flex min-h-8 items-center rounded-full border border-gold-light/70 bg-white px-2.5 font-medium whitespace-nowrap text-gold transition-colors hover:bg-blush-50 hover:text-rose-deep"
          >
            開啟地圖路線 ↗
          </a>
        </div>
        {estimate && <p className="mt-1 text-[11px] text-ink-soft">{estimate.tip}</p>}
      </div>
    </div>
  )
}

export default function ItineraryPlanner({ goal }) {
  const [data, setData] = useState(null)
  const [failed, setFailed] = useState(false)
  const [pendingOrder, setPendingOrder] = useState(null)
  const [locate, setLocate] = useState({}) // { [stopId]: 'loading' | 'miss' | 'error' }
  const [error, setError] = useState('')
  const asked = useRef(new Set())

  useEffect(() => {
    setData(null)
    setFailed(false)
    setError('')
    return subscribeItinerary(goal.id, setData, (cause) => {
      console.error('[行程規劃器]', cause.code, cause.message)
      setFailed(true)
    })
  }, [goal.id])

  const saved = data?.items ?? []
  const position = (id) => (pendingOrder?.includes(id) ? pendingOrder.indexOf(id) : Infinity)
  const stops = pendingOrder ? [...saved].sort((a, b) => position(a.id) - position(b.id)) : saved
  const mode = TRAVEL_MODES[data?.mode] ? data.mode : DEFAULT_MODE
  const auto = autoEngine(goal.countryCode)
  const engine = MAP_ENGINES[data?.engine] ? data.engine : auto

  // 還沒有經緯度的站點依序定位；成功後寫回 Firestore，兩人都不用再查一次
  useEffect(() => {
    for (const stop of saved) {
      if (Number.isFinite(stop.lat) || asked.current.has(stop.id)) continue
      asked.current.add(stop.id)
      setLocate((current) => ({ ...current, [stop.id]: 'loading' }))
      geocode({ name: stop.name, city: stop.city, countryCode: goal.countryCode })
        .then(async (point) => {
          if (!point) return setLocate((current) => ({ ...current, [stop.id]: 'miss' }))
          await saveStopPoint(goal.id, stop, point)
        })
        .catch((cause) => {
          console.error('[行程定位]', cause)
          setLocate((current) => ({ ...current, [stop.id]: 'error' }))
        })
    }
  }, [saved, goal.id, goal.countryCode])

  function retry(stop) {
    forgetGeocode({ name: stop.name, city: stop.city, countryCode: goal.countryCode })
    asked.current.delete(stop.id)
    setLocate((current) => ({ ...current, [stop.id]: 'loading' }))
    setData((current) => ({ ...current, items: [...current.items] }))
  }

  function save(action, fallback) {
    setError('')
    return action().catch((cause) => {
      console.error(cause)
      setError(errorText(cause, fallback))
    })
  }

  function reorder(ids) {
    setPendingOrder(ids)
    save(() => reorderStops(goal.id, ids), '新順序沒有儲存成功，請再調整一次。').finally(() => setPendingOrder(null))
  }

  function move(index, step) {
    const ids = stops.map(({ id }) => id)
    const target = index + step
    if (target < 0 || target >= ids.length) return
    ;[ids[index], ids[target]] = [ids[target], ids[index]]
    reorder(ids)
  }

  const located = stops.filter((stop) => Number.isFinite(stop.lat))
  const total = stops.slice(1).reduce(
    (sum, stop, index) => {
      const leg = estimateLeg(stops[index], stop, mode)
      return leg ? { minutes: sum.minutes + leg.minutes, km: sum.km + leg.km, legs: sum.legs + 1 } : sum
    },
    { minutes: 0, km: 0, legs: 0 },
  )

  return (
    <section
      aria-labelledby="itinerary-title"
      className="relative overflow-hidden rounded-3xl border border-white/80 bg-linear-to-br from-white/90 via-blush-50/80 to-amber-soft/40 px-4 py-5 shadow-card backdrop-blur-md sm:px-6"
    >
      <div aria-hidden="true" className="pointer-events-none absolute -top-16 -right-10 size-44 rounded-full bg-blush-200/40 blur-3xl" />
      <div className="relative space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="itinerary-title" className="text-xl font-bold">
              行程規劃器 🗺️
            </h2>
            <p className="mt-1 text-xs text-ink-soft">排好住宿與景點的順序，自動估算每一段的交通時間</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span
              className={`inline-flex min-h-7 items-center gap-1.5 rounded-full px-3 text-xs font-bold ${
                engine === 'amap' ? 'bg-linear-to-r from-amber-soft to-blush-100 text-amber-deep' : 'bg-linear-to-r from-blush-100 to-white text-rose-deeper'
              }`}
            >
              <span className={`size-2 rounded-full ${engine === 'amap' ? 'bg-amber' : 'bg-rose-deep'}`} aria-hidden="true" />
              {MAP_ENGINES[engine].label}模式
            </span>
            <Segmented
              label="地圖引擎"
              name={`engine-${goal.id}`}
              value={engine}
              onChange={(key) => save(() => setMapEngine(goal.id, key === auto ? null : key), '沒有切換成功，請再試一次。')}
              options={Object.entries(MAP_ENGINES).map(([key, { short }]) => ({ key, text: key === auto ? `${short}（自動）` : short }))}
            />
          </div>
        </div>

        <AddStopForm goal={goal} count={stops.length} onAdd={(stop) => addStop(goal.id, stop)} />

        {stops.length > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented
              label="交通方式"
              name={`mode-${goal.id}`}
              value={mode}
              onChange={(key) => save(() => setTravelMode(goal.id, key), '沒有切換成功，請再試一次。')}
              options={Object.entries(TRAVEL_MODES).map(([key, { icon, label }]) => ({ key, text: `${icon} ${label.split('／')[0]}` }))}
            />
            {total.legs > 0 && (
              <p className="text-xs text-ink-soft tabular-nums">
                全程交通 <strong className="text-rose-deeper">{formatMinutes(total.minutes)}</strong> · {formatKm(total.km)}
                {total.legs < stops.length - 1 && <span>（已估 {total.legs} 段）</span>}
              </p>
            )}
          </div>
        )}

        <p role="alert" className="text-sm font-medium text-rose-deep empty:hidden">
          {error}
        </p>

        {failed ? (
          <p className="rounded-2xl bg-white/70 px-4 py-6 text-center text-sm text-ink-soft">讀不到行程，請重新整理再試一次。</p>
        ) : !data ? (
          <p role="status" className="py-6 text-center text-sm text-ink-soft">
            讀取中…
          </p>
        ) : stops.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-blush-200 bg-white/50 px-4 py-6 text-center text-sm text-ink-soft">
            先加入第一晚的住宿，再把想去的景點排進來吧 🏨📍
          </p>
        ) : (
          <SortableList ids={stops.map(({ id }) => id)} onReorder={reorder} className="-ml-2">
            {stops.map((stop, index) => (
                <StopItem
                  key={stop.id}
                  leg={
                    index > 0 && (
                      <Leg
                        from={stops[index - 1]}
                        to={stop}
                        mode={mode}
                        engine={engine}
                        pending={[stops[index - 1], stop].some((item) => !Number.isFinite(item.lat) && (locate[item.id] ?? 'loading') === 'loading')}
                      />
                    )
                  }
                  stop={stop}
                  index={index}
                  total={stops.length}
                  engine={engine}
                  status={locate[stop.id]}
                  onMove={(step) => move(index, step)}
                  onRemove={() => save(() => removeStop(goal.id, stop.id), '沒有刪除成功，請確認網路後再試一次。')}
                  onRetry={() => retry(stop)}
                />
            ))}
          </SortableList>
        )}

        {stops.length > 1 && (
          <p className="text-[11px] leading-relaxed text-ink-soft/80">
            ※ 時間與距離依直線距離估算（已定位 {located.length}／{stops.length} 站），實際以{MAP_ENGINES[engine].label}的路線為準。地點定位資料 ©{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-rose-deep">
              OpenStreetMap
            </a>
          </p>
        )}
      </div>
    </section>
  )
}
