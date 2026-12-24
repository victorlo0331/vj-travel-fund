// 收藏櫃點開的 3D 預覽：模型放在慢慢轉的轉盤上，可旋轉、縮放、切換白天夜晚；3D 程式點開才載入
import { useEffect, useRef, useState } from 'react'
import { MODEL_INTROS } from '../lib/modelIntros.js'
import { useSwipeCard } from '../lib/useSwipeCard.js'
import { CountryTag } from './CountryFlagBadge.jsx'
import ZoomControls from './ZoomControls.jsx'

const formatDate = (date) => date.replaceAll('-', '/')

export default function CollectionPreview({ model, image, visits, position, onStep, onClose }) {
  const dialogRef = useRef(null)
  const hostRef = useRef(null)
  const [viewer, setViewer] = useState(null)
  const [ready, setReady] = useState(null) // 已經擺好的模型
  const [failed, setFailed] = useState(false)
  const [night, setNight] = useState(false)
  const [touched, setTouched] = useState(false)
  const [listed, setListed] = useState(null) // 展開國家名單的模型；換到別款時自動收起

  useEffect(() => {
    if (!dialogRef.current.open) dialogRef.current.showModal()
    let created = null
    let closed = false
    import('../lib/showcase.js')
      .then(({ createShowcase }) => {
        if (closed) return
        created = createShowcase(hostRef.current, {
          reduced: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
          onFail: () => setFailed(true),
          onReady: setReady,
          onDrag: () => setTouched(true),
        })
        if (created) setViewer(created)
        else setFailed(true)
      })
      .catch((cause) => {
        console.error('[收藏櫃]', cause)
        if (!closed) setFailed(true)
      })
    return () => {
      closed = true
      created?.dispose()
    }
  }, [])

  // 先讓展示圖畫上去再組裝模型；連按下一個時只組裝最後停下來的那一個
  useEffect(() => {
    if (!viewer || failed) return
    const timer = setTimeout(() => {
      viewer.show(model.key).catch((cause) => console.error('[收藏櫃]', cause))
    }, 120)
    return () => clearTimeout(timer)
  }, [viewer, failed, model.key])

  useEffect(() => viewer?.setNight(night), [viewer, night])

  const { ref: cardRef, bind, step } = useSwipeCard(model.key, onStep)
  const expanded = listed === model.key
  const loading = ready !== model.key || failed
  const arrow = 'flex size-11 items-center justify-center rounded-full text-xl transition active:scale-90'

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="collection-preview-title"
      onClose={onClose}
      onPointerDown={(event) => event.target === dialogRef.current && dialogRef.current.close()}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') step(-1)
        if (event.key === 'ArrowRight') step(1)
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-xl overflow-x-clip rounded-3xl bg-white text-ink shadow-lift"
    >
      <div className="relative isolate h-[min(56dvh,30rem)] overflow-hidden bg-linear-to-br from-[#FFF5F7] to-[#FCE4EC]">
        <div ref={hostRef} className={`absolute inset-0 touch-none select-none ${failed ? 'hidden' : ''}`} />
        <div aria-hidden="true" className={`pointer-events-none absolute inset-0 flex items-center justify-center bg-linear-to-br from-[#FFF5F7] to-[#FCE4EC] transition-opacity duration-300 ${loading ? '' : 'opacity-0'}`}>
          {image ? <img src={image} alt="" className="max-h-[70%] max-w-[78%] object-contain" /> : <span className="text-7xl">{model.icon}</span>}
        </div>

        <button type="button" aria-label="關閉" onClick={() => dialogRef.current.close()} className="absolute top-3 right-3 z-10 flex size-10 items-center justify-center rounded-full border border-white/80 bg-white/85 text-lg text-rose-deep shadow-card">
          ✕
        </button>

        <div className="absolute bottom-3 left-3 z-10 flex items-center gap-2">
          {!failed && (
            <button
              type="button"
              aria-pressed={night}
              onClick={() => setNight(!night)}
              className="flex h-11 items-center justify-center gap-1.5 rounded-full border border-white/80 bg-white/85 px-3.5 text-sm font-medium text-rose-deep shadow-card"
            >
              <span aria-hidden="true">{night ? '☀️' : '🌙'}</span>
              <span className="max-[359px]:sr-only">{night ? '看白天' : '看夜景'}</span>
            </button>
          )}
          <div className="flex h-11 items-center rounded-full border border-white/80 bg-white/85 text-rose-deep shadow-card">
            <button type="button" aria-label="上一款" onClick={() => step(-1)} className={arrow}>
              ‹
            </button>
            <span className="min-w-12 text-center text-xs font-medium text-ink-soft tabular-nums">{position}</span>
            <button type="button" aria-label="下一款" onClick={() => step(1)} className={arrow}>
              ›
            </button>
          </div>
        </div>

        {failed ? (
          <p className="absolute inset-x-16 top-5 text-center text-xs text-ink-soft">現在無法顯示 3D，先看展示圖 🧸</p>
        ) : (
          <>
            <p role="status" className={`pointer-events-none absolute inset-x-0 top-5 text-center text-xs text-ink-soft transition-opacity ${loading || !touched ? '' : 'opacity-0'}`}>
              <span className="rounded-full bg-white/75 px-2.5 py-1">{loading ? '模型擺放中…' : '拖曳旋轉・雙指縮放'}</span>
            </p>
            <ZoomControls
              className="right-3 bottom-3 z-10"
              controls={[
                ['放大', '＋', () => viewer?.zoomIn()],
                ['縮小', '－', () => viewer?.zoomOut()],
                ['重設視角', '⟲', () => viewer?.resetView()],
              ]}
            />
          </>
        )}
      </div>

      {/* 說明卡：左右滑切換上一款／下一款，上下照常捲動 */}
      <div {...bind} className="cursor-grab touch-pan-y overflow-x-clip select-none active:cursor-grabbing">
        <div ref={cardRef} className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="collection-preview-title" className="text-xl font-bold text-rose-deeper">
                {model.title}
              </h2>
              {model.codes ? (
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls="collection-countries"
                  onClick={() => setListed(expanded ? null : model.key)}
                  className="-my-1 flex min-h-11 flex-wrap items-center gap-x-2 text-left text-sm text-ink-soft"
                >
                  {model.place}
                  <span className="rounded-full border border-blush-200 bg-blush-50 px-2.5 py-0.5 text-xs font-bold whitespace-nowrap text-rose-deep">{expanded ? '收合 ▴' : '查看 ▾'}</span>
                </button>
              ) : (
                <p className="mt-0.5 text-sm text-ink-soft">{model.place}</p>
              )}
            </div>
            <span className={`shrink-0 rounded-full border px-3 py-1 text-xs font-bold ${visits ? 'border-gold-light bg-blush-50 text-rose-deep' : 'border-blush-100 bg-cream text-ink-soft'}`}>{visits ? '已收藏 💕' : '🔒 未解鎖'}</span>
          </div>
          {expanded && (
            <ul id="collection-countries" aria-label="適用的國家與地區" className="mt-2 flex flex-wrap gap-1.5">
              {model.codes.map((code) => (
                <li key={code} className="flex">
                  <CountryTag code={code} />
                </li>
              ))}
            </ul>
          )}
          {MODEL_INTROS[model.key] && <p className={`${expanded || !model.codes ? 'mt-3' : 'mt-1'} text-sm leading-relaxed text-ink`}>{MODEL_INTROS[model.key]}</p>}
          {visits ? (
            <ul className="mt-4 space-y-2">
              {visits.slice(0, 3).map(({ goalId, trip, name, day, date }) => (
                <li key={`${goalId}|${name}`} className="rounded-2xl bg-blush-50 px-3.5 py-2.5 text-sm">
                  <p className="font-medium break-words">{name}</p>
                  <p className="mt-0.5 text-xs text-ink-soft tabular-nums">
                    {trip}・Day {day}
                    {date && `・${formatDate(date)}`}
                  </p>
                </li>
              ))}
              {visits.length > 3 && <li className="text-center text-xs text-ink-soft">還有 {visits.length - 3} 個一起去過的地方</li>}
            </ul>
          ) : (
            <p className="mt-3 text-xs text-ink-soft">🔒 旅程出發後，走到這款的那天就會解鎖</p>
          )}
        </div>
      </div>
    </dialog>
  )
}
