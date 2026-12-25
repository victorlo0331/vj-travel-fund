import { useState } from 'react'
import { MAX_STOPS, MAX_STOP_NAME, cityOfDay, cityOfStation, stationsOfCity, withRailTrip } from '../lib/itinerary.js'
import { MAX_RIDE_LINE, MAX_RIDE_STOP, RIDE_TYPES, cleanRide, rideText } from '../lib/rides.js'

// 使用者自己安排的交通：交通段上的「修改」與「＋ 新增行程」的「🚄 交通」共用同一組欄位。
// 車次、路線與時刻只由使用者填寫，不自動帶入。
const FIELD = 'field mt-1 min-h-11 w-full min-w-0 text-sm'
const emptyForm = (type) => ({ type, line: '', board: '', alight: '', depart: '', arrive: '' })

function TypePicker({ value, onChange }) {
  return (
    <div role="radiogroup" aria-label="交通工具" className="flex flex-wrap gap-1.5">
      {Object.entries(RIDE_TYPES).map(([key, { icon, label }]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          className={`min-h-10 rounded-full px-3 text-xs font-bold ring-1 transition-colors ${
            value === key ? 'bg-ride text-white ring-ride' : 'bg-white text-ink ring-ride-line hover:bg-ride-soft'
          }`}
          onClick={() => onChange(key)}
        >
          {icon} {label}
        </button>
      ))}
    </div>
  )
}

// required：要在時間軸加上兩張車站卡片時，上下車站必填；suggestions 為已收錄的主要車站
function RideFields({ form, setForm, required = false, suggestions = [] }) {
  const type = RIDE_TYPES[form.type]
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const input = (key, label, props) => (
    <label className="min-w-0 text-xs text-ink-soft">
      {label}
      <input className={FIELD} value={form[key]} onChange={(event) => set(key, event.target.value)} {...props} />
    </label>
  )
  const picks = (key, other) =>
    !form[key] &&
    suggestions.some((name) => name !== form[other]) && (
      <div className="mt-1.5 flex flex-wrap gap-1">
        {suggestions
          .filter((name) => name !== form[other])
          .slice(0, 6)
          .map((name) => (
            <button
              key={name}
              type="button"
              className="min-h-8 rounded-full bg-white px-2.5 text-[11px] font-medium text-ride ring-1 ring-ride-line hover:bg-ride-soft"
              onClick={() => set(key, name)}
            >
              {name}
            </button>
          ))}
      </div>
    )
  const optional = required ? '' : '（選填）'
  const max = required ? MAX_STOP_NAME : MAX_RIDE_STOP
  return (
    <>
      {type.fields && (
        <div className="grid grid-cols-2 gap-2">
          <div className="min-w-0">
            {input('board', `從哪裡上${form.type === 'ferry' ? '船' : '車'}${optional}`, { maxLength: max, required, placeholder: `上${form.type === 'ferry' ? '船' : '車'}的${type.stop}` })}
            {picks('board', 'alight')}
          </div>
          <div className="min-w-0">
            {input('alight', `到哪裡下${form.type === 'ferry' ? '船' : '車'}${optional}`, { maxLength: max, required, placeholder: `下${form.type === 'ferry' ? '船' : '車'}的${type.stop}` })}
            {picks('alight', 'board')}
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        {input('depart', '出發時間（選填）', { type: 'time' })}
        {input('arrive', '抵達時間（選填）', { type: 'time' })}
      </div>
      {type.fields && input('line', `${type.line}（選填）`, { maxLength: MAX_RIDE_LINE, placeholder: '照車票或地圖上的寫' })}
    </>
  )
}

function FormButtons({ onCancel, text, disabled, children }) {
  return (
    <div className="flex gap-2">
      <button type="button" className="btn btn-secondary min-h-10 px-4 text-sm" onClick={onCancel}>
        取消
      </button>
      {children}
      <button type="submit" className="btn btn-primary min-h-10 min-w-0 flex-1 text-sm" disabled={disabled}>
        {text}
      </button>
    </div>
  )
}

const FORM = 'animate-tab-in space-y-2.5 rounded-2xl border border-ride-line bg-ride-soft p-3'

// 一段交通：已安排時顯示「地鐵 2 號線 · A → B」與「修改」，沒有時不顯示（一律從「＋ 新增行程」加入）。
// ride 為目前生效的安排；stale 為順序改過、對不上這一段的舊安排；onSave(ride 或 null) 回傳是否成功
export function LegRide({ ride, stale, onSave }) {
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const save = async (value) => {
    setBusy(true)
    const ok = await onSave(value)
    setBusy(false)
    if (ok) setForm(null)
  }
  if (form)
    return (
      <form
        className={`${FORM} mt-1.5`}
        onSubmit={(event) => {
          event.preventDefault()
          save(form)
        }}
      >
        <p className="text-xs font-bold text-ride">這一段怎麼搭？</p>
        <TypePicker value={form.type} onChange={(type) => setForm((current) => ({ ...current, type }))} />
        <RideFields form={form} setForm={setForm} />
        <FormButtons onCancel={() => setForm(null)} text="儲存" disabled={busy}>
          {ride && (
            <button type="button" className="btn min-h-10 px-2 text-sm text-expense" disabled={busy} onClick={() => save(null)}>
              移除
            </button>
          )}
        </FormButtons>
      </form>
    )
  const open = () => setForm({ ...emptyForm(ride.type), ...ride })
  if (ride)
    return (
      <button
        type="button"
        className="mt-1 flex min-h-9 w-full items-center gap-2 rounded-xl border border-ride-line bg-ride-soft px-2.5 py-1.5 text-left text-xs font-bold text-ink hover:bg-white"
        onClick={open}
      >
        <span className="min-w-0 flex-1 break-words">
          {RIDE_TYPES[ride.type].icon} {rideText(ride)}
        </span>
        <span className="shrink-0 font-medium text-ride">修改</span>
      </button>
    )
  if (stale)
    return (
      <div className="mt-1 rounded-xl border border-dashed border-ride-line bg-white/80 px-2.5 py-1.5 text-[11px] text-ink-soft">
        <p className="break-words">
          前後順序改過了，原本安排的是 {RIDE_TYPES[stale.type].icon} {rideText(stale)}
        </p>
        <div className="flex gap-4">
          <button type="button" className="min-h-8 font-bold text-ride" disabled={busy} onClick={() => save(stale)}>
            沿用到這段
          </button>
          <button type="button" className="min-h-8 text-expense" disabled={busy} onClick={() => save(null)}>
            移除
          </button>
        </div>
      </div>
    )
  return null
}

// 「＋ 新增行程」選「🚄 交通」時的表單：火車與船加上「上車站、下車站」兩張卡片；地鐵、公車等選擇當天的一段填進去。
// legs：[{ key, label, ride }]，onSaveLeg(key, ride)
export function AddRide({ goal, items, day, places, legs, onRun, onSaveLeg, onClose }) {
  const [form, setForm] = useState(() => emptyForm('train'))
  const [after, setAfter] = useState('auto')
  const [legKey, setLegKey] = useState('')
  const [busy, setBusy] = useState(false)

  const type = RIDE_TYPES[form.type]
  const leg = legs.find(({ key }) => key === legKey) ?? legs.find(({ ride }) => !ride) ?? legs[0]
  const cities = [...new Set([...(goal.cities ?? []), cityOfDay(items, day)].filter(Boolean))]
  const full = type.cards && items.length + 2 > MAX_STOPS
  const missing = type.cards ? !form.board.trim() || !form.alight.trim() || form.board.trim() === form.alight.trim() : !leg

  async function submit(event) {
    event.preventDefault()
    if (missing || full || busy) return
    setBusy(true)
    const ok = type.cards
      ? await onRun(
          (latest) => withRailTrip(latest, day, form, { after, cityOf: (name, fallback) => cityOfStation(name, cities, fallback) }),
          '交通沒有加入成功，請再試一次。',
        )
      : await onSaveLeg(leg.key, form)
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <form className="space-y-2.5" aria-label={`加一段交通到 Day ${day}`} onSubmit={submit}>
      <TypePicker value={form.type} onChange={(next) => setForm((current) => ({ ...current, type: next }))} />
      {type.cards ? (
        <>
          <RideFields form={form} setForm={setForm} required suggestions={form.type === 'train' ? cities.flatMap(stationsOfCity) : []} />
          {places.length > 0 && (
            <label className="block text-xs text-ink-soft">
              放在哪裡
              <select className={FIELD} value={after} onChange={(event) => setAfter(event.target.value)}>
                <option value="auto">依出發時間（沒填就放最後）</option>
                <option value="first">當天最前面</option>
                {places.map((place, index) => (
                  <option key={place.id} value={place.id}>
                    {index + 1}. {place.name} 之後
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="text-[11px] leading-relaxed text-ink-soft">會加上「上{form.type === 'ferry' ? '船' : '車'}」和「下{form.type === 'ferry' ? '船' : '車'}」兩張卡片，加入後可以拖曳調整。</p>
        </>
      ) : leg ? (
        <>
          <label className="block text-xs text-ink-soft">
            哪一段路
            <select className={FIELD} value={leg.key} onChange={(event) => setLegKey(event.target.value)}>
              {legs.map(({ key, label, ride }) => (
                <option key={key} value={key}>
                  {label}
                  {ride ? '（已安排，會取代）' : ''}
                </option>
              ))}
            </select>
          </label>
          <RideFields form={form} setForm={setForm} />
        </>
      ) : (
        <p className="text-xs text-ink-soft">先加入至少兩個地點（或住宿），才能安排中間怎麼搭。</p>
      )}
      <FormButtons
        onCancel={onClose}
        disabled={missing || full || busy}
        text={full ? `行程已滿（最多 ${MAX_STOPS} 個項目）` : `加入 Day ${day}`}
      />
    </form>
  )
}

// 交通段的安排寫回行程卡片：link 為 'ride'（到這張卡片）或 'rideOut'（從這張卡片出發），other 為另一端的 id
export const rideChange = (link, other, ride) => ({
  [link]: ride ? (cleanRide({ ...ride, [link === 'ride' ? 'from' : 'to']: other }, link === 'ride' ? 'from' : 'to') ?? undefined) : undefined,
})
