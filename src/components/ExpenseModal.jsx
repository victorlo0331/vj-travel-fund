import { useState } from 'react'
import { CURRENCIES, cleanDecimal, describeRates, loadCustomRates, rateOf } from '../lib/currency.js'
import { EXPENSE_CATEGORIES, EXPENSE_CURRENCIES, currencyLabel, localCurrencyOf, MAX_EXPENSE, MAX_EXPENSE_NOTE, MAX_RATE, toDay, twdOf } from '../lib/expenses.js'
import { formatMoney } from '../lib/format.js'
import { useDailyRates } from '../lib/useDailyRates.js'
import { useSubmit } from '../lib/useSubmit.js'
import { addExpense, updateExpense } from '../services/expenses.js'
import { Field, FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

function Choices({ label, name, options, value, onChange, className }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-ink-soft">{label}</legend>
      <div className={`grid gap-1.5 ${className}`}>
        {options.map((option) => (
          <label
            key={option.key}
            className="flex min-h-11 cursor-pointer items-center justify-center rounded-2xl border border-blush-200 bg-white px-1 text-center text-sm font-medium text-ink-soft transition-colors has-checked:border-rose-deep has-checked:bg-blush-100 has-checked:text-rose-deeper has-focus-visible:outline-2 has-focus-visible:outline-rose-deep"
          >
            <input type="radio" name={name} className="sr-only" checked={value === option.key} onChange={() => onChange(option.key)} />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

const CATEGORY_OPTIONS = Object.entries(EXPENSE_CATEGORIES).map(([key, { icon, label }]) => ({ key, label: `${icon} ${label}` }))
const payers = (verb) => ['V', 'J'].map((key) => ({ key, label: `${key} ${verb}` }))
const METHODS = [
  { key: 'cash', label: '💵 現金' },
  { key: 'card', label: '💳 刷卡或其他' },
]
const SPLITS = [
  { key: 'shared', label: '兩人平分' },
  { key: 'V', label: '只算 V 的' },
  { key: 'J', label: '只算 J 的' },
]

// kind 為 'cash' 是帶去的現金、'spend' 是當地花費。expense 為 undefined 時是新增；currency 為新增時預設的幣別
export default function ExpenseModal({ goal, role, kind, expense, currency: initialCurrency, wallets, onClose }) {
  const cash = kind === 'cash'
  const [before] = useState(expense)
  const [amount, setAmount] = useState(before ? String(before.amount) : '')
  const [currency, setCurrency] = useState(before?.currency ?? initialCurrency)
  // 使用者改過的匯率；null 代表自動帶入。編輯時沿用記下的匯率，換了幣別才重新帶入
  const [rateDraft, setRateDraft] = useState(before ? String(before.rate) : null)
  const [method, setMethod] = useState(before?.method ?? 'cash')
  const [category, setCategory] = useState(before?.category ?? 'food')
  const [paidBy, setPaidBy] = useState(before?.paidBy ?? role)
  const [split, setSplit] = useState(before?.split ?? 'shared')
  const [date, setDate] = useState(before?.date ?? toDay())
  // 平常不用改的先收起來；修改既有紀錄與記現金時直接展開
  const [showRate, setShowRate] = useState(cash)
  const [showMore, setShowMore] = useState(Boolean(before))
  const [note, setNote] = useState(before?.note ?? '')
  const { daily, status } = useDailyRates()
  const { busy, error, setError, run } = useSubmit(onClose)

  // 幣別很多，把這趟用得到的排在選單最前面
  const [usual] = useState(() => new Set(['TWD', localCurrencyOf(goal.countryCode), initialCurrency, before?.currency, ...wallets.map((wallet) => wallet.currency)]))
  const foreign = CURRENCIES.find(({ code }) => code === currency)
  // 付現金時用當初換這些現金的匯率，最接近實際花掉的台幣
  const cashRate = !cash && method === 'cash' ? wallets.find((wallet) => wallet.currency === currency)?.rate : null
  const customRate = loadCustomRates()[currency]
  const rateText = foreign ? (rateDraft ?? String(cashRate ?? customRate ?? rateOf(foreign, daily))) : '1'
  const rateSource =
    rateDraft !== null ? '這筆使用的匯率' : cashRate ? '你們帶去的現金的匯率' : customRate ? '你在「匯率換算」自訂的匯率' : `參考匯率（${describeRates(daily, status, currency)}）`
  const rate = Number(rateText)
  const value = Number(amount)
  const twd = value > 0 && rate > 0 ? twdOf({ amount: value, rate }) : null

  function changeCurrency(next) {
    setCurrency(next)
    setRateDraft(next === before?.currency ? String(before.rate) : null)
    if (next === 'TWD') setAmount((text) => text.split('.')[0])
  }

  function submit(event) {
    event.preventDefault()
    if (!(value > 0)) return setError('請輸入金額。')
    if (value > MAX_EXPENSE) return setError('金額太大了，請再確認一次。')
    if (!(rate > 0 && rate <= MAX_RATE)) {
      setShowRate(true)
      return setError('請輸入正確的匯率。')
    }
    if (!cash && !date) {
      setShowMore(true)
      return setError('請選擇日期。')
    }
    const base = { kind, amount: value, currency, rate, paidBy, note: note.trim() }
    const next = cash ? base : { ...base, method, category, split, date }
    run(() => (before ? updateExpense(before, next) : addExpense(goal.id, role, next)))
  }

  const payer = (
    <Choices label={cash ? '誰帶的' : '誰付的'} name="expense-payer" options={payers(cash ? '帶' : '付')} value={paidBy} onChange={setPaidBy} className="grid-cols-2" />
  )

  return (
    <Modal title={cash ? (before ? '修改帶去的現金' : '帶多少現金去？💵') : before ? '修改花費' : '記一筆花費 🧾'} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        {/* 金額排第一個：對話框打開時會自動對焦第一個欄位，直接就能輸入 */}
        <div className="grid grid-cols-2 gap-2">
          <Field label="金額">
            <input
              className="field px-3 text-xl font-medium tabular-nums"
              inputMode={foreign ? 'decimal' : 'numeric'}
              autoComplete="off"
              placeholder="0"
              maxLength={12}
              value={amount}
              onChange={(event) => setAmount(foreign ? cleanDecimal(event.target.value) : event.target.value.replace(/\D/g, ''))}
            />
          </Field>
          <Field label="幣別">
            <select className="field px-3" value={currency} onChange={(event) => changeCurrency(event.target.value)}>
              {[
                ['這趟常用', EXPENSE_CURRENCIES.filter(({ code }) => usual.has(code))],
                ['其他幣別', EXPENSE_CURRENCIES.filter(({ code }) => !usual.has(code))],
              ].map(([label, list]) => (
                <optgroup key={label} label={label}>
                  {list.map((item) => (
                    <option key={item.code} value={item.code}>
                      {currencyLabel(item)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Field>
        </div>

        {foreign && !showRate && (
          <button type="button" className="-mt-2 flex min-h-9 w-full items-center justify-between gap-2 px-1 text-sm text-ink-soft tabular-nums" onClick={() => setShowRate(true)}>
            <strong className="text-base text-rose-deeper">{twd === null ? '換算台幣' : `≈ ${formatMoney(twd)}`}</strong>
            <span>
              匯率 {rateText} <span className="text-rose-deep underline">更改</span>
            </span>
          </button>
        )}
        {foreign && showRate && (
          <div className="rounded-2xl bg-blush-50 px-4 py-3 text-sm">
            <div className="flex flex-wrap items-center gap-2 tabular-nums">
              <label htmlFor="expense-rate" className="whitespace-nowrap text-ink-soft">
                1 {currency} =
              </label>
              <input
                id="expense-rate"
                className="field min-h-10 max-w-24 bg-white px-3"
                inputMode="decimal"
                autoComplete="off"
                maxLength={10}
                value={rateText}
                onChange={(event) => setRateDraft(cleanDecimal(event.target.value))}
              />
              <span className="text-ink-soft">TWD</span>
              <strong className="ml-auto text-base text-rose-deeper">{twd === null ? '—' : `≈ ${formatMoney(twd)}`}</strong>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-soft">
              {rateSource}，可改成{cash ? '換錢' : '刷卡或換錢'}的實際匯率。參考匯率來源：
              <a className="underline hover:text-rose-deep" href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">
                Exchange Rate API
              </a>
            </p>
          </div>
        )}

        {!cash && <Choices label="類別" name="expense-category" options={CATEGORY_OPTIONS} value={category} onChange={setCategory} className="grid-cols-3" />}
        {!cash && <Choices label="怎麼付" name="expense-method" options={METHODS} value={method} onChange={setMethod} className="grid-cols-2" />}
        {cash && payer}
        <Field label="備註（選填）">
          <input className="field" maxLength={MAX_EXPENSE_NOTE} placeholder={cash ? '例如：在銀行換的' : '例如：晚餐拉麵'} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
        {!cash && !showMore && (
          <button
            type="button"
            className="flex min-h-11 w-full items-center justify-between gap-2 rounded-2xl bg-blush-50 px-4 text-left text-sm"
            onClick={() => setShowMore(true)}
          >
            <span>
              {date === toDay() ? '今天' : date}・{paidBy} 付・{SPLITS.find(({ key }) => key === split).label}
            </span>
            <span className="shrink-0 text-rose-deep underline">更改</span>
          </button>
        )}
        {!cash && showMore && (
          <>
            {payer}
            <Choices label="怎麼分" name="expense-split" options={SPLITS} value={split} onChange={setSplit} className="grid-cols-3" />
            <Field label="日期">
              <input type="date" className="field" value={date} onChange={(event) => setDate(event.target.value)} />
            </Field>
          </>
        )}

        <FormFooter error={error} busy={busy} submitLabel="儲存" onCancel={onClose} />
      </form>
    </Modal>
  )
}
