import { useEffect, useId, useRef } from 'react'

export default function Modal({ title, onClose, children }) {
  const ref = useRef(null)
  const titleId = useId()

  useEffect(() => {
    if (!ref.current.open) ref.current.showModal()
  }, [])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onPointerDown={(event) => event.target === ref.current && ref.current.close()}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl bg-white text-ink shadow-lift"
    >
      <div className="p-6 sm:p-7">
        <h2 id={titleId} className="mb-5 text-xl font-bold break-words">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  )
}
