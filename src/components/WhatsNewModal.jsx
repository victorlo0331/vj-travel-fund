import { useState } from 'react'
import releaseNotes from '../releaseNotes.js'
import { hasSeenVersion, markVersionSeen } from '../lib/version.js'
import { useSplashGone } from '../lib/splash.js'
import Modal from './Modal.jsx'

// 更新後第一次進入主畫面時顯示；以任何方式關閉都算看過。
export default function WhatsNewModal() {
  const [open, setOpen] = useState(() => releaseNotes.length > 0 && !hasSeenVersion())
  const ready = useSplashGone() // 彈窗會蓋在最上層，等開場動畫淡出後再出現
  if (!open || !ready) return null

  function close() {
    markVersionSeen()
    setOpen(false)
  }

  return (
    <Modal title="本次更新亮點 ✨" onClose={close}>
      <ul className="space-y-3 rounded-2xl bg-linear-to-br from-blush-50 to-blush-100 px-4 py-4">
        {releaseNotes.map((note) => (
          <li key={note} className="flex gap-3 leading-relaxed">
            <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-rose-deep" aria-hidden="true" />
            <span className="min-w-0 break-words">{note}</span>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-primary mt-6 min-h-12 w-full" onClick={close}>
        太棒了，開始使用 💕
      </button>
    </Modal>
  )
}
