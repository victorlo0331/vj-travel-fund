import { useId, useState } from 'react'
import { MAX_CITIES, MAX_CITY, cityOptions, sameCity } from '../lib/cities.js'

// 選了國家之後才出現，城市可以複選：常見城市膠囊點一下加入、再點一次移除，
// 也可以自己輸入，按 Enter 或「＋ 加入」放進已選標籤列。value 為城市名稱陣列。
export default function CityField({ countryCode, value, onChange }) {
  const id = useId()
  const [draft, setDraft] = useState('')
  if (!countryCode) return null
  const options = cityOptions(countryCode)
  const full = value.length >= MAX_CITIES
  const has = (name) => value.some((city) => sameCity(city, name))

  function add(name) {
    const city = name.trim().slice(0, MAX_CITY)
    if (!city || full || has(city)) return
    onChange([...value, city])
  }
  const remove = (name) => onChange(value.filter((city) => city !== name))
  const toggle = (name) => (has(name) ? onChange(value.filter((city) => !sameCity(city, name))) : add(name))

  function submitDraft() {
    add(draft)
    setDraft('')
  }

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink-soft">
        城市／地區（選填，可複選）
      </label>
      {value.length > 0 && (
        <ul aria-label="已選城市" className="mb-2 flex flex-wrap gap-1.5">
          {value.map((city) => (
            <li
              key={city}
              className="inline-flex min-h-8 items-center gap-1 rounded-full border border-blush-200 bg-linear-to-r from-blush-50 to-blush-100 py-0.5 pr-1 pl-3 text-sm font-medium text-rose-deeper"
            >
              {city}
              <button
                type="button"
                aria-label={`移除${city}`}
                className="flex size-6 items-center justify-center rounded-full text-rose-deep/70 transition-colors hover:bg-white hover:text-rose-deep"
                onClick={() => remove(city)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input
          id={id}
          className="field min-w-0 flex-1"
          maxLength={MAX_CITY}
          disabled={full}
          placeholder={full ? `最多 ${MAX_CITIES} 個城市` : options.length > 0 ? `例如：${options.slice(0, 2).join('、')}` : '例如：首都或想去的城市'}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            // 輸入中文選字時按 Enter 是確認選字，不是加入城市
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
            event.preventDefault()
            submitDraft()
          }}
        />
        <button type="button" className="btn btn-secondary shrink-0 px-4 text-sm" disabled={!draft.trim() || full} onClick={submitDraft}>
          ＋ 加入
        </button>
      </div>
      {options.length > 0 && (
        <div role="group" aria-label="常見城市" className="mt-2 flex flex-wrap gap-1.5">
          {options.map((name) => {
            const active = has(name)
            return (
              <button
                key={name}
                type="button"
                aria-pressed={active}
                disabled={!active && full}
                className={`min-h-8 rounded-full border px-3 text-xs font-medium transition-colors disabled:opacity-40 ${
                  active ? 'border-rose-deep bg-rose-deep text-white shadow-card' : 'border-blush-200 bg-white text-rose-deeper hover:bg-blush-50'
                }`}
                onClick={() => toggle(name)}
              >
                {active && <span aria-hidden="true">✓ </span>}
                {name}
              </button>
            )
          })}
        </div>
      )}
      <p className="mt-1.5 text-xs text-ink-soft">一趟旅程可以選好幾座城市，里程碑世界地圖放大這個國家時會幫它們一起上色 🗺️</p>
    </div>
  )
}
