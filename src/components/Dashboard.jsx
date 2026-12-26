import { lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { signOut } from '../services/auth.js'
import { addTransaction, subscribe } from '../services/fund.js'
import { skipPaydayMonth } from '../services/quickDeposits.js'
import { refreshDailyRates } from '../lib/currency.js'
import { formatMoney } from '../lib/format.js'
import { lastGoalId, personalBalances, summarize } from '../lib/fund.js'
import { milestonesOf } from '../lib/milestones.js'
import { isAdmin } from '../lib/permissions.js'
import { useOffline } from '../lib/offline.js'
import { nextQuip, quipContext } from '../lib/quips.js'
import { paydayReminder, templateRecord } from '../lib/quickDeposits.js'
import { useQuickSettings, useToday } from '../lib/useQuickSettings.js'
import { isStandalone } from '../lib/useInstallPrompt.js'
import { useFinishedTrips } from '../lib/useFinishedTrips.js'
import { isTripOver } from '../lib/departure.js'
import { useTripSettles } from '../lib/useTripSettles.js'
import { useTripSpans } from '../lib/useTripSpans.js'
import { storeExpenses } from '../services/expenses.js'
import { followItineraries, storeItineraries } from '../services/itinerary.js'
import { storeTaskCards } from '../services/tripTasks.js'
import { usePermissions } from '../lib/usePermissions.js'
import { usePresence } from '../lib/usePresence.js'
import { LoadingScreen } from './AuthScreens.jsx'
import AdvancePanel from './AdvancePanel.jsx'
import Avatar from './Avatar.jsx'
import BottomNav, { TABS } from './BottomNav.jsx'
import LazyPage from './LazyPage.jsx'
import TabPager from './TabPager.jsx'
import GoalList from './GoalList.jsx'
import InstallAppModal from './InstallAppModal.jsx'
import { MinusIcon, PlusIcon, SlidersIcon } from './Icons.jsx'
import MilestoneBadge from './MilestoneBadge.jsx'
import MilestonesModal from './MilestonesModal.jsx'
import OfflineBar from './OfflineBar.jsx'
import PaydayBanner from './PaydayBanner.jsx'
import PermissionsModal from './PermissionsModal.jsx'
import PraiseCard from './PraiseCard.jsx'
import PresenceBar from './PresenceBar.jsx'
import QuickSettingsModal from './QuickSettingsModal.jsx'
import RepayReminderModal from './RepayReminderModal.jsx'
import SettlePanel from './SettlePanel.jsx'
import TransactionList from './TransactionList.jsx'
import TransactionModal from './TransactionModal.jsx'
import TravelNow from './TravelNow.jsx'
import WhatsNewModal from './WhatsNewModal.jsx'
import WithdrawTeaseModal from './WithdrawTeaseModal.jsx'

// 主頁以外的分頁另外下載，打開網站時不用等；開場動畫收起後由 TabPager 在背景準備好
const TripTasks = lazy(() => import('./TripTasks.jsx'))
const CollectionCabinet = lazy(() => import('./CollectionCabinet.jsx'))
const TripMemories = lazy(() => import('./TripMemories.jsx'))
const ComingSoon = lazy(() => import('./ComingSoon.jsx'))

// 切回網站時，距離上次超過這麼久就重新存一次離線用的行程
const STORE_EVERY_MS = 10 * 60_000

export default function Dashboard({ user, role }) {
  const { offline } = useOffline()
  const { online, leave } = usePresence(user)
  const { can, partner } = usePermissions(role)
  const [editingPermissions, setEditingPermissions] = useState(false)
  const [fund, setFund] = useState(null)
  // 已經是伺服器的最新內容；剛打開時先顯示這台裝置上次存下的
  const [confirmed, setConfirmed] = useState(false)
  const [failed, setFailed] = useState(false)
  const [transactionType, setTransactionType] = useState(null)
  const [teasing, setTeasing] = useState(false)
  // 從誰的卡片點開里程碑圖鑑（'V' 或 'J'），沒開時為 null
  const [showMilestones, setShowMilestones] = useState(null)
  const [praise, setPraise] = useState(null) // 剛存入或取出的 { key, isWithdraw, icon, text }
  const closePraise = useCallback(() => setPraise(null), [])
  const [repaid, setRepaid] = useState(null) // 剛登記的還款 { amount, creditor, settled }
  const quickSettings = useQuickSettings(role)
  const today = useToday()
  const [editingQuick, setEditingQuick] = useState(false)
  const [showInstall, setShowInstall] = useState(false)
  // 底部導覽列的分頁，只切換主內容，不重新整理網頁
  const [tab, setTab] = useState('home')
  // 上一次切換的方向：1 往右（新頁從右側滑入）、-1 往左（從左側滑入）、0 第一次進入、null 拖曳切換（不播動畫）
  const [direction, setDirection] = useState(0)
  // 旅行頁選中的旅程；離開分頁再回來時保留
  const [tripGoalId, setTripGoalId] = useState(null)
  // 從主頁或旅行頁指定要看的明信片 { goalId, count }，count 改變時展開那一張
  const [memoryFocus, setMemoryFocus] = useState(null)
  // 從主頁的代墊提示按「還款」時，存入表單直接選好的目標
  const [repayGoalId, setRepayGoalId] = useState(null)
  // 從主頁或出發回憶打開旅程時換一個新的物件，讓旅行頁切到 view 那個分頁（旅行頁不會卸載，可能停在別的分頁）
  const [tripOpens, setTripOpens] = useState({ view: 'plan' })
  const indicatorRef = useRef(null)
  const pagerRef = useRef(null)
  const [installed] = useState(isStandalone)
  const [paydayBusy, setPaydayBusy] = useState(false)
  const [paydayError, setPaydayError] = useState('')

  useEffect(
    () =>
      subscribe(
        (data, isLatest) => {
          setFund(data)
          setConfirmed(isLatest)
        },
        (cause) => {
          console.error(cause)
          setFailed(true)
        },
      ),
    [],
  )
  // 進入網站時先在背景更新今日匯率；失敗不影響使用，打開換算視窗時會再試
  useEffect(() => {
    refreshDailyRates().catch((cause) => console.error('[匯率]', cause))
  }, [])
  // 連線時把所有旅程的行程與任務存在這台裝置，出門後沒有網路也能看
  const ready = confirmed && !offline
  useEffect(() => {
    if (!ready) return
    let last = 0
    const store = () => {
      if (document.hidden || Date.now() - last < STORE_EVERY_MS) return
      last = Date.now()
      Promise.all([storeItineraries(), storeTaskCards()]).catch((cause) => {
        last = 0
        console.error('[離線副本]', cause.code, cause.message)
      })
      // 分開存：旅費還沒開通時，不影響行程與任務
      storeExpenses().catch((cause) => console.error('[離線副本] 旅費', cause.code, cause.message))
    }
    store()
    document.addEventListener('visibilitychange', store)
    return () => document.removeEventListener('visibilitychange', store)
  }, [ready])
  // 收藏櫃是兩人一起解鎖的，出發回憶也由行程整理：打開這兩個分頁時即時跟上對方改的行程
  const following = ready && (tab === 'collection' || tab === 'memories')
  useEffect(() => {
    if (following) return followItineraries((cause) => console.error('[行程副本]', cause.code, cause.message))
  }, [following])
  // 打開出發回憶時先讀一次最新的旅費
  const remembering = ready && tab === 'memories'
  useEffect(() => {
    if (remembering) storeExpenses().catch((cause) => console.error('[出發回憶] 旅費', cause.code, cause.message))
  }, [remembering])
  const finished = useFinishedTrips()
  const spans = useTripSpans(fund?.goals)
  const settles = useTripSettles()
  const summary = useMemo(() => fund && summarize(fund.goals, fund.transactions), [fund])

  const balances = useMemo(() => fund && personalBalances(fund.goals, fund.transactions), [fund])

  const reminder = useMemo(
    () => (confirmed && can.deposit && !offline ? paydayReminder(quickSettings, role, fund.goals, fund.transactions, new Date(today)) : null),
    [fund, confirmed, can.deposit, offline, quickSettings, role, today],
  )

  const milestones = useMemo(() => fund && { V: milestonesOf('V', fund.transactions), J: milestonesOf('J', fund.transactions) }, [fund])

  // 表單送出時就固定了這個函式，所以 fund 是這筆紀錄寫入之前的資料
  function celebrate(record) {
    // 還款改用提醒對話框，請對方記得實際轉帳
    if (record.type === 'repay') {
      const owed = summary.debts[`${record.goalId}:${record.by}`]?.left ?? 0
      return setRepaid({ amount: record.amount, creditor: record.creditor, settled: record.amount >= owed })
    }
    const { icon, text } = nextQuip(quipContext({ ...fund, record, currentHour: new Date().getHours() }))
    setPraise({ key: Date.now(), isWithdraw: record.type === 'withdraw', icon, text })
  }

  // 發薪日橫幅：直接用主打模板存入，或本月先略過
  async function runPayday(action) {
    setPaydayBusy(true)
    setPaydayError('')
    try {
      await action()
    } catch (cause) {
      console.error(cause)
      setPaydayError(cause.code === 'permission-denied' ? '沒有儲存成功（permission-denied），請稍後再試。' : '沒有儲存成功，請確認網路後再試一次。')
    } finally {
      setPaydayBusy(false)
    }
  }

  const depositByTemplate = () =>
    runPayday(async () => {
      const record = templateRecord(reminder.template, fund.goals, role)
      await addTransaction(record)
      celebrate(record)
    })

  const skipPayday = () => runPayday(() => skipPaydayMonth(role, reminder.cycleKey))

  // via 為 'drag' 時是拖曳吸附切換：新頁面已經滑進畫面，不再播進場動畫，捲動位置由 TabPager 對齊
  function changeTab(next, via) {
    if (next === tab) return
    if (via === 'drag') {
      setDirection(null)
      setTab(next)
      return
    }
    // 點導覽列：舊頁面整頁滑出、新頁面從同一側滑入，完成後 TabPager 以 'drag' 回呼切換
    if (pagerRef.current) {
      pagerRef.current.slideTo(next)
      return
    }
    const prevTabIndex = TABS.findIndex(({ key }) => key === tab)
    const activeTabIndex = TABS.findIndex(({ key }) => key === next)
    setDirection(activeTabIndex > prevTabIndex ? 1 : -1)
    setTab(next)
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // 從主頁或出發回憶打開那趟旅程，view 為要看的分頁
  function openTrip(goalId, view = 'plan') {
    setTripGoalId(goalId)
    setTripOpens({ view })
    changeTab('tasks')
  }

  function openMemory(goalId) {
    setMemoryFocus((current) => (goalId ? { goalId, count: (current?.count ?? 0) + 1 } : null))
    changeTab('memories')
  }

  const goHome = () => changeTab('home')

  async function handleSignOut() {
    // 登出後就沒有權限寫入，所以先標記離線
    await leave()
    await signOut()
  }

  // 監聽一旦出錯就不會再更新，所以不繼續顯示可能過時的金額
  if (failed) {
    return (
      <div role="alert" className="p-10 text-center">
        <p className="text-ink-soft">讀不到基金資料，請重新整理再試一次。</p>
        <button type="button" className="btn btn-primary mt-6" onClick={() => window.location.reload()}>
          重新整理
        </button>
      </div>
    )
  }
  if (!fund) {
    if (!offline) return <LoadingScreen />
    return (
      <p role="status" className="p-10 text-center text-ink-soft">
        目前離線，這台裝置還沒有存下資料。連上網路後會自動讀取。
      </p>
    )
  }

  // 分頁內容；TabPager 會畫出目前分頁，拖曳時另外畫出左右相鄰的分頁
  const renderPage = (key) =>
    key !== 'home' ? (
      <LazyPage>
        {key === 'tasks' ? (
          <TripTasks role={role} can={can} goals={fund.goals} spans={spans} finished={finished} chosenGoalId={tripGoalId} opens={tripOpens} onChoose={setTripGoalId} onOpenMemory={openMemory} onGoHome={goHome} />
        ) : key === 'collection' ? (
          <CollectionCabinet goals={fund.goals} spans={spans} finished={finished} role={role} active={tab === 'collection'} onOpenMemory={openMemory} onOpenTrip={openTrip} />
        ) : key === 'memories' ? (
          <TripMemories
            goals={fund.goals}
            transactions={fund.transactions}
            summary={summary}
            spans={spans}
            finished={finished}
            role={role}
            can={can}
            focus={memoryFocus}
            onOpenTrip={openTrip}
            onGoHome={goHome}
          />
        ) : (
          <ComingSoon tab={key} onGoHome={goHome} />
        )}
      </LazyPage>
    ) : (
      <>
        <header className="pt-4 pb-8 text-center sm:pb-10">
          <h1 className="font-display text-4xl text-rose-deeper sm:text-6xl">V&J的旅遊基金</h1>
        </header>

        <TravelNow goals={fund.goals} spans={spans} finished={finished} onOpen={openTrip} />

        <div className="space-y-10">
          <section aria-label="基金總覽" className="space-y-3 sm:space-y-4">
            <div className="mx-auto w-full rounded-3xl border border-gold-light/60 bg-linear-to-br from-blush-100 to-blush-50 px-5 py-8 text-center shadow-card sm:py-10">
              <h2 className="font-medium text-ink-soft">目前總金額</h2>
              <p className="mt-2 text-4xl font-bold tracking-tight text-rose-deeper tabular-nums sm:text-5xl">{formatMoney(summary.total)}</p>
              {(can.deposit || can.withdraw) && (
                <div className="mx-auto mt-7 flex max-w-sm gap-3">
                  {can.deposit && (
                    <button type="button" className="btn btn-primary min-h-12 flex-1" disabled={offline} onClick={() => setTransactionType('deposit')}>
                      <PlusIcon />
                      存入
                    </button>
                  )}
                  {can.withdraw && (
                    <button type="button" className="btn btn-secondary min-h-12 flex-1" disabled={offline} onClick={() => setTeasing(true)}>
                      <MinusIcon />
                      取出
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="mx-auto grid w-full grid-cols-2 gap-3 sm:gap-4">
              {['V', 'J'].map((person) => (
                <div key={person} className="card flex min-w-0 flex-col items-center gap-2 px-2 py-5 text-center sm:flex-row sm:gap-4 sm:px-7 sm:text-left">
                  <Avatar role={person} />
                  <div className="min-w-0 max-w-full">
                    <h3 className="text-sm text-ink-soft">{person} 累積存入金額</h3>
                    <p className="text-xl font-bold tabular-nums sm:text-3xl">{formatMoney(summary.deposits[person])}</p>
                    <p className="mt-1 text-xs text-ink-soft tabular-nums sm:text-sm">目前餘額 {formatMoney(balances[person])}</p>
                    <MilestoneBadge person={person} milestones={milestones[person]} onClick={() => setShowMilestones(person)} />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="min-w-0">
            <PaydayBanner reminder={reminder} busy={paydayBusy} error={paydayError} onDeposit={depositByTemplate} onSkip={skipPayday} />
            <AdvancePanel
              goals={fund.goals}
              transactions={fund.transactions}
              debts={summary.debts}
              role={role}
              canRepay={!offline}
              onRepay={(goalId) => {
                setRepayGoalId(goalId)
                setTransactionType('deposit')
              }}
              onOpenMemory={openMemory}
            />
            <SettlePanel
              trips={fund.goals.filter(({ id }) => settles[id] && isTripOver(spans[id], finished && id in finished)).map((goal) => ({ goal, settle: settles[goal.id] }))}
              onOpen={(goalId) => (finished && goalId in finished ? openMemory(goalId) : openTrip(goalId, 'expenses'))}
            />
            <div className="grid grid-cols-1 items-start gap-10 *:min-w-0 lg:grid-cols-2 lg:gap-6">
              <GoalList goals={fund.goals} transactions={fund.transactions} summary={summary} role={role} can={can} spans={spans} />
              <TransactionList goals={fund.goals} transactions={fund.transactions} role={role} can={can} canDelete={can.deleteTransactions} canMove={isAdmin(role)} />
            </div>
          </div>
        </div>
      </>
    )

  return (
    // 底部預留導覽列＋安全區域的高度，最後一張卡片不會被導覽列蓋住
    <div className="mx-auto w-full max-w-5xl px-4 pb-[calc(8rem+env(safe-area-inset-bottom))] sm:px-6">
      {/* 整排靠右：在線狀態、功能按鈕與登出，窄螢幕（約 375px）也維持單行 */}
      <div className="flex w-full min-w-0 flex-nowrap items-center justify-end gap-2 pt-4 whitespace-nowrap sm:gap-3">
        <PresenceBar role={role} online={online} />
        {/* 按鈕文字左右有內距，往右推出同樣的距離，讓「登出」的字與下方卡片右緣切齊 */}
        <div className="-mr-2 flex shrink-0 items-center sm:-mr-3">
        {!installed && (
          <button type="button" className="btn shrink-0 px-2 text-sm whitespace-nowrap text-rose-deep hover:bg-blush-50 sm:px-3" onClick={() => setShowInstall(true)}>
            <span aria-hidden="true">📲</span>
            <span className="sr-only sm:not-sr-only">安裝成手機 App</span>
          </button>
        )}
        {isAdmin(role) && (
          <button
            type="button"
            className="btn shrink-0 px-2 text-sm whitespace-nowrap text-rose-deep hover:bg-blush-50 sm:px-3"
            onClick={() => setEditingPermissions(true)}
          >
            <SlidersIcon />
            <span className="sr-only sm:not-sr-only">權限設定</span>
          </button>
        )}
        <button type="button" className="btn shrink-0 px-2 text-sm whitespace-nowrap text-rose-deep hover:bg-blush-50 sm:px-3" disabled={offline} title={offline ? '離線時登出會無法再登入，連上網路後再登出' : undefined} onClick={handleSignOut}>
          登出
        </button>
        </div>
      </div>

      <OfflineBar />

      <TabPager ref={pagerRef} active={tab} direction={direction} onSwitch={changeTab} renderPage={renderPage} indicatorRef={indicatorRef} />

      <BottomNav
        active={tab}
        onChange={changeTab}
        indicatorRef={indicatorRef}
        onPreviewStart={() => pagerRef.current?.beginPreview() ?? false}
        onPreview={(progress) => pagerRef.current?.preview(progress)}
        onPreviewEnd={(to) => pagerRef.current?.endPreview(to)}
      />
      <WhatsNewModal />
      <div role="status">{praise && <PraiseCard key={praise.key} isWithdraw={praise.isWithdraw} icon={praise.icon} text={praise.text} onClose={closePraise} />}</div>
      {repaid && <RepayReminderModal {...repaid} onClose={() => setRepaid(null)} />}
      {showMilestones && (
        <MilestonesModal person={showMilestones} milestones={milestones} goals={fund.goals} transactions={fund.transactions} onClose={() => setShowMilestones(null)} />
      )}
      {showInstall && <InstallAppModal onClose={() => setShowInstall(false)} />}
      {editingQuick && <QuickSettingsModal role={role} settings={quickSettings} goals={fund.goals} onClose={() => setEditingQuick(false)} />}
      {editingPermissions && <PermissionsModal permissions={partner} onClose={() => setEditingPermissions(false)} />}
      {can.withdraw && teasing && (
        <WithdrawTeaseModal
          total={summary.total}
          onClose={() => setTeasing(false)}
          onWithdraw={() => {
            setTeasing(false)
            setTransactionType('withdraw')
          }}
        />
      )}
      {/* 還款不受「存入」開關限制：關閉時從代墊區打開只能還款的表單 */}
      {(can[transactionType] || (transactionType === 'deposit' && repayGoalId)) && (
        <TransactionModal
          type={transactionType}
          repayOnly={!can[transactionType]}
          role={role}
          goals={fund.goals}
          summary={summary}
          templates={quickSettings.templates}
          initialGoalId={repayGoalId ?? (transactionType === 'deposit' ? lastGoalId(fund.goals, fund.transactions, role) : '')}
          initialMode={repayGoalId ? 'repay' : 'normal'}
          onEditTemplates={() => setEditingQuick(true)}
          onSaved={celebrate}
          onClose={() => {
            setTransactionType(null)
            setRepayGoalId(null)
          }}
        />
      )}
    </div>
  )
}
