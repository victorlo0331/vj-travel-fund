import { useState } from 'react'
import { AI_LOGIC_CONSOLE, APP_CHECK_CONSOLE, FALLBACK_REASONS, planTrip } from '../lib/aiPlanner.js'
import { MAP_ENGINES, STOP_KINDS, TRAVEL_MODES, formatMinutes, newStopId } from '../lib/itinerary.js'
import { ChevronDownIcon, ChevronUpIcon } from './Icons.jsx'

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
        stop.pending
          ? 'border-dashed border-gold-light bg-white/80'
          : stop.kind === 'stay'
            ? 'border-gold-light/70 bg-linear-to-r from-amber-soft/50 to-white'
            : 'border-blush-100 bg-linear-to-r from-blush-50 to-white'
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
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          {stop.day && (
            <span className="shrink-0 rounded-full bg-linear-to-r from-rose-deep to-blush-300 px-1.5 text-[10px] leading-4 font-bold text-white tabular-nums">
              Day {stop.day}
            </span>
          )}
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
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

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
      const added = await onAdd(picked.map(({ name, kind, city, note, day }) => ({ id: newStopId(), name, kind, city, note, ...(day && { day }) })))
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
          <span className="ml-auto text-[11px] text-ink-soft">交通建議對齊{MAP_ENGINES[engine].label}</span>
        </div>
      </form>

      {busy && <Thinking />}

      {plan && plan.stops.length > 0 && (
        <section
          aria-label="AI 規劃預覽"
          className="animate-tab-in mb-4 scroll-mb-36 space-y-2 rounded-2xl border border-white/80 bg-white/70 p-3 shadow-card backdrop-blur-sm"
        >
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
          {plan.reason && (
            <div className="rounded-xl bg-amber-soft/50 px-3 py-2 text-xs leading-relaxed text-amber-deep">
              <p>{FALLBACK_REASONS[plan.reason]}</p>
              {plan.errorCode && <p className="mt-0.5 font-mono text-[10px] text-amber-deep/80">錯誤代碼：{plan.errorCode}</p>}
              {plan.reason === 'notready' && (
                <p className="mt-1">
                  到{' '}
                  <a href={AI_LOGIC_CONSOLE} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2 hover:text-rose-deep">
                    Firebase Console 的 AI Logic ↗
                  </a>{' '}
                  按「開始使用」並選擇 Gemini Developer API，啟用後再按一次「AI 產生規劃」就好。
                </p>
              )}
              {plan.reason === 'appcheck' && (
                <p className="mt-1">
                  請到{' '}
                  <a href={APP_CHECK_CONSOLE} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2 hover:text-rose-deep">
                    Firebase Console 的 App Check ↗
                  </a>{' '}
                  確認網頁應用程式的 reCAPTCHA Enterprise 設定，並確認金鑰的允許網域包含目前的網址（{window.location.hostname}），完成後就能使用 AI 規劃。
                </p>
              )}
            </div>
          )}
          {plan.summary && <p className="text-xs leading-relaxed text-ink-soft">{plan.summary}</p>}
          <ol className="space-y-0.5">
            {plan.stops.map((stop, index) => (
              <li key={stop.key}>
                {stop.day && stop.day !== plan.stops[index - 1]?.day && (
                  <p className="flex items-center gap-2 pt-2 pb-1 text-xs font-bold text-rose-deeper" aria-hidden="true">
                    <span>
                      Day {stop.day}
                      {stop.city && <span className="font-medium text-gold"> · {stop.city}</span>}
                    </span>
                    <span className="h-px flex-1 bg-linear-to-r from-blush-200 to-transparent" />
                  </p>
                )}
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
          {/* 預覽很長時按鈕固定在導覽列上方，不會被懸浮導覽列擋住 */}
          <div className="sticky bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-10 -mx-3 -mb-3 flex gap-2 rounded-b-2xl border-t border-white/80 bg-white/85 px-3 pt-2.5 pb-3 backdrop-blur-md">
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
