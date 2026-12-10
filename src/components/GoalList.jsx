import { useId, useState } from 'react'
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { reorderGoals, updateSubItems } from '../services/fund.js'
import { formatMoney } from '../lib/format.js'
import { MAX_SUB_ITEMS, isCompleted, removeSubItem, tripIdOf, upsertSubItem } from '../lib/fund.js'
import { ChevronDownIcon, GripIcon, PencilIcon, PlusIcon, TrashIcon } from './Icons.jsx'
import CompleteGoalModal from './CompleteGoalModal.jsx'
import CompletedGoalItem from './CompletedGoalItem.jsx'
import DeleteGoalModal from './DeleteGoalModal.jsx'
import GoalModal from './GoalModal.jsx'
import SubItems from './SubItems.jsx'

const verticalOnly = ({ transform }) => ({ ...transform, x: 0 })

const budgetButton = 'inline-flex min-h-10 items-center gap-1 rounded-full px-3 text-sm font-medium transition-colors [&_svg]:size-4'

// 卡片底部的預算明細，可展開並直接修改內項；沒有編輯權限時只能查看。
function GoalBudget({ goal, canEdit }) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState(null)
  const panelId = useId()
  const { id, subItems } = goal

  if (!canEdit && subItems.length === 0) return null

  function toggle() {
    setOpen(!open)
    setMode(null)
  }

  function startAdding() {
    setOpen(true)
    setMode({ kind: 'add' })
  }

  return (
    <div className="mt-2">
      <div className="-mx-3 flex flex-wrap items-center justify-between">
        <button type="button" className={`${budgetButton} text-ink-soft hover:bg-blush-50`} aria-expanded={open} aria-controls={panelId} onClick={toggle}>
          預算明細 ({subItems.length}項)
          <span className={`transition-transform ${open ? 'rotate-180' : ''}`}>
            <ChevronDownIcon />
          </span>
        </button>
        {canEdit && !open && subItems.length < MAX_SUB_ITEMS && (
          <button type="button" className={`${budgetButton} text-rose-deep hover:bg-blush-50`} onClick={startAdding}>
            <PlusIcon />
            新增內項
          </button>
        )}
      </div>
      <div id={panelId} className="mt-1" hidden={!open}>
        {open && (
          <SubItems
            items={subItems}
            mode={mode}
            onModeChange={setMode}
            onSave={canEdit ? (item) => updateSubItems(id, (items) => upsertSubItem(items, item)) : undefined}
            onRemove={canEdit ? (itemId) => updateSubItems(id, (items) => removeSubItem(items, itemId)) : undefined}
          />
        )}
      </div>
    </div>
  )
}

// onEdit、onDelete、onComplete 為 undefined 時，代表沒有該權限，不顯示對應按鈕
function GoalItem({ goal, balance, onEdit, onDelete, onComplete }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: goal.id, disabled: !onEdit })
  const percent = Math.max(0, Math.floor((balance / goal.targetAmount) * 100))
  const remaining = goal.targetAmount - balance

  return (
    <li
      ref={setNodeRef}
      style={{ transform: transform ? `translate3d(0, ${transform.y}px, 0)` : undefined, transition }}
      className={`card relative py-4 pr-5 ${onEdit ? 'pl-2' : 'pl-5'} ${isDragging ? 'z-10 shadow-lift' : ''}`}
    >
      <div className="flex items-center">
        {onEdit && (
          <button
            ref={setActivatorNodeRef}
            type="button"
            className="btn-icon cursor-grab touch-none active:cursor-grabbing"
            {...attributes}
            {...listeners}
            aria-label={`拖曳排序：${goal.name}`}
          >
            <GripIcon />
          </button>
        )}
        <h3 className="min-w-0 flex-1 truncate text-lg font-bold">{goal.name}</h3>
        <div className="-mr-3 flex">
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
        <p className="mt-2 text-sm text-ink-soft">{remaining > 0 ? `還差 ${formatMoney(remaining)}` : '存到了，可以出發囉！'}</p>
        {onComplete && remaining <= 0 && (
          <button
            type="button"
            className="btn mt-3 w-full border-2 border-gold-light bg-linear-to-r from-blush-100 to-blush-200 text-rose-deeper shadow-card hover:border-gold"
            onClick={onComplete}
          >
            完成出發 ✈️
          </button>
        )}
        <GoalBudget goal={goal} canEdit={Boolean(onEdit)} />
      </div>
    </li>
  )
}

export default function GoalList({ goals, transactions, summary, role, can }) {
  const { goalBalances, total } = summary
  const canEdit = can.editGoals
  const canDelete = can.deleteGoals
  const active = goals.filter((goal) => !isCompleted(goal))
  const completed = goals.filter(isCompleted).sort((a, b) => b.completedAt - a.completedAt)
  const [modal, setModal] = useState(null)
  const [error, setError] = useState('')
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const ids = active.map((goal) => goal.id)
  const close = () => setModal(null)

  function handleDragEnd({ active, over }) {
    if (!over || active.id === over.id) return
    setError('')
    reorderGoals(arrayMove(ids, ids.indexOf(active.id), ids.indexOf(over.id))).catch((cause) => {
      console.error(cause)
      setError('新順序沒有儲存成功，請再拖曳一次。')
    })
  }

  return (
    <section aria-labelledby="goals-title">
      <div className="mb-4 flex min-h-11 items-center justify-between">
        <h2 id="goals-title" className="text-xl font-bold">
          旅遊目標
        </h2>
        {canEdit && (
          <button type="button" className="btn btn-secondary" onClick={() => setModal({ kind: 'edit' })}>
            <PlusIcon />
            新增目標
          </button>
        )}
      </div>
      <p role="alert" className="mb-3 text-sm font-medium text-rose-deep empty:hidden">
        {error}
      </p>
      {active.length === 0 ? (
        <p className="card px-6 py-10 text-center text-ink-soft">{canEdit ? '還沒有進行中的目標，新增一個想一起去的地方吧。' : '還沒有進行中的目標。'}</p>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[verticalOnly]} onDragEnd={handleDragEnd}>
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <ul className="space-y-3">
              {active.map((goal) => (
                <GoalItem
                  key={goal.id}
                  goal={goal}
                  balance={goalBalances[goal.id]}
                  onEdit={canEdit ? () => setModal({ kind: 'edit', goal }) : undefined}
                  onDelete={canDelete ? () => setModal({ kind: 'delete', goal }) : undefined}
                  onComplete={can.withdraw ? () => setModal({ kind: 'complete', goal }) : undefined}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}
      {completed.length > 0 && (
        <>
          <p className="mt-8 mb-3 font-medium text-ink-soft">已完成的旅程</p>
          <ul className="space-y-3">
            {completed.map((goal) => (
              <CompletedGoalItem
                key={goal.id}
                goal={goal}
                settledAmount={transactions.find((item) => item.id === tripIdOf(goal.id))?.amount}
                onDelete={canDelete ? () => setModal({ kind: 'delete', goal }) : undefined}
              />
            ))}
          </ul>
        </>
      )}
      {can.withdraw && modal?.kind === 'complete' && (
        <CompleteGoalModal goal={modal.goal} balance={goalBalances[modal.goal.id] ?? 0} total={total} role={role} onClose={close} />
      )}
      {canEdit && modal?.kind === 'edit' && <GoalModal goal={modal.goal} onClose={close} />}
      {canDelete && modal?.kind === 'delete' && <DeleteGoalModal goal={modal.goal} balance={goalBalances[modal.goal.id] ?? 0} onClose={close} />}
    </section>
  )
}
