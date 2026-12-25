import { useRef, useState } from 'react'
import { exploreFood } from '../lib/aiPlanner.js'
import { FOOD_CATEGORIES, FOOD_KEYS, overlapOf, suggestTime } from '../lib/food.js'
import { MAP_ENGINES, MAX_STOP_NOTE, MAX_STOPS, cityOfDay, insertByTime, newStopId, placeUrl, placesOfDay, stayOfDay } from '../lib/itinerary.js'
import useAiStatus, { formatWait } from '../lib/useAiStatus.js'

// AI 沒有給出推薦時的說明（不自己湊店家，改請使用者用地圖搜尋）
function failureText(result, wait) {
  if (result.reason === 'busy' || result.reason === 'quota')
    return result.reason === 'quota'
      ? `連續遇到使用上限，AI 先暫停${wait ? ` ${formatWait(wait)}` : ''}（若仍持續，可能是今日免費額度已用完，通常隔天恢復）。`
      : `AI 請求太頻繁，${wait ? `${formatWait(wait)}後` : '稍後'}再試一次。`
  if (result.reason === 'locked') return 'AI 正在處理上一個請求，稍候再點一次。'
  if (result.reason === 'empty') return 'AI 這次沒有把握推薦確定存在的店家。'
  return 'AI 暫時無法推薦。'
}

// 當天的主要景點（推薦時優先找附近；也是快取的一部分，加入美食卡片不會改變它）
const anchorsOf = (items, day) =>
  placesOfDay(items, day)
    .filter((place) => place.kind === 'spot')
    .slice(0, 3)
    .map((place) => place.name)

// 🍴 一鍵找美食：分類快選 → 4～6 間真實店家 → 建議時間可自由修改 → 依時間插入當天時間軸，不動其他行程
// onPick：替「待選店家」挑店時使用，選了就換掉那張卡片（時間不變），不新增卡片
export default function FoodExplorer({ goal, engine, items, day, onRun, onPick }) {
  const ai = useAiStatus()
  const [category, setCategory] = useState(null)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)
  const [times, setTimes] = useState({})
  const [added, setAdded] = useState({})
  const working = useRef(false)
  const city = cityOfDay(items, day) || goal.cities?.[0] || ''
  const places = placesOfDay(items, day)
  const anchors = anchorsOf(items, day)
  const stay = stayOfDay(items, day).stay
  const full = items.length >= MAX_STOPS
  const engineLabel = MAP_ENGINES[engine].label

  async function pick(key) {
    if (working.current) return
    if (key === category && result) return setCategory(null)
    working.current = true
    setCategory(key)
    setResult(null)
    setTimes({})
    setAdded({})
    setLoading(true)
    try {
      setResult(await exploreFood({ goal, engine, city, anchors, category: FOOD_CATEGORIES[key] }))
    } finally {
      working.current = false
      setLoading(false)
    }
  }

  const noteOf = (entry) => [entry.signature && `招牌：${entry.signature}`, entry.area, entry.near].filter(Boolean).join('｜').slice(0, MAX_STOP_NOTE)

  function add(entry, time) {
    const meta = FOOD_CATEGORIES[category]
    const note = noteOf(entry)
    const place = {
      id: newStopId(),
      kind: 'food',
      name: entry.name,
      ...(city && { city }),
      ...(time && { time }),
      duration: meta.duration,
      ...(note && { note }),
      ...(entry.address && { address: entry.address }),
    }
    onRun((latest) => (latest.length >= MAX_STOPS ? latest : insertByTime(latest, day, place)), '沒有加入成功，請再試一次。').then(
      (ok) => ok && setAdded((current) => ({ ...current, [entry.name]: time || '未定時間' })),
    )
  }

  const meta = category && FOOD_CATEGORIES[category]
  const search = meta && placeUrl(engine, { name: [anchors[0] ?? stay?.name ?? '', meta.search].filter(Boolean).join(' '), city })

  return (
    <section aria-label={`Day ${day} 一鍵找美食`} className="space-y-2 rounded-2xl border border-white/80 bg-linear-to-br from-amber-soft/50 via-white/80 to-blush-50/80 p-3 shadow-card">
      <p className="text-xs font-bold text-rose-deeper">
        🍴 一鍵找美食
        <span className="ml-1 font-medium text-gold">
          Day {day}
          {city && ` · ${city}`}
          {anchors.length > 0 && ` · ${anchors.join('、')}附近`}
        </span>
      </p>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="group" aria-label="美食分類">
        {FOOD_KEYS.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={category === key}
            disabled={loading}
            onClick={() => pick(key)}
            className={`min-h-10 rounded-full border px-2 text-xs font-medium whitespace-nowrap transition-all duration-300 disabled:opacity-60 ${
              category === key
                ? 'border-rose-deep bg-white text-rose-deeper shadow-card'
                : 'border-white/80 bg-white/60 text-ink-soft hover:border-blush-300 hover:text-rose-deep'
            }`}
          >
            {FOOD_CATEGORIES[key].icon} {FOOD_CATEGORIES[key].label}
          </button>
        ))}
      </div>

      {category && loading && (
        <p className="animate-pulse rounded-xl bg-white/70 px-3 py-2 text-xs text-ink-soft" role="status">
          {meta.icon} 正在找{city}的{meta.label}…
        </p>
      )}

      {category && result && !loading && (
        <div className="animate-tab-in space-y-2">
          {result.picks.length > 0 ? (
            <>
              {result.cached && <p className="text-[11px] text-ink-soft">♻️ 沿用這台裝置先前查過的推薦，不再消耗 AI 額度</p>}
              <ul className="grid gap-2 sm:grid-cols-2">
                {result.picks.map((entry) => {
                  const time = times[entry.name] ?? suggestTime(places, category)
                  const overlap = !onPick && !added[entry.name] && overlapOf(places, time, meta.duration)
                  return (
                    <li key={entry.name} className="flex flex-col rounded-2xl border border-white/80 bg-white/90 p-3 shadow-card">
                      <p className="text-sm font-bold break-words text-ink">
                        {entry.name}
                        {entry.signature && <span className="font-medium text-gold"> · {entry.signature}</span>}
                      </p>
                      {(entry.area || entry.near) && (
                        <p className="mt-0.5 text-[11px] break-words text-ink-soft">
                          📍 {[entry.area, entry.near && `${entry.near}（參考）`].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {onPick ? (
                        <button
                          type="button"
                          className="btn btn-primary mt-2 min-h-10 px-3 text-xs"
                          onClick={() => onPick({ name: entry.name, address: entry.address || undefined, note: noteOf(entry) || undefined, ...(city && { city }) })}
                        >
                          選這家
                        </button>
                      ) : added[entry.name] ? (
                        <p className="mt-2 rounded-lg bg-blush-50 px-2 py-1 text-[11px] font-medium text-rose-deeper">
                          ✓ 已加入 Day {day} {added[entry.name]}，之後可在卡片「⋯ → 編輯」改時間
                        </p>
                      ) : (
                        <div className="mt-2 flex flex-wrap items-end gap-2">
                          <label className="text-[11px] text-ink-soft">
                            建議時間（可改）
                            <input
                              type="time"
                              className="field mt-0.5 block min-h-9 w-28 text-sm"
                              value={time}
                              onChange={(event) => setTimes((current) => ({ ...current, [entry.name]: event.target.value }))}
                            />
                          </label>
                          <button type="button" className="btn btn-primary ml-auto min-h-9 px-3 text-xs" disabled={full} onClick={() => add(entry, time)}>
                            ＋ 加入行程
                          </button>
                        </div>
                      )}
                      {overlap && (
                        <p className="mt-1 text-[11px] text-amber-deep">⚠️ 與「{overlap.name}」時間重疊，仍可加入，其他行程不會被移動</p>
                      )}
                    </li>
                  )
                })}
              </ul>
              <p className="text-[11px] leading-relaxed text-ink-soft">
                🤖 AI 推薦的店家，營業時間與是否需要排隊請出發前在{engineLabel}確認；{onPick ? '選了會換掉這張待選卡片，時間不變。' : '加入後依時間排進時間軸，不會改動其他行程。'}
              </p>
            </>
          ) : (
            <div className="rounded-xl bg-amber-soft/50 px-3 py-2 text-xs leading-relaxed text-amber-deep" role="alert">
              <p>{failureText(result, ai.wait)}為了不推薦不存在的店，這次不提供清單。</p>
              {result.errorCode && <p className="mt-0.5 font-mono text-[10px] text-amber-deep/80">錯誤代碼：{result.errorCode}</p>}
            </div>
          )}
          {full && !onPick && <p className="text-[11px] text-amber-deep">行程已達 {MAX_STOPS} 個項目上限，刪掉一些才能再加入。</p>}
          <a href={search} target="_blank" rel="noreferrer" className="inline-block text-xs font-medium text-rose-deep hover:underline">
            在{engineLabel}搜尋附近的{meta.label} ↗
          </a>
        </div>
      )}
    </section>
  )
}
