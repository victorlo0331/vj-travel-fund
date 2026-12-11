import { useState } from 'react'
import { CURRENCIES, RATES_DATE, cleanDecimal, convert, loadCustomRates, saveCustomRates } from '../lib/currency.js'
import Modal from './Modal.jsx'

function MoneyField({ label, code, value, onChange }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-ink-soft">{label}</span>
      <span className="relative block">
        <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-sm font-medium text-gold">{code}</span>
        <input
          className="field pl-16 text-xl font-medium tabular-nums"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          maxLength={12}
          value={value}
          onChange={(event) => onChange(cleanDecimal(event.target.value))}
        />
      </span>
    </label>
  )
}

export default function CurrencyModal({ onClose }) {
  const [code, setCode] = useState(CURRENCIES[0].code)
  const [customRates, setCustomRates] = useState(loadCustomRates)
  // 正在輸入的匯率文字，可能還不完整（例如「0.」）
  const [rateDraft, setRateDraft] = useState(null)
  // 只記住使用者最後輸入的那一側，另一側由匯率算出
  const [input, setInput] = useState({ side: 'foreign', text: '1000' })

  const currency = CURRENCIES.find((item) => item.code === code)
  const rateText = rateDraft ?? String(customRates[code] ?? currency.rate)
  const rate = Number(rateText)
  const foreign = input.side === 'foreign' ? input.text : convert(input.text, 'TWD', rate)
  const twd = input.side === 'TWD' ? input.text : convert(input.text, 'foreign', rate)

  function updateRates(next) {
    setCustomRates(next)
    saveCustomRates(next)
  }

  function changeRate(text) {
    setRateDraft(text)
    if (Number(text) > 0) updateRates({ ...customRates, [code]: Number(text) })
  }

  function resetRate() {
    const rest = { ...customRates }
    delete rest[code]
    setRateDraft(null)
    updateRates(rest)
  }

  function changeCurrency(next) {
    setRateDraft(null)
    setCode(next)
  }

  return (
    <Modal title="匯率換算 💱" onClose={onClose}>
      <div className="space-y-4">
        <div role="group" aria-label="選擇幣別" className="flex flex-wrap gap-1.5">
          {CURRENCIES.map((item) => (
            <button
              key={item.code}
              type="button"
              aria-pressed={item.code === code}
              className={`min-h-9 rounded-full border px-3 text-sm whitespace-nowrap transition-colors ${
                item.code === code ? 'border-rose-deep bg-rose-deep text-white' : 'border-blush-200 bg-white text-ink-soft hover:bg-blush-50 hover:text-rose-deep'
              }`}
              onClick={() => changeCurrency(item.code)}
            >
              {item.name}
            </button>
          ))}
        </div>
        <div className="space-y-3 rounded-2xl bg-linear-to-br from-blush-50 to-blush-100 p-4">
          <MoneyField label={currency.name} code={code} value={foreign} onChange={(text) => setInput({ side: 'foreign', text })} />
          <p aria-hidden="true" className="text-center leading-none text-gold">
            ⇅
          </p>
          <MoneyField label="台幣" code="TWD" value={twd} onChange={(text) => setInput({ side: 'TWD', text })} />
        </div>
        <div>
          <div className="flex items-center gap-2 text-sm tabular-nums">
            <label htmlFor="exchange-rate" className="whitespace-nowrap text-ink-soft">
              1 {code} =
            </label>
            <input
              id="exchange-rate"
              className="field min-h-10 max-w-28 px-3"
              inputMode="decimal"
              autoComplete="off"
              maxLength={10}
              value={rateText}
              onChange={(event) => changeRate(cleanDecimal(event.target.value))}
              onBlur={() => setRateDraft(null)}
            />
            <span className="text-ink-soft">TWD</span>
          </div>
          <p className="mt-2 flex min-h-9 flex-wrap items-center gap-x-2 text-xs leading-relaxed text-ink-soft">
            {customRates[code] ? '使用你自訂的匯率，已記在這台裝置。' : `${RATES_DATE} 的參考匯率，可直接修改；實際以銀行為準。`}
            {customRates[code] && (
              <button type="button" className="min-h-9 rounded-full px-2 font-medium text-rose-deep hover:bg-blush-50" onClick={resetRate}>
                恢復參考匯率
              </button>
            )}
          </p>
        </div>
        <button type="button" className="btn btn-primary w-full" onClick={onClose}>
          完成
        </button>
      </div>
    </Modal>
  )
}
