import { useState } from 'react'
import { COMMON_COUNT, CURRENCIES, cleanDecimal, convert, describeRates, inverseRateOf, loadCustomRates, rateOf, saveCustomRates } from '../lib/currency.js'
import { currencyLabel } from '../lib/expenses.js'
import { useDailyRates } from '../lib/useDailyRates.js'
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

const others = CURRENCIES.slice(COMMON_COUNT)

export default function CurrencyModal({ onClose }) {
  const [code, setCode] = useState(CURRENCIES[0].code)
  const { daily, status, refresh } = useDailyRates()
  const [customRates, setCustomRates] = useState(loadCustomRates)
  // 正在輸入的匯率文字，可能還不完整（例如「0.」）
  const [rateDraft, setRateDraft] = useState(null)
  // 只記住使用者最後輸入的那一側，另一側由匯率算出
  const [input, setInput] = useState({ side: 'foreign', text: '1000' })

  const currency = CURRENCIES.find((item) => item.code === code)
  const rateText = rateDraft ?? String(customRates[code] ?? rateOf(currency, daily))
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
          {CURRENCIES.slice(0, COMMON_COUNT).map((item) => (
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
          <select
            aria-label="其他幣別"
            className={`min-h-9 max-w-44 rounded-full border px-3 text-sm ${
              others.some((item) => item.code === code) ? 'border-rose-deep bg-blush-100 font-medium text-rose-deeper' : 'border-blush-200 bg-white text-ink-soft'
            }`}
            value={others.some((item) => item.code === code) ? code : ''}
            onChange={(event) => changeCurrency(event.target.value)}
          >
            <option value="" disabled>
              其他幣別
            </option>
            {others.map((item) => (
              <option key={item.code} value={item.code}>
                {currencyLabel(item)}
              </option>
            ))}
          </select>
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
          {customRates[code] ? (
            <p className="mt-2 flex min-h-9 flex-wrap items-center gap-x-2 text-xs text-ink-soft">
              正在使用你自訂的匯率
              <button type="button" className="min-h-9 rounded-full px-2 font-medium text-rose-deep hover:bg-blush-50" onClick={resetRate}>
                恢復今日即時匯率
              </button>
            </p>
          ) : (
            <p className="mt-2 flex min-h-9 items-center text-xs leading-relaxed text-ink-soft">可直接修改，試算銀行優惠或刷卡手續費。</p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-blush-100 pt-3 text-xs text-ink-soft">
          <p role="status" className="leading-relaxed tabular-nums">
            1 TWD ≈ {inverseRateOf(currency, daily)} {code}・{describeRates(daily, status, code)}
          </p>
          <button
            type="button"
            className="-mx-2 min-h-9 rounded-full px-2 font-medium whitespace-nowrap text-rose-deep transition-colors hover:bg-blush-50 disabled:opacity-50"
            disabled={status === 'loading'}
            onClick={refresh}
          >
            重新整理匯率 🔄
          </button>
          <p className="w-full">
            市場中間價，實際以銀行牌價為準。資料來源：
            <a className="underline hover:text-rose-deep" href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">
              Exchange Rate API
            </a>
          </p>
        </div>
        <button type="button" className="btn btn-primary w-full" onClick={onClose}>
          完成
        </button>
      </div>
    </Modal>
  )
}
