import { useState } from 'react'
import { formatMoney } from '../lib/format.js'

// 發薪日提醒橫幅。reminder 為 null 時平滑收起；從沒出現過就完全不佔空間。
export default function PaydayBanner({ reminder, busy, error, onDeposit, onSkip }) {
  // 收起時沿用最後一次的內容，動畫期間文字才不會消失
  const [last, setLast] = useState(reminder)
  if (reminder && reminder !== last) setLast(reminder)
  if (!last) return null

  const open = Boolean(reminder)
  const { template, goal, subItem } = last

  return (
    <div
      inert={!open}
      aria-hidden={!open}
      className={`grid transition-[grid-template-rows,opacity] duration-500 ease-out ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
    >
      <div className="overflow-hidden">
        <section aria-label="發薪日提醒" className="pb-8 sm:pb-10">
          <div className="relative overflow-hidden rounded-3xl border border-gold-light/70 bg-linear-to-br from-blush-100 via-white to-amber-soft/70 px-5 py-5 shadow-card sm:px-7">
            <span aria-hidden="true" className="pointer-events-none absolute -top-6 -right-4 text-7xl opacity-15 select-none">
              💰
            </span>
            <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium tracking-wider text-gold">PAYDAY · 發薪日小提醒</p>
                <p className="mt-1 leading-relaxed font-bold text-pretty break-words text-rose-deeper">
                  🎉 發薪日小提醒！本月還沒存入「{template.label} · <span className="tabular-nums">{formatMoney(template.amount)}</span>」喔～
                </p>
                <p className="mt-1 text-sm break-words text-ink-soft">
                  存入 {goal ? goal.name : '未指定目標'}
                  {subItem && ` · ${subItem.name}`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button type="button" className="btn btn-primary min-h-12 flex-1 px-6 shadow-card sm:flex-none" disabled={busy} onClick={onDeposit}>
                  {busy ? '存入中…' : '一鍵存入 ✨'}
                </button>
                <button type="button" className="btn min-h-10 px-3 text-sm text-ink-soft hover:bg-white/70 hover:text-rose-deep" disabled={busy} onClick={onSkip}>
                  本月略過
                </button>
              </div>
            </div>
            <p role="alert" className="relative mt-3 text-sm font-medium text-rose-deep empty:hidden">
              {error}
            </p>
          </div>
        </section>
      </div>
    </div>
  )
}
