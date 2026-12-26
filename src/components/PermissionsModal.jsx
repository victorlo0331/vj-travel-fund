import { useState } from 'react'
import { FEATURES } from '../lib/permissions.js'
import { useSubmit } from '../lib/useSubmit.js'
import { savePermissions } from '../services/permissions.js'
import { FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

export default function PermissionsModal({ permissions, onClose }) {
  const [values, setValues] = useState(permissions)
  const { busy, error, run } = useSubmit(onClose)

  function submit(event) {
    event.preventDefault()
    run(() => savePermissions(values))
  }

  return (
    <Modal title="J 可以使用的功能" onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <p className="text-sm leading-relaxed text-ink-soft">你是管理員，可以使用全部功能。關閉的功能會從 J 的畫面上消失，也無法執行；「存入」關閉時，J 仍可以還代墊款。</p>
        <ul className="divide-y divide-blush-100">
          {FEATURES.map(({ key, label }) => (
            <li key={key}>
              <label className="flex min-h-13 cursor-pointer items-center justify-between gap-4">
                <span className="font-medium">{label}</span>
                <span className="relative inline-flex h-7 w-12 shrink-0">
                  <input
                    type="checkbox"
                    role="switch"
                    className="peer size-full cursor-pointer appearance-none rounded-full bg-offline transition-colors checked:bg-rose-deep"
                    checked={values[key]}
                    onChange={(event) => setValues({ ...values, [key]: event.target.checked })}
                  />
                  <span className="pointer-events-none absolute top-1 left-1 size-5 rounded-full bg-white shadow-card transition-transform peer-checked:translate-x-5" />
                </span>
              </label>
            </li>
          ))}
        </ul>
        <FormFooter error={error} busy={busy} submitLabel="儲存" onCancel={onClose} />
      </form>
    </Modal>
  )
}
