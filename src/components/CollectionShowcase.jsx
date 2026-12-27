// 展示台：V 和 J 各挑 3 枚拿到的徽章擺在收藏頁最上面，第一枚站中間；只能改自己的
import { useEffect, useState } from 'react'
import { medalOf } from '../lib/collection.js'
import { useOffline } from '../lib/offline.js'
import { useSubmit } from '../lib/useSubmit.js'
import { saveShowcase, subscribeShowcase } from '../services/tripTasks.js'
import Avatar from './Avatar.jsx'
import { BadgeModal, SETS, statusOf } from './CollectionBadges.jsx'
import CollectionMedal from './CollectionMedal.jsx'
import { FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

const MAX = 3
const PEOPLE = ['V', 'J']
// 畫面上由左到右：第二、第一、第三枚
const SPOTS = [1, 0, 2]
const RANK = { gold: 3, silver: 2, bronze: 1 }

const Medal = ({ medal, className }) => <CollectionMedal set={medal.set} tier={medal.tier} share={medal.count / medal.set.models.length} className={className} />

// won：已拿到的徽章；picks：目前台上的
function Picker({ role, picks, won, onClose }) {
  const [chosen, setChosen] = useState(() => picks.filter(({ tier }) => tier).map(({ set }) => set.key))
  const { busy, error, run } = useSubmit(onClose)
  const toggle = (key) => setChosen(chosen.includes(key) ? chosen.filter((item) => item !== key) : [...chosen, key])
  return (
    <Modal title="挑 3 枚徽章放上展示台" wide onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          run(() => saveShowcase(role, chosen))
        }}
      >
        <p role="status" className="mb-3 text-sm text-ink-soft tabular-nums">
          已選 {chosen.length} / {MAX}，第一枚會站在正中間{chosen.length === MAX && '；想換的話先點掉一枚'}
        </p>
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {won.map((medal) => {
            const { key, label } = medal.set
            const order = chosen.indexOf(key)
            const picked = order >= 0
            return (
              <li key={key} className="flex">
                <button
                  type="button"
                  aria-pressed={picked}
                  disabled={!picked && chosen.length >= MAX}
                  className={`relative flex w-full flex-col items-center rounded-2xl border-2 px-1 pt-3 pb-2 text-center text-xs font-medium transition disabled:opacity-40 ${picked ? 'border-rose-deep bg-blush-100' : 'border-transparent bg-blush-50'}`}
                  onClick={() => toggle(key)}
                >
                  <Medal medal={medal} className="w-16" />
                  {picked && <span className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-rose-deep font-bold text-white">{order + 1}</span>}
                  <span className="mt-1">{label}</span>
                  <span className="font-normal text-ink-soft">{medal.tier.name}</span>
                </button>
              </li>
            )
          })}
        </ul>
        <div className="sticky -bottom-px mt-4 bg-white pt-2 pb-1">
          <FormFooter error={error} busy={busy} submitLabel="放上展示台" onCancel={onClose} />
        </div>
      </form>
    </Modal>
  )
}

function Stand({ person, picks, ready, canEdit, onEdit, onOpen }) {
  return (
    <section aria-label={`${person} 的徽章展示台`} className="collection-stand">
      {/* 高度固定，兩張卡有沒有按鈕都對齊 */}
      <h2 className="flex h-8 items-center justify-between gap-1">
        <span className="flex items-center gap-1.5 text-sm font-bold whitespace-nowrap text-rose-deeper">
          <Avatar role={person} className="size-6 text-xs" />
          徽章
        </span>
        {canEdit && (
          <button type="button" className="-my-2 -mr-1 min-h-11 rounded-full px-2.5 text-sm font-medium whitespace-nowrap text-rose-deep hover:bg-white/70" onClick={onEdit}>
            {picks.length ? '更換' : '＋ 挑選'}
          </button>
        )}
      </h2>
      <ul className="collection-podium">
        {SPOTS.map((spot) => {
          const medal = picks[spot]
          return (
            <li key={spot} className={spot === 0 ? 'is-first' : ''}>
              {medal ? (
                <button type="button" aria-label={`${medal.set.label}，${medal.tier?.name ?? '還沒拿到'}，${statusOf(medal)}`} onClick={() => onOpen(medal.set)}>
                  <Medal medal={medal} className="w-[88%]" />
                </button>
              ) : (
                <span aria-hidden="true" className="collection-vacant" />
              )}
            </li>
          )
        })}
      </ul>
      {ready && !picks.length && <p className="mt-1.5 text-center text-xs text-ink-soft">拿到徽章就能擺上來</p>}
    </section>
  )
}

export default function CollectionShowcase({ role, visits, onOpen, onReplay }) {
  const { offline } = useOffline()
  const [saved, setSaved] = useState(null)
  const [editing, setEditing] = useState(false)
  const [opened, setOpened] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(
    () =>
      subscribeShowcase(setSaved, (cause) => {
        console.error('[展示台]', cause.code, cause.message)
        setFailed(true)
      }),
    [],
  )
  const medals = SETS.map((set) => ({ set, ...medalOf(set, visits) }))
  const won = medals.filter(({ tier }) => tier).sort((a, b) => RANK[b.tier.key] - RANK[a.tier.key])
  // 還沒挑過（或存的是以前的模型）時，自動擺上已拿到的；兩人輪流分，才不會擺出一樣的
  // 還沒讀到兩人挑了什麼時先空著，不然會先擺自動的、一下子又換掉
  const ready = saved !== null || failed || offline
  const picksOf = (person) => {
    if (!ready) return []
    const chosen = (saved?.[person] ?? []).map((key) => medals.find(({ set }) => set.key === key)).filter(Boolean)
    return (chosen.length ? chosen : won.filter((_, index) => index % PEOPLE.length === PEOPLE.indexOf(person))).slice(0, MAX)
  }
  const canEdit = saved !== null && !offline && won.length > 0
  return (
    <div className="mt-5 grid grid-cols-2 gap-2.5 sm:gap-4">
      {PEOPLE.map((person) => (
        <Stand key={person} person={person} picks={picksOf(person)} ready={ready} canEdit={canEdit && person === role} onEdit={() => setEditing(true)} onOpen={setOpened} />
      ))}
      {editing && <Picker role={role} picks={picksOf(role)} won={won} onClose={() => setEditing(false)} />}
      {opened && <BadgeModal set={opened} visits={visits} onOpen={onOpen} onReplay={onReplay} onClose={() => setOpened(null)} />}
    </div>
  )
}
