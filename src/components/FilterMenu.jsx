import { useEffect, useId, useRef, useState } from 'react'
import { TRANSACTION_TYPES } from '../lib/fund.js'
import { FilterIcon } from './Icons.jsx'

const ALL = 'all'
const personOptions = { [ALL]: '全部', V: 'V', J: 'J' }
const typeOptions = { [ALL]: '全部類型', ...TRANSACTION_TYPES }

export const NO_FILTER = { person: ALL, type: ALL }
const isFiltering = ({ person, type }) => person !== ALL || type !== ALL
export const matchesFilter = (item, { person, type }) => (person === ALL || item.by === person) && (type === ALL || item.type === type)

function FilterPills({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1.5 text-xs font-medium text-ink-soft">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {Object.entries(options).map(([key, text]) => (
          <button
            key={key}
            type="button"
            aria-pressed={value === key}
            className={`min-h-9 min-w-9 rounded-full border px-3 text-sm whitespace-nowrap transition-colors ${
              value === key ? 'border-rose-deep bg-rose-deep text-white' : 'border-blush-200 bg-white text-ink-soft hover:bg-blush-50 hover:text-rose-deep'
            }`}
            onClick={() => onChange(key)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  )
}

// 「篩選」按鈕與展開的面板；面板的位置以外層最近的 relative 容器為準。
export default function FilterMenu({ filter, onChange, className }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const buttonRef = useRef(null)
  const panelId = useId()
  const active = isFiltering(filter)

  useEffect(() => {
    if (!open) return
    const closeOutside = (event) => !rootRef.current.contains(event.target) && setOpen(false)
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      buttonRef.current.focus()
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return (
    <div ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className={`${className} ${open ? 'bg-blush-50' : ''} ${open || active ? 'text-rose-deep' : ''}`}
        onClick={() => setOpen(!open)}
      >
        <FilterIcon />
        <span className="relative">
          篩選
          {active && (
            <span className="absolute -top-1 -right-2 size-2 rounded-full bg-rose-deep">
              <span className="sr-only">（使用中）</span>
            </span>
          )}
        </span>
      </button>
      {open && (
        <div
          id={panelId}
          role="group"
          aria-label="篩選明細"
          className="absolute top-full right-0 z-20 mt-1 w-76 max-w-full space-y-4 rounded-3xl border border-gold-light bg-linear-to-br from-white to-blush-50 p-4 shadow-lift"
        >
          <FilterPills label="對象" options={personOptions} value={filter.person} onChange={(person) => onChange({ ...filter, person })} />
          <FilterPills label="類型" options={typeOptions} value={filter.type} onChange={(type) => onChange({ ...filter, type })} />
          <div className="flex justify-end border-t border-blush-100 pt-2">
            <button
              type="button"
              className="min-h-9 rounded-full px-3 text-sm font-medium text-rose-deep transition-colors hover:bg-blush-100 disabled:opacity-40"
              disabled={!active}
              onClick={() => onChange(NO_FILTER)}
            >
              清除篩選
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
