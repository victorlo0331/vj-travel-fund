import { useRef, useState } from 'react'
import { extractFlights, generateEntryGuide } from '../lib/aiPlanner.js'
import useAiStatus, { aiWaitLabel } from '../lib/useAiStatus.js'
import {
  ARRIVAL_BUFFER,
  DEPARTURE_BUFFER,
  arrivalPlan,
  countryOfAirport,
  defaultGuide,
  departurePlan,
  flightLabel,
  flightOf,
  guideOf,
  isValidFlight,
  splitDateTime,
  tripDays,
  withFlights,
} from '../lib/flights.js'
import { dayCountOf, newStopId, withDays } from '../lib/itinerary.js'

const EMPTY = { no: '', airline: '', from: '', fromTerminal: '', to: '', toTerminal: '', depart: '', arrive: '' }
const formOf = (flight) => ({ ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((key) => [key, flight?.[key] ?? ''])) })
const hasValue = (form) => Object.values(form).some((value) => String(value).trim())

function FlightFields({ title, icon, value, onChange }) {
  const set = (key) => (event) =>
    onChange({ ...value, [key]: key === 'no' || key === 'from' || key === 'to' ? event.target.value.toUpperCase() : event.target.value })
  const field = 'field mt-1 min-h-10 w-full text-sm'
  return (
    <fieldset className="space-y-2 rounded-2xl border border-white/80 bg-white/70 p-3">
      <legend className="px-1 text-sm font-bold text-rose-deeper">
        {icon} {title}
      </legend>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-ink-soft">
          航班編號
          <input className={field} value={value.no} maxLength={10} onChange={set('no')} placeholder="例如 9C8952" autoCapitalize="characters" />
        </label>
        <label className="text-xs text-ink-soft">
          航空公司
          <input className={field} value={value.airline} maxLength={12} onChange={set('airline')} placeholder="例如 春秋航空" />
        </label>
      </div>
      <div className="grid grid-cols-[1fr_4.5rem] gap-2">
        <label className="text-xs text-ink-soft">
          出發機場
          <input className={field} value={value.from} maxLength={20} onChange={set('from')} placeholder="TPE 或 桃園機場" />
        </label>
        <label className="text-xs text-ink-soft">
          航廈
          <input className={field} value={value.fromTerminal} maxLength={4} onChange={set('fromTerminal')} placeholder="1" />
        </label>
        <label className="text-xs text-ink-soft">
          抵達機場
          <input className={field} value={value.to} maxLength={20} onChange={set('to')} placeholder="PVG 或 浦東機場" />
        </label>
        <label className="text-xs text-ink-soft">
          航廈
          <input className={field} value={value.toTerminal} maxLength={4} onChange={set('toTerminal')} placeholder="2" />
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs text-ink-soft">
          當地起飛時間
          <input type="datetime-local" className={field} value={value.depart} onChange={set('depart')} />
        </label>
        <label className="text-xs text-ink-soft">
          當地抵達時間
          <input type="datetime-local" className={field} value={value.arrive} onChange={set('arrive')} />
        </label>
      </div>
    </fieldset>
  )
}

function FlightSummary({ flight, icon, title }) {
  if (!flight)
    return (
      <p className="text-xs text-ink-soft">
        {icon} 尚未設定{title}
      </p>
    )
  const depart = splitDateTime(flight.depart)
  const arrive = splitDateTime(flight.arrive)
  return (
    <div className="min-w-0 rounded-2xl bg-white/80 px-3 py-2 shadow-card">
      <p className="text-[11px] font-bold text-gold">
        {icon} {title}
      </p>
      <p className="font-bold break-words text-ink">{flightLabel(flight) || '航班資訊'}</p>
      <p className="text-xs text-ink-soft tabular-nums">
        {depart.date && `${depart.date.slice(5).replace('-', '/')} `}
        {depart.time || '--:--'}
        {flight.fromTerminal && ` T${flight.fromTerminal}`} → {arrive.time || '--:--'}
        {flight.toTerminal && ` T${flight.toTerminal}`}
      </p>
    </div>
  )
}

// 入境與通關備忘錄：可勾選，兩人同步
function EntryGuide({ guide, busy, onGenerate, onToggle, renderReason, result }) {
  const ai = useAiStatus()
  const all = guide?.sections.flatMap((section) => section.items) ?? []
  const done = all.filter((item) => item.done).length
  return (
    <section aria-labelledby="entry-guide-title" className="space-y-2.5 rounded-2xl border border-white/80 bg-linear-to-br from-white/90 to-blush-50/80 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h4 id="entry-guide-title" className="font-bold">
          🛂 入境與通關備忘錄
        </h4>
        {all.length > 0 && (
          <span className="rounded-full bg-blush-100 px-2 py-0.5 text-[11px] font-bold text-rose-deeper tabular-nums">
            已完成 {done}／{all.length}
          </span>
        )}
        <button type="button" className="btn btn-secondary ml-auto min-h-9 px-3 text-xs" disabled={busy || ai.locked} onClick={onGenerate}>
          {busy ? '整理中…' : aiWaitLabel(ai, '用內建範本') || (guide ? '✨ 重新產生' : '✨ 產生備忘錄')}
        </button>
      </div>
      {result && renderReason(result)}
      {!guide ? (
        <p className="text-xs leading-relaxed text-ink-soft">
          依目的地與航班，整理必備證件與申報、隨身／託運與海關禁忌、落地首站交通與當地必備，出發前一項一項勾掉 ✅
        </p>
      ) : (
        <div className="grid gap-2 lg:grid-cols-3">
          {guide.sections.map((section) => (
            <div key={section.title} className="rounded-xl bg-white/80 p-2.5">
              <p className="text-sm font-bold text-rose-deeper">
                {section.icon} {section.title}
              </p>
              <ul className="mt-1.5 space-y-1">
                {section.items.map((item) => (
                  <li key={item.id}>
                    <label className="flex cursor-pointer items-start gap-2 rounded-lg px-1 py-1 text-xs leading-relaxed hover:bg-blush-50">
                      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-rose-deep" checked={item.done} onChange={() => onToggle(item.id)} />
                      <span className={item.done ? 'text-ink-soft line-through decoration-blush-300' : 'text-ink'}>{item.text}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      <p className="text-[11px] text-ink-soft/80">※ 入境規定可能隨時變動，出發前請再以官方公告為準。</p>
    </section>
  )
}

// ✈️ 航班與入境資訊：去回程航班驅動 Day 1 與最後一天的時間，並附上可勾選的入境備忘錄
// open／onOpen 由行程規劃器控制（展開位置跟著按下的航班卡片）；bare：已有航班且收合時，上方只留「依航班建立 N 天」
export default function FlightPanel({ goal, engine, items, onRun, renderReason, open, onOpen, bare }) {
  const ai = useAiStatus()
  const out = flightOf(items, 'out')
  const back = flightOf(items, 'back')
  const guide = guideOf(items)
  const setOpen = (value) => onOpen(typeof value === 'function' ? value(open) : value)
  const [form, setForm] = useState(null)
  const [paste, setPaste] = useState('')
  const [pasteHint, setPasteHint] = useState('')
  const [parsing, setParsing] = useState(false)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [guideResult, setGuideResult] = useState(null)
  // 請求鎖：同步記下是否有 AI 請求進行中，連點也只送一次
  const working = useRef(false)
  const arrival = arrivalPlan(out)
  const departure = departurePlan(back)
  const days = tripDays(out, back)
  const dayCount = dayCountOf(items)

  function edit() {
    setForm({ out: formOf(out), back: formOf(back) })
    setPasteHint('')
    setNotice('')
    setOpen(true)
  }

  // 貼上訂票文字：解析（本地規則＋AI 補齊）後填入欄位並直接儲存，還沒有入境備忘錄時依抵達地自動產生
  async function fill() {
    if (ai.locked || working.current) return
    working.current = true
    setParsing(true)
    setPasteHint('')
    try {
      const parsed = await extractFlights(paste)
      const found = ['out', 'back'].filter((dir) => isValidFlight(parsed[dir]))
      if (!found.length) return setPasteHint('沒有找到航班資訊，請確認文字有包含日期、時間與機場，或直接手動填寫 ✍️')
      const merge = (current, flight) => (flight ? { ...current, ...Object.fromEntries(Object.entries(flight).filter(([, value]) => value)) } : current)
      const next = { out: merge(form.out, found.includes('out') && parsed.out), back: merge(form.back, found.includes('back') && parsed.back) }
      setForm(next)
      const ok = await onRun((latest) => withFlights(latest, next), '航班沒有儲存成功，請再試一次。')
      if (!ok) return setPasteHint('已填入欄位，但還沒儲存成功，請按「儲存航班」再試一次。')
      setForm(null)
      setPaste('')
      setOpen(true)
      setNotice(`已自動帶入並儲存${found.length === 2 ? '去程與回程' : found[0] === 'out' ? '去程' : '回程'}航班，請檢查時間是否正確 ✨`)
      // 自動產生的備忘錄用內建範本，不緊接著再送一個 AI 請求；想要 AI 版本再按「✨ 重新產生」
      if (!guide) {
        const countryCode = countryOfAirport(next.out.to) || goal.countryCode
        await onRun(
          (latest) => (guideOf(latest) ? latest : [...latest, { id: newStopId(), kind: 'guide', sections: defaultGuide(countryCode) }]),
          '備忘錄沒有儲存成功。',
        )
      }
    } finally {
      working.current = false
      setParsing(false)
    }
  }

  function save(event) {
    event.preventDefault()
    const flights = ['out', 'back']
      .filter((dir) => hasValue(form[dir]))
      .map((dir) => ({
        id: flightOf(items, dir)?.id ?? newStopId(),
        kind: 'flight',
        dir,
        ...Object.fromEntries(Object.entries(form[dir]).map(([key, value]) => [key, String(value).trim()])),
      }))
    onRun((latest) => [...flights, ...latest.filter((item) => item.kind !== 'flight')], '航班沒有儲存成功，請再試一次。').then((ok) => ok && setForm(null))
  }

  // flights 與 countryCode 用在剛儲存航班、畫面還沒拿到最新資料時
  async function generate(flights = items, countryCode = countryOfAirport(flightOf(items, 'out')?.to) || goal.countryCode) {
    if (working.current) return
    working.current = true
    setBusy(true)
    setGuideResult(null)
    try {
      const result = await generateEntryGuide(flights, { goal: { ...goal, countryCode }, engine })
      setGuideResult(result.reason ? result : null)
      await onRun(
        (latest) => [...latest.filter((item) => item.kind !== 'guide'), { id: guide?.id ?? newStopId(), kind: 'guide', sections: result.sections }],
        '備忘錄沒有儲存成功。',
      )
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  const toggle = (id) =>
    onRun(
      (latest) =>
        latest.map((item) =>
          item.kind === 'guide'
            ? {
                ...item,
                sections: item.sections.map((section) => ({
                  ...section,
                  items: section.items.map((entry) => (entry.id === id ? { ...entry, done: !entry.done } : entry)),
                })),
              }
            : item,
        ),
      '勾選沒有儲存成功。',
    )

  // 收合時的摘要：「9C8952 4/15 11:15→13:20」，去程與回程各一行
  const brief = (flight) => {
    const depart = splitDateTime(flight.depart)
    const arrive = splitDateTime(flight.arrive)
    const date = depart.date ? `${Number(depart.date.slice(5, 7))}/${Number(depart.date.slice(8, 10))} ` : ''
    return `${flight.no || flightLabel(flight) || '航班'} ${date}${depart.time || '--:--'}→${arrive.time || '--:--'}`
  }
  const expanded = open || Boolean(form)

  if (bare && !form)
    return days > dayCount ? (
      <button
        type="button"
        className="rounded-full bg-linear-to-r from-rose-deep to-blush-300 px-3 py-1 text-xs font-medium text-white"
        onClick={() => onRun((latest) => withDays(latest, days), '天數沒有建立成功。')}
      >
        依航班建立 {days} 天行程
      </button>
    ) : null

  return (
    <section
      aria-labelledby="flight-title"
      className={`rounded-2xl border border-white/80 bg-linear-to-br from-blush-50/90 via-white/80 to-amber-soft/40 ${expanded ? 'space-y-3 p-3 sm:p-4' : 'px-3 py-2'}`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <h3 id="flight-title" className={expanded ? 'shrink-0 font-bold' : 'sr-only'}>
          ✈️ 航班與入境資訊
        </h3>
        {!expanded &&
          (out || back ? (
            <div className="min-w-0 flex-1 text-xs leading-5 text-ink tabular-nums">
              {out && <p className="truncate">🛫 {brief(out)}</p>}
              {back && <p className="truncate">🛬 {brief(back)}</p>}
            </div>
          ) : (
            <p className="min-w-0 flex-1 truncate text-xs text-ink-soft">尚未設定航班</p>
          ))}
        <button
          type="button"
          aria-expanded={expanded}
          className="ml-auto inline-flex min-h-8 shrink-0 items-center gap-0.5 rounded-full bg-white/90 px-2 text-xs font-medium whitespace-nowrap text-rose-deep ring-1 ring-blush-200 hover:bg-white"
          onClick={() => {
            if (form) setForm(null)
            else if (!open && !out && !back) edit()
            else setOpen((value) => !value)
          }}
        >
          {expanded ? '收合 ▴' : out || back ? '入境備忘 / 設定 ▾' : '設定 ▾'}
        </button>
      </div>
      {!expanded && days > dayCount && (
        <button
          type="button"
          className="mt-1.5 rounded-full bg-linear-to-r from-rose-deep to-blush-300 px-3 py-1 text-xs font-medium text-white"
          onClick={() => onRun((latest) => withDays(latest, days), '天數沒有建立成功。')}
        >
          依航班建立 {days} 天行程
        </button>
      )}

      {form ? (
        <form className="animate-tab-in space-y-3" onSubmit={save}>
          <div className="space-y-2 rounded-2xl border border-dashed border-blush-300 bg-white/60 p-3">
            <label className="block text-sm font-bold text-rose-deeper" htmlFor="booking-text">
              📋 貼上訂票文字自動帶入
            </label>
            <p className="text-[11px] leading-relaxed text-ink-soft">從 Trip.com 或航空公司訂單頁整段複製貼上即可，去程與回程會自動拆好並儲存。</p>
            <textarea
              id="booking-text"
              className="field min-h-28 w-full resize-y text-sm"
              value={paste}
              onChange={(event) => setPaste(event.target.value)}
              placeholder={'例如：\n去程\n2027 年 4 月 15 日 週四\n11:15\nTPE臺灣桃園國際機場 T1\n13:20\nPVG上海浦東國際機場 T2\n春秋航空9C8952'}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-primary min-h-9 shrink-0 px-3 text-sm" disabled={!paste.trim() || parsing || ai.locked} onClick={fill}>
                {parsing ? '解析中…' : aiWaitLabel(ai, '本機解析') || '解析並填入'}
              </button>
              <p role="status" className="text-xs text-ink-soft">
                {pasteHint}
              </p>
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <FlightFields title="去程航班" icon="🛫" value={form.out} onChange={(out) => setForm((current) => ({ ...current, out }))} />
            <FlightFields title="回程航班" icon="🛬" value={form.back} onChange={(back) => setForm((current) => ({ ...current, back }))} />
          </div>
          {/* 長表單的按鈕固定在懸浮導覽列上方 */}
          <div className="sticky bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-10 -mx-3 -mb-3 flex gap-2 rounded-b-2xl border-t border-white/80 bg-white/90 px-3 pt-2.5 pb-3 backdrop-blur-md sm:-mx-4 sm:-mb-4 sm:px-4">
            <button type="button" className="btn btn-secondary min-h-11 px-4" onClick={() => setForm(null)}>
              取消
            </button>
            <button type="submit" className="btn btn-primary min-h-11 flex-1">
              儲存航班
            </button>
          </div>
        </form>
      ) : (
        open && (
          <>
            {notice && (
              <p role="status" className="animate-tab-in rounded-xl bg-white/80 px-3 py-2 text-xs font-medium text-rose-deeper">
                {notice}
                {busy && '　正在依抵達地產生入境備忘錄…'}
              </p>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              <FlightSummary flight={out} icon="🛫" title="去程" />
              <FlightSummary flight={back} icon="🛬" title="回程" />
            </div>
            {(arrival || departure) && (
              <ul className="space-y-1 text-xs text-ink-soft">
                {arrival && (
                  <li>
                    🛬 Day 1 約 <strong className="text-rose-deeper tabular-nums">{arrival.ready}</strong> 可開始行程（入境領行李約 {ARRIVAL_BUFFER.immigration}{' '}
                    分＋進市區約 {ARRIVAL_BUFFER.transfer} 分）
                  </li>
                )}
                {departure && (
                  <li>
                    🛫 最後一天最晚 <strong className="text-rose-deeper tabular-nums">{departure.leave}</strong> 出發往機場（提前{' '}
                    {DEPARTURE_BUFFER.checkIn / 60} 小時報到＋車程約 {DEPARTURE_BUFFER.transfer} 分）
                  </li>
                )}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-secondary min-h-9 px-3 text-sm" onClick={edit}>
                {out || back ? '✏️ 編輯航班' : '＋ 設定航班'}
              </button>
              {days > dayCount && (
                <button
                  type="button"
                  className="btn btn-primary min-h-9 px-3 text-sm"
                  onClick={() => onRun((latest) => withDays(latest, days), '天數沒有建立成功。')}
                >
                  依航班建立 {days} 天行程
                </button>
              )}
            </div>
          </>
        )
      )}

      {open && !form && (
        <div className="animate-tab-in">
          <EntryGuide guide={guide} busy={busy} onGenerate={() => generate()} onToggle={toggle} renderReason={renderReason} result={guideResult} />
        </div>
      )}
    </section>
  )
}
