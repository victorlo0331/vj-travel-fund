import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { isShortMapLink, parseCoords } from '../lib/address.js'
import { pairKey, roadDistances } from '../lib/routes.js'
import { endsAtStayOn, stationsOfTripDay } from '../lib/tripStations.js'
import { HOTEL_STYLES, hotelStyleOf, hotelStylesFor } from '../lib/hotelStyles.js'
import { categoryOf, resolveModel } from '../lib/modelRegistry.js'
import { STATION_STYLES, isSameStation, stationStyleOf } from '../lib/stationStyles.js'
import { TRAIN_STYLES, linkedStations, trainStyleOf } from '../lib/trainStyles.js'
import { RIDE_TYPES, rideBetween } from '../lib/rides.js'
import { timeConflicts } from '../lib/conflicts.js'
import { nowClock, stationAtClock, stationClocks } from '../lib/daylight.js'
import { forgetGeocode, geocode } from '../lib/geocode.js'
import {
  DEFAULT_MODE,
  MAP_ENGINES,
  MAX_ADDRESS,
  MAX_STOP_NAME,
  MAX_STOP_NOTE,
  MAX_STOPS,
  MAX_TIP,
  PLACE_KINDS,
  STOP_KINDS,
  TRAVEL_MODES,
  autoEngine,
  cityOfDay,
  dayCountOf,
  estimateLeg,
  transitPayment,
  routeLinkText,
  formatDuration,
  formatKm,
  formatMinutes,
  hasPoint,
  insertByTime,
  LUGGAGE_WARNING,
  isAirportStop,
  isLuggagePickup,
  isPendingStayName,
  luggageHome,
  locateItems,
  luggageRisks,
  resolvePlace,
  isPlanItem,
  pendingStayNote,
  moveToDay,
  newStopId,
  parsePool,
  placeUrl,
  placesOfDay,
  removeDay,
  reorderDay,
  routeUrl,
  startStayOf,
  stationsOfCity,
  needsDepartureStation,
  withStationBefore,
  stayChanges,
  isSameStay,
  withHotelStop,
  HOTEL_STOP_ACTIONS,
  stayOfDay,
  withDays,
  formatRange,
  hasTimingData,
  timingAlerts,
} from '../lib/itinerary.js'
import {
  AI_LOGIC_CONSOLE,
  APP_CHECK_CONSOLE,
  FALLBACK_REASONS,
  applySchedule,
  MAX_TRIP_IMAGES,
  imagePartOf,
  importTripImages,
  planSchedule,
  scheduleChanges,
} from '../lib/aiPlanner.js'
import { applyChanges, changeItems, removeItem, saveStopPoint, setTravelMode, subscribeItinerary, updateItem } from '../services/itinerary.js'
import { PencilIcon, PlusIcon, TrashIcon } from './Icons.jsx'
import SortableList, { useSortableItem } from './SortableList.jsx'
import FlightPanel from './FlightPanel.jsx'
import { AddRide, LegRide, rideChange } from './RideForm.jsx'
import FoodExplorer from './FoodExplorer.jsx'
import DayWeather from './DayWeather.jsx'
import NextStop from './NextStop.jsx'
import MiniatureEmpty from './MiniatureEmpty.jsx'
import { useOffline } from '../lib/offline.js'
import useAiStatus, { aiWaitLabel, formatWait } from '../lib/useAiStatus.js'
import { isPlaceholderStop } from '../lib/requests.js'
import {
  ARRIVAL_BUFFER,
  DEPARTURE_BUFFER,
  airportLabel,
  airportQuery,
  arrivalPlan,
  countryOfAirport,
  departurePlan,
  flightConflict,
  flightLabel,
  flightOf,
  splitDateTime,
  timeToMinutes,
  tripDateOf,
  withFlights,
} from '../lib/flights.js'

const DayMap = lazy(() => import('./DayMap.jsx'))

// 導覽框顯示微縮模型或路線地圖，記在這台裝置
const GUIDE_VIEW_KEY = 'vj_guide_view'
const readGuideView = () => {
  try {
    return localStorage.getItem(GUIDE_VIEW_KEY)
  } catch {
    return null
  }
}
const saveGuideView = (key) => {
  try {
    localStorage.setItem(GUIDE_VIEW_KEY, key)
  } catch {
    // 無痕模式等無法寫入時，只在這次開啟期間有效
  }
}
const MiniatureGuide = lazy(() => import('./MiniatureGuide.jsx'))

const errorText = (cause, fallback) =>
  cause.code === 'permission-denied' ? '沒有儲存成功：Firebase 後台的安全規則不允許這個動作（permission-denied）。' : (cause.userMessage ?? fallback)

// 懸浮導覽列上方的安全距離，固定在底部的按鈕列都用這個
const ABOVE_NAV = 'bottom-[calc(5.75rem+env(safe-area-inset-bottom))]'

// ---- 順路私房推薦：AI 的推薦清單記在這台裝置（每個旅程、每一天） ----
const GEMS_KEY = 'vj_itinerary_gems'
function readGems(goalId) {
  try {
    return JSON.parse(localStorage.getItem(GEMS_KEY))?.[goalId] ?? {}
  } catch {
    return {}
  }
}
function writeGems(goalId, gems) {
  try {
    const all = JSON.parse(localStorage.getItem(GEMS_KEY)) ?? {}
    localStorage.setItem(GEMS_KEY, JSON.stringify({ ...all, [goalId]: gems }))
  } catch {
    // 無法儲存時只在這次使用
  }
}

// 「住宿待確認（…）」被排成一般行程卡片時，換成當天的待確認住宿
function promoteToStay(items, id, day) {
  const place = items.find((item) => item.id === id)
  if (!place) return items
  const others = items.filter((item) => item.id !== id)
  return withStay(others, day, { name: '住宿待確認', pending: true, note: pendingStayNote(place.name) || place.note })
}

// 在某一天設定一筆新的住宿（取代原本的住宿）
function withStay(items, day, { name, pending, note, address, lat, lng }) {
  const city = cityOfDay(items, day)
  const stay = {
    id: newStopId(),
    kind: 'stay',
    name,
    ...(pending && { pending: true }),
    ...(note && { note }),
    ...(address && { address }),
    ...(city && { city }),
    ...(Number.isFinite(lat) && { lat, lng }),
  }
  return moveToDay([...items, stay], stay.id, day)
}

// 時間軸上所有卡片共用的外型：分類底色＋左側色條
const CARD_SHAPE = 'rounded-2xl border border-l-[6px]'
const KIND_CARD = Object.fromEntries(Object.entries(STOP_KINDS).map(([kind, { card }]) => [kind, `${CARD_SHAPE} ${card}`]))

// ---- 頭尾日的航班卡片 ----
function FlightStep({ icon, title, children, tone, action }) {
  return (
    <div className={`flex items-start gap-2.5 p-3 shadow-card ${tone}`}>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-white text-xl shadow-card" aria-hidden="true">
        {icon}
      </span>
      <div className="min-w-0 flex-1 text-xs leading-relaxed text-ink-soft">
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 text-sm font-bold text-ink">{title}</p>
          {action}
        </div>
        {children}
      </div>
    </div>
  )
}

// 航班號＋起飛日期時間，例如「9C8952 · 4/15 11:15 起飛」（原本上方航班摘要條的內容併進這裡）
function flightBrief(flight) {
  const { date, time } = splitDateTime(flight.depart)
  const day = date ? `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))} ` : ''
  const no = [flight.airline, flight.no].filter(Boolean).join(' ')
  return [no, (day || time) && `${day}${time || '--:--'} 起飛`].filter(Boolean).join(' · ')
}

// 航班卡片右上角：打開航班設定
function FlightToggle({ open, onToggle, text }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      className="inline-flex min-h-7 shrink-0 items-center rounded-full bg-white/90 px-2 text-[11px] font-medium whitespace-nowrap text-rose-deep ring-1 ring-blush-200 hover:bg-white"
      onClick={onToggle}
    >
      {open ? '收合 ▴' : `${text} ▾`}
    </button>
  )
}

function ArrivalCard({ flight, plan, first, mode, panel, onToggle }) {
  const brief = flightBrief(flight)
  return (
    <FlightStep
      icon="🛬"
      title={`航班抵達 ${plan.arrive}${flight.to ? ` · ${flight.to}` : ''}${flight.toTerminal ? ` T${flight.toTerminal}` : ''}`}
      tone={KIND_CARD.transport}
      action={<FlightToggle open={Boolean(panel)} onToggle={onToggle} text="航班" />}
    >
      {brief && <p className="font-medium text-ink tabular-nums">✈️ {brief}</p>}
      <p className="tabular-nums">
        🛂 入境領行李約 {ARRIVAL_BUFFER.immigration} 分（{plan.landed} 出關）→ {TRAVEL_MODES[mode].icon}{' '}
        {first ? `前往「${first}」${formatMinutes(plan.transfer)}（見下方路線）` : `進市區約 ${plan.transfer} 分（定位完成後重新估算）`}
      </p>
      <p className="mt-0.5">
        實際可開始行程：<strong className="text-base text-rose-deeper tabular-nums">{plan.ready}</strong>
        {plan.overnight && '（已是隔天，建議直接入住休息）'}
      </p>
    </FlightStep>
  )
}

// 最後一天時間軸最下方：出發前往回程機場（最晚出發時間＝起飛前提前報到－往機場的估算車程）
function DepartureCard({ flight, plan, from, airport, estimated, engine, mode, transit, panel, onToggle, onRide }) {
  const ride = rideBetween(from, airport)
  const target = airport ?? { name: flight.from || '機場', city: '' }
  const route = mode === 'transit' && from && !ride ? transit : null
  return (
    <FlightStep
      icon="✈️"
      title={`出發前往 ${target.name}`}
      tone={KIND_CARD.transport}
      action={<FlightToggle open={Boolean(panel)} onToggle={onToggle} text="航班" />}
    >
      <p>
        建議最晚 <strong className="text-base text-rose-deeper tabular-nums">{plan.leaveText}</strong> 出發
      </p>
      <p className="tabular-nums">
        {ride ? RIDE_TYPES[ride.type].icon : TRAVEL_MODES[mode].icon} 往機場{estimated ? formatMinutes(plan.transfer) : `約 ${plan.transfer} 分鐘（定位完成後重新估算）`} → 🧳 起飛前 2.5～3
        小時抵達、{plan.checkInText} 前報到 → ✈️ {plan.depart} 起飛
        {flight.no && ` · ${[flight.airline, flight.no].filter(Boolean).join(' ')}`}
      </p>
      {onRide && <LegRide ride={ride} stale={from?.rideOut} onSave={onRide} />}
      {route?.route && <TransitDetail transit={route} engine={engine} />}
      {from && (
        <a
          href={routeUrl(engine, from, target, ride ? RIDE_TYPES[ride.type].mode : mode)}
          target="_blank"
          rel="noreferrer"
          className="mt-1 inline-block font-medium text-rose-deep hover:underline"
        >
          {routeLinkText(engine, ride ? RIDE_TYPES[ride.type].mode : mode)}
        </a>
      )}
    </FlightStep>
  )
}

// 時間軸的頭尾：早上從住宿出發、晚上回到今晚住宿（釘在時間軸虛線上，和行程卡片對齊）
function HotelStop({ stay, role, sub, engine, onSetup }) {
  const start = role === 'start'
  const rail = `absolute left-[20px] border-l-2 border-dotted border-blush-300 ${start ? 'top-1/2 bottom-0' : 'top-0 bottom-1/2'}`
  if (!stay)
    return (
      <div className="relative pl-10">
        <span className={rail} aria-hidden="true" />
        <span className="absolute top-1/2 left-[7px] flex size-7 -translate-y-1/2 items-center justify-center rounded-full bg-white text-sm shadow-soft ring-2 ring-white" aria-hidden="true">
          🏨
        </span>
        <button
          type="button"
          className="flex min-h-11 w-full items-center gap-1.5 rounded-2xl border border-dashed border-gold-light bg-white/50 px-3 text-left text-xs font-medium text-amber-deep hover:bg-white"
          onClick={onSetup}
        >
          {start ? '還沒有出發的住宿，點此設定' : '還沒有今晚住宿，點此設定'}
        </button>
      </div>
    )
  return (
    <div className="relative pl-10">
      <span className={rail} aria-hidden="true" />
      <span className="absolute top-1/2 left-[5px] flex size-8 -translate-y-1/2 items-center justify-center rounded-full bg-stay text-base shadow-card ring-2 ring-white" aria-hidden="true">
        🏨
      </span>
      <div className={`${KIND_CARD.stay} px-3 py-2 shadow-soft`}>
        <p className="text-[11px] font-medium text-stay">{sub}</p>
        {stay.pending ? (
          <p className="text-sm font-bold break-words text-ink">住宿待確認{stay.note ? `（${stay.note}）` : ''}</p>
        ) : (
          <a href={placeUrl(engine, stay)} target="_blank" rel="noreferrer" className="block text-sm font-bold break-words text-ink hover:text-rose-deep">
            {stay.name}
          </a>
        )}
      </div>
    </div>
  )
}

// 中途去飯店：例如換城市那天搭高鐵到蘇州後先去飯店寄放行李，再繼續玩
function HotelStopAdder({ items, day, stays, onRun }) {
  const [open, setOpen] = useState(false)
  const [stayId, setStayId] = useState('')
  const [action, setAction] = useState('luggage')
  const choices = stays.filter((stay, index) => stay && !stay.pending && stays.findIndex((other) => isSameStay(other, stay)) === index)
  const picked = choices.find((stay) => stay.id === stayId) ?? choices[0]
  const changing = stayChanges(items, day)

  if (!open)
    return (
      <button
        type="button"
        className="flex min-h-11 w-full items-center justify-center gap-1 rounded-2xl border border-dashed border-gold-light bg-white/50 text-sm font-medium text-amber-deep transition-colors hover:bg-white"
        onClick={() => setOpen(true)}
      >
        🏨 中途去飯店（寄放行李／入住）
      </button>
    )
  return (
    <div className="animate-tab-in space-y-2.5 rounded-2xl border border-gold-light/60 bg-white/80 p-3">
      {choices.length === 0 ? (
        <p className="text-xs text-ink-soft">這天還沒有確定的住宿，先在上方「🏨」設定今晚住宿，再加入中途停靠。</p>
      ) : (
        <>
          {choices.length > 1 && (
            <Segmented
              label="哪一間飯店"
              name={`hotel-stop-${day}`}
              value={picked.id}
              onChange={setStayId}
              stretch
              options={choices.map((stay, index) => ({ key: stay.id, text: index === 0 ? '🌙 今晚的飯店' : '☀️ 昨晚的飯店' }))}
            />
          )}
          <p className="text-sm font-bold break-words text-ink">🏨 {picked.name}</p>
          <Segmented
            stretch
            label="去飯店做什麼"
            name={`hotel-action-${day}`}
            value={action}
            onChange={setAction}
            options={Object.entries(HOTEL_STOP_ACTIONS).map(([key, { name }]) => ({ key, text: name.replace('到飯店', '') }))}
          />
          <p className="text-[11px] leading-relaxed text-ink-soft">
            {changing ? '會放在當天最後一段交通（例如高鐵）之後' : '會放在當天最後'}，位置與導航沿用這間飯店，加入後可以拖曳調整順序。
          </p>
        </>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn min-h-9 px-3 text-sm text-ink-soft hover:text-rose-deep" onClick={() => setOpen(false)}>
          取消
        </button>
        {picked && (
          <button
            type="button"
            className="btn btn-primary min-h-9 px-4 text-sm"
            disabled={items.length >= MAX_STOPS}
            onClick={() =>
              onRun((latest) => withHotelStop(latest, day, picked.id, action), '沒有加入成功，請再試一次。').then((ok) => ok && setOpen(false))
            }
          >
            加入時間軸
          </button>
        )}
      </div>
    </div>
  )
}

// 太早或太晚、可能和航班衝突的行程卡片
const flightWarning = (place, plans) => flightConflict({ time: place.time, duration: place.duration, airport: isAirportStop(place) }, plans)

// 'YYYY-MM-DD' → '4/16（五）'
const dateLabel = (date) => {
  const [year, month, day] = date.split('-').map(Number)
  return `${month}/${day}（${'日一二三四五六'[new Date(year, month - 1, day).getDay()]}）`
}

const dayOptions = (count) => Array.from({ length: count }, (_, index) => index + 1)

// stretch：手機上撐滿整行、選項平均分配（sm 以上恢復依內容寬度）
function Segmented({ label, options, value, onChange, name, stretch = false, wrap = false }) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`${stretch ? 'flex w-full sm:inline-flex sm:w-auto' : 'inline-flex max-w-full'} ${wrap ? 'flex-wrap rounded-3xl' : 'rounded-full'} gap-1 border border-white/70 bg-blush-50/80 p-1 shadow-[inset_0_1px_2px_rgb(150_55_79/0.06)]`}
    >
      {options.map(({ key, text }) => (
        <label
          key={key}
          className={`${stretch ? 'flex-1 sm:flex-none' : ''} flex min-h-9 min-w-0 cursor-pointer items-center justify-center rounded-full px-3 text-xs font-medium whitespace-nowrap text-ink-soft transition-all duration-300 has-checked:bg-white has-checked:text-rose-deeper has-checked:shadow-card has-focus-visible:outline-2 has-focus-visible:outline-rose-deep sm:text-sm`}
        >
          <input type="radio" name={name} className="sr-only" checked={value === key} onChange={() => onChange(key)} />
          {text}
        </label>
      ))}
    </div>
  )
}

// 交通方式：膠囊顯示目前的方式，點開選擇，不佔一整列
function ModeSelect({ mode, onChange }) {
  const text = ({ icon, label }) => `${icon} ${label.split('／')[0]}`
  return (
    <label className="relative inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-ride-line bg-ride-soft px-3.5 text-xs font-medium text-ride has-focus-visible:outline-2 has-focus-visible:outline-rose-deep">
      {text(TRAVEL_MODES[mode])}
      <span aria-hidden="true">▾</span>
      <select aria-label="交通方式" className="absolute inset-0 cursor-pointer text-base opacity-0" value={mode} onChange={(event) => onChange(event.target.value)}>
        {Object.entries(TRAVEL_MODES).map(([key, value]) => (
          <option key={key} value={key}>
            {text(value)}
          </option>
        ))}
      </select>
    </label>
  )
}

function CitySelect({ value, cities, onChange, label }) {
  const options = [...cities, ...(value && !cities.includes(value) ? [value] : [])]
  if (options.length === 0) return null
  return (
    <label className="relative inline-flex min-h-7 shrink-0 cursor-pointer items-center gap-0.5 rounded-full border border-gold-light/60 bg-white/90 px-2.5 text-xs font-medium text-gold transition-colors hover:border-rose-deep hover:text-rose-deep has-focus-visible:outline-2 has-focus-visible:outline-rose-deep">
      📍 {value || '選城市'}
      <svg className="size-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
        <path d="m6 9 6 6 6-6" />
      </svg>
      <select aria-label={label} className="absolute inset-0 cursor-pointer opacity-0" value={value ?? ''} onChange={(event) => onChange(event.target.value)}>
        <option value="">未指定城市</option>
        {options.map((city) => (
          <option key={city} value={city}>
            {city}
          </option>
        ))}
      </select>
    </label>
  )
}

// ---- 頂部天數導覽列 ----
function DayTabs({ items, dayCount, selected, onSelect, onAdd, canAdd, className = '-mx-4 sm:-mx-6', padding = 'px-4 sm:px-6' }) {
  const listRef = useRef(null)
  useEffect(() => {
    // 只捲動天數列本身；scrollIntoView 會連外層卡片一起橫向捲動，把整個規劃器往左推出畫面
    const list = listRef.current
    const tab = list?.querySelector('[aria-current="true"]')
    if (!list || !tab) return
    const left = tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2
    list.scrollTo({ left: Math.max(0, left), behavior: 'smooth' })
  }, [selected])
  return (
    <nav aria-label="選擇天數" data-no-swipe className={className}>
      <div ref={listRef} className={`relative flex items-center gap-2.5 overflow-x-auto py-3 [scrollbar-width:none] ${padding}`}>
        {dayOptions(dayCount).map((day) => {
          const active = day === selected
          const city = cityOfDay(items, day)
          const count = placesOfDay(items, day).length
          return (
            <button
              key={day}
              type="button"
              aria-current={active}
              onClick={() => onSelect(day)}
              className={`flex h-11 min-w-20 shrink-0 flex-col items-center justify-center rounded-2xl px-3 leading-tight transition-all duration-300 ${
                active
                  ? 'border border-transparent bg-linear-to-br from-rose-deep to-blush-300 text-white shadow-glow'
                  : 'border border-white/80 bg-white/70 text-ink-soft shadow-soft hover:bg-white'
              }`}
            >
              <span className="text-sm font-bold tabular-nums">Day {day}</span>
              <span className={`max-w-24 truncate text-[11px] ${active ? 'text-white/90' : 'text-gold'}`}>
                {city || '未定城市'}
                {count > 0 && ` · ${count}`}
              </span>
            </button>
          )
        })}
        <button
          type="button"
          onClick={onAdd}
          disabled={!canAdd}
          className="flex h-11 min-w-20 shrink-0 items-center justify-center gap-0.5 rounded-2xl border border-dashed border-blush-300 bg-white/50 px-3 shadow-soft text-xs font-medium text-rose-deep transition-colors hover:bg-white disabled:opacity-40"
          aria-label="新增天數"
        >
          <span aria-hidden="true">
            ＋
          </span>
          新增天
        </button>
      </div>
    </nav>
  )
}

// ---- 住宿卡片 ----
function StayCard({ items, day, engine, onRun, onUpdate, onStyle, country }) {
  const { stay, carried } = stayOfDay(items, day)
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [withAddress, setWithAddress] = useState(false)
  const [editing, setEditing] = useState(false)
  const nights = stay?.nights ?? 1

  if (!stay) {
    const add = (pending) => {
      const text = name.trim().slice(0, MAX_STOP_NAME)
      if (!pending && !text) return
      const place = address.trim()
      const point = parseCoords(place)
      onRun(
        (latest) =>
          withStay(latest, day, pending ? { name: '住宿待確認', pending: true } : { name: text, ...(point ?? { address: place.slice(0, MAX_ADDRESS) }) }),
        '住宿沒有儲存成功，請再試一次。',
      )
      setName('')
      setAddress('')
      setWithAddress(false)
    }
    return (
      <div className="w-full min-w-0 rounded-2xl border border-dashed border-gold-light bg-white/60 p-3">
        <p className="text-sm font-medium text-amber-deep">🏨 今晚住哪裡？</p>
        <form
          className="mt-2 flex w-full min-w-0 gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            add(false)
          }}
        >
          <input
            className="field min-h-10 w-full min-w-0 flex-1 truncate text-sm"
            value={name}
            maxLength={MAX_STOP_NAME}
            onChange={(event) => setName(event.target.value)}
            placeholder="輸入飯店名稱"
            aria-label={`Day ${day} 住宿名稱`}
          />
          <button type="submit" className="btn btn-primary min-h-10 shrink-0 px-3 text-sm" disabled={!name.trim()}>
            設定
          </button>
        </form>
        {withAddress ? (
          <label className="mt-2 block text-xs text-ink-soft">
            📮 飯店詳細地址（選填，可從訂房確認信直接貼上，也可以貼經緯度或地圖分享網址）
            <input
              className="field mt-1 min-h-10 w-full min-w-0 text-sm"
              value={address}
              maxLength={500}
              onChange={(event) => setAddress(event.target.value)}
              placeholder={'例如：上海市徐匯區淮海中路1850號'}
              aria-label={`Day ${day} 住宿地址`}
            />
          </label>
        ) : (
          <button type="button" className="mt-1.5 text-xs font-medium text-rose-deep hover:underline" onClick={() => setWithAddress(true)}>
            ＋ 飯店詳細地址（選填）
          </button>
        )}
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button
            type="button"
            className="rounded-full bg-amber-soft/70 px-2.5 py-1 text-xs font-medium text-amber-deep hover:bg-amber-soft"
            onClick={() => add(true)}
          >
            ⏳ 標記住宿待確認
          </button>
        </div>
      </div>
    )
  }

  const nightNumber = carried ? day - stay.day + 1 : 1
  return (
    <div
      className={`relative overflow-hidden rounded-2xl border p-3 shadow-card ${
        stay.pending ? 'border-dashed border-gold-light bg-white/80' : 'border-gold-light/70 bg-linear-to-br from-amber-soft/70 via-white to-blush-50'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-white text-xl shadow-card" aria-hidden="true">
          🏨
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold tracking-wide text-amber-deep">
            {stay.pending
              ? '今晚住宿 · 待確認'
              : carried
                ? `續住 · 第 ${nightNumber} 晚（Day ${stay.day} 入住）`
                : nights > 1
                  ? `入住 · 連住 ${nights} 晚`
                  : '今晚住宿'}
          </p>
          {editing ? (
            <form
              className="mt-1 flex w-full min-w-0 flex-wrap gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                const text = event.currentTarget.elements.stay.value.trim()
                const place = event.currentTarget.elements.address.value.trim()
                const point = parseCoords(place)
                if (text)
                  onUpdate(stay.id, {
                    name: text,
                    pending: undefined,
                    ...(point ? { ...point, address: undefined } : { address: place.slice(0, MAX_ADDRESS) || undefined }),
                  }).then(
                    () => setEditing(false),
                    () => {},
                  )
              }}
            >
              <input
                name="stay"
                className="field min-h-9 w-full min-w-0 flex-1 text-sm"
                defaultValue={stay.pending ? '' : stay.name}
                maxLength={MAX_STOP_NAME}
                autoFocus
                aria-label="住宿名稱"
              />
              <input
                name="address"
                className="field order-last min-h-9 w-full min-w-0 basis-full text-sm"
                defaultValue={stay.address ?? ''}
                maxLength={500}
                placeholder="📮 飯店詳細地址或經緯度（選填）"
                aria-label="住宿詳細地址"
              />
              <button type="submit" className="btn btn-primary min-h-9 shrink-0 px-3 text-sm">
                儲存
              </button>
            </form>
          ) : stay.pending ? (
            <>
              <p className="mt-0.5 font-bold text-ink">第{day}天住宿（待確認）</p>
              {stay.note && <p className="mt-0.5 text-xs break-words text-ink-soft">備註：{stay.note}</p>}
            </>
          ) : (
            <>
              <a href={placeUrl(engine, stay)} target="_blank" rel="noreferrer" className="mt-0.5 block font-bold break-words text-ink hover:text-rose-deep">
                {stay.name}
              </a>
              {stay.address && <p className="mt-0.5 text-[11px] break-words text-ink-soft">📮 {stay.address}</p>}
              {stay.approx && <ApproxNote />}
            </>
          )}
          {!stay.pending && <HotelStylePicker stay={stay} country={country} onStyle={onStyle} />}
          {!carried && !stay.pending && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-full bg-white/90 ring-1 ring-gold-light/60">
                <button
                  type="button"
                  className="flex size-8 items-center justify-center rounded-full text-amber-deep disabled:opacity-30"
                  aria-label="少住一晚"
                  disabled={nights <= 1}
                  onClick={() => onUpdate(stay.id, { nights: nights - 1 > 1 ? nights - 1 : undefined }).catch(() => {})}
                >
                  －
                </button>
                <span className="px-1 text-xs font-bold text-amber-deep tabular-nums">連住 {nights} 晚</span>
                <button
                  type="button"
                  className="flex size-8 items-center justify-center rounded-full text-amber-deep disabled:opacity-30"
                  aria-label="多住一晚"
                  disabled={nights >= 30}
                  onClick={() =>
                    onRun(
                      (latest) =>
                        withDays(
                          latest.map((item) => (item.id === stay.id ? { ...item, nights: nights + 1 } : item)),
                          day + nights,
                        ),
                      '連住天數沒有儲存成功。',
                    )
                  }
                >
                  ＋
                </button>
              </div>
              {nights > 1 && (
                <span className="text-[11px] text-ink-soft">
                  自動同步到 Day {day + 1}
                  {nights > 2 && `～${day + nights - 1}`}
                </span>
              )}
            </div>
          )}
        </div>
        {!carried && (
          <div className="flex shrink-0 items-center [&_.btn-icon]:size-9 [&_svg]:size-4">
            <button type="button" className="btn-icon" aria-label="修改住宿名稱" onClick={() => setEditing((value) => !value)}>
              <PencilIcon />
            </button>
            <button
              type="button"
              className="btn-icon hover:text-expense"
              aria-label={stay.pending ? '移除待確認住宿' : `移除住宿：${stay.name}`}
              onClick={() => onRun((latest) => latest.filter((item) => item.id !== stay.id), '沒有移除成功。')}
            >
              <TrashIcon />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

// 住宿的微縮模型款式：依住宿所在國家只列出當地風格與都市飯店兩種（例如在中國只能選中式旅館或都市飯店），
// 沒有當地風格的國家只有都市飯店；美洲各國為美式都市酒店，並多一款美式特色住宿；續住的天數改的是同一筆住宿
function HotelStylePicker({ stay, country, onStyle }) {
  const choices = hotelStylesFor(country)
  const value = hotelStyleOf(stay, country)
  if (choices.length < 2)
    return <p className="mt-1.5 text-[11px] text-ink-soft">🧸 微縮模型：{HOTEL_STYLES[value].icon} {HOTEL_STYLES[value].label}（這個地區只有這一款）</p>
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] font-medium text-ink-soft">🧸 微縮模型</span>
      <Segmented
        label="住宿的微縮模型款式"
        name={`hotel-style-${stay.id}`}
        wrap
        options={choices.map((key) => ({ key, text: `${HOTEL_STYLES[key].icon} ${HOTEL_STYLES[key].label}` }))}
        value={value}
        onChange={(key) => onStyle(stay.id, key === choices[0] ? undefined : key)}
      />
    </div>
  )
}

// 車站的微縮模型款式：自動（相連的車站兩款交錯）、小火車站或現代火車站；同名車站在整趟旅程一起換
function StationStylePicker({ place, value, onStyle, onTrain }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5" onClick={(event) => event.stopPropagation()}>
      <span className="text-[11px] font-medium text-ink-soft">🧸 微縮模型</span>
      <Segmented
        label="車站的微縮模型款式"
        name={`station-style-${place.id}`}
        wrap
        options={[{ key: 'auto', text: '自動' }, ...Object.entries(STATION_STYLES).map(([key, { label }]) => ({ key, text: label }))]}
        value={value ?? 'auto'}
        onChange={(key) => onStyle(place, key === 'auto' ? undefined : key)}
      />
      <span className="text-[11px] font-medium text-ink-soft">🚆 列車款式</span>
      <Segmented
        label="列車款式"
        name={`train-style-${place.id}`}
        wrap
        options={[{ key: 'auto', text: '自動' }, ...Object.entries(TRAIN_STYLES).map(([key, { label }]) => ({ key, text: label }))]}
        value={trainStyleOf(place) ?? 'auto'}
        onChange={(key) => onTrain(place, key === 'auto' ? undefined : key)}
      />
    </div>
  )
}

// ---- 交通連接條 ----
// 大眾運輸資訊：AI 的路線（附查證提醒），沒有時只列當地實際通用的支付方式；不自行編造路線、班次或車資
function TransitDetail({ transit, engine }) {
  const rows = [
    ['🚇', '路線', transit.route],
    ['🕒', '班距／時刻', transit.schedule],
    ['💳', '支付方式', transit.payment],
    ['💰', '車資', transit.fare],
  ].filter(([, , text]) => text)
  return (
    <ul className="mt-1 w-full space-y-1">
      {rows.map(([icon, label, text]) => (
        <li key={label} className="flex items-start gap-1.5 rounded-lg bg-blush-50/80 px-2 py-1 text-[11px] leading-relaxed">
          <span aria-hidden="true">{icon}</span>
          <span className="shrink-0 font-medium text-rose-deeper">{label}</span>
          <span className="min-w-0 break-words text-ink">{text}</span>
        </li>
      ))}
      {transit.route && (
        <li className="px-1 text-[10px] text-ink-soft/80">🤖 AI 參考資訊，實際路線、班次與車資請以{MAP_ENGINES[engine].label}即時查詢為準</li>
      )}
    </ul>
  )
}

// 當天交通的估算依據與當地支付方式：每天只顯示一次，不在每一段重複（不自行編造路線、班次或車資）
function TransitNote({ total, mode, engine, countryCode }) {
  if (!total.legs) return null
  const basis = total.straight ? '📏 部分路段依直線距離估算' : '🛣️ 交通時間依路網距離估算'
  const hint = mode === 'transit' ? `大眾運輸即時班次請點各段的「${routeLinkText(engine, mode)}」` : `實際路況以${MAP_ENGINES[engine].short}導航為準`
  const payment = mode === 'transit' ? transitPayment(countryCode, { km: total.maxKm }) : ''
  return (
    <div className="space-y-0.5 text-[11px] leading-relaxed text-ink-soft">
      <p>
        {basis}，{hint}
      </p>
      {payment && (
        <p>
          💳 <span className="font-medium text-rose-deeper">支付方式</span> {payment}
        </p>
      )}
    </div>
  )
}

// 只查到鄉鎮中心的約略位置（地址沒有路名、OpenStreetMap 查不到門牌）：提醒可以貼精準座標
function ApproxNote() {
  return <p className="mt-1 text-[11px] leading-snug text-amber-deep">📍 約略位置（只定位到鄉鎮），交通時間僅供參考；點 ✏️ 貼上 Google 地圖長按複製的座標就會精準</p>
}

// 時間軸的虛線（交通段與行程卡片共用，對齊編號圓點的中心）
const RAIL = 'absolute top-0 bottom-0 left-[20px] border-l-2 border-dotted border-blush-300'

// 交通連接條：一行顯示交通方式、時間、距離與外部路線；AI 的參考路線另起一行，班距、支付與車資收在展開裡
// 使用者自己安排的火車、地鐵等（ride）優先於 AI 的參考路線
function Leg({ from, to, mode: dayMode, engine, label, transit: aiTransit, roadKm, extra = null, fix = [], waiting = false, onFix, onRide }) {
  const estimate = estimateLeg(from, to, dayMode, roadKm)
  const ride = rideBetween(from, to)
  const mode = ride ? RIDE_TYPES[ride.type].mode : dayMode
  const transit = ride ? null : aiTransit
  const [fixing, setFixing] = useState(false)
  const canFix = !estimate && fix.length > 0 && onFix
  if (estimate?.same)
    return (
      <div className="relative py-1.5 pl-10">
        <span className={RAIL} aria-hidden="true" />
        <p className="px-1 text-[11px] text-ink-soft">
          📍 {label ? `${label}，` : ''}與上一站同一地點{to.at ? `（${to.at}）` : ''}，不需移動
        </p>
      </div>
    )
  const more = transit && [transit.schedule, transit.payment, transit.fare].some(Boolean)
  return (
    <div className="relative py-1.5 pl-10">
      <span className={RAIL} aria-hidden="true" />
      <div className="flex min-w-0 items-center gap-1.5 px-1 text-xs text-ink-soft">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-0.5">
        <span aria-hidden="true">{ride ? RIDE_TYPES[ride.type].icon : estimate?.walk ? TRAVEL_MODES.walking.icon : TRAVEL_MODES[mode].icon}</span>
        {label && <span className="text-[11px] text-gold">{label}</span>}
        {estimate ? (
          <span className="text-[15px] font-bold text-ink tabular-nums">
            {estimate.walk ? '步行' : ''}
            {formatMinutes(estimate.minutes)}
            {estimate.km !== null && <span className="ml-1.5 text-xs font-medium text-ink-soft">{formatKm(estimate.km)}</span>}
          </span>
        ) : canFix ? (
          <button
            type="button"
            aria-expanded={fixing}
            className="text-left text-[11px] font-medium text-amber-deep underline decoration-dotted underline-offset-2"
            onClick={() => setFixing((value) => !value)}
          >
            📍 {fix.map((item) => item.name).join('、')} 還沒定位，點此填地址或座標
          </button>
        ) : (
          <span>{waiting ? '選好店家後估算時間' : '定位完成後估算時間'}</span>
        )}
        {estimate?.tip && !estimate.walk && <span className="text-[11px]">· {estimate.tip}</span>}
        </div>
        <a
          href={routeUrl(engine, from, to, mode)}
          target="_blank"
          rel="noreferrer"
          className="-my-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-white/90 text-ride ring-1 ring-ride-line hover:bg-ride-soft"
          title={routeLinkText(engine, mode)}
          aria-label={`${routeLinkText(engine, mode)}：${from.name} 到 ${to.name}`}
        >
          <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15" />
          </svg>
        </a>
      </div>
      {onRide && <LegRide ride={ride} stale={to.ride ?? from.rideOut} onSave={onRide} />}
      {transit?.route && (
        <p className="mt-0.5 px-1 text-[11px] leading-relaxed break-words text-ink-soft">
          🚇 {transit.route} <span className="text-ink-soft/70">（AI 參考）</span>
        </p>
      )}
      {more && (
        <details className="px-1 text-[11px]">
          <summary className="cursor-pointer text-rose-deep">班距、支付與車資</summary>
          <TransitDetail transit={{ ...transit, route: '' }} engine={engine} />
          <p className="px-1 text-[10px] text-ink-soft/80">🤖 AI 參考資訊，實際路線、班次與車資請以{MAP_ENGINES[engine].label}即時查詢為準</p>
        </details>
      )}
      {canFix && fixing && <LocateFixer items={fix} onFix={onFix} onDone={() => setFixing(false)} />}
      {extra}
    </div>
  )
}

// 交通段上的手動定位：直接填地址、貼經緯度或地圖網址（住宿與寄放行李卡片會一起更新）
function LocateFixer({ items, onFix, onDone }) {
  const [error, setError] = useState('')
  return (
    <div className="mt-1.5 space-y-2 rounded-2xl bg-white/90 p-2.5 text-xs shadow-card ring-1 ring-blush-100">
      {items.map((item) => (
        <form
          key={item.id}
          className="space-y-1"
          onSubmit={(event) => {
            event.preventDefault()
            const value = event.currentTarget.elements.value.value.trim()
            if (!value) return
            if (isShortMapLink(value) && !parseCoords(value)) {
              setError('這種短網址裡沒有座標，請改在 Google 地圖長按位置、複製上方的座標（例如 31.0868, 121.7543）貼上')
              return
            }
            setError('')
            onFix(item.id, value)
            onDone()
          }}
        >
          <p className="font-medium break-words text-ink">📮 {item.name}</p>
          <div className="flex min-w-0 gap-1.5">
            <input
              name="value"
              className="field min-h-9 w-full min-w-0 flex-1 text-xs"
              defaultValue={item.address ?? ''}
              maxLength={500}
              placeholder="地址、經緯度或高德地圖網址"
              aria-label={`${item.name} 的詳細地址或經緯度`}
            />
            <button type="submit" className="btn btn-primary min-h-9 shrink-0 px-3 text-xs">
              定位
            </button>
          </div>
        </form>
      ))}
      {error && <p className="text-[11px] leading-snug text-expense">{error}</p>}
      <p className="text-[11px] leading-snug text-ink-soft">{LOCATE_TIP}</p>
    </div>
  )
}

const LOCATE_TIP = '鄉下的村莊地址常常查不到：在 Google 地圖長按那個位置，複製上方出現的座標貼上最準 🎯'

// 跨城市卻沒有出發車站（例如從上海的飯店直接連到「蘇州站」）：提醒補上出發城市的車站，只列真實的主要車站，不寫車次
function StationPrompt({ city, onAdd }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const options = stationsOfCity(city)
  if (!open)
    return (
      <button
        type="button"
        className="mt-1 ml-1 inline-flex min-h-7 items-center gap-1 rounded-full bg-amber-soft/70 px-2.5 text-[11px] font-medium text-amber-deep ring-1 ring-gold-light/60 hover:bg-white"
        onClick={() => setOpen(true)}
      >
        🚄 跨城移動：還沒有{city}的出發車站，點此補上
      </button>
    )
  const add = (name) => name.trim() && onAdd(name.trim())
  return (
    <div className="animate-tab-in mt-1 space-y-2 rounded-2xl border border-gold-light/60 bg-white/85 p-2.5 shadow-soft">
      <p className="text-[11px] font-medium text-ink-soft">從{city}哪個車站出發？（車次與時刻請在 Trip.com／12306 查詢）</p>
      {options.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {options.map((name) => (
            <button
              key={name}
              type="button"
              className="min-h-8 rounded-full bg-blush-50 px-3 text-xs font-medium text-rose-deeper ring-1 ring-blush-200 hover:bg-white"
              onClick={() => add(name)}
            >
              🚉 {name}
            </button>
          ))}
        </div>
      )}
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          add(text)
        }}
      >
        <input
          className="field min-h-9 min-w-0 flex-1 text-sm"
          value={text}
          maxLength={MAX_STOP_NAME}
          placeholder={options.length ? '或輸入其他車站' : `輸入${city}的車站名稱`}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className="btn btn-primary min-h-9 px-3 text-sm" disabled={!text.trim()}>
          加入
        </button>
        <button type="button" className="btn min-h-9 px-2 text-sm text-ink-soft" onClick={() => setOpen(false)}>
          取消
        </button>
      </form>
    </div>
  )
}

// ---- 行程卡片 ----
function PlaceEditor({ place, onSave, onCancel }) {
  const [form, setForm] = useState({
    name: place.name,
    address: place.address ?? '',
    kind: place.kind,
    time: place.time ?? '',
    duration: place.duration ? String(place.duration) : '',
    bestTimeTip: place.bestTimeTip ?? '',
    note: place.note ?? '',
  })
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }))
  return (
    <form
      className="mt-2 grid gap-2 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault()
        const duration = Math.round(Number(form.duration))
        if (!form.name.trim()) return
        onSave({
          name: form.name.trim(),
          ...(parseCoords(form.address)
            ? { ...parseCoords(form.address), address: undefined }
            : { address: form.address.trim().slice(0, MAX_ADDRESS) || undefined }),
          kind: form.kind,
          time: form.time || undefined,
          duration: duration > 0 ? duration : undefined,
          bestTimeTip: form.bestTimeTip.trim() || undefined,
          note: form.note.trim() || undefined,
        })
      }}
    >
      <label className="text-xs text-ink-soft sm:col-span-2">
        名稱
        <input className="field mt-1 min-h-10 w-full text-sm" value={form.name} maxLength={MAX_STOP_NAME} onChange={set('name')} />
      </label>
      <label className="text-xs text-ink-soft sm:col-span-2">
        📍 詳細地址（選填，名稱抓不到位置時填入；也可以貼經緯度或地圖分享網址）
        <input
          className="field mt-1 min-h-10 w-full text-sm"
          value={form.address}
          maxLength={500}
          onChange={set('address')}
          placeholder={'例如：上海市徐匯區淮海中路1850號'}
        />
      </label>
      <label className="text-xs text-ink-soft">
        分類
        <select className="field mt-1 min-h-10 w-full text-sm" value={form.kind} onChange={set('kind')}>
          {PLACE_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {STOP_KINDS[kind].icon} {STOP_KINDS[kind].label}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-ink-soft">
          時間
          <input type="time" className="field mt-1 min-h-10 w-full text-sm" value={form.time} onChange={set('time')} />
        </label>
        <label className="text-xs text-ink-soft">
          停留（分）
          <input
            type="number"
            min="0"
            max="720"
            step="15"
            inputMode="numeric"
            className="field mt-1 min-h-10 w-full text-sm"
            value={form.duration}
            onChange={set('duration')}
          />
        </label>
      </div>
      <label className="text-xs text-ink-soft sm:col-span-2">
        ⏰ 錯峰時段與避坑提示
        <input
          className="field mt-1 min-h-10 w-full text-sm"
          value={form.bestTimeTip}
          maxLength={MAX_TIP}
          onChange={set('bestTimeTip')}
          placeholder="例如：開門就進，避開 10 點後的團客"
        />
      </label>
      <label className="text-xs text-ink-soft sm:col-span-2">
        備註
        <input className="field mt-1 min-h-10 w-full text-sm" value={form.note} maxLength={MAX_STOP_NOTE} onChange={set('note')} />
      </label>
      <div className="flex gap-2 sm:col-span-2">
        <button type="button" className="btn btn-secondary min-h-10 px-4 text-sm" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="btn btn-primary min-h-10 flex-1 text-sm">
          儲存
        </button>
      </div>
    </form>
  )
}

// 行程卡片右上角的 ⋯ 操作選單：點外面或按 Esc 關閉，刪除要再按一次確認
function CardMenu({ name, open, onOpenChange, actions }) {
  const [confirming, setConfirming] = useState(null)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const close = (event) => {
      if (!ref.current?.contains(event.target)) onOpenChange(false)
    }
    const escape = (event) => event.key === 'Escape' && onOpenChange(false)
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [open, onOpenChange])
  const choose = (action) => {
    if (action.confirm && confirming !== action.key) return setConfirming(action.key)
    setConfirming(null)
    onOpenChange(false)
    action.run()
  }
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={`${name} 的操作`}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`flex size-8 items-center justify-center rounded-full text-lg leading-none font-bold text-ink-soft transition-colors hover:bg-white hover:text-rose-deep ${open ? 'bg-white text-rose-deep shadow-card' : ''}`}
        onClick={() => {
          setConfirming(null)
          onOpenChange(!open)
        }}
      >
        ⋯
      </button>
      {open && (
        <ul
          role="menu"
          className="animate-tab-in absolute top-9 right-0 z-30 max-h-72 w-44 overflow-y-auto overscroll-contain rounded-2xl border border-white bg-white/95 p-1 shadow-lift ring-1 ring-blush-100 backdrop-blur-md"
        >
          {actions.map((action) => (
            <li key={action.key} role="none">
              <button
                type="button"
                role="menuitem"
                className={`flex min-h-9 w-full items-center rounded-xl px-2.5 text-left text-sm transition-colors ${
                  action.danger ? 'text-expense hover:bg-expense/10' : 'text-ink hover:bg-blush-50'
                } ${confirming === action.key ? 'bg-expense font-bold text-white hover:bg-expense' : ''}`}
                onClick={() => choose(action)}
              >
                {confirming === action.key ? action.confirm : action.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function PlaceCard({
  place,
  number,
  total,
  day,
  dayCount,
  engine,
  dayCity,
  active,
  status,
  leg,
  warning,
  onSelect,
  onMove,
  onMoveDay,
  onUpdate,
  onRemove,
  onRetry,
  onMakeStay,
  carrying,
  date,
  located = place,
  stationStyle,
  onTrainStyle,
  onStationStyle,
  conflict,
  shopPicker,
}) {
  // 待選店家：虛線框，按「選店家」直接在卡片裡挑
  const undecided = isPlaceholderStop(place)
  const [picking, setPicking] = useState(false)
  const [editing, setEditing] = useState(false)
  const alerts = timingAlerts(place, date)
  const [menuOpen, setMenuOpen] = useState(false)
  const { itemProps, handle, isDragging } = useSortableItem({ id: place.id, name: place.name, handleClassName: 'size-8 text-blush-300 opacity-60 hover:opacity-100' })
  const kind = STOP_KINDS[place.kind]
  // 地址、時段資料與模型款式收在「更多」裡，卡片平常只留幾點、去哪、停多久與提醒
  const [detail, setDetail] = useState(false)
  const showCity = place.city && place.city !== dayCity // 和當天城市不同（例如跨城移動）才標示
  const hasDetail = Boolean(located.at || place.address || located.approx || place.timing || carrying || onStationStyle)
  const stop = (event) => event.stopPropagation()
  return (
    <li {...itemProps} id={`stop-${place.id}`} className={`scroll-mt-24 scroll-mb-40 ${isDragging ? 'relative z-10' : menuOpen ? 'relative z-20' : ''}`}>
      {leg}
      <div className="relative pl-10">
        <span className={RAIL} aria-hidden="true" />
        <span className={`absolute top-2.5 left-[7px] flex size-7 items-center justify-center rounded-full ${kind.dot} text-xs font-bold text-white tabular-nums shadow-card ring-2 ring-white`}>
          {number}
        </span>
      <div
        onClick={() => onSelect(place.id)}
        className={`${undecided ? 'rounded-2xl border-2 border-dashed border-food bg-white/80' : KIND_CARD[place.kind]} p-2.5 transition-all duration-300 ${
          active ? 'shadow-lift ring-2 ring-rose-deep' : conflict ? 'shadow-card ring-2 ring-expense' : undecided ? '' : 'shadow-card'
        } ${isDragging ? 'opacity-90 shadow-lift' : ''}`}
      >
        <div className="flex items-start gap-1.5">
          <div className="min-w-0 flex-1 pt-1 pl-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {place.time && <span className={`text-lg leading-6 font-bold tabular-nums ${conflict ? 'text-expense' : kind.text}`}>{place.time}</span>}
              <label
                className={`relative inline-flex min-h-6 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-white/90 px-2 text-[11px] font-bold has-focus-visible:outline-2 has-focus-visible:outline-rose-deep ${kind.text}`}
                onClick={stop}
              >
                <span aria-hidden="true">{kind.icon}</span>
                {isLuggagePickup(place) ? '領取行李' : kind.label}
                <span aria-hidden="true">▾</span>
                <select
                  aria-label={`${place.name}的類型`}
                  className="absolute inset-0 w-full cursor-pointer text-base opacity-0"
                  value={place.kind}
                  onChange={(event) => onUpdate({ kind: event.target.value }).catch(() => {})}
                >
                  {PLACE_KINDS.map((key) => (
                    <option key={key} value={key}>
                      {STOP_KINDS[key].icon} {STOP_KINDS[key].label}
                    </option>
                  ))}
                </select>
              </label>
              {!isAirportStop(place) && place.duration && <span className="text-xs text-ink-soft">停留 {formatDuration(place.duration)}</span>}
              {showCity && <span className="text-xs text-ink-soft">{place.city}</span>}
            </div>
            {undecided ? (
              <p className="mt-0.5 text-[17px] leading-snug font-bold break-words text-ink">{place.name}</p>
            ) : (
              <a
                href={placeUrl(engine, located)}
                target="_blank"
                rel="noreferrer"
                className="mt-0.5 inline-block max-w-full text-[17px] leading-snug font-bold break-words text-ink hover:text-rose-deep"
                onClick={stop}
              >
                {place.name}
              </a>
            )}
          </div>
          <div className="flex shrink-0 items-center" onClick={stop}>
            {handle}
            <CardMenu
              name={place.name}
              open={menuOpen}
              onOpenChange={setMenuOpen}
              actions={[
                { key: 'edit', label: editing ? '✏️ 收合編輯' : '✏️ 編輯', run: () => setEditing((value) => !value) },
                number > 1 && { key: 'up', label: '⬆️ 往前移', run: () => onMove(-1) },
                number < total && { key: 'down', label: '⬇️ 往後移', run: () => onMove(1) },
                ...dayOptions(dayCount)
                  .filter((option) => option !== day)
                  .map((option) => ({ key: `day-${option}`, label: `📅 移到 Day ${option}`, run: () => onMoveDay(option) })),
                { key: 'remove', label: '🗑️ 刪除', danger: true, confirm: `確定刪除「${place.name}」？`, run: onRemove },
              ].filter(Boolean)}
            />
          </div>
        </div>
        {/* 名稱以下用整張卡片的寬度 */}
        <div className="pl-1">
          <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            {place.note && <p className="mt-0.5 text-xs break-words text-ink">💬 {place.note}</p>}
            {place.bestTimeTip && <p className="mt-0.5 text-xs leading-relaxed break-words text-ink">⏰ {place.bestTimeTip}</p>}
            {isAirportStop(place) && <p className="mt-0.5 text-xs font-medium text-ink">🧳 建議提前 2.5～3 小時抵達辦理登機</p>}
            {warning && <p className="mt-1 text-xs font-bold text-expense">⚠️ {warning}</p>}
            {alerts.closed && <p className="mt-1 text-xs font-bold text-expense">🚫 這天公休</p>}
            {alerts.crowded && (
              <p className="mt-1 text-xs font-medium text-amber-deep">⚠️ 這個時段通常人多（{place.timing.grounded ? '網路評價' : 'AI 推測'}）</p>
            )}
            {(carrying || status === 'miss') && (
              <div className="mt-1 flex flex-wrap items-center gap-2">
                {carrying && <span className="inline-flex min-h-6 items-center rounded-full bg-white/80 px-2 text-[11px] font-medium text-amber-deep">🧳 行李隨身</span>}
                {status === 'miss' && place.kind !== 'luggage' && (
                  <button
                    type="button"
                    className="min-h-7 text-[11px] text-amber-deep underline underline-offset-2"
                    onClick={(event) => {
                      stop(event)
                      onRetry()
                    }}
                  >
                    找不到位置，重試
                  </button>
                )}
              </div>
            )}
          </div>
            {hasDetail && (
                  <button
                    type="button"
                    aria-expanded={detail}
                    aria-label={`${place.name} 的更多資訊`}
                    className="-mr-1 -mb-1 min-h-8 shrink-0 rounded-full px-2 text-[11px] font-medium text-ink-soft hover:text-rose-deep"
                    onClick={(event) => {
                      stop(event)
                      setDetail((value) => !value)
                    }}
                  >
                    {detail ? '收合 ▴' : '更多 ▾'}
                  </button>
                )}
          </div>
            {detail && hasDetail && (
              <div className="animate-tab-in mt-1.5 rounded-xl bg-white/75 px-2.5 pt-1 pb-2">
                {located.at ? (
                  <p className="mt-1 text-[11px] break-words text-ink-soft">🏨 位置同 {located.at}</p>
                ) : (
                  place.address && <p className="mt-1 text-[11px] break-words text-ink-soft">📍 {place.address}</p>
                )}
                {located.approx && <ApproxNote />}
                {place.timing && <TimingLine timing={place.timing} />}
                {carrying && <p className="mt-1 text-[11px] leading-relaxed text-amber-deep">⚠️ {LUGGAGE_WARNING}</p>}
                {onStationStyle && <StationStylePicker place={place} value={stationStyle} onStyle={onStationStyle} onTrain={onTrainStyle} />}
              </div>
            )}
            {conflict && (
              <div className="mt-1.5 rounded-xl bg-white/90 px-2.5 py-2 text-xs text-ink ring-1 ring-expense/40" onClick={stop}>
                <p className="font-bold text-expense">⏱️ 時間趕不上，最快 {conflict.earliest} 才會到</p>
                <p className="mt-0.5 text-ink-soft">{conflict.reason}</p>
                {conflict.suggest ? (
                  <button
                    type="button"
                    className="mt-1.5 min-h-9 rounded-full bg-expense px-3.5 text-xs font-bold text-white tabular-nums"
                    onClick={() => onUpdate({ time: conflict.suggest }).catch(() => {})}
                  >
                    改成 {conflict.suggest}
                  </button>
                ) : (
                  <p className="mt-0.5 font-medium">{conflict.fixed ? '這是發車時間，請提早離開上一站，或改搭晚一點的車。' : '當天已經排不下，請縮短停留或移到其他天。'}</p>
                )}
              </div>
            )}
            {undecided && shopPicker && (
              <div onClick={stop}>
                <button
                  type="button"
                  aria-expanded={picking}
                  className="mt-2 min-h-10 rounded-full bg-food px-4 text-sm font-bold text-white shadow-card"
                  onClick={() => setPicking((value) => !value)}
                >
                  {picking ? '收合 ▴' : '🍴 選店家'}
                </button>
                {picking && shopPicker}
              </div>
            )}
            {isPendingStayName(place.name) && (
              <button
                type="button"
                className="mt-1.5 rounded-full bg-amber-soft/80 px-2.5 py-1 text-xs font-medium text-amber-deep hover:bg-amber-soft"
                onClick={(event) => {
                  stop(event)
                  onMakeStay()
                }}
              >
                🏨 改為今晚住宿（待確認）
              </button>
            )}
        </div>
        {editing && (
          <div onClick={stop}>
            <PlaceEditor
              place={place}
              onCancel={() => setEditing(false)}
              onSave={(changes) =>
                onUpdate(changes).then(
                  () => setEditing(false),
                  () => {},
                )
              }
            />
          </div>
        )}
      </div>
      </div>
    </li>
  )
}

// ---- 網路評價時段：卡片上的一行摘要，點開看建議與來源 ----
function TimingLine({ timing }) {
  const [open, setOpen] = useState(false)
  const parts = [
    timing.best && `👍 最佳 ${formatRange(timing.best)}`,
    timing.quiet && `🙂 人少 ${formatRange(timing.quiet)}`,
    timing.closed?.length && `公休 ${timing.closed.join('、')}`,
  ].filter(Boolean)
  const label = parts.length
    ? parts.join(' · ')
    : timing.avoid?.length
      ? `😵 人多 ${timing.avoid.map(formatRange).join('、')}`
      : hasTimingData(timing)
        ? '💡 時段建議'
        : '🔎 查不到明確時段'
  return (
    <div className="mt-1" onClick={(event) => event.stopPropagation()}>
      <button
        type="button"
        aria-expanded={open}
        className="inline-flex max-w-full items-start gap-1 text-left text-[11px] leading-relaxed font-medium text-rose-deeper hover:text-rose-deep"
        onClick={() => setOpen((value) => !value)}
      >
        <span className="min-w-0 break-words">{label}</span>
        {!timing.grounded && <span className="shrink-0 font-normal text-ink-soft">· 🤖 AI 推測</span>}
        <span aria-hidden="true" className="shrink-0 text-ink-soft">
          {open ? '▴' : '▾'}
        </span>
      </button>
      {open && (
        <div className="mt-1 space-y-1 rounded-xl bg-white/80 px-2.5 py-2 text-[11px] leading-relaxed text-ink-soft ring-1 ring-blush-100">
          {timing.avoid?.length > 0 && <p>😵 人多／不建議：{timing.avoid.map(formatRange).join('、')}</p>}
          {timing.tip && <p className="text-ink">💡 {timing.tip}</p>}
          {!hasTimingData(timing) && <p>網路上沒有找到這個地點明確的時段資料。</p>}
          {timing.sources?.length > 0 && (
            <ul className="space-y-0.5">
              {timing.sources.map((source) => (
                <li key={source.uri} className="min-w-0 truncate">
                  🔗{' '}
                  <a href={source.uri} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-rose-deep">
                    {source.title}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {!timing.grounded && <p className="text-amber-deep">🤖 AI 推測，未找到網路依據，僅供參考。</p>}
          <p className="text-[10px] text-ink-soft/80">
            {timing.grounded ? '依網路評價整理' : 'AI 推測'} · 查詢於 {timing.checkedAt}
          </p>
        </div>
      )}
    </div>
  )
}

function ReasonBox({ result }) {
  const ai = useAiStatus()
  if (!result?.reason) return null
  return (
    <div className="rounded-xl bg-amber-soft/50 px-3 py-2 text-xs leading-relaxed text-amber-deep">
      <p>{result.reasonText ?? FALLBACK_REASONS[result.reason]}</p>
      {(result.reason === 'busy' || result.reason === 'quota') && (
        <p className="mt-0.5 font-medium tabular-nums">{ai.wait ? `⏳ AI 冷卻中，${formatWait(ai.wait)}後可再試` : '✨ 冷卻結束，可以再試一次 AI 排程'}</p>
      )}
      {result.errorCode && <p className="mt-0.5 font-mono text-[10px] text-amber-deep/80">錯誤代碼：{result.errorCode}</p>}
      {result.reason === 'notready' && (
        <p className="mt-1">
          到{' '}
          <a href={AI_LOGIC_CONSOLE} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2 hover:text-rose-deep">
            Firebase Console 的 AI Logic ↗
          </a>{' '}
          啟用後再試一次。
        </p>
      )}
      {result.reason === 'appcheck' && (
        <p className="mt-1">
          請到{' '}
          <a href={APP_CHECK_CONSOLE} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2 hover:text-rose-deep">
            Firebase Console 的 App Check ↗
          </a>{' '}
          確認網頁應用程式已登記 Fraud Defense（reCAPTCHA Enterprise）網站金鑰，且允許網域包含 {window.location.hostname}；設定好後
          <button type="button" className="mx-0.5 font-medium underline underline-offset-2 hover:text-rose-deep" onClick={() => window.location.reload()}>
            重新整理頁面
          </button>
          再試一次。
        </p>
      )}
    </div>
  )
}

// ---- 順路私房推薦：當日時間軸下方的單排橫向小卡（只在這一列左右滑動） ----
function Gems({ gems, onAdd }) {
  if (!gems?.length) return null
  return (
    <section aria-label="順路私房推薦" className="animate-tab-in">
      <h4 className="text-sm font-bold text-rose-deeper">✨ 順路私房推薦</h4>
      <ul data-no-swipe className="-mx-2 -mb-2 flex snap-x scroll-px-2 gap-2 overflow-x-auto overscroll-x-contain px-2 pt-2 pb-3.5 [scrollbar-width:none]">
        {gems.map((gem) => (
          <li
            key={gem.name}
            className="flex w-44 shrink-0 snap-start flex-col rounded-2xl border border-white/80 bg-linear-to-br from-white/95 to-amber-soft/50 p-2.5 shadow-card"
          >
            <p className="text-sm font-bold break-words text-ink">
              <span aria-hidden="true">{STOP_KINDS[gem.kind].icon} </span>
              {gem.name}
            </p>
            {gem.reason && <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-ink-soft">{gem.reason}</p>}
            <div className="mt-auto pt-2">
              <button
                type="button"
                className="rounded-full bg-linear-to-r from-rose-deep to-blush-300 px-2.5 py-1 text-xs font-medium text-white"
                onClick={() => onAdd(gem)}
                aria-label={`把${gem.name}加入行程`}
              >
                ＋ 加入
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ---- ＋ 新增行程：直接加到這一天的最後（可一次輸入多個，用「、」或換行分隔） ----
// 替「待選店家」挑店：自己輸入店名，或從附近推薦挑一家；選了就換掉那張卡片，時間與停留不變
function ShopPicker({ goal, engine, items, day, onPick }) {
  const [name, setName] = useState('')
  return (
    <div className="animate-tab-in mt-2 space-y-2">
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (name.trim()) onPick({ name: name.trim() })
        }}
      >
        <input
          className="field min-h-10 min-w-0 flex-1 text-sm"
          value={name}
          maxLength={MAX_STOP_NAME}
          aria-label="店名"
          placeholder="想好了？輸入店名"
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" className="btn btn-primary min-h-10 shrink-0 px-4 text-sm" disabled={!name.trim()}>
          確定
        </button>
      </form>
      <FoodExplorer goal={goal} engine={engine} items={items} day={day} onPick={onPick} />
    </div>
  )
}

// ＋ 新增行程：先選要加景點、餐廳、購物、娛樂還是交通（使用者指定同一個入口），再填對應的欄位
const ADD_KINDS = {
  spot: { icon: '📍', text: '景點', hint: '例如：武康大樓、豫園', tone: 'border-spot-line bg-spot-soft' },
  food: { icon: '🍜', text: '餐廳', hint: '例如：南翔小籠、老吉士酒家', tone: 'border-food-line bg-food-soft' },
  shop: { icon: '🛍️', text: '購物', hint: '例如：百貨、超市、紀念品店', tone: 'border-shop-line bg-shop-soft' },
  fun: { icon: '🎡', text: '娛樂', hint: '例如：迪士尼樂園、動物園、水族館', tone: 'border-fun-line bg-fun-soft' },
  transport: { icon: '🚄', text: '交通', tone: 'border-ride-line bg-ride-soft' },
}
function AddPlace({ goal, items, day, places, legs, onRun, onSaveLeg }) {
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState('spot')
  const close = () => setOpen(false)
  if (!open)
    return (
      <button
        type="button"
        className="flex min-h-12 w-full items-center justify-center gap-1 rounded-2xl border border-dashed border-blush-300 bg-white/50 text-sm font-medium text-rose-deep transition-colors hover:bg-white"
        onClick={() => setOpen(true)}
      >
        <PlusIcon /> 新增行程<span className="text-xs text-ink-soft">（景點・餐廳・購物・娛樂・交通）</span>
      </button>
    )
  return (
    <div className={`animate-tab-in space-y-3 rounded-2xl border p-3 ${ADD_KINDS[kind].tone}`}>
      <p className="text-sm font-bold text-ink">要加什麼到 Day {day}？</p>
      <div role="radiogroup" aria-label="要新增的類型" className="grid grid-cols-5 gap-1.5">
        {Object.entries(ADD_KINDS).map(([key, { icon, text }]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={kind === key}
            className={`flex min-h-14 flex-col items-center justify-center rounded-2xl text-sm leading-tight font-bold transition-colors ${
              kind === key ? `${STOP_KINDS[key].dot} text-white shadow-card` : 'bg-white/90 text-ink ring-1 ring-blush-100 hover:bg-white'
            }`}
            onClick={() => setKind(key)}
          >
            <span aria-hidden="true">{icon}</span>
            {text}
          </button>
        ))}
      </div>
      {kind === 'transport' ? (
        <AddRide goal={goal} items={items} day={day} places={places} legs={legs} onRun={onRun} onSaveLeg={onSaveLeg} onClose={close} />
      ) : (
        <AddByName kind={kind} goal={goal} items={items} day={day} onRun={onRun} onClose={close} />
      )}
    </div>
  )
}

// 用名稱新增景點、餐廳、購物或娛樂：可一次輸入多個，只輸入一個時可以填時間（依時間排進時間軸）
function AddByName({ kind, goal, items, day, onRun, onClose }) {
  const [text, setText] = useState('')
  const [time, setTime] = useState('')
  // 選了餐廳、購物、娛樂就照選的；選景點時仍辨識得出住宿、車站與寄放行李（例如「蘇州站」）
  const preview = (text.trim() ? parsePool(text, { cities: goal.cities ?? [], countryCode: goal.countryCode }) : []).map((place) =>
    kind !== 'spot' || place.kind === 'food' ? { ...place, kind } : place,
  )
  const room = Math.max(0, MAX_STOPS - items.length)
  const single = preview.length === 1 && preview[0].kind !== 'stay'

  function add(event) {
    event.preventDefault()
    if (preview.length === 0 || room === 0) return
    onRun((latest) => {
      let next = latest
      for (const place of preview) {
        if (next.length >= MAX_STOPS) break
        const city = place.city || cityOfDay(next, day)
        // 住宿：這天還沒有住宿就設成今晚住宿，否則當成一般行程
        if (place.kind === 'stay' && !stayOfDay(next, day).stay) next = withStay(next, day, place)
        else {
          const card = { ...place, id: newStopId(), kind: place.kind === 'stay' ? 'spot' : place.kind, day, ...(city && { city }) }
          next = single && time ? insertByTime(next, day, { ...card, time }) : [...next, card]
        }
      }
      return next
    }, '沒有加入成功，請再試一次。').then((ok) => ok && onClose())
  }

  return (
    <form className="space-y-2.5" onSubmit={add}>
      <label className="block text-xs text-ink-soft">
        {ADD_KINDS[kind].text}名稱（可一次輸入多個，用「、」分隔）
        <input
          className="field mt-1 min-h-11 w-full min-w-0 text-sm"
          value={text}
          maxLength={300}
          onChange={(event) => setText(event.target.value)}
          placeholder={ADD_KINDS[kind].hint}
        />
      </label>
      {single ? (
        <label className="block text-xs text-ink-soft">
          幾點去（選填，沒填就放最後）
          <input type="time" className="field mt-1 min-h-11 w-full min-w-0 text-sm" value={time} onChange={(event) => setTime(event.target.value)} />
        </label>
      ) : (
        preview.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {preview.map((place, index) => (
              <span key={`${place.name}-${index}`} className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-xs ring-1 ring-blush-100">
                {STOP_KINDS[place.kind].icon} {place.name}
              </span>
            ))}
          </div>
        )
      )}
      {kind === 'food' && !text && <p className="text-[11px] text-ink-soft">還沒決定吃什麼？下面的「🍴 一鍵找美食」可以推薦附近的店。</p>}
      <div className="flex gap-2">
        <button type="button" className="btn btn-secondary min-h-10 px-4 text-sm" onClick={onClose}>
          取消
        </button>
        <button type="submit" className="btn btn-primary min-h-10 flex-1 text-sm" disabled={preview.length === 0 || room === 0}>
          {room === 0 ? `行程已滿（最多 ${MAX_STOPS} 個項目）` : `加入 Day ${day}${preview.length > 1 ? `（${Math.min(preview.length, room)} 個）` : ''}`}
        </button>
      </div>
    </form>
  )
}

// ---- AI 一鍵排程 ----
// 開關是分頁列最右邊的「✨ AI 排程」按鈕（AiToggle），面板展開在分頁列正下方：還沒排行程時展開，已有行程時收合
// 目前使用的地圖（依地區自動）：半透明小標示，放在當天標題右側
function MapBadge({ engine }) {
  return (
    <span className="rounded-full bg-white/60 px-2 py-0.5 text-[10px] font-normal whitespace-nowrap text-ink-soft/80">🗺️ {MAP_ENGINES[engine].label}</span>
  )
}

// 由規劃器以 portal 畫進 TripTasks 的分頁列右側
function AiToggle({ open, onToggle }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      title="用 AI 重新排程、貼上航班或上傳行程截圖"
      className={`flex min-h-9 items-center gap-1 rounded-full px-3 text-[13px] font-bold whitespace-nowrap transition-colors sm:px-5 sm:text-sm ${
        open ? 'bg-rose-deeper text-white' : 'bg-rose-deep text-white hover:bg-rose-deeper'
      }`}
      onClick={onToggle}
    >
      ✨ AI 排程
      <span aria-hidden="true" className="text-xs">
        {open ? '▴' : '▾'}
      </span>
    </button>
  )
}

// 套用前列出會變動的項目，逐項勾選要不要套用；沒勾的維持原樣
const CHANGE_GROUPS = [
  { key: 'added', title: '➕ 新增', text: ({ after }) => `${whenOf(after)} ${STOP_KINDS[after.kind].icon} ${after.name}` },
  { key: 'changed', title: '🕒 改時間', text: changeText },
  { key: 'removed', title: '🗑️ 移除', text: ({ before }) => `${whenOf(before)} ${STOP_KINDS[before.kind].icon} ${before.name}` },
  { key: 'stays', title: '🏨 換住宿', text: ({ day, before, after }) => `Day ${day} ${stayText(before)} → ${stayText(after)}` },
  {
    key: 'days',
    title: '🗓️ 改天數或城市',
    text: ({ day, before, after }) => (after === null ? `取消 Day ${day}${before ? ` ${before}` : ''}（當天還留著項目時不會取消）` : `Day ${day} 城市 ${before} → ${after}`),
  },
]
const whenOf = ({ day, time }) => [`Day ${day}`, time].filter(Boolean).join(' ')
const stayText = (stay) => (stay ? (stay.pending ? '待確認' : stay.name) : '沒有住宿')
function changeText({ before, after }) {
  const moved = whenOf(before) !== whenOf(after) && `${whenOf(before)} → ${whenOf(after)}`
  const longer = before.duration && before.duration !== after.duration && `停留 ${formatMinutes(before.duration)} → ${formatMinutes(after.duration)}`
  return `${before.name}：${[moved, longer].filter(Boolean).join('，')}`
}

function ScheduleChanges({ changes, declined, onDecline, dropped }) {
  const groups = CHANGE_GROUPS.filter(({ key }) => changes[key].length > 0)
  if (!groups.length && !dropped) return null
  return (
    <section aria-label="選擇要套用的變動" className="space-y-2 rounded-xl border border-blush-300 bg-white px-3 py-2.5 text-xs leading-relaxed text-ink">
      <p className="text-sm font-bold text-rose-deeper">✅ 選擇要套用的變動</p>
      <p className="text-ink-soft">沒勾的會維持原樣。{changes.removed.length > 0 && '「移除」預設不勾，要拿掉的再自己勾。'}</p>
      {groups.map(({ key, title, text }) => {
        const keys = changes[key].map((change) => change.key)
        const picked = keys.filter((id) => !declined.has(id)).length
        return (
          <fieldset key={key} className="min-w-0 border-t border-blush-100 pt-1">
            <legend className="sr-only">{title}</legend>
            <div className="flex min-h-10 items-center justify-between gap-2">
              <span className="font-bold tabular-nums">
                {title}（{picked}/{keys.length}）
              </span>
              <button
                type="button"
                aria-label={`${title}：${picked === keys.length ? '全部不要' : '全選'}`}
                className="min-h-10 shrink-0 px-2 font-medium text-rose-deep hover:underline"
                onClick={() => onDecline(keys, picked === keys.length)}
              >
                {picked === keys.length ? '全部不要' : '全選'}
              </button>
            </div>
            {changes[key].map((change) => {
              const on = !declined.has(change.key)
              return (
                <label key={change.key} className="flex min-h-10 cursor-pointer items-center gap-2.5 py-1">
                  <input type="checkbox" className="size-5 shrink-0 accent-rose-deep" checked={on} onChange={() => onDecline([change.key], on)} />
                  <span className={`min-w-0 break-words tabular-nums ${on ? '' : 'text-ink-soft'}`}>{text(change)}</span>
                </label>
              )
            })}
          </fieldset>
        )
      })}
      {dropped > 0 && (
        <p className="font-bold text-expense">
          📦 行程最多 {MAX_STOPS} 個項目，最後 {dropped} 個放不下
        </p>
      )}
    </section>
  )
}

// 比對行程內容有沒有再改過（空字串和沒填視為相同；不看經緯度與 id：定位會自動寫回，套用時 id 會重新產生）
const planSignature = (items) =>
  JSON.stringify(items.map(({ kind, name, day, time, duration, note, address, city, nights, no, depart, arrive, sections }) => [kind, name, day, time, duration, note, address, city, nights, no, depart, arrive, sections?.map((section) => section.items.map(({ text, done }) => [text, Boolean(done)]))].map((value) => value || null)))

// open 由規劃器控制；收合時元件仍在，輸入到一半的文字與預覽都保留
function AiSchedule({ goal, engine, items, scheduled, open, onOpen, onApply, onFlights }) {
  const ai = useAiStatus()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [plan, setPlan] = useState(null)
  const [picks, setPicks] = useState({}) // 使用者勾過或取消過的變動 { key: 要不要套用 }
  const [synced, setSynced] = useState(null)
  const [imported, setImported] = useState(null) // 截圖讀取結果
  const hasInput = text.trim() || items.some(isPlanItem)
  const generating = useRef(false)
  // 原本有行程時逐項選擇要套用的變動；第一次排程沒有東西可比，直接全部套用
  const changes = useMemo(() => (plan && scheduled ? scheduleChanges(items, plan) : null), [plan, scheduled, items])
  // 沒動過的照預設：會讓原本安排消失的（移除、把住宿改成沒有住宿）不勾，其他都勾
  const declined = useMemo(() => {
    const risky = changes ? [...changes.removed, ...changes.stays.filter(({ after }) => !after)].map(({ key }) => key) : []
    const start = Object.fromEntries(risky.map((key) => [key, false]))
    return new Set(Object.entries({ ...start, ...picks }).flatMap(([key, on]) => (on ? [] : [key])))
  }, [changes, picks])
  const accepted = useMemo(
    () => changes && new Set(Object.values(changes).flatMap((list) => list.map(({ key }) => key)).filter((key) => !declined.has(key))),
    [changes, declined],
  )
  const dropped = useMemo(() => (plan ? applySchedule(items, plan, accepted).dropped : 0), [items, plan, accepted])
  const total = changes ? Object.values(changes).reduce((sum, list) => sum + list.length, 0) : 0

  const decline = (keys, off) => setPicks((current) => ({ ...current, ...Object.fromEntries(keys.map((key) => [key, !off])) }))

  // 上傳行程截圖：AI 看圖整理每天的景點與住宿，接在輸入框後面，確認後再按 AI 一鍵排程
  async function readShots(files) {
    const list = [...(files ?? [])].filter((file) => file.type.startsWith('image/')).slice(0, MAX_TRIP_IMAGES)
    if (!list.length || ai.locked || generating.current) return
    generating.current = true
    setBusy('shots')
    setImported(null)
    try {
      const images = await Promise.all(list.map((file) => imagePartOf(file)))
      const result = await importTripImages(images)
      setImported({ ...result, from: '截圖' })
      if (result.ok) setText((current) => [current.trim(), result.text].filter(Boolean).join('\n\n'))
    } catch {
      setImported({ ok: false, reason: 'unavailable', reasonText: '這張圖片沒辦法讀取，請換成手機截圖（PNG 或 JPG）再試一次 📸' })
    } finally {
      generating.current = false
      setBusy(false)
    }
  }

  async function run() {
    if (ai.locked || generating.current) return
    generating.current = true
    onOpen(true)
    setBusy(true)
    setPlan(null)
    setPicks({})
    setSynced(null)
    try {
      const result = await planSchedule({ text, items }, { goal, engine })
      setPlan(result)
      // 文字裡有航班：立刻同步到航班卡片，Day 1 與最後一天的時間跟著更新
      if (result.flights && (await onFlights(result.flights))) setSynced(result.flights)
    } finally {
      generating.current = false
      setBusy(false)
    }
  }

  if (!open) return null

  return (
    <section
      aria-labelledby="ai-title"
      className="space-y-2.5 rounded-2xl border border-white/80 bg-linear-to-br from-blush-100/80 via-white/85 to-amber-soft/60 p-3 shadow-card sm:p-4"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 id="ai-title" className="font-bold">
            ✨ AI 智慧排程
          </h3>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">
            貼上去回程訂票文字或上傳 Trip.com 行程截圖，再用口語寫下想去的景點與天數需求，AI 一次排好分天行程、住宿、交通與錯峰時段 ✈️
          </p>
        </div>
        {scheduled && (
          <button type="button" className="shrink-0 text-xs font-medium text-rose-deep hover:underline" onClick={() => onOpen(false)}>
            收合 ▴
          </button>
        )}
      </div>
      <textarea
        className="field min-h-36 w-full resize-y text-sm leading-relaxed"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={'例如：五天四夜，想去武康大樓、東方明珠，第二天去蘇州拙政園，不想太早起。\n\n也可以直接貼上去回程訂票文字（航班會自動帶入 ✈️），或用下方按鈕上傳 Trip.com 行程截圖 📸'}
        aria-label="貼上訂票文字，或用口語描述行程需求"
      />
      {imported?.ok && (
        <p role="status" className="rounded-xl bg-linear-to-r from-blush-50 to-amber-soft/60 px-3 py-2 text-xs leading-relaxed font-medium text-rose-deeper">
          ✅ 已從{imported.from}帶入 {imported.days.length} 天、{imported.places} 個地點，確認輸入框的內容後按「AI 一鍵排程」
        </p>
      )}
      {imported && !imported.ok && <ReasonBox result={imported} />}
      <label
        className={`flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-dashed border-blush-300 bg-white/70 px-3 text-sm font-medium text-rose-deeper transition-colors hover:bg-white ${
          busy || ai.locked ? 'pointer-events-none opacity-50' : ''
        }`}
      >
        📸 上傳 Trip.com 行程截圖（最多 {MAX_TRIP_IMAGES} 張）
        <input
          type="file"
          accept="image/*"
          multiple
          className="sr-only"
          disabled={busy || ai.locked}
          onChange={(event) => {
            readShots(event.target.files)
            event.target.value = ''
          }}
        />
      </label>
      <button type="button" className="btn btn-primary min-h-11 w-full" disabled={busy || ai.locked || !hasInput} onClick={run}>
        {busy === 'shots'
          ? '📸 AI 正在看截圖整理行程…'
          : busy
            ? 'AI 正在排行程，約需 10～20 秒…'
            : aiWaitLabel(ai, '用距離排初稿') || '✨ AI 一鍵排程'}
      </button>

      {plan && (
        <section aria-label="AI 排程預覽" className="animate-tab-in mb-2 space-y-2 rounded-2xl border border-white/80 bg-white/80 p-3 shadow-card">
          <span
            className={`inline-flex min-h-6 items-center rounded-full px-2.5 text-[11px] font-bold ${
              plan.source === 'ai' ? 'bg-linear-to-r from-blush-200 to-amber-soft text-rose-deeper' : 'bg-blush-50 text-ink-soft'
            }`}
          >
            {plan.source === 'ai' ? (plan.cached ? '♻️ AI 規劃（沿用相同需求的結果）' : '✨ AI 規劃') : '🧭 距離初稿'}
          </span>
          {plan.source === 'local' && (
            <p role="alert" className="text-xs font-bold text-amber-deep">
              ⚠️ AI 這次沒有完成排程，下面是依距離排好的初稿，可能沒有完整照你的需求安排
            </p>
          )}
          <ReasonBox result={plan} />
          {/* 會改到什麼最重要，放在完整行程前面 */}
          {changes && <ScheduleChanges changes={changes} declined={declined} onDecline={decline} dropped={dropped} />}
          {plan.highlights?.length > 0 && (
            <div className="rounded-xl border border-blush-200 bg-linear-to-br from-blush-50 to-white px-3 py-2">
              <p className="text-xs font-bold text-rose-deeper">📌 本次排程重點</p>
              <ul className="mt-1 space-y-0.5">
                {plan.highlights.map((line, index) => (
                  <li key={index} className="flex gap-1.5 text-[11px] leading-relaxed text-ink">
                    <span aria-hidden="true">{line.icon}</span>
                    <span className="min-w-0 break-words">{line.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {synced && (
            <div className="rounded-xl bg-linear-to-r from-blush-50 to-amber-soft/60 px-3 py-2 text-xs leading-relaxed text-rose-deeper">
              <p className="font-bold">✈️ 已偵測到航班，已同步到航班卡片</p>
              {synced.out && (
                <p className="break-words">
                  去程 {flightLabel(synced.out)} · {splitDateTime(synced.out.arrive).date.slice(5).replace('-', '/')} {splitDateTime(synced.out.arrive).time}{' '}
                  抵達
                  {arrivalPlan(synced.out) && `，Day 1 約 ${arrivalPlan(synced.out).overnight ? '隔天 ' : ''}${arrivalPlan(synced.out).ready} 可開始行程`}
                </p>
              )}
              {synced.back && (
                <p className="break-words">
                  回程 {flightLabel(synced.back)} · {splitDateTime(synced.back.depart).date.slice(5).replace('-', '/')} {splitDateTime(synced.back.depart).time}{' '}
                  起飛
                  {departurePlan(synced.back) && `，最後一天最晚 ${departurePlan(synced.back).leaveText} 出發往機場`}
                </p>
              )}
            </div>
          )}
          {plan.summary && <p className="text-xs leading-relaxed text-ink-soft">{plan.summary}</p>}
          {changes && <p className="pt-1 text-xs font-bold text-rose-deeper">🗓️ AI 排好的完整行程</p>}
          <ol className="space-y-2">
            {plan.days.map((day) => (
              <li key={day.day} className="rounded-xl bg-blush-50/60 p-2.5">
                <p className="text-xs font-bold text-rose-deeper">
                  Day {day.day}
                  {day.city && <span className="font-medium text-gold"> · {day.city}</span>}
                </p>
                {day.stay && <p className="mt-1 text-xs break-words text-amber-deep">🏨 {day.stay}</p>}
                <ul className="mt-1 space-y-1">
                  {day.stops.map((stop, index) => (
                    <li key={`${stop.name}-${index}`} className="text-xs">
                      {stop.leg && (
                        <span className="block pb-0.5 text-[11px] break-words text-ink-soft">
                          {index === 0 ? '從住宿出發 ' : '↓ '}
                          {TRAVEL_MODES[stop.leg.mode].icon} {formatMinutes(stop.leg.minutes)}
                          {stop.leg.transit && ` · ${stop.leg.transit.route}`}
                        </span>
                      )}
                      <span className="font-medium break-words text-ink">
                        {index + 1}. {stop.time && <span className="tabular-nums">{stop.time} </span>}
                        {STOP_KINDS[stop.kind].icon} {stop.name}
                      </span>
                      {isPlaceholderStop(stop) && <span className="block pl-3 text-[11px] text-rose-deep">📌 依你的需求保留的時段</span>}
                      {stop.bestTimeTip && <span className="block pl-3 text-[11px] text-amber-deep">⏰ {stop.bestTimeTip}</span>}
                    </li>
                  ))}
                </ul>
                {day.gems.length > 0 && <p className="mt-1 text-[11px] text-ink-soft">💡 附 {day.gems.length} 個順路私房推薦</p>}
              </li>
            ))}
          </ol>
          {!changes && dropped > 0 && <p className="text-xs font-bold text-expense">📦 行程最多 {MAX_STOPS} 個項目，最後 {dropped} 個放不下</p>}
          <p className="text-[11px] font-medium text-amber-deep">
            👀 這是預覽，還沒有改動時間軸。{total > 0 && '套用後時間有衝突的卡片會標紅提醒，也可以按「復原」。'}
          </p>
          {/* 固定在懸浮導覽列上方，不會被擋住 */}
          <div
            className={`sticky ${ABOVE_NAV} z-10 -mx-3 -mb-3 flex gap-2 rounded-b-2xl border-t border-white/80 bg-white/90 px-3 pt-2.5 pb-3 backdrop-blur-md`}
          >
            <button type="button" className="btn btn-secondary min-h-11 px-4" onClick={() => setPlan(null)}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary min-h-11 flex-1"
              disabled={plan.days.length === 0 || (total > 0 && accepted.size === 0)}
              onClick={() =>
                onApply(plan, accepted).then((ok) => {
                  if (!ok) return
                  setPlan(null)
                  setText('')
                  onOpen(null)
                })
              }
            >
              {total === 0 ? `套用到行程（${plan.days.length} 天）` : accepted.size ? `套用勾選的 ${accepted.size} 項` : '還沒有勾選變動'}
            </button>
          </div>
        </section>
      )}
    </section>
  )
}

// 名稱或城市改了要重新定位
const askKey = (stop) => `${stop.id}|${stop.name}|${stop.city ?? ''}|${stop.address ?? ''}`

// guideSlot：旅行頁在旅程標題下方預留的位置，3D 導覽框以 portal 畫在那裡（行程規劃器卡片外面）
// guideSlot：導覽框與天數列的位置；aiSlot：分頁列最右邊「✨ AI 排程」按鈕的位置；aiPanelSlot：分頁列正下方，AI 排程面板展開的位置；visible 為 false 代表正在看其他分頁，onShow 切回行程規劃、onShowTasks 切到行前任務
export default function ItineraryPlanner({ goal, nextSlot, guideSlot, aiSlot, aiPanelSlot, visible, onShow, onShowTasks }) {
  const { offline } = useOffline()
  const [data, setData] = useState(null)
  const [failed, setFailed] = useState(false)
  const [locate, setLocate] = useState({}) // { [id]: 'loading' | 'miss' | 'error' }
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(null)
  const [selected, setSelected] = useState(1)
  // 恢復連線後收掉「目前離線」的提示
  useEffect(() => {
    if (!offline) setError('')
  }, [offline])
  // 旅程標題下方的導覽框顯示 🧸 微縮模型或 🗺️ 路線地圖（記在這台裝置）；地圖第一次切過去才載入，之後兩者都保留不卸載
  // 當日的住宿、城市與刪除這天收在工具列的「🏨」按鈕裡
  const [dayPanel, setDayPanel] = useState(false)
  const [aiPick, setAiPick] = useState(null) // AI 排程面板：null 為預設（還沒排行程時展開）
  const [view, setView] = useState(() => (readGuideView() === 'map' ? 'map' : 'model'))
  const [mapSeen, setMapSeen] = useState(view === 'map')
  function pickView(key) {
    setView(key)
    if (key === 'map') setMapSeen(true)
    saveGuideView(key)
  }
  const [activeId, setActiveId] = useState(null)
  // 跟隨現在時間（只在旅程日期內）：預設開啟，旅程中的今天自動切到那一天、依真實時間選站；
  // 手動點站點、地圖標記或行程卡片時暫停跟隨，按「🕒 回到現在」再恢復；旅程日期以外維持原本的預設
  const [follow, setFollow] = useState(true)
  const [now, setNow] = useState(() => nowClock())
  useEffect(() => {
    const tick = () => setNow((previous) => {
      const next = nowClock()
      return next.minutes === previous.minutes && next.date === previous.date ? previous : next
    })
    const timer = setInterval(tick, 30000)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('focus', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('focus', tick)
    }
  }, [])
  const pickStation = useCallback((id) => {
    setFollow(false)
    setActiveId(id)
  }, [])
  const [gems, setGems] = useState(() => readGems(goal.id))
  const [confirmDelete, setConfirmDelete] = useState(false)
  const asked = useRef(new Set())

  useEffect(() => {
    setData(null)
    setFailed(false)
    setError('')
    setNotice(null)
    setSelected(1)
    setAiPick(null)
    setGems(readGems(goal.id))
    return subscribeItinerary(goal.id, setData, (cause) => {
      console.error('[行程規劃器]', cause.code, cause.message)
      setFailed(true)
    })
  }, [goal.id])

  // 剛選、還沒存好的模型款式 { 住宿 id 或車站名稱: { matches, changes } }：先蓋在畫面上，按下去立刻切換，存好前的舊內容不會讓按鈕跳回去
  const [stylePicks, setStylePicks] = useState({})
  const styleSaving = useRef(new Map())
  const items = useMemo(() => {
    const saved = data?.items ?? []
    const picks = Object.values(stylePicks)
    return picks.length ? saved.map((item) => picks.reduce((next, { matches, changes }) => (matches(item) ? { ...next, ...changes } : next), item)) : saved
  }, [data, stylePicks])
  const dayCount = dayCountOf(items)
  const day = Math.min(Math.max(selected, 1), Math.max(dayCount, 1))
  const mode = TRAVEL_MODES[data?.mode] ? data.mode : DEFAULT_MODE
  // 地圖依地區自動決定：中國一律高德，其他一律 Google 地圖（不提供手動切換）
  const engine = autoEngine(goal.countryCode)
  // 航班設定展開的位置：'top'（還沒有航班時的設定條）、'arrival'、'departure'；null 為收合
  const [flightAt, setFlightAt] = useState(null)
  const cities = goal.cities ?? []
  const places = useMemo(() => placesOfDay(items, day), [items, day])
  const { stay } = stayOfDay(items, day)
  // 早上的出發點：前一晚的住宿（Day 1 為當晚住宿）；晚上回到當晚的住宿（stay）
  const startStay = startStayOf(items, day)
  const home = startStay && !startStay.pending ? startStay : null
  const outFlight = flightOf(items, 'out')
  const hotelCountry = goal.countryCode || countryOfAirport(outFlight?.to) || ''
  const backFlight = flightOf(items, 'back')
  const lastDay = dayCount > 0 && day === dayCount
  // 已經有排進天數的行程：工具預設收合，時間軸優先
  const scheduled = items.some((item) => isPlanItem(item) && item.day)
  const aiOpen = aiPick ?? !scheduled
  // 寄放行李卡片繼承飯店位置後的樣子（畫面、交通與地圖用；編輯仍用原本的項目）
  const shown = useMemo(() => places.map((place) => resolvePlace(items, place)), [items, places])
  const dayStays = useMemo(() => [stay, startStay].filter(Boolean), [stay, startStay])
  // 這一天的日期（判斷公休日用）：去程抵達日或出發日＋(Day−1)，都沒有時為空字串
  const date = tripDateOf(items, day, goal.departureDate)
  // 去程抵達與回程出發的機場：用名稱定位（結果快取在這台裝置），當作 Day 1 的起點與最後一天的終點
  const [airportPoints, setAirportPoints] = useState({})
  const airportAsked = useRef(new Set())
  const outQuery = airportQuery(outFlight?.to)
  const backQuery = airportQuery(backFlight?.from)
  useEffect(() => {
    for (const [query, name] of [
      [outQuery, outFlight?.to],
      [backQuery, backFlight?.from],
    ]) {
      if (!query || airportAsked.current.has(query)) continue
      airportAsked.current.add(query)
      geocode({ name: query, countryCode: countryOfAirport(name) || undefined })
        .then((point) => setAirportPoints((current) => ({ ...current, [query]: point })))
        .catch((cause) => console.error('[機場定位]', cause))
    }
  }, [outQuery, backQuery, outFlight?.to, backFlight?.from])
  const airportOut = useMemo(
    () =>
      day === 1 && outFlight && outQuery
        ? {
            id: outFlight.id,
            name: airportLabel(outFlight.to, outFlight.toTerminal),
            at: outQuery,
            air: 'out',
            time: splitDateTime(outFlight.arrive).time,
            ...airportPoints[outQuery],
          }
        : null,
    [day, outFlight, outQuery, airportPoints],
  )
  const airportBack = useMemo(
    () =>
      lastDay && backFlight && backQuery
        ? { id: backFlight.id, name: airportLabel(backFlight.from, backFlight.fromTerminal), at: backQuery, air: 'back', ...airportPoints[backQuery] }
        : null,
    [lastDay, backFlight, backQuery, airportPoints],
  )
  // 當天最後一張卡片已經是今晚的飯店（到飯店辦理入住／寄放行李，或名稱就是這家飯店）：時間軸與微縮導覽不再重複畫一次回飯店
  const endsAtStay = endsAtStayOn(items, places, stay)
  // 晚上回到的住宿（時間軸最後一張）：回程搭飛機的最後一天改成前往機場
  const endStay = !(lastDay && backFlight) && !endsAtStay && stay && !stay.pending ? stay : null
  // 當天依序經過的點（起點 → 各站 → 終點）的真實道路距離，交通時間依此估算；與地圖共用同一個請求與快取
  const routePoints = useMemo(() => {
    const start = airportOut ?? home
    return [start, ...shown, airportBack ?? endStay].filter(hasPoint)
  }, [airportOut, home, shown, airportBack, endStay])
  const routeKey = routePoints.map((point) => `${point.lat},${point.lng}`).join(';')
  const [roads, setRoads] = useState({})
  useEffect(() => {
    let cancelled = false
    if (routePoints.length > 1)
      roadDistances(routePoints)
        .then((distances) => !cancelled && setRoads((current) => ({ ...current, ...distances })))
        .catch(() => {})
    return () => {
      cancelled = true
    }
    // routeKey 已涵蓋 routePoints 的座標
  }, [routeKey])
  const roadKm = (from, to) => (hasPoint(from) && hasPoint(to) ? roads[pairKey(from, to)] : undefined)

  // Day 1 抵達：出關後到第一站的時間用下方交通段同一個估算，避免抵達卡與交通段各算各的
  const firstLeg = airportOut && shown[0] ? estimateLeg(airportOut, shown[0], mode, roadKm(airportOut, shown[0])) : null
  const arrival = day === 1 ? arrivalPlan(outFlight, firstLeg?.minutes ?? ARRIVAL_BUFFER.transfer) : null

  // 最後一天往機場的起點（最後一站，沒有時為早上出發的住宿）與估算車程，算出最晚出發時間
  const lastStop = shown.at(-1) ?? home
  const toAirport = airportBack && lastStop ? estimateLeg(lastStop, airportBack, mode, roadKm(lastStop, airportBack)) : null
  const departure = lastDay ? departurePlan(backFlight, toAirport?.minutes ?? DEPARTURE_BUFFER.transfer) : null
  // 隔天凌晨就起飛：前一天晚上就要去機場，從這天的最後一站（沒有時為住宿）估算車程
  const nextDayFlight = day === dayCount - 1 && backFlight ? departurePlan(backFlight) : null
  const evePoint = airportPoints[backQuery]
  const eveLeg = nextDayFlight && evePoint && lastStop ? estimateLeg(lastStop, { id: backFlight.id, air: 'back', ...evePoint }, mode, roadKm(lastStop, evePoint)) : null
  const evePlan = nextDayFlight && departurePlan(backFlight, eveLeg?.minutes ?? DEPARTURE_BUFFER.transfer)
  const eve = evePlan?.previousDay ? evePlan : null
  // 可能還帶著大件行李的卡片（落地、換飯店、回程日沒有先寄放）
  const arriving = Boolean(arrival)
  const departing = Boolean(departure)
  const carrying = useMemo(() => luggageRisks(items, day, { arriving, departing }), [items, day, arriving, departing])

  // 還沒有經緯度的項目依序定位（有詳細地址時優先用地址）；成功後寫回 Firestore，兩人都不用再查一次。
  // 在飯店寄放行李的卡片直接用飯店的位置，不拿「前往飯店寄放行李」去搜尋。
  useEffect(() => {
    if (offline) return // 離線時查不到也存不了，連上後再查
    for (const stop of items) {
      if (!isPlanItem(stop) || stop.pending || hasPoint(stop) || isPlaceholderStop(stop) || asked.current.has(askKey(stop)) || luggageHome(items, stop)) continue
      asked.current.add(askKey(stop))
      setLocate((current) => ({ ...current, [stop.id]: 'loading' }))
      geocode({ name: stop.name, city: stop.city, address: stop.address, countryCode: goal.countryCode })
        .then(async (point) => {
          if (!point) return setLocate((current) => ({ ...current, [stop.id]: 'miss' }))
          await saveStopPoint(goal.id, stop, point)
        })
        .catch((cause) => {
          console.error('[行程定位]', cause)
          setLocate((current) => ({ ...current, [stop.id]: 'error' }))
        })
    }
  }, [items, offline, goal.id, goal.countryCode])

  function retry(stop) {
    forgetGeocode({ name: stop.name, city: stop.city, address: stop.address, countryCode: goal.countryCode })
    asked.current.delete(askKey(stop))
    setData((current) => ({ ...current, items: [...current.items] }))
  }

  // 先套用在畫面上，再用 transaction 以最新內容寫入；失敗時顯示錯誤，回傳的 promise 不會 reject
  function run(transform, fallback) {
    if (offline) {
      setError('目前離線，只能查看；連上網路後再修改。')
      return Promise.resolve(false)
    }
    setError('')
    setData((current) => (current ? { ...current, items: transform(current.items) } : current))
    return changeItems(goal.id, transform).then(
      () => true,
      (cause) => {
        console.error(cause)
        setError(errorText(cause, fallback))
        return false
      },
    )
  }

  function save(action) {
    setError('')
    return action().catch((cause) => {
      console.error(cause)
      setError(errorText(cause, '沒有儲存成功，請確認網路後再試一次。'))
    })
  }

  function update(id, changes) {
    setError('')
    return updateItem(goal.id, id, changes).catch((cause) => {
      console.error(cause)
      setError(errorText(cause, '沒有儲存成功，請確認網路後再試一次。'))
      throw cause
    })
  }

  // 切換住宿的微縮模型，鏡頭移到這間飯店
  const pickHotelStyle = (id, style) =>
    pickModel(
      id,
      { matches: (item) => item.id === id, changes: { hotelStyle: style } },
      guideStations.findLast((entry) => entry.stayId === id && categoryOf(entry) === 'cat_hotel'),
      '住宿模型沒有儲存成功，請確認網路後再試一次。',
    )

  // 切換車站的微縮模型：整趟旅程的同名車站一起換，鏡頭移到這座車站
  const pickStationStyle = (place, style) =>
    pickModel(
      `station|${place.name.trim()}`,
      { matches: (item) => isSameStation(item, place), changes: { stationStyle: style } },
      guideStations.find((entry) => entry.id === place.id),
      '車站模型沒有儲存成功，請確認網路後再試一次。',
    )

  // 切換列車款式：同一天前後相連的車站跑的是同一列車，一起換
  const pickTrainStyle = (place, style) => {
    const ids = linkedStations(guideStations, place.id, (station) => resolveModel(station).key === 'cat_transit')
    pickModel(
      `train|${ids.join('|')}`,
      { matches: (item) => ids.includes(item.id), changes: { trainStyle: style } },
      guideStations.find((entry) => entry.id === place.id),
      '列車款式沒有儲存成功，請確認網路後再試一次。',
    )
  }

  // 切換微縮模型款式：畫面立刻換、鏡頭移到那一站，再存檔。
  // 同一座住宿或車站一次只送一個請求，存檔中再按就等這次結束後存最後選的那一款（連點時先後順序不會顛倒）
  async function pickModel(key, pick, station, failure) {
    if (offline) {
      setError('目前離線，只能查看；連上網路後再修改。')
      return
    }
    setError('')
    setStylePicks((current) => ({ ...current, [key]: pick }))
    if (station) pickStation(station.id)
    const queue = styleSaving.current
    const busy = queue.has(key)
    queue.set(key, pick)
    if (busy) return
    const apply = (list, { matches, changes }) => list.map((item) => (matches(item) ? applyChanges(item, changes) : item))
    let saved
    try {
      do {
        saved = queue.get(key)
        const value = saved
        await changeItems(goal.id, (latest) => apply(latest, value))
      } while (queue.get(key) !== saved)
      setData((current) => (current ? { ...current, items: apply(current.items, saved) } : current))
    } catch (cause) {
      console.error(cause)
      setError(errorText(cause, failure))
    } finally {
      queue.delete(key)
      setStylePicks(({ [key]: _, ...rest }) => rest)
    }
  }

  function saveGems(next) {
    setGems(next)
    writeGems(goal.id, next)
  }

  function addDay() {
    run((latest) => withDays(latest, dayCountOf(latest) + 1), '沒有新增成功。')
    setSelected(dayCount + 1)
  }

  function deleteDay() {
    setConfirmDelete(false)
    run((latest) => removeDay(latest, day), '沒有刪除成功。')
    // 後面天數的私房推薦往前補
    saveGems(
      Object.fromEntries(
        Object.entries(gems)
          .filter(([key]) => Number(key) !== day)
          .map(([key, value]) => [Number(key) > day ? Number(key) - 1 : Number(key), value]),
      ),
    )
    setSelected(Math.max(1, day - 1))
  }

  function setDayCity(city) {
    run(
      (latest) =>
        withDays(latest, day).map((item) => {
          if (item.kind !== 'day' || item.day !== day) return item
          const { city: _, ...rest } = item
          return city ? { ...rest, city } : rest
        }),
      '城市沒有儲存成功。',
    )
  }

  function move(index, step) {
    const ids = places.map(({ id }) => id)
    const target = index + step
    if (target < 0 || target >= ids.length) return
    ;[ids[index], ids[target]] = [ids[target], ids[index]]
    run((latest) => reorderDay(latest, day, ids), '新順序沒有儲存成功，請再調整一次。')
  }

  async function applyPlan(plan, accepted) {
    const result = applySchedule(items, plan, accepted)
    const before = { items, gems, day }
    const ok = await run((latest) => applySchedule(latest, plan, accepted).items, '排程沒有儲存成功，請再試一次。')
    if (!ok) {
      // 沒有存成功：畫面恢復成原本的行程，才不會以為已經套用
      setData((current) => (current ? { ...current, items: before.items } : current))
      return false
    }
    saveGems(result.gems)
    setSelected(1)
    setNotice({
      title: accepted?.size ? `✨ 已套用 ${accepted.size} 項變動` : `✨ 已排好 ${plan.days.length} 天的行程`,
      summary: result.dropped ? `行程最多 ${MAX_STOPS} 個項目，有 ${result.dropped} 個沒有放進去。` : '每張卡片都可以再調整順序、移到其他天或補上備註。',
      // 原本有行程才需要復原
      ...(before.items.some((item) => isPlanItem(item) || item.kind === 'day') && { undo: { ...before, signature: planSignature(result.items) } }),
    })
    // AI 面板在導覽框上方，收合後把結果（含復原按鈕）捲到看得見的地方
    setTimeout(() => document.getElementById('plan-notice')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150)
    return true
  }

  // 復原 AI 排程：換回套用前的整份行程；套用後又改過時先提醒，再按一次才執行
  async function undoPlan() {
    const { undo } = notice
    if (!notice.confirmUndo && planSignature(items) !== undo.signature) return setNotice({ ...notice, confirmUndo: true })
    const applied = items
    const ok = await run(() => undo.items, '沒有復原成功，請再試一次。')
    if (!ok) return setData((current) => (current ? { ...current, items: applied } : current))
    saveGems(undo.gems)
    setSelected(undo.day)
    setNotice({ title: '↩️ 已復原成套用前的行程' })
  }

  function addGem(gem) {
    run((latest) => {
      const city = cityOfDay(latest, day)
      return [
        ...latest,
        { id: newStopId(), kind: gem.kind, name: gem.name, day, ...(gem.reason && { note: gem.reason.slice(0, MAX_STOP_NOTE) }), ...(city && { city }) },
      ]
    }, '沒有加入成功。')
    saveGems({ ...gems, [day]: (gems[day] ?? []).filter((entry) => entry.name !== gem.name) })
  }

  // 地圖：去程機場（Day 1）或前一晚住宿 → 各站 → 當晚住宿或回程機場（最後一天）
  // 住宿標記的 stay：'start' 早上出發（前一晚住宿）、'end' 晚上回去（當晚住宿）、'both' 同一家
  const mapStops = useMemo(() => {
    const point = (stop) => ({ id: stop.id, name: stop.name, at: stop.at, address: stop.address, lat: stop.lat, lng: stop.lng })
    const list = shown.map((place, index) => ({ ...point(place), label: String(index + 1), time: place.time, duration: place.duration })).filter(hasPoint)
    const morning = !airportOut && home && hasPoint(home) ? home : null
    const night = stay && hasPoint(stay) ? stay : null
    const stays =
      isSameStay(morning, night)
        ? [{ ...point(night), label: '🏨', stay: 'both' }]
        : [...(morning ? [{ ...point(morning), label: '🏨', stay: 'start' }] : []), ...(night ? [{ ...point(night), label: '🏨', stay: 'end' }] : [])]
    return [
      ...(airportOut && hasPoint(airportOut) ? [{ ...point(airportOut), label: '✈️', air: 'out' }] : []),
      ...stays,
      ...list,
      ...(airportBack && hasPoint(airportBack) ? [{ ...point(airportBack), label: '✈️', air: 'back' }] : []),
    ]
  }, [shown, stay, home, airportOut, airportBack])
  // 還沒定位的住宿與行程卡片（地圖左上角可重新搜尋、改名稱或填地址）；跟著飯店的寄放行李卡片不算
  const unlocated = useMemo(
    () =>
      [...new Set([home, stay && !stay.pending ? stay : null].filter(Boolean)), ...places]
        .filter((item) => !hasPoint(item) && !luggageHome(items, item) && !isPlaceholderStop(item))
        .map((item) => ({ id: item.id, name: item.name, address: item.address, status: locate[item.id] ?? 'loading' })),
    [items, places, stay, home, locate],
  )

  // 微縮 3D 導覽框的站點：第 0 站為起點（Day 1 去程機場，否則前一晚的住宿；Day 1 沒有航班時為當晚住宿），行程卡片依序為第 1…N 站，
  // 最後是晚上回到的當晚住宿（與時間軸結尾一致，含待確認的住宿；回程搭飛機的最後一天沒有）
  // 飯店模型依住宿所在國家用當地風格，住宿卡片可切換（hotelStyles.js）；收藏櫃的解鎖也用同一個函式
  const guideStations = useMemo(() => stationsOfTripDay(items, day, goal), [items, day, goal])
  // 其他天的站點，離這天近的排前面：微縮導覽先在背景準備模型
  const nearbyStations = useMemo(
    () =>
      Array.from({ length: dayCountOf(items) }, (_, index) => index + 1)
        .filter((other) => other !== day)
        .sort((a, b) => Math.abs(a - day) - Math.abs(b - day))
        .map((other) => stationsOfTripDay(items, other, goal)),
    [items, day, goal],
  )
  const guideClocks = useMemo(() => stationClocks(guideStations.map(({ time }) => time)), [guideStations])
  // 旅程中的今天：跟隨時自動切到那一天（只在日期改變或剛讀到行程時切，之後手動換天數不會被拉回來）
  const todayDay = useMemo(() => {
    for (let d = 1; d <= dayCount; d += 1) if (tripDateOf(items, d, goal.departureDate) === now.date) return d
    return 0
  }, [items, dayCount, goal.departureDate, now.date])
  useEffect(() => {
    if (follow && todayDay) setSelected(todayDay)
  }, [todayDay, Boolean(data)])
  // 依現在時間選站：只在旅程當天（看的也是今天這一天）才跟隨，選時鐘不晚於現在的最後一站；
  // 旅程日期以外、或看的是其他天時維持原本的預設（從起點開始）
  const live = todayDay > 0 && day === todayDay
  const followId = live && guideStations.length ? guideStations[stationAtClock(guideClocks, now.minutes)]?.id : null
  useEffect(() => {
    if (follow && followId) setActiveId(followId)
  }, [follow, followId])

  // 旅行當天的「下一站」：一律看今天的行程，不受目前選的是哪一天影響
  const nextStops = useMemo(() => {
    if (!todayDay) return []
    const list = placesOfDay(items, todayDay)
    if (!list.length) return []
    const todayPlaces = list.map((place) => resolvePlace(items, place))
    const airport = (flight, name, terminal, air) => ({ id: flight.id, name: airportLabel(name, terminal), at: airportQuery(name), air, ...airportPoints[airportQuery(name)] })
    const start =
      todayDay === 1 && outFlight?.to ? airport(outFlight, outFlight.to, outFlight.toTerminal, 'out') : [startStayOf(items, todayDay)].find((item) => item && !item.pending)
    const legOf = (a, b) => (a ? estimateLeg(a, b, mode, roads[pairKey(a, b)]) : null)
    const stops = todayPlaces.map((place, index) => {
      const previous = index ? todayPlaces[index - 1] : start
      return { id: place.id, place, from: previous, leg: legOf(previous, place), time: place.time }
    })
    const last = todayPlaces.at(-1)
    const tonight = stayOfDay(items, todayDay).stay
    if (todayDay === dayCount && backFlight?.from) {
      // 最後一站已經是機場時不再加一次
      if (!isAirportStop(last)) {
        const place = airport(backFlight, backFlight.from, backFlight.fromTerminal, 'back')
        const leg = legOf(last, place)
        const leave = departurePlan(backFlight, leg?.minutes ?? DEPARTURE_BUFFER.transfer)?.leaveText
        stops.push({ id: place.id, place, from: last, leg, fixed: true, note: leave && `最晚 ${leave} 出發往機場` })
      }
    } else if (tonight && !tonight.pending && !endsAtStayOn(items, list, tonight))
      stops.push({ id: `${tonight.id}#end`, place: tonight, from: last, leg: legOf(last, tonight), fixed: true, note: '回今晚的住宿' })
    // 隔天凌晨起飛：今晚就要去機場
    if (todayDay === dayCount - 1 && backFlight?.from) {
      const place = airport(backFlight, backFlight.from, backFlight.fromTerminal, 'back')
      const from = stops.at(-1).place
      const leg = legOf(from, place)
      const plan = departurePlan(backFlight, leg?.minutes ?? DEPARTURE_BUFFER.transfer)
      if (plan?.previousDay && !isAirportStop(last)) stops.push({ id: place.id, place, from, leg, fixed: true, note: `今晚 ${plan.leave} 前出發往機場，${plan.depart} 起飛` })
    }
    return stops
  }, [items, todayDay, dayCount, outFlight, backFlight, airportPoints, mode, roads])

  // 打開下一站的卡片：先切到今天，再捲過去
  function openStop(stop) {
    setSelected(todayDay)
    if (stop.fixed) return
    pickStation(stop.id)
    setTimeout(() => document.getElementById(`stop-${stop.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), day === todayDay ? 0 : 150)
  }

  // 3D 微縮導覽框：常駐在旅程標題下方；這天沒有行程時顯示「尚未規劃」與國旗（不載入 3D）
  // 高度固定（含邊框），讀取中、有行程、未規劃三種畫面切換時下面的頁籤不會跳動
  const guideHeight = 'h-[calc(18rem+2px)] sm:h-[calc(24rem+2px)]'
  const emptyCode = hotelCountry
  const guide = failed ? (
    <MiniatureEmpty code={emptyCode} day={null} city="" hasDays={false} />
  ) : !data ? (
    <div role="status" aria-label="微縮導覽讀取中" className={`${guideHeight} animate-pulse rounded-3xl bg-linear-to-b from-[#FFF5F7] to-[#FCE4EC]`} />
  ) : places.length > 0 ? (
    <Suspense fallback={<div className={`${guideHeight} animate-pulse rounded-3xl bg-linear-to-b from-[#FFF5F7] to-[#FCE4EC]`} />}>
      <MiniatureGuide stations={guideStations} nearby={nearbyStations} activeId={activeId} onActive={pickStation} resetKey={`${goal.id}|${day}`} follow={follow} now={live ? now.minutes : null} onFollow={() => setFollow(true)} />
    </Suspense>
  ) : (
    <MiniatureEmpty code={emptyCode} day={dayCount > 0 ? day : null} city={dayCount > 0 ? cityOfDay(items, day) : ''} hasDays={dayCount > 0} />
  )

  // 路線地圖（在導覽框切到「🗺️ 路線地圖」時顯示）
  const mapView = mapStops.length === 0 && unlocated.length === 0 ? (
      <p className={`${guideHeight} flex items-center justify-center rounded-3xl border border-white/80 bg-linear-to-b from-[#FFF5F7] to-[#FCE4EC] px-4 text-center text-sm text-ink-soft`}>這天還沒有地點，加入行程後就會畫出路線 📍</p>
    ) : (
      <Suspense fallback={<div className={`${guideHeight} animate-pulse rounded-3xl bg-linear-to-b from-[#FFF5F7] to-[#FCE4EC]`} />}>
        <DayMap
          stops={mapStops}
          activeId={activeId}
          onActive={pickStation}
          engine={engine}
          mode={mode}
          unlocated={unlocated}
          onRetry={(id) => {
            const item = items.find((entry) => entry.id === id)
            if (item) retry(item)
          }}
          onRename={(id, name) => update(id, { name: name.slice(0, MAX_STOP_NAME) }).catch(() => {})}
          onAddress={fixAddress}
        />
      </Suspense>
    )

  // 貼上經緯度或地圖網址時直接定位（同名住宿與寄放行李卡片一起更新），否則存成地址重新查詢
  function fixAddress(id, value) {
    const point = parseCoords(value)
    if (!point && isShortMapLink(value)) return Promise.resolve(false)
    return point
      ? run((latest) => locateItems(latest, id, point), '位置沒有儲存成功，請再試一次。')
      : update(id, { address: value.slice(0, MAX_ADDRESS) }).catch(() => {})
  }
  // 交通段兩端還沒定位、可以手動修正的項目：寄放行李卡片改成修正它跟著的飯店；機場與待選店家不算
  const fixOf = (point) => {
    if (!point || point.air || hasPoint(point)) return null
    const item = items.find((entry) => entry.id === point.id)
    if (!item || isPlaceholderStop(item)) return null
    const target = luggageHome(items, item) ?? item
    return target.pending ? null : target
  }
  const legFix = (a, b) => [...new Map([a, b].map(fixOf).filter(Boolean).map((item) => [item.id, item])).values()]
  const waitingShop = (a, b) => [a, b].some((point) => point && !hasPoint(point) && isPlaceholderStop(point))

  // 每張卡片的交通起點：前一站；Day 1 有去程航班時第一站從抵達機場出發，否則從前一晚的住宿出發（Day 1 為當晚住宿）
  const from = (index) => (index === 0 ? (airportOut ?? home) : shown[index - 1])
  // 起點的城市：有寫城市就用，住宿沒寫時用它那天的城市；機場不算（落地後的移動不需要出發車站）
  const cityOfPoint = (point) => (!point || point.air ? '' : point.city || (point.kind === 'stay' && point.day ? cityOfDay(items, point.day) : ''))
  const stationPrompt = (index) => {
    const start = from(index)
    const place = shown[index]
    const city = cityOfPoint(start)
    if (!start || rideBetween(start, place) || (place.kind === 'transport' && start.kind === 'transport')) return null
    const km = estimateLeg(start, place, mode, roadKm(start, place))?.km ?? null
    if (!needsDepartureStation(city, place, km)) return null
    return <StationPrompt city={city} onAdd={(name) => run((latest) => withStationBefore(latest, place.id, name, city), '車站沒有加入成功，請再試一次。')} />
  }
  // 這一段怎麼搭（火車、地鐵…）存在行程卡片上：ride 為到這張卡片，rideOut 為最後一站回住宿或去機場
  const saveRide = (place, link, other) => (ride) =>
    run(
      (latest) =>
        latest.map((item) => {
          if (item.id === place.id) return applyChanges(item, rideChange(link, other.id, ride))
          // 前一站留著對不上的舊安排（順序改過）時一起清掉
          return link === 'ride' && item.id === other.id && item.rideOut ? applyChanges(item, { rideOut: undefined }) : item
        }),
      '交通沒有儲存成功，請再試一次。',
    )
  const lastPlace = places.at(-1)
  const finish = lastPlace && (airportBack ?? endStay)
  const rideLegs = [
    ...shown.map((to, index) => ({ from: from(index), to, save: from(index) && saveRide(places[index], 'ride', from(index)) })),
    ...(finish ? [{ from: shown.at(-1), to: finish, save: saveRide(lastPlace, 'rideOut', finish) }] : []),
  ]
    .filter((leg) => leg.from)
    .map(({ from: a, to: b, save: onSave }) => ({ key: `${a.id}|${b.id}`, label: `${a.name} → ${b.name}`, ride: rideBetween(a, b), save: onSave }))
  // 上一站的停留加上交通趕不上下一站時，卡片標紅並建議改成幾點
  const conflicts = timeConflicts(shown, (a, b) => estimateLeg(a, b, mode, roadKm(a, b)))
  const conflictIds = Object.keys(conflicts)
  const startLabel = airportOut ? `✈️ 從 ${airportOut.name} 出發` : ''
  // 時間軸最後：最後一站回到今晚住宿的交通
  const endFrom = endStay && shown.at(-1)
  const endLeg = endFrom ? estimateLeg(endFrom, endStay, mode, roadKm(endFrom, endStay)) : null
  const total = [...shown, ...(endFrom ? [endStay] : [])].reduce(
    (sum, place, index) => {
      const leg = index === shown.length ? endLeg : from(index) && estimateLeg(from(index), place, mode, roadKm(from(index), place))
      return leg && !leg.same
        ? {
            minutes: sum.minutes + leg.minutes,
            legs: sum.legs + 1,
            maxKm: Math.max(sum.maxKm, leg.km),
            straight: sum.straight || (!leg.road && !leg.walk && !leg.planned),
          }
        : sum
    },
    { minutes: 0, legs: 0, maxKm: 0, straight: false },
  )

  // 航班資訊：有航班時摘要併進 Day 1「航班抵達」與最後一天「出發前往機場」卡片，點卡片上的按鈕才在卡片下方展開
  const hasFlights = Boolean(outFlight || backFlight)
  const flightPanel = (at) => {
    const open = flightAt === at || (at === 'top' && flightAt && !hasFlights)
    if (at !== 'top' && !open) return null
    return (
      <FlightPanel
        items={items}
        onRun={run}
        onTasks={onShowTasks}
        open={Boolean(open)}
        onOpen={(value) => setFlightAt(value ? at : null)}
        bare={at === 'top' && hasFlights && !open}
      />
    )
  }

  return (
    <section
      aria-labelledby="itinerary-title"
      className="relative max-w-full min-w-0 px-2 pb-[calc(6rem+env(safe-area-inset-bottom))]"
    >
      {/* 導覽框與天數列畫在卡片外面（旅程標題下方的位置），天數列緊接在微縮導覽下方 */}
      {guideSlot &&
        createPortal(
          <div className="space-y-2">
            {data && !failed && (
              <div className="flex justify-center">
                <Segmented
                  label="導覽顯示"
                  name={`guide-view-${goal.id}`}
                  value={view}
                  onChange={pickView}
                  options={[
                    { key: 'model', text: '🧸 微縮模型' },
                    { key: 'map', text: '🗺️ 路線地圖' },
                  ]}
                />
              </div>
            )}
            {/* 兩種畫面都保留不卸載（切回來不用重建 3D 或地圖），只隱藏沒選的那個 */}
            <div className={view === 'map' && data && !failed ? 'hidden' : ''}>{guide}</div>
            {data && !failed && mapSeen && <div className={view === 'map' ? 'animate-tab-in' : 'hidden'}>{mapView}</div>}
            {data && !failed && (
              <DayTabs
                items={items}
                dayCount={dayCount}
                selected={day}
                onSelect={setSelected}
                onAdd={addDay}
                canAdd={items.length < MAX_STOPS}
                className="-my-2"
                padding="px-3 scroll-px-3"
              />
            )}
          </div>,
          guideSlot,
        )}
      {nextSlot &&
        data &&
        !failed &&
        nextStops.length > 0 &&
        createPortal(
          <NextStop key={goal.id} goalId={goal.id} date={now.date} now={now.minutes} stops={nextStops} mode={mode} engine={engine} onOpen={openStop} />,
          nextSlot,
        )}
      {aiSlot &&
        data &&
        !failed &&
        createPortal(
          <AiToggle
            open={visible && aiOpen}
            onToggle={() => {
              // 正在看其他分頁時，先切回行程規劃再打開
              setAiPick(!(visible && aiOpen))
              if (!visible) onShow()
            }}
          />,
          aiSlot,
        )}
      {aiPanelSlot &&
        data &&
        !failed &&
        createPortal(
          <AiSchedule
            goal={goal}
            engine={engine}
            items={items}
            scheduled={scheduled}
            open={aiOpen}
            onOpen={setAiPick}
            onApply={applyPlan}
            onFlights={(flights) => run((latest) => withFlights(latest, flights), '航班沒有同步成功，請手動設定航班。')}
          />,
          aiPanelSlot,
        )}
      <div className="relative space-y-4">
        <h2 id="itinerary-title" className="sr-only">
          行程規劃
        </h2>
        <p role="alert" className="text-sm font-medium text-rose-deep empty:hidden">
          {error}
        </p>

        {failed ? (
          <p className="rounded-2xl bg-white/70 px-4 py-6 text-center text-sm text-ink-soft">讀不到行程，請重新整理再試一次。</p>
        ) : !data ? (
          <p role="status" className="py-6 text-center text-sm text-ink-soft">
            {offline ? '目前離線，這趟行程還沒有存在這台裝置。' : '讀取中…'}
          </p>
        ) : (
          <>
            {flightPanel('top')}

            {/* 當天重點：哪一天、在哪裡、幾個地點、幾點開始、交通多久；住宿設定收在「🏨」按鈕裡，右邊切換交通方式 */}
            {dayCount > 0 && (
              <div className="space-y-2.5">
                <div className="px-1">
                  <h3 className="flex flex-wrap items-baseline gap-x-2 text-xl font-bold text-rose-deeper tabular-nums">
                    Day {day}
                    {cityOfDay(items, day) && <span>{cityOfDay(items, day)}</span>}
                    {date && <span className="text-sm font-medium text-ink-soft">{dateLabel(date)}</span>}
                    <span className="ml-auto self-center">
                      <MapBadge engine={engine} />
                    </span>
                  </h3>
                  {places.length > 0 && (
                    <p className="mt-0.5 text-sm text-ink tabular-nums">
                      {[`${places.length} 個地點`, places[0].time && `${places[0].time} 開始`, total.legs > 0 && `交通${formatMinutes(total.minutes)}`]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                  {conflictIds.length > 0 && (
                    <button
                      type="button"
                      className="mt-1 min-h-8 text-left text-sm font-bold text-expense underline decoration-dotted underline-offset-4"
                      onClick={() => document.getElementById(`stop-${conflictIds[0]}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                    >
                      ⏱️ 有 {conflictIds.length} 站時間趕不上，點此查看
                    </button>
                  )}
                </div>
                <DayWeather key={`weather-${day}`} date={date} now={now} city={cityOfDay(items, day)} places={shown} stays={dayStays} countryCode={hotelCountry} />
                <div className="flex gap-2">
                  <button
                    type="button"
                    aria-expanded={dayPanel}
                    className="flex min-h-10 min-w-0 flex-1 items-center justify-center gap-1 rounded-full border border-stay-line bg-stay-soft px-3 text-xs font-medium text-stay sm:max-w-[22rem] sm:flex-none"
                    title={stay && !stay.pending ? stay.name : undefined}
                    onClick={() => setDayPanel((open) => !open)}
                  >
                    <span className="truncate">🏨 {stay ? (stay.pending ? '住宿待確認' : stay.name) : '設定住宿'}</span>
                    <span aria-hidden="true">{dayPanel ? '▴' : '▾'}</span>
                  </button>
                  <ModeSelect mode={mode} onChange={(key) => save(() => setTravelMode(goal.id, key))} />
                </div>
                {dayPanel && (
                  <div className="animate-tab-in space-y-2.5 rounded-2xl border border-white/80 bg-white/60 p-3 shadow-card">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-ink-soft">這天的城市</span>
                      <CitySelect value={cityOfDay(items, day)} cities={cities} label={`Day ${day} 的城市`} onChange={setDayCity} />
                      <div className="ml-auto flex items-center gap-1">
                        {confirmDelete ? (
                          <>
                            <button type="button" className="rounded-full bg-expense px-3 py-1.5 text-xs font-bold text-white" onClick={deleteDay}>
                              確定刪除 Day {day}
                            </button>
                            <button type="button" className="rounded-full px-2 py-1.5 text-xs text-ink-soft" onClick={() => setConfirmDelete(false)}>
                              取消
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="rounded-full px-2.5 py-1.5 text-xs text-ink-soft hover:bg-white hover:text-expense"
                            onClick={() => setConfirmDelete(true)}
                          >
                            刪除這天
                          </button>
                        )}
                      </div>
                    </div>
                    {confirmDelete && <p className="-mt-1 text-xs text-ink-soft">當天的景點與住宿會一起刪除，後面的天數往前補。</p>}

                    <StayCard items={items} day={day} engine={engine} onRun={run} onUpdate={update} onStyle={pickHotelStyle} country={hotelCountry} />
                    <TransitNote total={total} mode={mode} engine={engine} countryCode={goal.countryCode} />
                  </div>
                )}
              </div>
            )}

            {notice && (
              <div id="plan-notice" role="status" className="animate-tab-in space-y-1 rounded-2xl bg-white/80 px-3 py-2.5 text-sm shadow-card">
                <div className="flex items-start gap-2">
                  <p className="flex-1 font-bold text-rose-deeper">{notice.title}</p>
                  <button type="button" className="text-xs text-ink-soft hover:text-rose-deep" onClick={() => setNotice(null)}>
                    關閉
                  </button>
                </div>
                {notice.summary && <p className="text-xs leading-relaxed text-ink-soft">{notice.summary}</p>}
                <ReasonBox result={notice} />
                {notice.undo && (
                  <div className="pt-1">
                    {notice.confirmUndo && <p className="mb-1.5 text-xs font-medium text-expense">套用後又改過行程，復原會連那些修改一起取消。</p>}
                    <button type="button" className="btn btn-secondary min-h-10 px-4 text-sm" onClick={undoPlan}>
                      {notice.confirmUndo ? '仍要復原' : '↩️ 復原成原本的行程'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {dayCount === 0 ? (
              <div className="rounded-2xl border border-dashed border-blush-200 bg-white/50 px-4 py-6 text-center">
                <p className="text-sm text-ink-soft">還沒有安排天數。在上方寫下想去的地方交給 AI 一鍵排程 ✨，或先新增 Day 1 手動安排</p>
                <button type="button" className="btn btn-primary mt-3 min-h-10 px-4 text-sm" onClick={addDay}>
                  <PlusIcon /> 新增 Day 1
                </button>
              </div>
            ) : (
              <div key={day} className="animate-tab-in space-y-3">
                {arrival && (
                  <ArrivalCard
                    flight={outFlight}
                    plan={arrival}
                    mode={mode}
                    first={firstLeg ? shown[0].at ?? shown[0].name : ''}
                    panel={flightAt === 'arrival'}
                    onToggle={() => setFlightAt((at) => (at === 'arrival' ? null : 'arrival'))}
                  />
                )}
                {arrival && flightPanel('arrival')}

                {/* 起點住宿、行程卡片與終點住宿接成同一條時間軸（中間不留間距，虛線不中斷） */}
                <div>
                {/* 時間軸開頭：早上從住宿出發（Day 1 搭飛機抵達時由上方的航班抵達卡片當起點） */}
                {!airportOut && (
                  <HotelStop
                    stay={startStay}
                    role="start"
                    engine={engine}
                    sub={day > 1 && stay && startStay && !isSameStay(startStay, stay) ? '🧳 退房出發 · 今晚換到新的飯店' : '☀️ 早上從住宿出發'}
                    onSetup={() => setDayPanel(true)}
                  />
                )}

                {places.length === 0 ? (
                  <p className="my-3 rounded-2xl bg-white/50 px-4 py-4 text-center text-sm text-ink-soft">
                    這天還沒有行程，用下面的「＋ 新增行程」加入，或打開上方的「✨ AI 排程」一次排好
                  </p>
                ) : (
                  <div>
                    <SortableList ids={places.map(({ id }) => id)} onReorder={(ids) => run((latest) => reorderDay(latest, day, ids), '新順序沒有儲存成功。')}>
                      {places.map((place, index) => (
                        <PlaceCard
                          key={place.id}
                          place={place}
                          number={index + 1}
                          total={places.length}
                          day={day}
                          dayCount={dayCount}
                          engine={engine}
                          dayCity={cityOfDay(items, day)}
                          active={activeId === place.id}
                          status={locate[place.id]}
                          warning={flightWarning(place, { arrival, departure, eve })}
                          carrying={carrying.has(place.id)}
                          date={date}
                          located={shown[index]}
                          stationStyle={stationStyleOf(items, place)}
                          onStationStyle={resolveModel(place).key === 'cat_transit' ? pickStationStyle : undefined}
                          onTrainStyle={pickTrainStyle}
                          leg={
                            from(index) && (
                              <Leg
                                from={from(index)}
                                to={shown[index]}
                                mode={mode}
                                engine={engine}
                                label={index === 0 ? startLabel : ''}
                                roadKm={roadKm(from(index), shown[index])}
                                transit={mode === 'transit' && place.transit?.from === from(index).id ? place.transit : null}
                                extra={stationPrompt(index)}
                                fix={legFix(from(index), shown[index])}
                                waiting={waitingShop(from(index), shown[index])}
                                onFix={fixAddress}
                                onRide={saveRide(place, 'ride', from(index))}
                              />
                            )
                          }
                          conflict={conflicts[place.id]}
                          shopPicker={
                            isPlaceholderStop(place) && (
                              <ShopPicker
                                goal={goal}
                                engine={engine}
                                items={items}
                                day={day}
                                onPick={(shop) =>
                                  update(place.id, { note: undefined, ...shop, name: shop.name.slice(0, MAX_STOP_NAME), kind: 'food' }).catch(() => {})
                                }
                              />
                            )
                          }
                          onSelect={pickStation}
                          onMove={(step) => move(index, step)}
                          onMoveDay={(target) => run((latest) => moveToDay(latest, place.id, target), '沒有移動成功。')}
                          onUpdate={(changes) => update(place.id, changes)}
                          onRemove={() => save(() => removeItem(goal.id, place.id))}
                          onRetry={() => retry(place)}
                          onMakeStay={() => run((latest) => promoteToStay(latest, place.id, day), '住宿沒有儲存成功，請再試一次。')}
                        />
                      ))}
                    </SortableList>
                  </div>
                )}

                {/* 時間軸結尾：晚上回到今晚住宿（回程搭飛機的最後一天改由下方的出發前往機場卡片收尾；最後一張已是今晚的飯店時不重複） */}
                {!(lastDay && backFlight) && !endsAtStay && (
                  <div>
                    {endFrom && (
                      <Leg
                        from={endFrom}
                        to={endStay}
                        mode={mode}
                        engine={engine}
                        label="🏨 回飯店"
                        roadKm={roadKm(endFrom, endStay)}
                        fix={legFix(endFrom, endStay)}
                        waiting={waitingShop(endFrom, endStay)}
                        onFix={fixAddress}
                        onRide={saveRide(lastPlace, 'rideOut', endStay)}
                      />
                    )}
                    <HotelStop
                      stay={stay}
                      role="end"
                      engine={engine}
                      sub={isSameStay(stay, startStay) && day > 1 ? '🌙 晚上回到住宿（續住）' : '🌙 晚上回到今晚住宿'}
                      onSetup={() => setDayPanel(true)}
                    />
                  </div>
                )}
                </div>

                <AddPlace
                  key={`add-${day}`}
                  goal={goal}
                  items={items}
                  day={day}
                  places={places}
                  legs={rideLegs}
                  onRun={run}
                  onSaveLeg={(key, ride) => rideLegs.find((leg) => leg.key === key).save(ride)}
                />
                <HotelStopAdder key={`hotel-${day}`} items={items} day={day} stays={[stay, startStay]} onRun={run} />

                <FoodExplorer key={day} goal={goal} engine={engine} items={items} day={day} onRun={run} />

                {eve && (
                  <FlightStep icon="🌙" title="今晚就要出發去機場" tone={KIND_CARD.transport}>
                    <p>
                      回程隔天凌晨 {eve.depart} 起飛，建議今晚 <strong className="text-base text-rose-deeper tabular-nums">{eve.leave}</strong> 前出發，
                      {eve.checkInAt < 0 ? '' : '隔天 '}
                      {eve.checkIn} 前報到。
                    </p>
                  </FlightStep>
                )}
                {departure && (
                  <DepartureCard
                    flight={backFlight}
                    plan={departure}
                    from={lastStop}
                    airport={airportBack}
                    estimated={Boolean(toAirport)}
                    engine={engine}
                    mode={mode}
                    transit={mode === 'transit' && lastStop && backFlight.transit?.from === lastStop.id ? backFlight.transit : null}
                    panel={flightAt === 'departure'}
                    onRide={lastPlace && airportBack ? saveRide(lastPlace, 'rideOut', airportBack) : undefined}
                    onToggle={() => setFlightAt((at) => (at === 'departure' ? null : 'departure'))}
                  />
                )}
                {departure && flightPanel('departure')}

                <Gems gems={gems[day]} onAdd={addGem} />
              </div>
            )}

            <p className="text-[11px] leading-relaxed text-ink-soft/80">
              ※ 交通時間依路網距離估算，點每段路右邊的地圖圖示，可在{MAP_ENGINES[engine].label}查看實際路線與班次；最多 {MAX_STOPS} 個項目（含天數），目前 {items.length}{' '}
              個。地點定位與地圖資料 ©{' '}
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-rose-deep">
                OpenStreetMap
              </a>
            </p>
          </>
        )}
      </div>
    </section>
  )
}
