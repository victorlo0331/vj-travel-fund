import { useId, useState } from 'react'
import { REGIONS, countryOf, searchCountries } from '../lib/countries.js'
import CountryFlagBadge from './CountryFlagBadge.jsx'

function Option({ code, label, checked, name, onChange }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-xl px-3 text-sm transition-colors hover:bg-blush-50 has-checked:bg-blush-100 has-checked:font-bold has-checked:text-rose-deeper">
      <input type="radio" name={name} className="sr-only" checked={checked} onChange={onChange} />
      {code ? <CountryFlagBadge code={code} /> : <span aria-hidden="true" className="size-[18px] shrink-0 rounded-full border border-dashed border-gold-light" />}
      <span className="min-w-0 flex-1">{label}</span>
      {checked && <span className="text-xs text-rose-deep">已選</span>}
    </label>
  )
}

// 可搜尋的國家／地區選單；value 為兩碼代號，'' 代表其他／未指定。
export default function CountryPicker({ value, onChange }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const name = useId()
  const listId = useId()
  const selected = countryOf(value)
  const results = searchCountries(query)

  function choose(code) {
    onChange(code)
    setOpen(false)
    setQuery('')
  }

  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        className="field flex items-center gap-2.5 text-left"
        onClick={() => setOpen(!open)}
      >
        {selected ? <CountryFlagBadge code={selected.code} /> : <span aria-hidden="true">🌍</span>}
        <span className={`min-w-0 flex-1 ${selected ? '' : 'text-ink-soft'}`}>{selected?.name ?? '其他／未指定'}</span>
        <span aria-hidden="true" className="text-xs text-gold">
          {open ? '▴' : '▾'}
        </span>
      </button>
      {open && (
        <div id={listId} className="mt-2 rounded-2xl border border-blush-200 bg-white p-2 shadow-card">
          <input
            type="search"
            className="field min-h-10 px-3 text-sm"
            placeholder="搜尋國家，例如：日本、Japan、JP"
            aria-label="搜尋國家／地區"
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <fieldset className="mt-2 max-h-64 overflow-y-auto overscroll-contain pr-1">
            <legend className="sr-only">選擇國家／地區</legend>
            {!query && <Option name={name} label="其他／未指定" checked={!selected} onChange={() => choose('')} />}
            {REGIONS.map((region) => {
              const countries = results.filter((country) => country.region === region)
              if (countries.length === 0) return null
              return (
                <div key={region} role="group" aria-label={region}>
                  <p className="sticky top-0 z-10 bg-white/95 px-3 pt-2 pb-1 text-xs font-medium text-gold">{region}</p>
                  {countries.map((country) => (
                    <Option key={country.code} name={name} code={country.code} label={country.name} checked={value === country.code} onChange={() => choose(country.code)} />
                  ))}
                </div>
              )
            })}
            {results.length === 0 && <p className="px-3 py-4 text-center text-sm text-ink-soft">找不到「{query}」，可以先選「其他／未指定」</p>}
          </fieldset>
        </div>
      )}
    </div>
  )
}
