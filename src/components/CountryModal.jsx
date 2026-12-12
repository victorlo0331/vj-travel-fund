import { useState } from 'react'
import { setGoalCountry } from '../services/fund.js'
import { useSubmit } from '../lib/useSubmit.js'
import CityField from './CityField.jsx'
import CountryPicker from './CountryPicker.jsx'
import { FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

// 已出發的旅程也能補上國家與城市，讓明信片和世界地圖帶有國家印記。
export default function CountryModal({ goal, onClose }) {
  const [code, setCode] = useState(goal.countryCode)
  const [cities, setCities] = useState(goal.cities)
  const { busy, error, run } = useSubmit(onClose)

  function changeCountry(next) {
    if (next !== code) setCities([])
    setCode(next)
  }

  function submit(event) {
    event.preventDefault()
    run(() => setGoalCountry(goal.id, code, code ? cities : []))
  }

  return (
    <Modal title="這趟去了哪裡？" onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <p className="text-sm leading-relaxed text-ink-soft">為「{goal.name}」標記國家／地區與城市，明信片會蓋上國旗徽章，也會點亮世界地圖。</p>
        <CountryPicker value={code} onChange={changeCountry} />
        <CityField countryCode={code} value={cities} onChange={setCities} />
        <FormFooter error={error} busy={busy} submitLabel="儲存" onCancel={onClose} />
      </form>
    </Modal>
  )
}
