import { useState } from 'react'
import { downloadCsv } from '../lib/exportCsv.js'
import { formatDateTime, formatMoney } from '../lib/format.js'
import { TRANSACTION_TYPES } from '../lib/fund.js'
import Avatar from './Avatar.jsx'
import DeleteTransactionsModal from './DeleteTransactionsModal.jsx'
import { CheckIcon, DownloadIcon, TrashIcon } from './Icons.jsx'

const PAGE_SIZE = 10

const kinds = {
  deposit: { label: TRANSACTION_TYPES.deposit, sign: '+ ', tone: 'text-rose-deep' },
  withdraw: { label: TRANSACTION_TYPES.withdraw, sign: '− ', tone: 'text-ink' },
  trip: { label: `${TRANSACTION_TYPES.trip} ✈️`, sign: '− ', tone: 'text-expense' },
}

const ALL = 'all'
const personOptions = { [ALL]: '全部', V: 'V', J: 'J' }
const typeOptions = { [ALL]: '全部類型', ...TRANSACTION_TYPES }

function FilterPills({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {Object.entries(options).map(([key, text]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          className={`min-h-9 min-w-9 rounded-full border px-3 text-sm whitespace-nowrap transition-colors ${
            value === key ? 'border-rose-deep bg-rose-deep text-white' : 'border-blush-200 bg-white text-ink-soft hover:bg-blush-50 hover:text-rose-deep'
          }`}
          onClick={() => onChange(key)}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

function Checkbox(props) {
  return (
    <span className="relative mt-2 flex size-6 shrink-0">
      <input
        {...props}
        type="checkbox"
        className="peer size-6 cursor-pointer appearance-none rounded-lg border-2 border-blush-300 bg-white transition-colors checked:border-rose-deep checked:bg-rose-deep"
      />
      <span className="pointer-events-none absolute inset-0 hidden items-center justify-center text-white peer-checked:flex">
        <CheckIcon />
      </span>
    </span>
  )
}

function TransactionItem({ item, managing, checked, onToggle }) {
  const kind = kinds[item.type]
  // 管理模式下整列都可以點選
  const Row = managing ? 'label' : 'div'

  return (
    <li>
      <Row
        className={`flex items-start gap-3 px-5 py-4 transition-colors ${managing ? 'cursor-pointer hover:bg-blush-50' : ''} ${checked ? 'bg-blush-50' : ''}`}
      >
        {managing && <Checkbox checked={checked} onChange={onToggle} />}
        <Avatar role={item.by} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="font-medium">
              {item.by} {kind.label}
            </p>
            <p className={`font-bold tabular-nums ${kind.tone}`}>
              {kind.sign}
              {formatMoney(item.amount)}
            </p>
          </div>
          <p className="text-sm break-words text-ink-soft">
            {item.type === 'trip' ? item.note : [item.goalName ?? '未指定目標', item.note].filter(Boolean).join('：')}
          </p>
          <time className="text-xs text-ink-soft tabular-nums" dateTime={new Date(item.createdAt).toISOString()}>
            {formatDateTime(item.createdAt)}
          </time>
        </div>
      </Row>
    </li>
  )
}

export default function TransactionList({ goals, transactions, canDelete }) {
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [person, setPerson] = useState(ALL)
  const [type, setType] = useState(ALL)
  const [manageMode, setManageMode] = useState(false)
  const [checkedIds, setCheckedIds] = useState(() => new Set())
  const [deletingIds, setDeletingIds] = useState(null)

  // 權限可能在管理途中被管理員關閉
  const managing = manageMode && canDelete
  const filtered = transactions.filter((item) => (person === ALL || item.by === person) && (type === ALL || item.type === type))
  // 以目前篩選出的明細為準：不會刪到畫面上看不到的紀錄，對方剛刪掉的也會自動排除
  const selectedIds = filtered.filter((item) => checkedIds.has(item.id)).map((item) => item.id)
  const allSelected = filtered.length > 0 && selectedIds.length === filtered.length
  // 管理模式列出全部符合的明細，避免「全選」選到畫面上看不到的紀錄
  const visible = managing ? filtered : filtered.slice(0, limit)

  function changeFilter(nextPerson, nextType) {
    setPerson(nextPerson)
    setType(nextType)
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

  return (
    <section aria-labelledby="transactions-title">
      <div className="mb-4 flex min-h-11 items-center justify-between">
        <h2 id="transactions-title" className="text-xl font-bold">
          存提款明細
        </h2>
        {transactions.length > 0 && (
          <div className="-mr-2 flex">
            <button
              type="button"
              className="btn gap-1 px-2.5 text-sm whitespace-nowrap text-ink-soft hover:bg-blush-50 hover:text-rose-deep [&_svg]:size-4"
              title="下載全部明細（CSV，可用 Excel 開啟）"
              onClick={() => downloadCsv(transactions)}
            >
              <DownloadIcon />
              匯出備份
            </button>
            {canDelete && !managing && (
              <button
                type="button"
                className="btn px-2.5 text-sm whitespace-nowrap text-ink-soft hover:bg-blush-50 hover:text-rose-deep"
                onClick={() => setManageMode(true)}
              >
                管理明細
              </button>
            )}
          </div>
        )}
      </div>

      {transactions.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-x-4 gap-y-2">
          <FilterPills label="篩選對象" options={personOptions} value={person} onChange={(next) => changeFilter(next, type)} />
          <FilterPills label="篩選類型" options={typeOptions} value={type} onChange={(next) => changeFilter(person, next)} />
        </div>
      )}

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
          <button
            type="button"
            className="btn btn-primary w-full text-sm"
            disabled={selectedIds.length === 0}
            onClick={() => setDeletingIds(selectedIds)}
          >
            <TrashIcon />
            刪除選取項目
          </button>
        </div>
      )}

      {transactions.length === 0 ? (
        <p className="card px-6 py-10 text-center text-ink-soft">還沒有紀錄，存入第一筆就會出現在這裡。</p>
      ) : filtered.length === 0 ? (
        <div className="card px-6 py-10 text-center text-ink-soft">
          <p>沒有符合篩選的紀錄。</p>
          <button type="button" className="btn btn-secondary mt-4 text-sm" onClick={() => changeFilter(ALL, ALL)}>
            顯示全部
          </button>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <ul className="divide-y divide-blush-100">
            {visible.map((item) => (
              <TransactionItem key={item.id} item={item} managing={managing} checked={managing && checkedIds.has(item.id)} onToggle={() => toggle(item.id)} />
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
