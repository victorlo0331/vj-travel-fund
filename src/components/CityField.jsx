import { useId } from 'react'
import { MAX_CITY, cityOptions } from '../lib/cities.js'

// 選了國家之後才出現：可點常見城市快速帶入，也可以自由輸入。
export default function CityField({ countryCode, value, onChange }) {
  const id = useId()
  if (!countryCode) return null
  const options = cityOptions(countryCode)

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink-soft">
        城市／地區（選填）
      </label>
      <input
        id={id}
        className="field"
        maxLength={MAX_CITY}
        placeholder={options.length > 0 ? `例如：${options.slice(0, 2).join('、')}` : '例如：首都或想去的城市'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {options.length > 0 && (
        <div role="group" aria-label="常見城市" className="mt-2 flex flex-wrap gap-1.5">
          {options.map((name) => {
            const active = value.trim() === name
            return (
              <button
                key={name}
                type="button"
                aria-pressed={active}
                className={`min-h-8 rounded-full border px-3 text-xs font-medium transition-colors ${
                  active ? 'border-rose-deep bg-rose-deep text-white' : 'border-blush-200 bg-white text-rose-deeper hover:bg-blush-50'
                }`}
                onClick={() => onChange(active ? '' : name)}
              >
                {name}
              </button>
            )
          })}
        </div>
      )}
      <p className="mt-1.5 text-xs text-ink-soft">填了城市，里程碑世界地圖放大這個國家時會幫它的區塊上色 🗺️</p>
    </div>
  )
}
