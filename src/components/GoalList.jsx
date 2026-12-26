import { useState } from 'react'
import { reorderGoals, setSubItemPaid } from '../services/fund.js'
import { formatMoney } from '../lib/format.js'
import { usePaidHint } from '../lib/usePaidHint.js'
import { budgetProgress, earmarksOf, goalShares, isCompleted, repaymentsOf, tripIdOf } from '../lib/fund.js'
import { isAdmin } from '../lib/permissions.js'
import { PencilIcon, PlusIcon, SlidersIcon, TrashIcon } from './Icons.jsx'
import BudgetModal from './BudgetModal.jsx'
import CompleteGoalModal from './CompleteGoalModal.jsx'
import { CountryTag } from './CountryFlagBadge.jsx'
import CountryModal from './CountryModal.jsx'
import CurrencyModal from './CurrencyModal.jsx'
import DeleteGoalModal from './DeleteGoalModal.jsx'
import GoalModal from './GoalModal.jsx'
import { BudgetRows, StageMessage } from './GoalProgress.jsx'
import { CountdownTag, NotesButton } from './GoalTags.jsx'
import NotesModal from './NotesModal.jsx'
import PostcardItem from './PostcardItem.jsx'
import SortableList, { useSortableItem } from './SortableList.jsx'

// onEdit、onBudget、onTogglePaid、onDelete、onComplete 為 undefined 時，代表沒有該權限，不顯示對應按鈕
function GoalItem({ goal, span, balance, shares, earmarks, repayments, onEdit, onBudget, onTogglePaid, onHintSeen, onNotes, onDelete, onComplete }) {
  const { itemProps, handle, isDragging } = useSortableItem({ id: goal.id, name: goal.name, disabled: !onEdit })
  const percent = Math.max(0, Math.floor((balance / goal.targetAmount) * 100))
  const remaining = goal.targetAmount - balance
  const progress = budgetProgress(goal.subItems, shares, earmarks)

  return (
    <li
      {...itemProps}
      className={`card relative py-4 pr-5 ${onEdit ? 'pl-2' : 'pl-5'} ${isDragging ? 'z-10 shadow-lift' : ''}`}
    >
      <div className="flex items-center">
        {handle}
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <h3 className="max-w-full truncate text-lg font-bold">{goal.name}</h3>
          {/* 國旗與出發倒數放得下就同一行，放不下時倒數換到下一行，國家與城市不會被擠掉 */}
          {(goal.countryCode || goal.departureDate || span) && (
            <span className="inline-flex max-w-full min-w-0 flex-wrap items-center gap-1.5">
              <CountryTag code={goal.countryCode} cities={goal.cities} />
              <CountdownTag goal={goal} span={span} />
            </span>
          )}
          {goal.notes && <NotesButton goal={goal} onClick={onNotes} />}
        </div>
        <div className="-mr-3 flex shrink-0">
          {onEdit && (
            <button type="button" className="btn-icon" aria-label={`編輯${goal.name}`} onClick={onEdit}>
              <PencilIcon />
            </button>
          )}
          {onDelete && (
            <button type="button" className="btn-icon" aria-label={`刪除${goal.name}`} onClick={onDelete}>
              <TrashIcon />
            </button>
          )}
        </div>
      </div>
      <div className={`mt-1 ${onEdit ? 'pl-3' : ''}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 tabular-nums">
          <p>
            <span className="font-bold text-rose-deep">{formatMoney(balance)}</span>
            <span className="text-sm text-ink-soft"> / {formatMoney(goal.targetAmount)}</span>
          </p>
          <p className="text-sm font-medium text-gold">{percent}%</p>
        </div>
        <div
          role="progressbar"
          aria-label={`${goal.name}進度`}
          aria-valuenow={Math.min(percent, 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mt-2 h-2.5 overflow-hidden rounded-full bg-blush-100"
        >
          <div
            className="h-full rounded-full bg-linear-to-r from-blush-300 to-gold transition-[width] duration-500"
            style={{ width: `${Math.min(percent, 100)}%` }}
          />
        </div>
        <BudgetRows items={progress.items} repayments={repayments} onTogglePaid={onTogglePaid} onHintSeen={onHintSeen} />
        <div className="mt-2 flex items-end gap-2">
          <p className="min-w-0 flex-1 py-1.5 text-sm leading-relaxed text-balance break-words text-ink-soft">
            <StageMessage progress={progress} remaining={remaining} />
          </p>
          {onBudget && (
            <button
              type="button"
              className="-mr-2 inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full px-2 text-xs text-ink-soft transition-colors hover:bg-blush-50 hover:text-rose-deep [&_svg]:size-3.5"
              onClick={onBudget}
            >
              <SlidersIcon />
              預算明細設定
            </button>
          )}
        </div>
        {onComplete && remaining <= 0 && (
          <button
            type="button"
            className="btn mt-3 w-full border-2 border-gold-light bg-linear-to-r from-blush-100 to-blush-200 text-rose-deeper shadow-card hover:border-gold"
            onClick={onComplete}
          >
            完成出發 ✈️
          </button>
        )}
      </div>
    </li>
  )
}

export default function GoalList({ goals, transactions, summary, role, can, spans, onOpenTrip }) {
  const { goalBalances, total } = summary
  const canEdit = can.editGoals
  const canDelete = can.deleteGoals
  const active = goals.filter((goal) => !isCompleted(goal))
  const completed = goals.filter(isCompleted).sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))
  const [modal, setModal] = useState(null)
  const [error, setError] = useState('')
  const paidHint = usePaidHint()
  // 提示只放在第一張有內項、但還沒標記過的卡片
  const hintGoal = canEdit && paidHint.visible && active.find(({ subItems }) => subItems.length > 0 && !subItems.some((item) => item.isPaid))
  const ids = active.map((goal) => goal.id)
  const close = () => setModal(null)
  const debtsOf = (goal) => Object.values(summary.debts).filter(({ goalId, left }) => goalId === goal.id && left > 0)
  // 出發當時的內項進度：先不計結算，否則累積金額會是 0
  function departedItems(goal) {
    const saved = transactions.filter((item) => item.type !== 'trip')
    return budgetProgress(goal.subItems, goalShares(goal.id, saved), earmarksOf(goal.id, saved)).items
  }
  // 查看筆記時顯示最新內容，對方剛儲存的也看得到
  const notesGoal = modal?.kind === 'notes' && goals.find((goal) => goal.id === modal.goal.id)

  function handleReorder(nextIds) {
    setError('')
    reorderGoals(nextIds).catch((cause) => {
      console.error(cause)
      setError('新順序沒有儲存成功，請再拖曳一次。')
    })
  }

  function handleTogglePaid(goal, item) {
    setError('')
    paidHint.dismiss()
    setSubItemPaid(goal, item.id, !item.isPaid).catch((cause) => {
      console.error(cause)
      setError(`「${item.name}」的已訂狀態沒有儲存成功，請再點一次。`)
    })
  }

  return (
    <section aria-labelledby="goals-title">
      <div className="mb-4 flex min-h-11 items-center justify-between">
        <h2 id="goals-title" className="shrink-0 text-xl font-bold whitespace-nowrap">
          旅遊目標
        </h2>
        <div className="flex min-w-0 items-center gap-1">
          <button
            type="button"
            aria-label="匯率換算"
            className="btn shrink-0 gap-1 px-2.5 text-sm whitespace-nowrap text-ink-soft hover:bg-blush-50 hover:text-rose-deep"
            onClick={() => setModal({ kind: 'currency' })}
          >
            <span className="whitespace-nowrap">
              匯率<span className="hidden sm:inline">換算</span>
            </span>
            <span aria-hidden="true" className="shrink-0 leading-none">
              💱
            </span>
          </button>
          {canEdit && (
            <button type="button" className="btn btn-secondary shrink-0 px-3.5 whitespace-nowrap sm:px-4" onClick={() => setModal({ kind: 'edit' })}>
              <PlusIcon />
              新增目標
            </button>
          )}
        </div>
      </div>
      <p role="alert" className="mb-3 text-sm font-medium text-rose-deep empty:hidden">
        {error}
      </p>
      {active.length === 0 ? (
        <p className="card px-6 py-10 text-center text-ink-soft">{canEdit ? '還沒有進行中的目標，新增一個想一起去的地方吧。' : '還沒有進行中的目標。'}</p>
      ) : (
        <SortableList ids={ids} onReorder={handleReorder} className="space-y-3">
          {active.map((goal) => (
            <GoalItem
              key={goal.id}
              goal={goal}
              span={spans[goal.id]}
              balance={goalBalances[goal.id]}
              shares={goalShares(goal.id, transactions)}
              earmarks={earmarksOf(goal.id, transactions)}
              repayments={repaymentsOf(goal.id, transactions)}
              onEdit={canEdit ? () => setModal({ kind: 'edit', goal }) : undefined}
              onBudget={canEdit ? () => setModal({ kind: 'budget', goal }) : undefined}
              onTogglePaid={canEdit ? (item) => handleTogglePaid(goal, item) : undefined}
              onHintSeen={goal.id === hintGoal?.id ? paidHint.dismiss : undefined}
              onNotes={() => setModal({ kind: 'notes', goal })}
              onDelete={canDelete ? () => setModal({ kind: 'delete', goal }) : undefined}
              onComplete={can.withdraw ? () => setModal({ kind: 'complete', goal }) : undefined}
            />
          ))}
        </SortableList>
      )}
      {completed.length > 0 && (
        <section aria-labelledby="memories-title" className="mt-8 rounded-3xl bg-blush-50/70 p-3 sm:p-4">
          <h3 id="memories-title" className="px-2 font-medium text-gold">
            已出發回憶區
          </h3>
          <p className="mb-3 px-2 text-sm text-ink-soft">一起走過的 {completed.length} 趟旅程</p>
          <ul className="space-y-3">
            {completed.map((goal) => (
              <PostcardItem
                key={goal.id}
                goal={goal}
                role={role}
                settledAmount={transactions.find((item) => item.id === tripIdOf(goal.id))?.amount}
                items={departedItems(goal)}
                repayments={repaymentsOf(goal.id, transactions)}
                debts={debtsOf(goal)}
                onOpenTrip={() => onOpenTrip(goal.id)}
                onDelete={canDelete ? () => setModal({ kind: 'delete', goal }) : undefined}
                onCountry={canEdit ? () => setModal({ kind: 'country', goal }) : undefined}
              />
            ))}
          </ul>
        </section>
      )}
      {modal?.kind === 'currency' && <CurrencyModal onClose={close} />}
      {notesGoal && <NotesModal goal={notesGoal} canEdit={canEdit && !isCompleted(notesGoal)} onClose={close} />}
      {can.withdraw && modal?.kind === 'complete' && (
        <CompleteGoalModal goal={modal.goal} debts={debtsOf(modal.goal)} balance={goalBalances[modal.goal.id] ?? 0} total={total} role={role} onClose={close} />
      )}
      {canEdit && modal?.kind === 'edit' && <GoalModal goal={modal.goal} repayments={modal.goal && repaymentsOf(modal.goal.id, transactions)} onClose={close} />}
      {canEdit && modal?.kind === 'budget' && <BudgetModal goal={modal.goal} repayments={repaymentsOf(modal.goal.id, transactions)} onClose={close} />}
      {canEdit && modal?.kind === 'country' && <CountryModal goal={modal.goal} onClose={close} />}
      {canDelete && modal?.kind === 'delete' && (
        <DeleteGoalModal
          goal={modal.goal}
          balance={goalBalances[modal.goal.id] ?? 0}
          debts={debtsOf(modal.goal)}
          linkedCount={transactions.filter((item) => item.goalId === modal.goal.id).length}
          canMove={isAdmin(role)}
          onClose={close}
        />
      )}
    </section>
  )
}
