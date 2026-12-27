// 收藏徽章：主題徽章每組 3～5 款，收齊就拿到；長期目標（各洲住宿…）由銅、銀升到金。點一枚看裡面有哪幾款、還差哪些
import { useEffect, useRef, useState } from 'react'
import { LONG_SETS, THEME_SETS, medalOf } from '../lib/collection.js'
import { createFalling } from './PraiseCard.jsx'
import { imageOf } from '../lib/collectionImages.js'
import { useBackdropClose } from '../lib/useBackdropClose.js'
import CollectionMedal from './CollectionMedal.jsx'
import Modal from './Modal.jsx'

export const SETS = [...THEME_SETS, ...LONG_SETS]

const SEEN = 'vj_set_medals'
const readSeen = () => {
  try {
    return JSON.parse(localStorage.getItem(SEEN)) ?? {}
  } catch {
    return {}
  }
}

// 剛拿到新的一階、這台裝置還沒慶祝過的組。記下慶祝過的門檻款數，之後升級（或加了新模型又集滿）會再慶祝。pause 為真時先不跳出
export function useNewMedals(visits, pause) {
  const [fresh, setFresh] = useState(null)
  useEffect(() => {
    if (pause || fresh) return
    const seen = readSeen()
    const won = SETS.map((set) => ({ set, tier: medalOf(set, visits).tier })).filter(({ set, tier }) => tier && tier.need > (seen[set.key] ?? 0))
    if (!won.length) return
    try {
      localStorage.setItem(SEEN, JSON.stringify({ ...seen, ...Object.fromEntries(won.map(({ set, tier }) => [set.key, tier.need])) }))
    } catch {
      return // 存不下來就不慶祝，免得每次打開都跳出來
    }
    setFresh(won)
  }, [visits, pause, fresh])
  return [fresh, setFresh]
}

// medals：[{ set, tier }]
export function MedalCelebration({ medals, onClose }) {
  const ref = useRef(null)
  const backdrop = useBackdropClose(ref)
  const [falling] = useState(() => createFalling(['💗', '🏅', '🌸', '✨']))
  useEffect(() => {
    if (!ref.current.open) ref.current.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="medal-title"
      onClose={onClose}
      {...backdrop}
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
          {medals.map(({ set, tier }) => (
            <li key={set.key} className="collection-medal-pop">
              <CollectionMedal set={set} tier={tier} share={1} className={medals.length > 1 ? 'w-20' : 'w-28'} />
              {medals.length > 1 && <span className="mt-1 block text-xs font-medium text-ink-soft">{set.label}</span>}
            </li>
          ))}
        </ul>
        <h2 id="medal-title" className="mt-3 text-xl font-bold text-balance text-rose-deeper">
          {medals.length > 1 ? `一次拿到 ${medals.length} 枚徽章！` : `「${medals[0].set.label}」${medals[0].tier.name}！`}
        </h2>
        <p className="mt-2 text-sm text-pretty text-ink-soft">{medals.every(({ tier }) => tier.key === 'gold') ? '整組全部點亮，這是 V 和 J 一起收集到的 💕' : 'V 和 J 一起收集到的 💕 再多收幾款，徽章還會升級'}</p>
        <button type="button" className="btn btn-primary mt-5 w-full" onClick={() => ref.current.close()}>
          收下徽章
        </button>
      </div>
    </dialog>
  )
}

export const statusOf = ({ tier, next }) => (next ? `再 ${next.missing} 款${tier ? '升' : '得'}${next.name}` : '收齊了 🎉')

function Badge({ medal, onClick }) {
  const { set, count, tier, next } = medal
  return (
    <button
      type="button"
      className={`flex w-full flex-col items-center rounded-3xl border px-2 py-4 text-center shadow-soft transition-colors ${tier ? 'border-gold-light bg-linear-to-br from-white to-blush-100' : 'border-blush-100 bg-white hover:bg-blush-50'}`}
      onClick={onClick}
    >
      <CollectionMedal set={set} tier={tier} share={count / set.models.length} />
      <span className="mt-1 font-bold text-balance text-rose-deeper">{set.label}</span>
      <span className="mt-0.5 text-xs text-ink-soft tabular-nums">
        {tier && next && `${tier.name}・`}
        {count} / {set.models.length} 款
      </span>
      <span className={`mt-1 text-sm font-medium ${next ? 'text-ink-soft' : 'text-rose-deep'}`}>{statusOf(medal)}</span>
    </button>
  )
}

// 一枚徽章的內容：這組有哪幾款、還差哪些。onOpen(模型 key, 這一組的模型)：看 3D；onReplay({ set, tier })：再看一次慶祝
export function BadgeModal({ set, visits, onOpen, onReplay, onClose }) {
  const medal = { set, ...medalOf(set, visits) }
  return (
    <Modal title={`${set.icon} ${set.label}`} onClose={onClose}>
      <p className="mb-3 text-sm text-ink-soft tabular-nums">
        已點亮 {medal.count} / {set.models.length} 款，{statusOf(medal)}
      </p>
      <ul className="grid grid-cols-3 gap-2">
        {set.models.map(({ key, title, place, icon }) => (
          <li key={key} className="flex">
            <button
              type="button"
              aria-label={`${title}，${visits[key] ? '已收藏' : '未解鎖'}，看 3D 模型`}
              className={`flex w-full flex-col items-center rounded-2xl px-1 pt-1 pb-2 text-center text-xs font-medium ${visits[key] ? 'bg-blush-100' : 'bg-blush-50 text-ink-soft'}`}
              onClick={() => {
                onClose()
                onOpen(key, set.models)
              }}
            >
              <span className={visits[key] ? '' : 'opacity-50 grayscale'}>{imageOf(key) ? <img src={imageOf(key)} alt="" className="w-full" /> : <span className="block py-4 text-3xl">{icon}</span>}</span>
              {title}
              {!visits[key] && place && <span className="mt-0.5 font-normal text-ink-soft">{place}</span>}
            </button>
          </li>
        ))}
      </ul>
      {!medal.next && (
        <button
          type="button"
          className="btn btn-secondary mt-4 w-full"
          onClick={() => {
            onClose()
            onReplay(medal)
          }}
        >
          再慶祝一次 🎉
        </button>
      )}
      <button type="button" className="btn btn-secondary mt-4 w-full" onClick={onClose}>
        關閉
      </button>
    </Modal>
  )
}

export default function CollectionBadges({ visits, onOpen, onReplay }) {
  const [chosen, setChosen] = useState(null)
  return (
    <>
      {[
        ['主題徽章', '每組 3 到 5 款，不同國家也能一起湊', THEME_SETS],
        ['長期目標', '收幾款就有銅牌，過半升銀牌，收齊是金牌', LONG_SETS],
      ].map(([title, hint, sets]) => (
        <section key={title} aria-label={title} className="mb-6">
          <h2 className="px-1 text-lg font-bold text-rose-deeper">{title}</h2>
          <p className="mb-3 px-1 text-sm text-ink-soft">{hint}</p>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {sets.map((set) => (
              <li key={set.key} className="flex">
                <Badge medal={{ set, ...medalOf(set, visits) }} onClick={() => setChosen(set)} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {chosen && <BadgeModal set={chosen} visits={visits} onOpen={onOpen} onReplay={onReplay} onClose={() => setChosen(null)} />}
    </>
  )
}
