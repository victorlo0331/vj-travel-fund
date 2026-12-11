import { useState } from 'react'
import { moveTransactions } from '../services/fund.js'
import { formatMoney } from '../lib/format.js'
import { MAX_MOVE, OWNERS, findShortages, isChangedBy, isCompleted, isPlainDeposit, isSettled, movedRecord, ownerOf, partnerOf, summarize } from '../lib/fund.js'
import { useSubmit } from '../lib/useSubmit.js'
import { Field, FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

// 內項選單中，還款項目的值以這個開頭，後面接欠款人
const REPAY_PREFIX = 'repay:'

const MODES = [
  { key: 'keep', label: '一般移動', hint: '維持原本的性質，只改變歸屬的目標與內項。' },
  { key: 'advance', label: '挪用並幫對方代墊 🤝', hint: '這筆存入改算成「操作人幫對方代墊」，目標最下方會自動記下對方要還的金額。' },
  { key: 'repay', label: '挪用並償還該目標代墊款 💸', hint: '這筆錢從基金挪出來抵銷欠款：總金額會減少，這個目標的已存金額不變。' },
]

function Change({ label, from, to }) {
  if (from === to) return null
  return (
    <p className="flex flex-wrap justify-between gap-x-3">
      <span className="min-w-0 break-words">{label}</span>
      <span className="whitespace-nowrap">
        {formatMoney(from)} → <strong className="text-rose-deep">{formatMoney(to)}</strong>
      </span>
    </p>
  )
}

function RepayReminder({ amount, debtor, creditor, settled, onClose }) {
  return (
    <div className="text-center">
      <p aria-hidden="true" className="mx-auto flex size-16 items-center justify-center rounded-full bg-linear-to-br from-blush-50 to-amber-soft text-3xl shadow-card">
        💸
      </p>
      <p className="mt-4 leading-relaxed text-pretty">
        已從原本的基金挪用 <strong className="text-rose-deep tabular-nums">{formatMoney(amount)}</strong>，抵銷 {debtor} 還給 {creditor} 的還款進度。
      </p>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">這筆錢已不算在基金裡，請兩人確認實際帳務是否已經兩清喔！</p>
      {settled && <p className="mt-3 rounded-2xl bg-blush-50 px-4 py-2.5 font-medium text-rose-deeper">恭喜這筆代墊已全數結清 🎉</p>}
      <button type="button" className="btn btn-primary mt-6 w-full" onClick={onClose}>
        好，我們會確認帳務！💕
      </button>
    </div>
  )
}

export default function MoveTransactionsModal({ ids, onDone, onClose, ...current }) {
  // 送出後即時資料會先變動，固定顯示送出當下的金額
  const [submitted, setSubmitted] = useState(null)
  const { goals, transactions } = submitted ?? current
  const [goalId, setGoalId] = useState('')
  const [choice, setChoice] = useState('')
  const [chosenMode, setChosenMode] = useState('keep')
  const [reminder, setReminder] = useState(null)

  const active = goals.filter((goal) => !isCompleted(goal))
  const goal = active.find((item) => item.id === goalId)
  const before = summarize(goals, transactions)
  // 目標上還沒還清的代墊，可以選來償還
  const openDebts = goal ? Object.values(before.debts).filter((debt) => debt.goalId === goal.id && debt.left > 0) : []
  const debt = choice.startsWith(REPAY_PREFIX) ? openDebts.find((item) => item.debtor === choice.slice(REPAY_PREFIX.length)) : undefined
  // 對方可能剛好刪掉了選到的內項，或欠款已經還清
  const subItem = goal?.subItems.find((item) => item.id === choice)
  const mode = chosenMode === 'repay' && !debt ? 'keep' : chosenMode

  const selected = transactions.filter((item) => ids.includes(item.id))
  const movable = selected.filter((item) => !isSettled(item, transactions))
  const locked = selected.length - movable.length
  const options = { subItemId: subItem?.id, mode }
  const moving = goal ? movable.filter((item) => isChangedBy(item, movedRecord(item, goal, options))) : movable

  // 轉換用途只適用於一般存入；償還只能用欠款人自己的存款
  const unfit = mode === 'keep' ? [] : moving.filter((item) => !isPlainDeposit(item) || (mode === 'repay' && item.by !== debt.debtor))
  const movingIds = new Set(moving.map((item) => item.id))
  const after = goal && summarize(goals, transactions.map((item) => (movingIds.has(item.id) ? movedRecord(item, goal, options) : item)))
  const shortages = after ? findShortages(goals, before, after) : []
  const tooMany = moving.length > MAX_MOVE
  const disabled = !goal || moving.length === 0 || tooMany || unfit.length > 0 || shortages.length > 0
  const repayAmount = moving.reduce((sum, item) => sum + item.amount, 0)

  const { busy, error, run } = useSubmit(() => {
    if (mode !== 'repay') return onDone()
    setReminder({ amount: repayAmount, debtor: debt.debtor, creditor: debt.creditor, settled: repayAmount >= debt.left })
  })

  function chooseGoal(id) {
    setGoalId(id)
    setChoice('')
    setChosenMode('keep')
  }

  function chooseItem(value) {
    setChoice(value)
    if (value.startsWith(REPAY_PREFIX)) setChosenMode('repay')
    else if (chosenMode === 'repay') setChosenMode('keep')
  }

  function chooseMode(key) {
    setChosenMode(key)
    if (key !== 'repay') {
      if (debt) setChoice('')
      return
    }
    // 優先選和這些紀錄操作人相符的欠款
    const byPeople = new Set(movable.map((item) => item.by))
    const match = openDebts.find((item) => byPeople.has(item.debtor)) ?? openDebts[0]
    setChoice(`${REPAY_PREFIX}${match.debtor}`)
  }

  function submit(event) {
    event.preventDefault()
    if (disabled) return
    setSubmitted(current)
    run(() => moveTransactions(moving, goal, options))
  }

  if (reminder) {
    return (
      <Modal title="還款紀錄已更新 ✨" onClose={onDone}>
        <RepayReminder {...reminder} onClose={onDone} />
      </Modal>
    )
  }

  return (
    <Modal title="移動至哪個目標？" onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <p className="text-sm leading-relaxed text-ink-soft">
          已選取 {movable.length} 筆紀錄。操作人、金額和時間都維持原樣。
          {locked > 0 && `另有 ${locked} 筆屬於已出發的旅程，不會移動。`}
        </p>
        {active.length === 0 ? (
          <p className="rounded-2xl bg-blush-50 px-4 py-3">還沒有進行中的目標，請先新增一個。</p>
        ) : (
          <fieldset className="space-y-2">
            <legend className="sr-only">選擇目標</legend>
            {active.map((item) => (
              <label
                key={item.id}
                className="flex min-h-13 cursor-pointer items-center gap-3 rounded-2xl border border-blush-200 bg-white px-4 py-2 transition-colors hover:bg-blush-50 has-checked:border-rose-deep has-checked:bg-linear-to-r has-checked:from-blush-50 has-checked:to-blush-100"
              >
                <input type="radio" name="goal" className="size-4 shrink-0 accent-rose-deep" checked={goalId === item.id} onChange={() => chooseGoal(item.id)} />
                <span className="min-w-0 flex-1 font-medium break-words">{item.name}</span>
                <span className="shrink-0 text-sm text-ink-soft tabular-nums">{formatMoney(before.goalBalances[item.id])}</span>
              </label>
            ))}
          </fieldset>
        )}
        {(goal?.subItems.length > 0 || openDebts.length > 0) && (
          <Field label="歸入內項（含償還項目，選填）">
            <select className="field" value={subItem?.id ?? (debt ? choice : '')} onChange={(event) => chooseItem(event.target.value)}>
              <option value="">不指定，自動分配</option>
              {goal.subItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {OWNERS[ownerOf(item)]}・{item.name}（{formatMoney(item.amount)}）
                </option>
              ))}
              {openDebts.map((item) => (
                <option key={item.debtor} value={`${REPAY_PREFIX}${item.debtor}`}>
                  💸 償還：[{item.debtor}] 還款給 {item.creditor}（尚欠 {formatMoney(item.left)}）
                </option>
              ))}
            </select>
          </Field>
        )}
        {goal && (
          <fieldset className="space-y-2">
            <legend className="mb-1.5 text-sm font-medium text-ink-soft">款項用途</legend>
            {MODES.filter(({ key }) => key !== 'repay' || openDebts.length > 0).map(({ key, label, hint }) => (
              <label
                key={key}
                className="flex cursor-pointer gap-3 rounded-2xl border border-blush-200 bg-white px-4 py-2.5 transition-colors hover:bg-blush-50 has-checked:border-rose-deep has-checked:bg-linear-to-r has-checked:from-blush-50 has-checked:to-blush-100"
              >
                <input type="radio" name="mode" className="mt-1 size-4 shrink-0 accent-rose-deep" checked={mode === key} onChange={() => chooseMode(key)} />
                <span className="min-w-0">
                  <span className="block font-medium">{label}</span>
                  {mode === key && <span className="mt-0.5 block text-xs leading-relaxed text-ink-soft">{hint}</span>}
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {goal && moving.length === 0 && movable.length > 0 && <p className="text-sm text-ink-soft">選取的紀錄已經在這裡了，也沒有改變用途。</p>}
        {tooMany && <p className="text-sm font-medium text-rose-deep">一次最多移動 {MAX_MOVE} 筆，請分批進行。</p>}
        {unfit.length > 0 && (
          <p className="rounded-2xl bg-blush-50 px-4 py-3 text-sm leading-relaxed text-rose-deep">
            {mode === 'repay'
              ? `償還 ${debt.debtor} 的代墊，只能使用 ${debt.debtor} 的一般存入紀錄。`
              : '轉為代墊只適用於一般存入紀錄（不含取出、還款或已經是代墊的紀錄）。'}
            請取消勾選其他 {unfit.length} 筆紀錄。
          </p>
        )}
        {unfit.length === 0 && shortages.length > 0 && (
          <div className="rounded-2xl bg-blush-50 px-4 py-3">
            <p className="font-medium text-rose-deep">這樣移動會讓金額變成負數：</p>
            <ul className="mt-1">
              {shortages.map(({ name, to }) => (
                <li key={name} className="flex flex-wrap justify-between gap-x-3">
                  <span className="min-w-0 break-words">{name}</span>
                  <span className="font-bold text-rose-deep tabular-nums">−{formatMoney(-to)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-ink-soft">
              {mode === 'repay' && repayAmount > debt.left
                ? `這次償還 ${formatMoney(repayAmount)}，超過尚欠的 ${formatMoney(debt.left)}，請少選幾筆。`
                : '請把同一個目標的存入、取出與還款紀錄一起選取，再移動一次。'}
            </p>
          </div>
        )}
        {goal && !disabled && (
          <div className="space-y-1 rounded-2xl bg-blush-50 px-4 py-3 text-sm tabular-nums">
            <p className="mb-1 font-medium text-rose-deeper">移動後的變化</p>
            <Change label="目前總金額" from={before.total} to={after.total} />
            {goals.map((item) => (
              <Change key={item.id} label={item.name} from={before.goalBalances[item.id]} to={after.goalBalances[item.id]} />
            ))}
            <Change label="未指定目標" from={before.unassigned} to={after.unassigned} />
            {['V', 'J'].map((person) => (
              <Change key={person} label={`${person} 累積存入`} from={before.deposits[person]} to={after.deposits[person]} />
            ))}
            {Object.entries(after.debts).map(([key, item]) => (
              <Change
                key={key}
                label={`${goals.find((target) => target.id === item.goalId)?.name ?? '已刪除的目標'}：${item.debtor} 尚欠 ${partnerOf(item.debtor)}`}
                from={Math.max(before.debts[key]?.left ?? 0, 0)}
                to={Math.max(item.left, 0)}
              />
            ))}
            {after.total === before.total && after.deposits.V === before.deposits.V && after.deposits.J === before.deposits.J && (
              <p className="text-ink-soft">總金額與 V、J 的累積存入金額都不變。</p>
            )}
          </div>
        )}
        <FormFooter error={error} busy={busy || disabled} submitLabel="確認移動" onCancel={onClose} />
      </form>
    </Modal>
  )
}
