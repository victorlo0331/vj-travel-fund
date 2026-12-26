import { useEffect, useMemo, useRef, useState } from 'react'
import { isCompleted, ownerOf } from '../lib/fund.js'
import { byStartDate, travelDay } from '../lib/departure.js'
import { flightDateOf, guideOf } from '../lib/flights.js'
import { readCopy, useCopyVersion, useOffline } from '../lib/offline.js'
import { staleTasks, suggestTaskCards } from '../lib/taskSuggestions.js'
import { mapSearchUrl, taskProgress } from '../lib/tripTasks.js'
import { setDepartureDate } from '../services/fund.js'
import { deleteTaskCard, moveGuideToTasks, reorderTaskCards, reorderTaskItems, subscribeTaskCards, toggleTaskItem } from '../services/tripTasks.js'
import CountryFlagBadge from './CountryFlagBadge.jsx'
import ExpenseBook from './ExpenseBook.jsx'
import ItineraryPlanner from './ItineraryPlanner.jsx'
import FinishTrip from './FinishTrip.jsx'
import { CountdownTag } from './GoalTags.jsx'
import { CheckIcon, PencilIcon, PlusIcon, TrashIcon } from './Icons.jsx'
import Modal from './Modal.jsx'
import OwnerTag from './OwnerTag.jsx'
import SortableList, { useSortableItem } from './SortableList.jsx'
import SuggestTasksModal from './SuggestTasksModal.jsx'
import TaskCardModal from './TaskCardModal.jsx'

function ProgressBar({ label, percent, thick = false }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`overflow-hidden rounded-full bg-blush-100 ${thick ? 'h-3' : 'h-2'}`}
    >
      <div className="h-full rounded-full bg-linear-to-r from-blush-300 to-gold transition-[width] duration-500" style={{ width: `${percent}%` }} />
    </div>
  )
}

function Address({ address }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(address)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      window.prompt('複製這個地址：', address)
    }
  }

  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs">
      <button
        type="button"
        className="inline-flex min-h-7 max-w-full items-center gap-1 rounded-full text-left text-gold transition-colors hover:text-rose-deep"
        title="點一下複製地址"
        onClick={copy}
      >
        <svg className="size-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" />
        </svg>
        <span className="min-w-0 break-all">{address}</span>
      </button>
      <span role="status" className="font-medium text-rose-deep empty:hidden">
        {copied ? '已複製 ✓' : ''}
      </span>
      <a
        href={mapSearchUrl(address)}
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-h-7 items-center rounded-full border border-gold-light/70 bg-white px-2 font-medium text-gold transition-colors hover:bg-blush-50 hover:text-rose-deep"
      >
        開啟地圖 ↗
      </a>
    </div>
  )
}

function TaskItem({ item, onToggle, fixed }) {
  const { itemProps, handle, isDragging } = useSortableItem({ id: item.id, name: item.name, disabled: fixed, handleClassName: 'h-9 w-7 hover:bg-white [&_svg]:size-4' })

  return (
    <li {...itemProps} className={`relative flex items-start gap-1 rounded-2xl py-1.5 pr-2 ${isDragging ? 'z-10 bg-white shadow-lift' : ''}`}>
      {handle}
      <button
        type="button"
        role="checkbox"
        aria-checked={item.done}
        aria-label={`${item.name}：${item.done ? '已完成' : '未完成'}`}
        className={`mt-1.5 flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition-all duration-300 [&_svg]:size-3.5 ${
          item.done
            ? 'border-rose-deep bg-linear-to-br from-blush-300 to-rose-deep text-white shadow-card'
            : 'border-blush-300 bg-white text-transparent hover:border-rose-deep'
        }`}
        onClick={onToggle}
      >
        <CheckIcon />
      </button>
      <div className="min-w-0 flex-1 pl-1.5">
        <div className="flex min-h-9 flex-wrap items-center gap-x-2 gap-y-1">
          <OwnerTag item={item} />
          <span
            className={`min-w-0 font-medium break-words transition-colors duration-300 ${item.done ? 'text-ink-soft/70 line-through decoration-blush-300 decoration-2' : ''}`}
          >
            {item.name}
          </span>
        </div>
        {item.address && <Address address={item.address} />}
        {item.note && (
          <p className={`mt-1 rounded-xl bg-blush-50/80 px-2.5 py-1.5 text-xs leading-relaxed break-words text-ink-soft ${item.done ? 'opacity-60' : ''}`}>
            💬 {item.note}
          </p>
        )}
      </div>
    </li>
  )
}

// matches：目前的篩選；null 為沒有篩選。篩選時只看得到部分細項，不能排序，以免弄亂看不到的
function TaskCard({ card, matches, onEdit, onDelete, onError }) {
  const { itemProps, handle, isDragging } = useSortableItem({ id: card.id, name: card.title, disabled: Boolean(matches) })
  // 收合：全部完成時自動收起，手動開合過就照使用者的
  const [folded, setFolded] = useState(null)
  // 等伺服器確認前先套用排序與勾選，畫面才不會跳回去
  const [pendingOrder, setPendingOrder] = useState(null)
  const [pendingDone, setPendingDone] = useState({})

  const position = (id) => (pendingOrder?.includes(id) ? pendingOrder.indexOf(id) : Infinity)
  const items = (pendingOrder ? [...card.items].sort((a, b) => position(a.id) - position(b.id)) : card.items).map((item) =>
    item.id in pendingDone ? { ...item, done: pendingDone[item.id] } : item,
  )
  const progress = taskProgress(items)

  function reorder(ids) {
    setPendingOrder(ids)
    reorderTaskItems(card.id, ids)
      .catch((cause) => {
        console.error(cause)
        onError('新順序沒有儲存成功，請再拖曳一次。')
      })
      .finally(() => setPendingOrder(null))
  }

  function toggle(item) {
    const done = !item.done
    setPendingDone((current) => ({ ...current, [item.id]: done }))
    toggleTaskItem(card.id, item.id, done)
      .catch((cause) => {
        console.error(cause)
        onError(cause.userMessage ?? '勾選沒有儲存成功，請確認網路後再試一次。')
      })
      .finally(() =>
        setPendingDone((current) => {
          const { [item.id]: _, ...rest } = current
          return rest
        }),
      )
  }

  const complete = progress.total > 0 && progress.done === progress.total
  const shown = matches ? items.filter(matches) : items
  const open = matches ? true : !(folded ?? complete)
  if (matches && shown.length === 0) return null

  return (
    <li {...itemProps} className={`card relative py-4 pr-5 pl-2 ${isDragging ? 'z-10 shadow-lift' : ''}`}>
      <div className="flex items-center">
        {handle}
        <h3 className={`min-w-0 flex-1 text-lg font-bold ${matches ? 'pl-3' : ''}`}>
          <button type="button" className="flex min-h-11 w-full min-w-0 items-center gap-2 text-left" aria-expanded={open} disabled={Boolean(matches)} onClick={() => setFolded(open)}>
            <span className="truncate">{card.title}</span>
            {complete && <span className="text-sm">🎉</span>}
            {!matches && (
              <span aria-hidden="true" className="text-xs text-gold">
                {open ? '▴' : '▾'}
              </span>
            )}
          </button>
        </h3>
        <div className="-mr-3 flex shrink-0">
          <button type="button" className="btn-icon" aria-label={`編輯${card.title}`} onClick={onEdit}>
            <PencilIcon />
          </button>
          <button type="button" className="btn-icon" aria-label={`刪除${card.title}`} onClick={onDelete}>
            <TrashIcon />
          </button>
        </div>
      </div>
      <div className="mt-1 pl-3">
        <div className="flex items-baseline justify-between gap-3 tabular-nums">
          <p className="text-sm text-ink-soft">
            已完成 <strong className="text-rose-deep">{progress.done}</strong> / {progress.total} 項
          </p>
          <p className="text-sm font-medium text-gold">{progress.percent}%</p>
        </div>
        <div className="mt-2">
          <ProgressBar label={`${card.title}完成進度`} percent={progress.percent} />
        </div>
        {!open ? null : items.length === 0 ? (
          <button
            type="button"
            className="mt-3 w-full rounded-2xl border border-dashed border-blush-200 py-3 text-sm text-ink-soft transition-colors hover:bg-blush-50"
            onClick={onEdit}
          >
            ＋ 新增第一個細項
          </button>
        ) : (
          <SortableList ids={shown.map((item) => item.id)} onReorder={reorder} className={`mt-3 space-y-0.5 ${matches ? '' : '-ml-3'}`}>
            {shown.map((item) => (
              <TaskItem key={item.id} item={item} fixed={Boolean(matches)} onToggle={() => toggle(item)} />
            ))}
          </SortableList>
        )}
      </div>
    </li>
  )
}

function DeleteCardModal({ card, onClose }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function confirm() {
    setBusy(true)
    try {
      await deleteTaskCard(card.id)
      onClose()
    } catch (cause) {
      console.error(cause)
      setError('沒有刪除成功，請確認網路後再試一次。')
      setBusy(false)
    }
  }

  return (
    <Modal title="刪除任務卡片？" onClose={onClose}>
      <p className="leading-relaxed">
        確定要刪除「<strong className="text-rose-deeper">{card.title}</strong>」嗎？裡面的 {card.items.length} 個細項會一起刪除，無法復原。
      </p>
      <p role="alert" className="mt-3 text-sm font-medium text-rose-deep empty:hidden">
        {error}
      </p>
      <div className="mt-6 flex gap-3">
        <button type="button" className="btn btn-secondary flex-1" onClick={onClose}>
          取消
        </button>
        <button type="button" className="btn flex-1 bg-expense text-white hover:opacity-90" disabled={busy} onClick={confirm}>
          刪除
        </button>
      </div>
    </Modal>
  )
}

// 目標填的出發日和去程航班不同天：倒數看出發日、Day 1 看航班，會對不起來
function DateMismatch({ goal, flightDate, canEdit }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const text = (date) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`

  async function fix() {
    setBusy(true)
    setError('')
    try {
      await setDepartureDate(goal, flightDate)
    } catch (cause) {
      console.error(cause)
      setError(cause.userMessage ?? '沒有儲存成功，請確認網路後再試一次。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div role="status" className="mx-2 flex flex-wrap items-center gap-2 rounded-2xl bg-amber-soft/70 px-4 py-2.5 text-sm leading-relaxed text-amber-deep">
      <p className="min-w-0 flex-1 basis-52">
        🗓️ 出發日填 {text(goal.departureDate)}，去程航班是 {text(flightDate)}，兩個日期不同。航班填錯的話，請到 Day 1 的航班修改。
      </p>
      {canEdit && (
        <button type="button" className="btn min-h-10 bg-white px-3 text-sm text-amber-deep" disabled={busy} onClick={fix}>
          出發日改成 {text(flightDate)}
        </button>
      )}
      {error && (
        <p role="alert" className="w-full font-medium text-rose-deep">
          {error}
        </p>
      )}
    </div>
  )
}

const WHO = [
  { key: 'all', label: '全部' },
  { key: 'V', label: 'V 的' },
  { key: 'J', label: 'J 的' },
]
const chip = (on) =>
  `min-h-10 rounded-full border px-3.5 text-sm font-medium whitespace-nowrap transition-colors ${
    on ? 'border-rose-deep bg-rose-deep text-white' : 'border-blush-200 bg-white text-ink-soft hover:text-rose-deep'
  }`

// chosenGoalId 是使用者選的旅程（存在 Dashboard，切換分頁後保留），沒選時自動決定
// opens 改變代表從主頁或「出發回憶」打開這趟旅程：{ view } 為要看的分頁，平常是行程規劃
export default function TripTasks({ role, can, goals, spans, finished, chosenGoalId, opens, onChoose, onOpenMemory, onGoHome }) {
  const { offline } = useOffline()
  const [cards, setCards] = useState(null)
  const [failed, setFailed] = useState(false)
  const [modal, setModal] = useState(null) // { kind: 'edit' | 'delete' | 'suggest', card? }
  const [error, setError] = useState('')
  const [todoOnly, setTodoOnly] = useState(false)
  const [who, setWho] = useState('all')
  const version = useCopyVersion()
  const [view, setView] = useState('plan') // 'plan' 行程規劃 | 'tasks' 行前任務 | 'expenses' 旅費
  useEffect(() => setView(opens.view), [opens])
  const [nextSlot, setNextSlot] = useState(null) // 分頁列正下方，旅行當天「下一站」的位置
  const [aiSlot, setAiSlot] = useState(null) // 分頁列最右邊「✨ AI 排程」按鈕的位置
  const [aiPanelSlot, setAiPanelSlot] = useState(null) // 分頁列正下方，AI 排程面板展開的位置
  const [guideSlot, setGuideSlot] = useState(null) // 3D 導覽框的位置（行程規劃器以 portal 畫進來）

  useEffect(
    () =>
      subscribeTaskCards(setCards, (cause) => {
        console.error('[旅行任務]', cause.code, cause.message)
        setFailed(true)
      }),
    [],
  )

  // 按過「完成旅行」的旅程只留在「出發回憶」，不列在這裡（使用者指定）
  const listed = goals.filter(({ id }) => !finished || !(id in finished))
  const active = listed.filter((goal) => !isCompleted(goal))
  // 已出發的旅程仍可查看與調整行程（旅途中也需要），排在進行中的後面，最近出發的在前
  const trips = [...active, ...listed.filter(isCompleted).sort(byStartDate(spans))]
  // 沒選過時，優先打開正在旅行的那一趟
  const goal = trips.find((item) => item.id === chosenGoalId) ?? trips.find((item) => travelDay(spans[item.id])) ?? trips[0]
  const goalCards = cards && goal ? cards.filter((card) => card.goalId === goal.id) : []
  // 編輯中的卡片以最新資料為準；對方刪掉時自動關閉
  const editingCard = modal?.card && goalCards.find((card) => card.id === modal.card.id)
  const allItems = goalCards.flatMap((card) => card.items)
  const overall = taskProgress(allItems)
  // V／J 的任務包含共同的，兩個人都要做
  const filtering = todoOnly || who !== 'all'
  const matches = filtering ? (item) => (!todoOnly || !item.done) && (who === 'all' || ownerOf(item) === who || ownerOf(item) === 'shared') : null

  // 行程取自這台裝置的副本，行程規劃器收到新內容時會更新（version 改變）
  const plan = useMemo(() => (goal && readCopy(`trip_${goal.id}`)?.data.items) || [], [goal?.id, version])
  const flightDate = flightDateOf(plan)
  const staleCount = useMemo(() => (goal ? staleTasks(goal.id, suggestTaskCards(goal, plan), goalCards, plan).length : 0), [goal, plan, cards])

  // 以前的入境備忘錄自動併進行前任務；每趟旅程只試一次，失敗時下次打開再試
  const moving = useRef(new Set())
  useEffect(() => {
    if (offline || !cards) return
    for (const { id } of goals) {
      if (moving.current.has(id) || !guideOf(readCopy(`trip_${id}`)?.data.items ?? [])) continue
      moving.current.add(id)
      moveGuideToTasks(id).catch((cause) => console.error('[入境備忘錄]', cause.code, cause.message))
    }
  }, [offline, cards, goals, version])

  function reorder(ids) {
    setError('')
    reorderTaskCards(ids).catch((cause) => {
      console.error(cause)
      setError('新順序沒有儲存成功，請再拖曳一次。')
    })
  }

  return (
    <div className="w-full max-w-full min-w-0 space-y-3">
      <header className="text-center">
        <h1 className="font-display text-2xl text-rose-deeper sm:text-4xl">旅行</h1>
      </header>

      {trips.length === 0 ? (
        <div className="card px-6 py-10 text-center">
          <p className="text-ink-soft">{goals.length > 0 ? '旅行都完成了，行程收在「出發回憶」。下一趟想去哪裡呢？' : '還沒有進行中的旅遊目標，先到主頁新增一個想一起去的地方吧。'}</p>
          <button type="button" className="btn btn-primary mt-5" onClick={onGoHome}>
            回主頁新增目標 💕
          </button>
          {goals.length > 0 && (
            <button type="button" className="btn btn-secondary mt-3" onClick={() => onOpenMemory(null)}>
              看出發回憶
            </button>
          )}
        </div>
      ) : (
        <>
          {/* 只有一趟旅程時不用選，下方標題已經寫了名稱 */}
          {trips.length > 1 && (
          <nav aria-label="選擇旅程" data-no-swipe className="-mx-4 -my-1 overflow-x-auto px-4 py-2 [scrollbar-width:none] sm:-mx-2 sm:px-2">
            <div className="flex w-max gap-2 sm:w-auto sm:flex-wrap">
              {trips.map((item) => {
                const selected = item.id === goal.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={selected}
                    className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium whitespace-nowrap transition-all duration-300 ${
                      selected
                        ? 'border-rose-deep bg-linear-to-r from-blush-200 to-blush-100 text-rose-deeper shadow-card'
                        : 'border-blush-200 bg-white text-ink-soft hover:border-blush-300 hover:text-rose-deep'
                    }`}
                    onClick={() => onChoose(item.id)}
                  >
                    <CountryFlagBadge code={item.countryCode} size="md" />
                    {item.name}
                    {travelDay(spans[item.id]) ? (
                      <span aria-label="旅行中">🧳</span>
                    ) : (
                      isCompleted(item) && <span aria-label="已出發">💌</span>
                    )}
                  </button>
                )
              })}
            </div>
          </nav>
          )}

          <div className="flex flex-wrap items-center justify-center gap-2 text-center">
            <h2 className="min-w-0 text-lg font-bold break-words text-rose-deeper">{goal.name}</h2>
            <span className="inline-flex shrink-0 items-center gap-1.5">
              <CountryFlagBadge code={goal.countryCode} size="lg" />
              <CountdownTag goal={goal} span={spans[goal.id]} />
            </span>
          </div>

          {/* 切換：行程規劃／行前任務／旅費，固定在旅程標題正下方，切換時不會移動；最右邊是「✨ AI 排程」（由行程規劃器以 portal 畫進 aiSlot） */}
          <div className="mx-2 flex items-center gap-1 rounded-full bg-white p-1 shadow-card ring-1 ring-blush-200">
            <div role="tablist" aria-label="旅行工作區" className="relative grid min-w-0 flex-1 grid-cols-3">
              <span
                aria-hidden="true"
                className={`absolute inset-y-0 left-0 w-1/3 rounded-full bg-linear-to-r from-blush-200 to-blush-100 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  { plan: '', tasks: 'translate-x-full', expenses: 'translate-x-[200%]' }[view]
                }`}
              />
              {[
                { key: 'plan', icon: '🗺️', label: '行程規劃' },
                { key: 'tasks', icon: '✅', label: '行前任務', count: `${overall.done}/${overall.total}` },
                { key: 'expenses', icon: '💵', label: '旅費' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  id={`trip-tab-${tab.key}`}
                  aria-selected={view === tab.key}
                  aria-controls={`trip-panel-${tab.key}`}
                  className={`relative min-h-9 truncate rounded-full px-0.5 text-[13px] leading-tight max-[359px]:text-[11px] font-bold whitespace-nowrap tabular-nums transition-colors sm:px-2 sm:text-sm ${
                    view === tab.key ? 'text-rose-deeper' : 'text-ink-soft hover:text-rose-deep'
                  }`}
                  onClick={() => setView(tab.key)}
                >
                  <span aria-hidden="true" className="hidden sm:inline">
                    {tab.icon}{' '}
                  </span>
                  {tab.label}
                  {/* 手機寬度放不下同一行，數字排在下面 */}
                  {tab.count && <span className="block text-[10px] font-medium sm:ml-1 sm:inline sm:text-xs">{tab.count}</span>}
                </button>
              ))}
            </div>
            <div ref={setAiSlot} className="shrink-0" />
          </div>

          {goal.departureDate && flightDate && flightDate !== goal.departureDate && !isCompleted(goal) && (
            <DateMismatch key={goal.id} goal={goal} flightDate={flightDate} canEdit={can.editGoals && !offline} />
          )}

          {/* 只有行程規劃顯示 AI 排程面板、3D 微縮導覽框與天數列；切到其他分頁時只隱藏不卸載 */}
          <div ref={setNextSlot} hidden={view !== 'plan'} className="min-w-0 px-2 empty:hidden" />
          <div ref={setAiPanelSlot} hidden={view !== 'plan'} className="min-w-0 px-2 empty:hidden" />
          <div ref={setGuideSlot} hidden={view !== 'plan'} className="min-w-0" />

          {/* 行程規劃器切到其他分頁時只隱藏不卸載：天數、選中的站與上方的導覽框都保留 */}
          <div id="trip-panel-plan" role="tabpanel" aria-labelledby="trip-tab-plan" hidden={view !== 'plan'} className="animate-tab-in">
            <ItineraryPlanner goal={goal} nextSlot={nextSlot} guideSlot={guideSlot} aiSlot={aiSlot} aiPanelSlot={aiPanelSlot} visible={view === 'plan'} onShow={() => setView('plan')} onShowTasks={() => setView('tasks')} />
          </div>
          {view === 'expenses' && (
            <div key="expenses" id="trip-panel-expenses" role="tabpanel" aria-labelledby="trip-tab-expenses" className="animate-tab-in">
              <ExpenseBook key={goal.id} goal={goal} span={spans[goal.id]} role={role} can={can} />
            </div>
          )}
          {view === 'tasks' && (
            <div key="tasks" id="trip-panel-tasks" role="tabpanel" aria-labelledby="trip-tab-tasks" className="animate-tab-in space-y-6">
              <section
                aria-label={`${goal.name}整體任務進度`}
                className="rounded-3xl border border-gold-light/60 bg-linear-to-br from-blush-100 to-blush-50 px-5 py-5 shadow-card sm:px-7"
              >
                <div className="flex items-end justify-between gap-3 tabular-nums">
                  <p className="text-sm text-ink-soft">
                    整體任務 已完成 <strong className="text-base text-rose-deep">{overall.done}</strong> / {overall.total} 項
                  </p>
                  <p className="text-3xl font-bold tracking-tight text-rose-deeper">{overall.percent}%</p>
                </div>
                <div className="mt-2">
                  <ProgressBar label="整體任務完成進度" percent={overall.percent} thick />
                </div>
              </section>

              <section aria-labelledby="task-cards-title">
                <div className="mb-4 flex min-h-11 items-center justify-between">
                  <h2 id="task-cards-title" className="text-xl font-bold">
                    任務卡片
                  </h2>
                  <button type="button" className="btn btn-secondary px-4" onClick={() => setModal({ kind: 'edit' })}>
                    <PlusIcon />
                    新增任務卡片
                  </button>
                </div>
                <p role="alert" className="mb-3 text-sm font-medium text-rose-deep empty:hidden">
                  {error}
                </p>
                {failed ? (
                  <p className="card px-6 py-10 text-center text-ink-soft">讀不到旅行任務，請重新整理再試一次。</p>
                ) : !cards ? (
                  <p role="status" className="py-10 text-center text-ink-soft">
                    {offline ? '目前離線，這台裝置還沒有存下任務。' : '讀取中…'}
                  </p>
                ) : goalCards.length === 0 ? (
                  <div className="card px-6 py-9 text-center">
                    <span aria-hidden="true" className="block text-3xl">
                      📝
                    </span>
                    <p className="mt-2 text-ink-soft">還沒有任務卡片。可以依你們排好的行程，一次建立證件、入境準備、訂票、行李和必吃清單。</p>
                    <button type="button" className="btn btn-primary mt-5 w-full sm:w-auto" onClick={() => setModal({ kind: 'suggest' })}>
                      ✨ 依行程一鍵建立
                    </button>
                  </div>
                ) : (
                  <>
                    <div role="group" aria-label="篩選任務" className="mb-3 flex flex-wrap items-center gap-2">
                      <button type="button" aria-pressed={todoOnly} className={chip(todoOnly)} onClick={() => setTodoOnly(!todoOnly)}>
                        只看未完成
                      </button>
                      <span aria-hidden="true" className="h-5 w-px bg-blush-200" />
                      {WHO.map(({ key, label }) => (
                        <button key={key} type="button" aria-pressed={who === key} className={chip(who === key)} onClick={() => setWho(key)}>
                          {label}
                        </button>
                      ))}
                    </div>
                    {who !== 'all' && <p className="mb-3 px-1 text-xs text-ink-soft">包含標示「共同」的任務</p>}
                    {staleCount > 0 && (
                      <button
                        type="button"
                        className="mb-3 flex min-h-11 w-full items-center gap-2 rounded-2xl bg-amber-soft/70 px-4 py-2 text-left text-sm font-medium text-amber-deep"
                        onClick={() => setModal({ kind: 'suggest' })}
                      >
                        <span className="flex-1">🔄 有 {staleCount} 項任務和現在的行程不一樣，點此更新</span>
                        <span aria-hidden="true">›</span>
                      </button>
                    )}
                    {filtering && !allItems.some(matches) && <p className="card px-6 py-8 text-center text-ink-soft">{todoOnly ? '都完成了，可以安心出發 🎉' : '沒有符合的任務。'}</p>}
                    <SortableList ids={goalCards.map((card) => card.id)} onReorder={reorder} className="space-y-3">
                      {goalCards.map((card) => (
                        <TaskCard
                          key={card.id}
                          card={card}
                          matches={matches}
                          onEdit={() => setModal({ kind: 'edit', card })}
                          onDelete={() => setModal({ kind: 'delete', card })}
                          onError={setError}
                        />
                      ))}
                    </SortableList>
                    <button type="button" className="btn btn-secondary mt-4 w-full border-dashed" onClick={() => setModal({ kind: 'suggest' })}>
                      ✨ 依行程更新任務
                    </button>
                  </>
                )}
              </section>
            </div>
          )}
          <FinishTrip key={`finish-${goal.id}`} goal={goal} span={spans[goal.id]} finished={finished} onOpenMemory={() => onOpenMemory(goal.id)} />
        </>
      )}

      {modal?.kind === 'edit' && (!modal.card || editingCard) && <TaskCardModal goal={goal} card={editingCard} onClose={() => setModal(null)} />}
      {modal?.kind === 'suggest' && <SuggestTasksModal goal={goal} cards={goalCards} onClose={() => setModal(null)} />}
      {modal?.kind === 'delete' && editingCard && <DeleteCardModal card={editingCard} onClose={() => setModal(null)} />}
    </div>
  )
}
