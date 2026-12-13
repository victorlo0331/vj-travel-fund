import { useState } from 'react'
import { FALLBACK_REASONS, planTrip, readAiKey, saveAiKey } from '../lib/aiPlanner.js'
import { MAP_ENGINES, STOP_KINDS, TRAVEL_MODES, formatMinutes, newStopId } from '../lib/itinerary.js'
import { ChevronDownIcon, ChevronUpIcon } from './Icons.jsx'

function AiSettings({ onClose }) {
  const [key, setKey] = useState(readAiKey)
  const [saved, setSaved] = useState(false)

  function save(value) {
    saveAiKey(value.trim())
    setKey(value.trim())
    setSaved(true)
    setTimeout(onClose, 900)
  }

  return (
    <div className="space-y-2 rounded-2xl border border-blush-200 bg-white/90 p-3 text-xs text-ink-soft shadow-card">
      <p className="font-medium text-rose-deeper">⚙️ AI 設定</p>
      <p className="leading-relaxed">
        貼上 Claude API 金鑰就能使用 AI 規劃（到{' '}
        <a href="https://platform.claude.com/" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-rose-deep">
          Claude 開發者平台
        </a>{' '}
        申請，使用量依平台計費）。金鑰只存在這台裝置的瀏覽器，不會上傳或同步給對方；沒有設定時會改用智慧整理。
      </p>
      <div className="flex gap-2">
        <input
          type="password"
          className="field min-h-10 min-w-0 flex-1 text-sm"
          aria-label="Claude API 金鑰"
          autoComplete="off"
          placeholder="sk-ant-…"
          value={key}
          onChange={(event) => {
            setKey(event.target.value)
            setSaved(false)
          }}
        />
        <button type="button" className="btn btn-primary min-h-10 shrink-0 px-4 text-sm" onClick={() => save(key)}>
          儲存
        </button>
      </div>
      <div className="flex items-center justify-between">
        <button type="button" className="min-h-8 font-medium text-gold underline-offset-2 hover:text-rose-deep hover:underline" onClick={() => save('')}>
          清除金鑰
        </button>
        <span role="status" className="font-medium text-rose-deep">
          {saved ? (key.trim() ? '已儲存 ✓' : '已清除 ✓') : ''}
        </span>
      </div>
    </div>
  )
}

function Thinking() {
  return (
    <div role="status" className="flex items-center gap-3 rounded-2xl border border-white/80 bg-linear-to-r from-blush-50 via-white to-amber-soft/40 px-4 py-4">
      <span className="flex gap-1" aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <span key={index} className="size-2 animate-bounce rounded-full bg-rose-deep/70" style={{ animationDelay: `${index * 150}ms` }} />
        ))}
      </span>
      <span className="text-sm text-ink-soft">AI 正在幫你們整理動線，大約需要半分鐘…</span>
    </div>
  )
}

// AI 規劃的交通建議：只有原本相鄰的兩站還是相鄰時才顯示，調整順序後改為加入後再估算
function PlanLeg({ from, to }) {
  const leg = from.leg && from.nextKey === to.key ? from.leg : null
  if (!leg)
    return (
      <p className="ml-9 border-l-2 border-dashed border-blush-200 py-1 pl-3 text-[11px] text-ink-soft" aria-label={`${from.name} 到 ${to.name}`}>
        加入後自動估算交通時間
      </p>
    )
  const mode = TRAVEL_MODES[leg.mode]
  return (
    <p className="ml-9 border-l-2 border-dashed border-blush-200 py-1 pl-3 text-[11px] text-ink-soft" aria-label={`${from.name} 到 ${to.name}`}>
      <span className="font-medium text-rose-deeper">
        <span aria-hidden="true">{mode.icon}</span> {mode.label}
      </span>{' '}
      · <span className="font-medium text-ink tabular-nums">{formatMinutes(leg.minutes)}</span>
      {leg.tip && <> · {leg.tip}</>}
    </p>
  )
}

function PlanStop({ stop, index, total, onToggle, onKind, onMove }) {
  const kind = STOP_KINDS[stop.kind]
  return (
    <div
      className={`flex items-center gap-1 rounded-2xl border py-1 pr-1 pl-1.5 transition-opacity ${
        stop.kind === 'stay' ? 'border-gold-light/70 bg-linear-to-r from-amber-soft/50 to-white' : 'border-blush-100 bg-linear-to-r from-blush-50 to-white'
      } ${stop.checked ? '' : 'opacity-45'}`}
    >
      <label className="flex size-9 shrink-0 cursor-pointer items-center justify-center">
        <input type="checkbox" className="size-4.5 accent-rose-deep" checked={stop.checked} onChange={onToggle} aria-label={`加入：${stop.name}`} />
      </label>
      <button
        type="button"
        className="flex size-7 shrink-0 items-center justify-center rounded-full hover:bg-white"
        aria-label={`${kind.label}，點一下改為${stop.kind === 'stay' ? '景點' : '住宿'}`}
        onClick={onKind}
      >
        <span aria-hidden="true">{kind.icon}</span>
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-1.5">
          <span className={`min-w-0 font-medium break-words ${stop.checked ? '' : 'line-through decoration-blush-300'}`}>{stop.name}</span>
          {stop.city && <span className="rounded-full border border-gold-light/60 bg-white/90 px-1.5 text-[11px] font-medium text-gold">{stop.city}</span>}
        </div>
        {stop.note && <p className="text-xs break-words text-ink-soft">💬 {stop.note}</p>}
      </div>
      <div className="flex shrink-0 items-center [&_.btn-icon]:size-9 [&_svg]:size-4">
        <button type="button" className="btn-icon disabled:opacity-30" aria-label={`上移：${stop.name}`} disabled={index === 0} onClick={() => onMove(-1)}>
          <ChevronUpIcon />
        </button>
        <button
          type="button"
          className="btn-icon disabled:opacity-30"
          aria-label={`下移：${stop.name}`}
          disabled={index === total - 1}
          onClick={() => onMove(1)}
        >
          <ChevronDownIcon />
        </button>
      </div>
    </div>
  )
}

// 用口語描述想法，AI（或智慧整理）排出行程草稿，預覽確認後一鍵帶入
export default function AiPlanner({ goal, engine, existing, room, onAdd }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [plan, setPlan] = useState(null) // { source, reason?, summary, stops: [{ key, nextKey, checked, ... }] }
  const [settings, setSettings] = useState(false)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const hasKey = Boolean(readAiKey())

  async function generate(event) {
    event.preventDefault()
    if (!text.trim()) return setError('先用一兩句話描述想去哪裡、住哪裡或想怎麼玩吧。')
    setBusy(true)
    setError('')
    setNotice('')
    setPlan(null)
    const result = await planTrip(text, { goal, engine, existing })
    const keys = result.stops.map(() => newStopId())
    setPlan({ ...result, stops: result.stops.map((stop, index) => ({ ...stop, key: keys[index], nextKey: keys[index + 1] ?? null, checked: true })) })
    setBusy(false)
    if (result.stops.length === 0) setError('沒有找到可以加入的地點，試著寫出具體的景點或住宿名稱。')
  }

  const updateStop = (key, change) =>
    setPlan((current) => ({ ...current, stops: current.stops.map((stop) => (stop.key === key ? { ...stop, ...change(stop) } : stop)) }))

  function move(index, step) {
    setPlan((current) => {
      const stops = [...current.stops]
      ;[stops[index], stops[index + step]] = [stops[index + step], stops[index]]
      return { ...current, stops }
    })
  }

  const picked = plan?.stops.filter((stop) => stop.checked) ?? []

  async function addAll() {
    setAdding(true)
    setError('')
    try {
      const added = await onAdd(picked.map(({ name, kind, city, note }) => ({ id: newStopId(), name, kind, city, note })))
      setPlan(null)
      setText('')
      setNotice(added < picked.length ? `已帶入 ${added} 站，行程最多 50 站，其餘沒有加入。` : `已依序帶入 ${added} 站，可以繼續拖曳排序或開地圖導航 ✨`)
      setTimeout(() => setNotice(''), 4000)
    } catch (cause) {
      console.error(cause)
      setError(
        cause.code === 'permission-denied'
          ? '沒有儲存成功：Firebase 後台的安全規則不允許這個動作（permission-denied）。'
          : (cause.userMessage ?? '沒有帶入成功，請確認網路後再試一次。'),
      )
    }
    setAdding(false)
  }

  return (
    <div className="space-y-2.5">
      <form className="space-y-2.5" onSubmit={generate}>
        <textarea
          rows={3}
          className="field block min-h-24 resize-y py-2.5 text-sm leading-relaxed"
          aria-label="用口語描述行程想法"
          placeholder={`例如：想去${goal.cities?.join('、') || '上海'}玩五天，住外灘附近，想逛豫園、武康路，最後一天去蘇州看拙政園，不想太趕～`}
          value={text}
          disabled={busy}
          onChange={(event) => {
            setText(event.target.value)
            setError('')
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className="btn btn-primary min-h-11 px-5" disabled={busy || room <= 0}>
            ✨ {busy ? '整理中…' : 'AI 產生規劃'}
          </button>
          <button
            type="button"
            className="inline-flex min-h-9 items-center gap-1 rounded-full px-2 text-xs font-medium text-gold transition-colors hover:text-rose-deep"
            aria-expanded={settings}
            onClick={() => setSettings(!settings)}
          >
            ⚙️ AI 設定
            <span className={`size-1.5 rounded-full ${hasKey ? 'bg-online' : 'bg-offline'}`} aria-hidden="true" />
            <span className="sr-only">{hasKey ? '（已設定）' : '（未設定）'}</span>
          </button>
          <span className="ml-auto text-[11px] text-ink-soft">交通建議對齊{MAP_ENGINES[engine].label}</span>
        </div>
      </form>

      {settings && <AiSettings onClose={() => setSettings(false)} />}
      {busy && <Thinking />}

      {plan && plan.stops.length > 0 && (
        <section aria-label="AI 規劃預覽" className="animate-tab-in space-y-2 rounded-2xl border border-white/80 bg-white/70 p-3 shadow-card backdrop-blur-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex min-h-6 items-center rounded-full px-2.5 text-[11px] font-bold ${
                plan.source === 'ai' ? 'bg-linear-to-r from-blush-200 to-amber-soft text-rose-deeper' : 'bg-blush-50 text-ink-soft'
              }`}
            >
              {plan.source === 'ai' ? '✨ AI 規劃' : '🧭 智慧整理'}
            </span>
            <span className="text-xs text-ink-soft tabular-nums">
              已勾選 {picked.length}／{plan.stops.length} 站
            </span>
          </div>
          {plan.reason && <p className="rounded-xl bg-amber-soft/50 px-3 py-2 text-xs text-amber-deep">{FALLBACK_REASONS[plan.reason]}</p>}
          {plan.summary && <p className="text-xs leading-relaxed text-ink-soft">{plan.summary}</p>}
          <ol className="space-y-0.5">
            {plan.stops.map((stop, index) => (
              <li key={stop.key}>
                {index > 0 && <PlanLeg from={plan.stops[index - 1]} to={stop} />}
                <PlanStop
                  stop={stop}
                  index={index}
                  total={plan.stops.length}
                  onToggle={() => updateStop(stop.key, (item) => ({ checked: !item.checked }))}
                  onKind={() => updateStop(stop.key, (item) => ({ kind: item.kind === 'stay' ? 'spot' : 'stay' }))}
                  onMove={(step) => move(index, step)}
                />
              </li>
            ))}
          </ol>
          <div className="flex gap-2 pt-1">
            <button type="button" className="btn btn-secondary min-h-11 px-4" onClick={() => setPlan(null)}>
              清除
            </button>
            <button type="button" className="btn btn-primary min-h-11 flex-1" disabled={adding || picked.length === 0} onClick={addAll}>
              一鍵全部帶入行程（{picked.length} 站）
            </button>
          </div>
        </section>
      )}

      <p role="alert" className="text-sm font-medium text-rose-deep empty:hidden">
        {error}
      </p>
      <p role="status" className="text-sm font-medium text-rose-deep empty:hidden">
        {notice}
      </p>
    </div>
  )
}
