// 展示台：V 和 J 各挑最喜歡的 3 款擺在收藏頁最上面，第一款站中間；只能改自己的
import { useEffect, useState } from 'react'
import { COLLECTION } from '../lib/collection.js'
import { imageOf } from '../lib/collectionImages.js'
import { useOffline } from '../lib/offline.js'
import { useSubmit } from '../lib/useSubmit.js'
import { saveShowcase, subscribeShowcase } from '../services/tripTasks.js'
import Avatar from './Avatar.jsx'
import { FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

const MAX = 3
const byKey = new Map(COLLECTION.map((model) => [model.key, model]))
// 畫面上由左到右：第二、第一、第三款
const SPOTS = [1, 0, 2]

function Picker({ role, picks, visits, onClose }) {
  const lit = COLLECTION.filter(({ key }) => visits[key])
  const [chosen, setChosen] = useState(() => picks.filter((key) => visits[key]))
  const { busy, error, run } = useSubmit(onClose)
  const toggle = (key) => setChosen(chosen.includes(key) ? chosen.filter((item) => item !== key) : [...chosen, key])
  return (
    <Modal title="挑 3 款放上展示台" wide onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          run(() => saveShowcase(role, chosen))
        }}
      >
        <p role="status" className="mb-3 text-sm text-ink-soft tabular-nums">
          已選 {chosen.length} / {MAX}，第一款會站在正中間{chosen.length === MAX && '；想換的話先點掉一款'}
        </p>
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {lit.map(({ key, title, icon }) => {
            const order = chosen.indexOf(key)
            const picked = order >= 0
            return (
              <li key={key} className="flex">
                <button
                  type="button"
                  aria-pressed={picked}
                  disabled={!picked && chosen.length >= MAX}
                  className={`relative flex w-full flex-col items-center rounded-2xl border-2 px-1 pt-1 pb-2 text-center text-xs font-medium transition disabled:opacity-40 ${picked ? 'border-rose-deep bg-blush-100' : 'border-transparent bg-blush-50'}`}
                  onClick={() => toggle(key)}
                >
                  {imageOf(key) ? <img src={imageOf(key)} alt="" loading="lazy" className="w-full" /> : <span className="py-4 text-3xl">{icon}</span>}
                  {picked && <span className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-rose-deep font-bold text-white">{order + 1}</span>}
                  {title}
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

function Stand({ person, own, picks, visits, canEdit, onEdit, onOpen }) {
  const empty = !picks.length
  return (
    <section aria-label={`${person} 的展示台`} className="collection-stand">
      <h2 className="flex items-center justify-between gap-1">
        <span className="flex items-center gap-1.5 text-sm font-bold text-rose-deeper">
          <Avatar role={person} className="size-6 text-xs" />
          最愛
        </span>
        {own && canEdit && (
          <button type="button" className="-my-1 -mr-1 min-h-11 rounded-full px-2.5 text-sm font-medium text-rose-deep hover:bg-white/70" onClick={onEdit}>
            {empty ? '＋ 挑選' : '更換'}
          </button>
        )}
      </h2>
      <ul className="collection-podium">
        {SPOTS.map((spot) => {
          const model = byKey.get(picks[spot])
          return (
            <li key={spot} className={spot === 0 ? 'is-first' : ''}>
              {model ? (
                <button type="button" aria-label={`${model.title}，看 3D 模型`} onClick={() => onOpen(model.key, picks.map((key) => byKey.get(key)))}>
                  {imageOf(model.key) ? <img src={imageOf(model.key)} alt="" className={visits[model.key] ? '' : 'opacity-50 grayscale'} /> : <span className="text-3xl">{model.icon}</span>}
                </button>
              ) : (
                <span aria-hidden="true" className="collection-vacant" />
              )}
            </li>
          )
        })}
      </ul>
      {empty && <p className="mt-1.5 text-center text-xs text-ink-soft">{own ? '挑 3 款最喜歡的' : '還沒挑'}</p>}
    </section>
  )
}

export default function CollectionShowcase({ role, visits, onOpen }) {
  const { offline } = useOffline()
  const [saved, setSaved] = useState(null)
  const [editing, setEditing] = useState(false)
  useEffect(() => subscribeShowcase(setSaved, (cause) => console.error('[展示台]', cause.code, cause.message)), [])
  // 之後拿掉的模型就不顯示
  const picksOf = (person) => (saved?.[person] ?? []).filter((key) => byKey.has(key)).slice(0, MAX)
  const canEdit = saved !== null && !offline && Object.keys(visits).length > 0
  return (
    <div className="mt-5 grid grid-cols-2 gap-2.5 sm:gap-4">
      {['V', 'J'].map((person) => (
        <Stand key={person} person={person} own={person === role} picks={picksOf(person)} visits={visits} canEdit={canEdit} onEdit={() => setEditing(true)} onOpen={onOpen} />
      ))}
      {editing && <Picker role={role} picks={picksOf(role)} visits={visits} onClose={() => setEditing(false)} />}
    </div>
  )
}
