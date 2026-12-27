import { useEffect, useId, useRef } from 'react'
import { useBackdropClose } from '../lib/useBackdropClose.js'

export default function Modal({ title, wide = false, onClose, children }) {
  const ref = useRef(null)
  const backdrop = useBackdropClose(ref)
  const titleId = useId()

  useEffect(() => {
    if (!ref.current.open) ref.current.showModal()
    // 唯一的按鈕在最下方時，瀏覽器自動對焦會捲到底部，拉回開頭
    ref.current.scrollTop = 0
  }, [])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      {...backdrop}
      className={`m-auto w-[calc(100%-2rem)] ${wide ? 'max-w-2xl' : 'max-w-md'} rounded-3xl bg-white text-ink shadow-lift`}
    >
      <div className="p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:p-7 sm:pb-[calc(1.75rem+env(safe-area-inset-bottom))]">
        <h2 id={titleId} className="mb-5 text-xl font-bold break-words">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  )
}
