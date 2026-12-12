import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { signOut } from '../services/auth.js'
import { addTransaction, subscribe } from '../services/fund.js'
import { skipPaydayMonth } from '../services/quickDeposits.js'
import { refreshDailyRates } from '../lib/currency.js'
import { formatMoney } from '../lib/format.js'
import { personalBalances, summarize } from '../lib/fund.js'
import { milestonesOf } from '../lib/milestones.js'
import { isAdmin } from '../lib/permissions.js'
import { nextQuip, quipContext } from '../lib/quips.js'
import { paydayReminder, templateRecord } from '../lib/quickDeposits.js'
import { useQuickSettings, useToday } from '../lib/useQuickSettings.js'
import { isStandalone } from '../lib/useInstallPrompt.js'
import { usePermissions } from '../lib/usePermissions.js'
import { usePresence } from '../lib/usePresence.js'
import Avatar from './Avatar.jsx'
import BottomNav, { TABS } from './BottomNav.jsx'
import ComingSoon from './ComingSoon.jsx'
import TripTasks from './TripTasks.jsx'
import GoalList from './GoalList.jsx'
import InstallAppModal from './InstallAppModal.jsx'
import { MinusIcon, PlusIcon, SlidersIcon } from './Icons.jsx'
import MilestoneBadge from './MilestoneBadge.jsx'
import MilestonesModal from './MilestonesModal.jsx'
import PaydayBanner from './PaydayBanner.jsx'
import PermissionsModal from './PermissionsModal.jsx'
import PraiseCard from './PraiseCard.jsx'
import PresenceBar from './PresenceBar.jsx'
import QuickSettingsModal from './QuickSettingsModal.jsx'
import RepayReminderModal from './RepayReminderModal.jsx'
import TransactionList from './TransactionList.jsx'
import TransactionModal from './TransactionModal.jsx'
import WhatsNewModal from './WhatsNewModal.jsx'
import WithdrawTeaseModal from './WithdrawTeaseModal.jsx'

export default function Dashboard({ user, role }) {
  const { online, leave } = usePresence(user)
  const { can, partner } = usePermissions(role)
  const [editingPermissions, setEditingPermissions] = useState(false)
  const [fund, setFund] = useState(null)
  const [failed, setFailed] = useState(false)
  const [transactionType, setTransactionType] = useState(null)
  const [teasing, setTeasing] = useState(false)
  const [showMilestones, setShowMilestones] = useState(false)
  const [praise, setPraise] = useState(null) // 剛存入或取出的 { key, isWithdraw, icon, text }
  const closePraise = useCallback(() => setPraise(null), [])
  const [repaid, setRepaid] = useState(null) // 剛登記的還款 { amount, creditor, settled }
  const quickSettings = useQuickSettings(role)
  const today = useToday()
  const [editingQuick, setEditingQuick] = useState(false)
  const [showInstall, setShowInstall] = useState(false)
  // 底部導覽列的分頁，只切換主內容，不重新整理網頁
  const [tab, setTab] = useState('home')
  // 上一次切換的方向：1 往右（新頁從右側滑入）、-1 往左（從左側滑入）、0 第一次進入
  const [direction, setDirection] = useState(0)
  const swipe = useRef(null)
  const [installed] = useState(isStandalone)
  const [paydayBusy, setPaydayBusy] = useState(false)
  const [paydayError, setPaydayError] = useState('')

  useEffect(
    () =>
      subscribe(setFund, (cause) => {
        console.error(cause)
        setFailed(true)
      }),
    [],
  )
  // 進入網站時先在背景更新今日匯率；失敗不影響使用，打開換算視窗時會再試
  useEffect(() => {
    refreshDailyRates().catch((cause) => console.error('[匯率]', cause))
  }, [])
  const summary = useMemo(() => fund && summarize(fund.goals, fund.transactions), [fund])

  const balances = useMemo(() => fund && personalBalances(fund.goals, fund.transactions), [fund])

  const reminder = useMemo(
    () => (fund && can.deposit ? paydayReminder(quickSettings, role, fund.goals, fund.transactions, new Date(today)) : null),
    [fund, can.deposit, quickSettings, role, today],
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

  function changeTab(next) {
    if (next === tab) return
    const prevTabIndex = TABS.findIndex(({ key }) => key === tab)
    const activeTabIndex = TABS.findIndex(({ key }) => key === next)
    setDirection(activeTabIndex > prevTabIndex ? 1 : -1)
    setTab(next)
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // 手機左右滑動切換分頁：手指往左滑到右邊的分頁、往右滑到左邊的分頁
  function handleTouchStart(event) {
    const touch = event.touches[0]
    // 多指、彈窗、輸入框、地圖、拖曳把手與可橫向捲動的區域不攔截；螢幕邊緣留給瀏覽器的返回手勢
    const skip =
      event.touches.length > 1 ||
      touch.clientX < 20 ||
      touch.clientX > window.innerWidth - 20 ||
      event.target.closest('[data-no-swipe], dialog, input, textarea, select, [contenteditable="true"], [aria-roledescription="sortable"], .touch-none')
    swipe.current = skip ? null : { x: touch.clientX, y: touch.clientY }
  }
  function handleTouchEnd(event) {
    const start = swipe.current
    swipe.current = null
    if (!start) return
    const touch = event.changedTouches[0]
    const deltaX = touch.clientX - start.x
    const deltaY = touch.clientY - start.y
    if (Math.abs(deltaX) <= 55 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.5) return
    const index = TABS.findIndex(({ key }) => key === tab)
    const next = TABS[index + (deltaX < 0 ? 1 : -1)]
    if (next) changeTab(next.key)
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
    return (
      <p role="status" className="p-10 text-center text-ink-soft">
        讀取中…
      </p>
    )
  }

  return (
    // 底部預留導覽列＋安全區域的高度，最後一張卡片不會被導覽列蓋住
    <div className="mx-auto w-full max-w-5xl px-4 pb-32 sm:px-6">
      {/* 窄螢幕（約 375px）也維持單行：左邊兩人的在線狀態，右邊功能按鈕 */}
      <div className="flex w-full min-w-0 flex-nowrap items-center justify-between gap-1.5 pt-4 sm:justify-end sm:gap-1">
        <PresenceBar role={role} online={online} />
        <div className="flex shrink-0 items-center">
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
        <button type="button" className="btn shrink-0 px-2 text-sm whitespace-nowrap text-rose-deep hover:bg-blush-50 sm:px-3" onClick={handleSignOut}>
          登出
        </button>
        </div>
      </div>

      <main
        key={tab}
        className={`w-full min-w-0 ${direction > 0 ? 'animate-tab-from-right' : direction < 0 ? 'animate-tab-from-left' : 'animate-tab-in'}`}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={() => (swipe.current = null)}
      >
        {tab === 'tasks' ? (
          <TripTasks goals={fund.goals} onGoHome={goHome} />
        ) : tab !== 'home' ? (
          <ComingSoon tab={tab} onGoHome={goHome} />
        ) : (
          <>
            <header className="pt-4 pb-8 text-center sm:pb-10">
              <h1 className="font-display text-4xl text-rose-deeper sm:text-6xl">V&J的旅遊基金</h1>
            </header>

            <div className="space-y-10">
              <section aria-label="基金總覽" className="space-y-3 sm:space-y-4">
                <div className="mx-auto w-full rounded-3xl border border-gold-light/60 bg-linear-to-br from-blush-100 to-blush-50 px-5 py-8 text-center shadow-card sm:py-10">
                  <h2 className="font-medium text-ink-soft">目前總金額</h2>
                  <p className="mt-2 text-4xl font-bold tracking-tight text-rose-deeper tabular-nums sm:text-5xl">{formatMoney(summary.total)}</p>
                  {(can.deposit || can.withdraw) && (
                    <div className="mx-auto mt-7 flex max-w-sm gap-3">
                      {can.deposit && (
                        <button type="button" className="btn btn-primary min-h-12 flex-1" onClick={() => setTransactionType('deposit')}>
                          <PlusIcon />
                          存入
                        </button>
                      )}
                      {can.withdraw && (
                        <button type="button" className="btn btn-secondary min-h-12 flex-1" onClick={() => setTeasing(true)}>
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
                        <MilestoneBadge person={person} milestones={milestones[person]} onClick={() => setShowMilestones(true)} />
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <div className="min-w-0">
                <PaydayBanner reminder={reminder} busy={paydayBusy} error={paydayError} onDeposit={depositByTemplate} onSkip={skipPayday} />
                <div className="grid grid-cols-1 items-start gap-10 *:min-w-0 lg:grid-cols-2 lg:gap-6">
                  <GoalList goals={fund.goals} transactions={fund.transactions} summary={summary} role={role} can={can} />
                  <TransactionList goals={fund.goals} transactions={fund.transactions} canDelete={can.deleteTransactions} canMove={isAdmin(role)} />
                </div>
              </div>
            </div>
          </>
        )}
      </main>

      <BottomNav active={tab} onChange={changeTab} />
      <WhatsNewModal />
      <div role="status">{praise && <PraiseCard key={praise.key} isWithdraw={praise.isWithdraw} icon={praise.icon} text={praise.text} onClose={closePraise} />}</div>
      {repaid && <RepayReminderModal {...repaid} onClose={() => setRepaid(null)} />}
      {showMilestones && <MilestonesModal milestones={milestones} goals={fund.goals} transactions={fund.transactions} onClose={() => setShowMilestones(false)} />}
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
      {can[transactionType] && (
        <TransactionModal
          type={transactionType}
          role={role}
          goals={fund.goals}
          summary={summary}
          templates={quickSettings.templates}
          onEditTemplates={() => setEditingQuick(true)}
          onSaved={celebrate}
          onClose={() => setTransactionType(null)}
        />
      )}
    </div>
  )
}
