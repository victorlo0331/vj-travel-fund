import { useState } from 'react'
import { downloadCsv } from '../lib/exportCsv.js'
import { formatDateTime, formatMoney } from '../lib/format.js'
import { TRANSACTION_TYPES, canEditRecord } from '../lib/fund.js'
import { readCopy, useOffline } from '../lib/offline.js'
import { storeExpenses } from '../services/expenses.js'
import Avatar from './Avatar.jsx'
import Checkbox from './Checkbox.jsx'
import DeleteTransactionsModal from './DeleteTransactionsModal.jsx'
import EditTransactionModal from './EditTransactionModal.jsx'
import FilterMenu, { NO_FILTER, matchesFilter } from './FilterMenu.jsx'
import { DownloadIcon, MoveIcon, PencilIcon, TrashIcon } from './Icons.jsx'
import MoveTransactionsModal from './MoveTransactionsModal.jsx'

const PAGE_SIZE = 10

const kinds = {
  deposit: { label: TRANSACTION_TYPES.deposit, sign: '+ ', tone: 'text-rose-deep' },
  withdraw: { label: TRANSACTION_TYPES.withdraw, sign: '− ', tone: 'text-ink' },
  repay: { sign: '', tone: 'text-amber-deep' },
  trip: { label: `${TRANSACTION_TYPES.trip} ✈️`, sign: '− ', tone: 'text-expense' },
}

// 標題列的小按鈕；手機寬度有限，只顯示文字
const headerButton =
  'btn gap-1 px-2 text-sm whitespace-nowrap text-ink-soft hover:bg-blush-50 hover:text-rose-deep sm:px-2.5 [&_svg]:hidden [&_svg]:size-4 sm:[&_svg]:block'

// 歸屬的目標；有指定內項時一併顯示
function placeOf(item, goals) {
  const subItem = goals.find((goal) => goal.id === item.goalId)?.subItems.find(({ id }) => id === item.subItemId)
  return [item.goalName ?? '未指定目標', subItem?.name].filter(Boolean).join('・')
}

function TransactionItem({ item, place, managing, checked, onToggle, onEdit }) {
  const kind = kinds[item.type]
  // 管理模式下整列都可以點選
  const Row = managing ? 'label' : 'div'

  return (
    <li>
      <Row
        className={`relative flex items-start gap-3 px-5 py-4 transition-colors ${managing ? 'cursor-pointer hover:bg-blush-50' : ''} ${checked ? 'bg-blush-50' : ''}`}
      >
        {managing && <Checkbox className="mt-2" checked={checked} onChange={onToggle} />}
        <Avatar role={item.by} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="font-medium">
              {item.by} {item.type === 'repay' ? `還款給 ${item.creditor} 💸` : kind.label}
              {item.advanceFor && (
                <span className="ml-1.5 inline-block rounded-full bg-amber-soft px-2 py-0.5 text-xs font-medium whitespace-nowrap text-amber-deep">幫 {item.advanceFor} 代墊 🤝</span>
              )}
              {item.createdBy && (
                <span className="ml-1.5 inline-block rounded-full border border-blush-200 bg-white px-2 py-0.5 text-xs font-medium whitespace-nowrap text-ink-soft">
                  {item.createdBy} 代為新增
                </span>
              )}
            </p>
            <p className={`font-bold tabular-nums ${kind.tone}`}>
              {kind.sign}
              {formatMoney(item.amount)}
            </p>
          </div>
          <p className="text-sm break-words text-ink-soft">
            {item.type === 'trip' ? item.note : [place, item.note].filter(Boolean).join('：')}
          </p>
          {item.type === 'repay' && <p className="text-xs text-ink-soft">代墊還款，不計入基金總額</p>}
          <time className="text-xs text-ink-soft tabular-nums" dateTime={new Date(item.createdAt).toISOString()}>
            {formatDateTime(item.createdAt)}
            {item.editedAt && ' · 已修改'}
          </time>
        </div>
        {onEdit && (
          <button type="button" className="btn-icon absolute right-2 bottom-1 [&_svg]:size-4" aria-label={`修改這筆 ${formatMoney(item.amount)} 的紀錄`} onClick={onEdit}>
            <PencilIcon />
          </button>
        )}
      </Row>
    </li>
  )
}

export default function TransactionList({ goals, transactions, role, can, canDelete, canMove }) {
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [filter, setFilter] = useState(NO_FILTER)
  const [manageMode, setManageMode] = useState(false)
  const [checkedIds, setCheckedIds] = useState(() => new Set())
  const [deletingIds, setDeletingIds] = useState(null)
  const [movingIds, setMovingIds] = useState(null)
  const [editingId, setEditingId] = useState(null)
  const { offline } = useOffline()
  const [exporting, setExporting] = useState(false)
  const [exportNote, setExportNote] = useState('')
  const editing = transactions.find(({ id }) => id === editingId)

  // 權限可能在管理途中被管理員關閉
  const managing = manageMode && canDelete
  const filtered = transactions.filter((item) => matchesFilter(item, filter))
  // 以目前篩選出的明細為準：不會刪到畫面上看不到的紀錄，對方剛刪掉的也會自動排除
  const selectedIds = filtered.filter((item) => checkedIds.has(item.id)).map((item) => item.id)
  const allSelected = filtered.length > 0 && selectedIds.length === filtered.length
  // 管理模式列出全部符合的明細，避免「全選」選到畫面上看不到的紀錄
  const visible = managing ? filtered : filtered.slice(0, limit)

  // 旅費先讀最新的，讀不到（離線、太慢）就用這台裝置上次存下的
  async function exportAll() {
    setExporting(true)
    setExportNote('')
    let fresh = false
    if (!offline) {
      const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000))
      fresh = await Promise.race([storeExpenses(), timeout]).then(
        () => true,
        (cause) => {
          console.error('[匯出備份] 旅費', cause.code, cause.message)
          return false
        },
      )
    }
    const copy = readCopy('expenses')
    downloadCsv(transactions, copy?.data ?? [], goals)
    if (!copy) setExportNote('這份備份沒有旅費：目前讀不到旅費紀錄。')
    else if (!fresh) setExportNote(`旅費是 ${formatDateTime(copy.savedAt)} 存下的內容，之後新增的沒有包含在內。`)
    setExporting(false)
  }

  function changeFilter(next) {
    setFilter(next)
    setLimit(PAGE_SIZE)
  }

  function toggle(id) {
    const next = new Set(checkedIds)
    if (!next.delete(id)) next.add(id)
    setCheckedIds(next)
  }

  function exit() {
    setManageMode(false)
    setCheckedIds(new Set())
  }

  function handleDeleted() {
    setDeletingIds(null)
    setCheckedIds(new Set())
    if (selectedIds.length === transactions.length) setManageMode(false)
  }

  function handleMoved() {
    setMovingIds(null)
    setCheckedIds(new Set())
  }

  return (
    <section aria-labelledby="transactions-title">
      <div className="relative mb-4 flex min-h-11 items-center justify-between">
        <h2 id="transactions-title" className="text-xl font-bold">
          存提款明細
        </h2>
        {transactions.length > 0 && (
          <div className="-mr-2 flex">
            <FilterMenu filter={filter} onChange={changeFilter} className={headerButton} />
            <button
              type="button"
              className={headerButton}
              title="下載全部明細與旅費（CSV，可用 Excel 開啟）"
              disabled={exporting}
              onClick={exportAll}
            >
              <DownloadIcon />
              匯出備份
            </button>
            {canDelete && !managing && (
              <button type="button" className={headerButton} onClick={() => setManageMode(true)}>
                管理明細
              </button>
            )}
          </div>
        )}
      </div>
      <p role="status" className="-mt-2 mb-3 text-xs text-ink-soft empty:hidden">
        {exportNote}
      </p>

      {managing && (
        <div
          role="toolbar"
          aria-label="管理明細"
          className="sticky top-2 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-3xl border border-gold-light bg-white p-2 shadow-lift"
        >
          <button
            type="button"
            className="btn px-4 text-sm text-rose-deep hover:bg-blush-50"
            disabled={filtered.length === 0}
            onClick={() => setCheckedIds(allSelected ? new Set() : new Set(filtered.map((item) => item.id)))}
          >
            {allSelected ? '取消全選' : '全選'}
          </button>
          <p role="status" className="flex-1 text-sm whitespace-nowrap text-ink-soft tabular-nums">
            已選取 {selectedIds.length} 筆
          </p>
          <button type="button" className="btn btn-secondary px-4 text-sm" onClick={exit}>
            完成
          </button>
          <div className="flex w-full gap-2">
            {canMove && (
              <button
                type="button"
                className="btn btn-secondary flex-1 gap-1.5 px-2 text-sm whitespace-nowrap"
                disabled={selectedIds.length === 0}
                onClick={() => setMovingIds(selectedIds)}
              >
                <MoveIcon />
                移動至目標
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary flex-1 gap-1.5 px-2 text-sm whitespace-nowrap"
              disabled={selectedIds.length === 0}
              onClick={() => setDeletingIds(selectedIds)}
            >
              <TrashIcon />
              刪除選取項目
            </button>
          </div>
        </div>
      )}

      {transactions.length === 0 ? (
        <p className="card px-6 py-10 text-center text-ink-soft">還沒有紀錄，存入第一筆就會出現在這裡。</p>
      ) : filtered.length === 0 ? (
        <div className="card px-6 py-10 text-center text-ink-soft">
          <p>沒有符合篩選的紀錄。</p>
          <button type="button" className="btn btn-secondary mt-4 text-sm" onClick={() => changeFilter(NO_FILTER)}>
            顯示全部
          </button>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <ul className="divide-y divide-blush-100">
            {visible.map((item) => (
              <TransactionItem
                key={item.id}
                item={item}
                place={placeOf(item, goals)}
                managing={managing}
                checked={managing && checkedIds.has(item.id)}
                onToggle={() => toggle(item.id)}
                onEdit={!managing && !offline && canEditRecord(item, role, can, transactions) ? () => setEditingId(item.id) : undefined}
              />
            ))}
          </ul>
          {filtered.length > visible.length && (
            <button
              type="button"
              className="btn w-full rounded-none border-t border-blush-100 text-rose-deep hover:bg-blush-50"
              onClick={() => setLimit(limit + PAGE_SIZE)}
            >
              顯示更多
            </button>
          )}
        </div>
      )}

      {editing && canEditRecord(editing, role, can, transactions) && <EditTransactionModal key={editing.id} item={editing} goals={goals} transactions={transactions} onClose={() => setEditingId(null)} />}
      {canMove && movingIds && (
        <MoveTransactionsModal ids={movingIds} goals={goals} transactions={transactions} onDone={handleMoved} onClose={() => setMovingIds(null)} />
      )}
      {canDelete && deletingIds && (
        <DeleteTransactionsModal
          ids={deletingIds}
          goals={goals}
          transactions={transactions}
          onDone={handleDeleted}
          onClose={() => setDeletingIds(null)}
        />
      )}
    </section>
  )
}
