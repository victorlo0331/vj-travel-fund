import { useState } from 'react'
import { addGoal, updateGoal } from '../services/fund.js'
import { formatMoney } from '../lib/format.js'
import { flightDateOf } from '../lib/flights.js'
import { sumSubItems } from '../lib/fund.js'
import { readCopy } from '../lib/offline.js'
import { useSubmit } from '../lib/useSubmit.js'
import { AmountInput, Field, FormFooter, NotesInput } from './FormParts.jsx'
import CityField from './CityField.jsx'
import CountryPicker from './CountryPicker.jsx'
import Modal from './Modal.jsx'
import SubItems, { UNFINISHED_ITEM } from './SubItems.jsx'

export default function GoalModal({ goal, repayments, onClose }) {
  const [name, setName] = useState(goal?.name ?? '')
  const [target, setTarget] = useState(goal ? String(goal.targetAmount) : '')
  // 內項先改在草稿，按下儲存才一起寫入
  const [subItems, setSubItems] = useState(goal?.subItems ?? [])
  const [mode, setMode] = useState(null)
  const [departureDate, setDepartureDate] = useState(goal?.departureDate ?? '')
  const [notes, setNotes] = useState(goal?.notes ?? '')
  const [countryCode, setCountryCode] = useState(goal?.countryCode ?? '')
  const [cities, setCities] = useState(goal?.cities ?? [])
  const { busy, error, setError, run } = useSubmit(onClose)

  // 去程航班的日期（這台裝置存下的行程）；和出發日不同時提醒
  const [flightDate] = useState(() => (goal ? flightDateOf(readCopy(`trip_${goal.id}`)?.data.items ?? []) : ''))

  // 換了國家，原本選的城市就不適用了
  function changeCountry(code) {
    if (code !== countryCode) setCities([])
    setCountryCode(code)
  }
  const hasSubItems = subItems.length > 0

  function changeMode(next) {
    setError('')
    setMode(next)
  }

  function submit(event) {
    event.preventDefault()
    const values = {
      name: name.trim(),
      targetAmount: hasSubItems ? sumSubItems(subItems) : Number(target),
      subItems,
      departureDate,
      notes: notes.trim(),
      countryCode,
      cities: countryCode ? cities : [],
    }
    if (!values.name) return setError('請輸入目標名稱。')
    if (mode) return setError(UNFINISHED_ITEM)
    if (values.targetAmount <= 0) return setError('請輸入大於 0 的目標金額。')
    run(() => (goal ? updateGoal(goal, values) : addGoal(values)))
  }

  return (
    <Modal title={goal ? '編輯旅遊目標' : '新增旅遊目標'} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <Field label="想去哪裡">
          <input className="field" maxLength={30} autoFocus value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <div role="group" aria-label="國家／地區">
          <p className="mb-1.5 text-sm font-medium text-ink-soft">國家／地區（選填）</p>
          <CountryPicker value={countryCode} onChange={changeCountry} />
        </div>
        <CityField countryCode={countryCode} value={cities} onChange={setCities} />
        {hasSubItems ? (
          <div>
            <p className="mb-1.5 text-sm font-medium text-ink-soft">目標金額（內項加總）</p>
            <p className="px-4 text-xl font-medium tabular-nums">{formatMoney(sumSubItems(subItems))}</p>
          </div>
        ) : (
          <Field label="目標金額">
            <AmountInput value={target} onChange={setTarget} />
          </Field>
        )}
        <div>
          <p className="mb-1.5 text-sm font-medium text-ink-soft">預算內項（選填）</p>
          <SubItems items={subItems} repayments={repayments} onChange={setSubItems} mode={mode} onModeChange={changeMode} />
        </div>
        <Field label="預計出發日期（選填）">
          <input
            type="date"
            className="field min-w-0 appearance-none"
            max="2099-12-31"
            value={departureDate}
            onChange={(event) => setDepartureDate(event.target.value)}
          />
        </Field>
        {flightDate && flightDate !== departureDate && (
          <p className="-mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-sm text-amber-deep">
            <span>
              去程航班是 {flightDate.replaceAll('-', '/')}
              {departureDate && '，和出發日不同'}
            </span>
            <button type="button" className="min-h-9 rounded-full bg-amber-soft px-3 font-medium" onClick={() => setDepartureDate(flightDate)}>
              用航班日期
            </button>
          </p>
        )}
        <Field label="旅遊小筆記（選填）">
          <NotesInput rows={4} value={notes} onChange={setNotes} />
        </Field>
        <FormFooter error={error} busy={busy} submitLabel={goal ? '儲存' : '新增'} onCancel={onClose} />
      </form>
    </Modal>
  )
}
