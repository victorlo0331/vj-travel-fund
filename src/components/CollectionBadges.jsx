// 收藏徽章：每集滿一組（亞洲住宿、上海地標…）得到一枚；還沒集滿的寫明還差幾款，點了直接看那一組
import { useEffect, useRef, useState } from 'react'
import { SETS, missingOf } from '../lib/collection.js'
import { createFalling } from './PraiseCard.jsx'
import CollectionMedal from './CollectionMedal.jsx'

const SEEN = 'vj_set_medals'
const readSeen = () => {
  try {
    return JSON.parse(localStorage.getItem(SEEN)) ?? {}
  } catch {
    return {}
  }
}

// 剛集滿、這台裝置還沒慶祝過的組；之後加了新模型又集滿時會再慶祝一次。pause 為真時先不跳出
export function useNewMedals(visits, pause) {
  const [fresh, setFresh] = useState(null)
  useEffect(() => {
    if (pause || fresh) return
    const seen = readSeen()
    const done = SETS.filter((set) => !missingOf(set, visits) && seen[set.key] !== set.models.length)
    if (!done.length) return
    try {
      localStorage.setItem(SEEN, JSON.stringify({ ...seen, ...Object.fromEntries(done.map((set) => [set.key, set.models.length])) }))
    } catch {
      return // 存不下來就不慶祝，免得每次打開都跳出來
    }
    setFresh(done)
  }, [visits, pause, fresh])
  return [fresh, setFresh]
}

export function MedalCelebration({ sets, onClose }) {
  const ref = useRef(null)
  const [falling] = useState(() => createFalling(['💗', '🏅', '🌸', '✨']))
  useEffect(() => {
    if (!ref.current.open) ref.current.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="medal-title"
      onClose={onClose}
      onPointerDown={(event) => event.target === ref.current && ref.current.close()}
      className="m-auto w-[calc(100%-2rem)] max-w-sm overflow-visible rounded-3xl border border-gold-light bg-linear-to-br from-white to-blush-100 text-ink shadow-lift"
    >
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden motion-reduce:hidden">
        {falling.map(({ id, icon, style }) => (
          <span key={id} className="animate-heart-fall absolute top-0" style={style}>
            {icon}
          </span>
        ))}
      </div>
      <div className="px-6 py-7 text-center">
        <ul className="flex flex-wrap justify-center gap-3">
          {sets.map((set) => (
            <li key={set.key} className="collection-medal-pop">
              <CollectionMedal set={set} share={1} className={sets.length > 1 ? 'w-20' : 'w-28'} />
            </li>
          ))}
        </ul>
        <h2 id="medal-title" className="mt-3 text-xl font-bold text-balance text-rose-deeper">
          集滿{sets.map(({ label }) => `「${label}」`).join('')}！
        </h2>
        <p className="mt-2 text-sm text-pretty text-ink-soft">{sets.reduce((sum, { models }) => sum + models.length, 0)} 款模型全部點亮，這是 V 和 J 一起收集到的 💕</p>
        <button type="button" className="btn btn-primary mt-5 w-full" onClick={() => ref.current.close()}>
          收下徽章
        </button>
      </div>
    </dialog>
  )
}

// onJump(set)：到收藏櫃看那一組；onReplay(set)：再看一次慶祝
export default function CollectionBadges({ visits, onJump, onReplay }) {
  const done = SETS.filter((set) => !missingOf(set, visits)).length
  return (
    <section aria-label="收藏徽章">
      <p className="mb-3 text-center text-sm text-ink-soft tabular-nums">
        已拿到 <strong className="text-rose-deep">{done}</strong> / {SETS.length} 枚，集滿一組就會送徽章
      </p>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {SETS.map((set) => {
          const missing = missingOf(set, visits)
          return (
            <li key={set.key} className="flex">
              <button
                type="button"
                className={`flex w-full flex-col items-center rounded-3xl border px-3 py-4 text-center shadow-soft transition-colors ${missing ? 'border-blush-100 bg-white hover:bg-blush-50' : 'border-gold-light bg-linear-to-br from-white to-blush-100'}`}
                onClick={() => (missing ? onJump(set) : onReplay(set))}
              >
                <CollectionMedal set={set} share={1 - missing / set.models.length} />
                <span className="mt-1 font-bold text-balance text-rose-deeper">{set.label}</span>
                <span className="mt-0.5 text-xs text-ink-soft tabular-nums">
                  {set.models.length - missing} / {set.models.length} 款
                </span>
                <span className={`mt-1 text-sm font-medium ${missing ? 'text-ink-soft' : 'text-rose-deep'}`}>{missing ? `還差 ${missing} 款` : '集滿了 🎉'}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
