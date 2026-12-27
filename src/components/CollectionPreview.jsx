// 收藏櫃點開的 3D 預覽：模型放在慢慢轉的轉盤上，可旋轉、縮放、切換白天夜晚；3D 程式點開才載入
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { daylightAt } from '../lib/daylight.js'
import { stampOf } from '../lib/collection.js'
import { MODEL_INTROS } from '../lib/modelIntros.js'
import { NEARBY, useSwipeCard } from '../lib/useSwipeCard.js'
import { useBackdropClose } from '../lib/useBackdropClose.js'
import CollectionStamp from './CollectionStamp.jsx'
import { CountryTag } from './CountryFlagBadge.jsx'
import ZoomControls from './ZoomControls.jsx'

// 白天與夜景的底色，時間與方向和 showcase.js 的天空一致
const skyAt = (hour) => {
  const { skyTop, skyBottom } = daylightAt(hour * 60)
  return `linear-gradient(165deg, ${skyTop}, ${skyBottom})`
}
const DAY_SKY = skyAt(10.5)
const NIGHT_SKY = skyAt(20.5)

const formatDate = (date) => date.replaceAll('-', '/')
// 連續的天數寫成「Day 1–3」，不連續的寫成「Day 1、4」
function formatDays(days) {
  const sorted = [...days].sort((a, b) => a - b)
  const joined = sorted.length > 2 && sorted.at(-1) - sorted[0] === sorted.length - 1
  return `Day ${joined ? `${sorted[0]}–${sorted.at(-1)}` : sorted.join('、')}`
}
const STATUS = { went: '去過', skipped: '這次沒去', during: '旅行中', after: '還沒蓋章', planned: '計畫中' }
const FEW = 3 // 一開始列出幾個地點，其他的點了才展開

// 這款出現在哪趟旅程、第幾天、排的是哪個地點；點了打開那張回憶卡片，還沒完成的旅程則打開行程
function VisitRow({ visit, onGo }) {
  const { trip, name, days, date, status } = visit
  const memory = status === 'went' || status === 'skipped'
  return (
    <li>
      <button type="button" onClick={() => onGo(visit)} className="flex w-full items-center gap-2 rounded-2xl bg-blush-50 px-3.5 py-2.5 text-left text-sm transition-colors hover:bg-blush-100">
        <span className="min-w-0 flex-1">
          <span className="block font-medium break-words">{name}</span>
          <span className="mt-0.5 block text-xs text-ink-soft tabular-nums">
            {trip}・{formatDays(days)}
            {date && `・${formatDate(date)}`}
          </span>
        </span>
        <span className="shrink-0 text-right text-xs whitespace-nowrap">
          {STATUS[status] && <span className={`block font-bold ${status === 'went' ? 'text-rose-deep' : 'text-ink-soft'}`}>{STATUS[status]}</span>}
          <span className="block text-gold">{memory ? '看回憶 ›' : '看行程 ›'}</span>
        </span>
      </button>
    </li>
  )
}

// 一張說明卡。slot 為軌道上的格號，只有目前這張（active）撐開外框高度，也只有它能操作
const InfoCard = memo(function InfoCard({ model, visits, slot, active, expanded, onList, onGo }) {
  const [all, setAll] = useState(false)
  const stamp = stampOf(visits)
  return (
    <div inert={!active} style={{ left: `${slot * 100}%` }} className={`${active ? 'relative' : 'absolute top-0'} w-full p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={active ? 'collection-preview-title' : undefined} className="text-xl font-bold text-rose-deeper">
            {model.title}
          </h2>
          {model.codes ? (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={expanded ? 'collection-countries' : undefined}
              onClick={() => onList(expanded ? null : slot)}
              className="-my-1 flex min-h-11 flex-wrap items-center gap-x-2 text-left text-sm text-ink-soft"
            >
              {model.place}
              <span className="rounded-full border border-blush-200 bg-blush-50 px-2.5 py-0.5 text-xs font-bold whitespace-nowrap text-rose-deep">{expanded ? '收合 ▴' : '查看 ▾'}</span>
            </button>
          ) : (
            <p className="-my-1 flex min-h-11 items-center text-sm text-ink-soft">{model.place}</p>
          )}
        </div>
        {stamp !== null ? (
          <CollectionStamp year={stamp} large />
        ) : (
          <span className={`shrink-0 rounded-full border px-3 py-1 text-xs font-bold ${visits ? 'border-gold-light bg-blush-50 text-rose-deep' : 'border-blush-100 bg-cream text-ink-soft'}`}>{visits ? '已收藏 💕' : '🔒 未解鎖'}</span>
        )}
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
      {MODEL_INTROS[model.key] && <p className={`${expanded ? 'mt-3' : 'mt-1'} min-h-17 text-sm leading-relaxed sm:min-h-0 text-ink`}>{MODEL_INTROS[model.key]}</p>}
      {visits ? (
        <ul className="mt-4 space-y-2">
          {(all ? visits : visits.slice(0, FEW)).map((visit) => (
            <VisitRow key={`${visit.goalId}|${visit.name}`} visit={visit} onGo={onGo} />
          ))}
          {visits.length > FEW && (
            <li>
              <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="min-h-11 w-full rounded-full text-sm font-medium text-rose-deep hover:bg-blush-50">
                {all ? '收合 ▴' : `還有 ${visits.length - FEW} 個地點 ▾`}
              </button>
            </li>
          )}
          {stamp === null && visits.some(({ status }) => status === 'after') && <li className="text-xs text-ink-soft">在「出發回憶」按「完成旅行」，就會蓋上去過的郵戳</li>}
        </ul>
      ) : (
        <p className="mt-3 text-xs text-ink-soft">🔒 行程裡安排到這款就會解鎖</p>
      )}
    </div>
  )
})

// models：可以左右切換的模型；openKey：一開始打開哪一款；visits：各款在哪些行程裡；posterOf(key, 是否夜景)：等模型擺好時的圖；onGo(一筆紀錄)：打開那趟旅程
export default function CollectionPreview({ models, openKey, visits, posterOf, onGo, onClose }) {
  const dialogRef = useRef(null)
  const backdrop = useBackdropClose(dialogRef)
  const hostRef = useRef(null)
  const [viewer, setViewer] = useState(null)
  const [ready, setReady] = useState(null) // 已經擺好的模型
  const [failed, setFailed] = useState(false)
  const [night, setNight] = useState(false)
  const [touched, setTouched] = useState(false)
  const [listed, setListed] = useState(null) // 展開國家名單的卡片格號；換到別款、停下來後收起

  const [swiping, setSwiping] = useState(false)
  const { slot, frameRef, trackRef, bind, step } = useSwipeCard(
    models.findIndex(({ key }) => key === openKey),
    setSwiping,
  )
  const go = (visit) => {
    dialogRef.current.close()
    onGo(visit)
  }
  const modelAt = useCallback((at) => models[((at % models.length) + models.length) % models.length], [models])
  const model = modelAt(slot)
  const nextKey = modelAt(slot + 1).key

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

  // 滑動期間 3D 停下來，把時間全部留給卡片
  useEffect(() => viewer?.hold(swiping), [viewer, swiping])

  // 停下來才組裝模型：連續滑過去的不組裝
  useEffect(() => {
    if (!viewer || failed || swiping) return
    setListed((listed) => (listed === slot ? listed : null))
    viewer.show(model.key, nextKey).catch((cause) => console.error('[收藏櫃]', cause))
  }, [viewer, failed, swiping, slot, model.key, nextKey])

  useEffect(() => viewer?.setNight(night), [viewer, night])

  const loading = ready !== model.key || failed
  // 等待圖原本就看得到時才互相淡入淡出；從 3D 切過來時圖直接就位，只有整層淡入一次，不會中途變淡
  const covered = useRef(true)
  useEffect(() => {
    covered.current = loading
  }, [loading])
  const arrow = 'flex size-11 items-center justify-center rounded-full text-xl transition active:scale-90'

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="collection-preview-title"
      onClose={onClose}
      {...backdrop}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') step(-1)
        if (event.key === 'ArrowRight') step(1)
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-xl overflow-x-clip rounded-3xl bg-white text-ink shadow-lift"
    >
      <div className="relative isolate h-[min(56dvh,30rem)] overflow-hidden bg-linear-to-br from-[#FFF5F7] to-[#FCE4EC]">
        <div ref={hostRef} className={`absolute inset-0 touch-none select-none ${failed ? 'hidden' : ''}`} />
        <div aria-hidden="true" className={`pointer-events-none @container-[size] absolute inset-0 transition-opacity duration-300 ${loading ? '' : 'opacity-0'}`} style={{ background: DAY_SKY }}>
          {/* 夜景的底色疊在白天上面，和 3D 的夜空同色：開著夜景切換時，等模型擺好的這段也維持夜晚 */}
          <div className={`absolute inset-0 transition-opacity duration-500 ${night ? '' : 'opacity-0'}`} style={{ background: NIGHT_SKY }} />
          {/* 前後款的展示圖（白天與夜景）先畫好（看不見），切換時才能馬上淡入 */}
          {NEARBY.map((by) => slot + by).map((at) => {
            const { key, icon } = modelAt(at)
            const shownIf = (yes) => `absolute top-1/2 left-1/2 -translate-1/2 ${covered.current ? 'transition-opacity duration-200' : ''} ${yes ? '' : 'opacity-0'}`
            return [false, true].map((dark) => {
              const poster = posterOf(key, dark)
              const shown = shownIf(at === slot && dark === night)
              // 大小和 showcase.js 的 POSTER_VIEW 一致：畫面短邊的 1.2 倍，才會和 3D 完全重疊
              return poster ? (
                <img key={`${at}${dark}`} src={poster} alt="" draggable="false" className={`size-[120cqmin] max-w-none ${shown}`} />
              ) : (
                <span key={`${at}${dark}`} className={`text-7xl ${shown}`}>{icon}</span>
              )
            })
          })}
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
          {models.length > 1 && (
            <div className="flex h-11 items-center rounded-full border border-white/80 bg-white/85 text-rose-deep shadow-card">
              <button type="button" aria-label="上一款" onClick={() => step(-1)} className={arrow}>
                ‹
              </button>
              <span className="min-w-12 text-center text-xs font-medium text-ink-soft tabular-nums">{`${models.indexOf(model) + 1} / ${models.length}`}</span>
              <button type="button" aria-label="下一款" onClick={() => step(1)} className={arrow}>
                ›
              </button>
            </div>
          )}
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

      {/* 說明卡：前後幾款並排在同一條軌道上，左右滑切換，上下照常捲動 */}
      <div ref={frameRef} tabIndex={-1} {...bind} className="cursor-grab touch-pan-y overflow-clip outline-none select-none active:cursor-grabbing">
        <div ref={trackRef} className="relative">
          {NEARBY.map((by) => slot + by).map((at) => (
            <InfoCard key={at} slot={at} model={modelAt(at)} visits={visits[modelAt(at).key]} active={at === slot} expanded={at === listed} onList={setListed} onGo={go} />
          ))}
        </div>
      </div>
    </dialog>
  )
}
