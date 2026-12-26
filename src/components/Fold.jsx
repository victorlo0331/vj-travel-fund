import { useId, useState } from 'react'

// 點標題才展開的區塊：收合時只看得到標題與右邊的摘要，內容不畫出來。hint 是收合時也要看得到的提醒
export default function Fold({ icon, title, summary, hint, compact = false, children }) {
  const [open, setOpen] = useState(false)
  const contentId = useId()
  const Heading = compact ? 'h4' : 'h3'
  return (
    <section>
      <Heading>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? contentId : undefined}
          className={`flex w-full items-center gap-2 text-left transition-colors hover:text-rose-deep ${compact ? 'min-h-11 text-sm' : 'min-h-13'}`}
          onClick={() => setOpen(!open)}
        >
          {icon && <span aria-hidden="true">{icon}</span>}
          <span className={`shrink-0 font-bold ${compact ? 'text-rose-deep' : 'text-rose-deeper'}`}>{title}</span>
          <span className="min-w-0 flex-1 truncate text-right text-sm text-ink-soft tabular-nums">{summary}</span>
          <span aria-hidden="true" className="shrink-0 text-xs text-gold">
            {open ? '▴' : '▾'}
          </span>
        </button>
      </Heading>
      {hint}
      {open && (
        <div id={contentId} className={compact ? 'pb-2' : 'pt-1 pb-5'}>
          {children}
        </div>
      )}
    </section>
  )
}
