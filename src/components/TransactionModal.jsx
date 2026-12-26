import { useState } from 'react'
import { addTransaction } from '../services/fund.js'
import { formatMoney } from '../lib/format.js'
import { isCompleted, partnerOf } from '../lib/fund.js'
import { isAdmin } from '../lib/permissions.js'
import { resolveTemplate } from '../lib/quickDeposits.js'
import { useSubmit } from '../lib/useSubmit.js'
import { AmountInput, Field, FormFooter } from './FormParts.jsx'
import Modal from './Modal.jsx'

// 管理員 V 可以代 J 存入（例如補測試款項），預設是自己。
function ActorPicker({ role, proxy, onChange }) {
  const partner = partnerOf(role)
  const choices = [
    { key: false, label: `我自己（${role}）` },
    { key: true, label: `代 ${partner} 存入` },
  ]
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-ink-soft">存入對象</legend>
      <div className="grid grid-cols-2 gap-1 rounded-full bg-blush-50 p-1">
        {choices.map(({ key, label }) => (
          <label
            key={label}
            className="flex min-h-10 cursor-pointer items-center justify-center rounded-full px-3 text-sm font-medium whitespace-nowrap text-ink-soft transition-colors has-checked:bg-white has-checked:text-rose-deeper has-checked:shadow-card has-focus-visible:outline-2 has-focus-visible:outline-rose-deep"
          >
            <input type="radio" name="actor" className="sr-only" checked={proxy === key} onChange={() => onChange(key)} />
            {label}
          </label>
        ))}
      </div>
      {proxy && (
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-amber/40 bg-amber-soft/60 px-3 py-1 text-xs font-medium text-amber-deep">
          <span aria-hidden="true">🪪</span>正在以 {partner} 的名義新增款項
        </p>
      )}
    </fieldset>
  )
}

// 存入彈窗最上方的快捷模板，點一下自動填好目標、內項與金額。
function TemplateChips({ templates, selectedId, onPick, onEdit }) {
  return (
    <div className="-mt-1 rounded-2xl bg-linear-to-br from-blush-50 to-amber-soft/50 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-rose-deeper">⚡ 快捷存款模板</p>
        <button type="button" className="min-h-9 shrink-0 rounded-full px-2.5 text-xs font-medium text-ink-soft transition-colors hover:bg-white hover:text-rose-deep" onClick={onEdit}>
          ⚙️ 設定發薪日與模板
        </button>
      </div>
      {templates.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {templates.map((template) => (
            <button
              key={template.id}
              type="button"
              aria-pressed={selectedId === template.id}
              className="inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full border border-blush-200 bg-white px-3 text-sm font-medium text-ink shadow-card transition-colors hover:border-rose-deep hover:text-rose-deep aria-pressed:border-rose-deep aria-pressed:bg-rose-deep aria-pressed:text-white"
              onClick={() => onPick(template)}
            >
              {template.isMonthlyPrimary && <span aria-label="發薪日主打">🌟</span>}
              <span className="truncate">{template.label}</span>
              <span className="tabular-nums opacity-80">{formatMoney(template.amount)}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-1 text-xs text-ink-soft">把常存的金額與目標存成模板，下次點一下就填好。</p>
      )}
    </div>
  )
}

// 選了目標才會出現：一般存入、幫對方代墊，以及有欠款時的還款。
function ModePicker({ modes, value, onChange }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1.5 text-sm font-medium text-ink-soft">這筆是</legend>
      {modes.map(({ key, label }) => (
        <label
          key={key}
          className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl border border-blush-200 bg-white px-4 py-2 font-medium transition-colors hover:bg-blush-50 has-checked:border-rose-deep has-checked:bg-linear-to-r has-checked:from-blush-50 has-checked:to-blush-100"
        >
          <input type="radio" name="mode" className="size-4 shrink-0 accent-rose-deep" checked={value === key} onChange={() => onChange(key)} />
          {label}
        </label>
      ))}
    </fieldset>
  )
}

// repayOnly：J 的「存入」關閉時從代墊區打開，只能還款
export default function TransactionModal({ type, repayOnly = false, role, goals, summary, templates = [], initialGoalId = '', initialMode = 'normal', onEditTemplates, onSaved, onClose }) {
  const isDeposit = type === 'deposit'
  const [proxy, setProxy] = useState(false)
  const canProxy = isDeposit && isAdmin(role)
  // 這筆紀錄算在誰名下
  const actor = canProxy && proxy ? partnerOf(role) : role
  const partner = partnerOf(actor)
  const [goalId, setGoalId] = useState(initialGoalId)
  const [chosenMode, setChosenMode] = useState(initialMode)
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [subItemId, setSubItemId] = useState('')
  const [picked, setPicked] = useState(null) // 點選的快捷模板
  const { busy, error, setError, run } = useSubmit(onClose)

  const owedOf = (goal) => Math.max(summary.debts[`${goal.id}:${actor}`]?.left ?? 0, 0)
  const active = goals.filter((item) => !isCompleted(item) && (!repayOnly || owedOf(item) > 0))
  // 已出發的目標不能再存取，但還沒還清的代墊仍可還款
  const departed = isDeposit ? goals.filter((item) => isCompleted(item) && owedOf(item) > 0) : []
  const goal = [...active, ...departed].find((item) => item.id === goalId)
  const available = Math.max(goal ? summary.goalBalances[goal.id] : summary.unassigned, 0)
  const owed = goal ? owedOf(goal) : 0

  const modes = [
    { key: 'normal', label: '一般存入', show: goal && !isCompleted(goal) && !repayOnly },
    { key: 'advance', label: `幫 ${partner} 代墊付款 🤝`, show: goal && !isCompleted(goal) && !repayOnly },
    { key: 'repay', label: `還款給 ${partner} 💸`, show: owed > 0 },
  ].filter((mode) => mode.show)
  // 換了目標或對方剛更新時，原本選的模式可能已經不適用
  const mode = isDeposit ? (modes.find(({ key }) => key === chosenMode) ?? modes[0])?.key : undefined
  const isRepay = mode === 'repay'
  const isAdvance = mode === 'advance'
  // 只有進行中目標的一般存入與代墊可以指定內項；對方可能剛好刪掉選到的內項
  const subItems = isDeposit && goal && !isCompleted(goal) && !isRepay ? goal.subItems : []
  const subItem = subItems.find((item) => item.id === subItemId)
  // 用模板填好後沒有再改動，才記為透過模板存入
  const usedTemplate =
    picked && actor === role && mode === 'normal' && Number(amount) === picked.amount && (goal?.id ?? null) === (picked.goal?.id ?? null) && (subItem?.id ?? null) === (picked.subItem?.id ?? null)
      ? picked
      : null

  function pickTemplate(template) {
    const { goal: target, subItem: item } = resolveTemplate(template, goals)
    setPicked({ id: template.id, amount: template.amount, goal: target, subItem: item })
    setProxy(false)
    setGoalId(target?.id ?? '')
    setSubItemId(item?.id ?? '')
    setChosenMode('normal')
    setAmount(String(template.amount))
    if (!note.trim()) setNote(template.label)
    setError('')
  }

  function chooseActor(next) {
    setProxy(next)
    setChosenMode('normal')
    setError('')
  }

  function chooseGoal(id) {
    setGoalId(id)
    setSubItemId('')
    setChosenMode('normal')
    setError('')
  }

  function submit(event) {
    event.preventDefault()
    const value = Number(amount)
    if (repayOnly && !isRepay) return setError('請選擇還有代墊沒還清的目標。')
    if (value <= 0) return setError('請輸入大於 0 的金額。')
    if (!isDeposit && value > available) return setError(`這裡最多可以取出 ${formatMoney(available)}。`)
    if (isRepay && value > owed) return setError(`還沒還的代墊是 ${formatMoney(owed)}，不能還超過這個金額。`)
    run(async () => {
      const record = {
        type: isRepay ? 'repay' : type,
        by: actor,
        createdBy: actor === role ? undefined : role,
        amount: value,
        goalId: goal?.id ?? null,
        goalName: goal?.name ?? null,
        note: note.trim(),
        advanceFor: isAdvance ? partner : undefined,
        creditor: isRepay ? partner : undefined,
        subItemId: subItem?.id,
        templateId: usedTemplate?.id,
      }
      await addTransaction(record).catch((cause) => {
        if (!repayOnly || cause.code !== 'permission-denied') throw cause
        throw Object.assign(new Error('安全規則還沒更新'), { code: 'rules-outdated', userMessage: '「存入」關閉時的還款還沒開通：請 V 先到 Firebase 後台發布新的安全規則。' })
      })
      onSaved(record)
    })
  }

  return (
    <Modal title={repayOnly ? `還款給 ${partner}` : isDeposit ? '存入基金' : '從基金取出'} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        {isDeposit && !repayOnly && onEditTemplates && <TemplateChips templates={templates} selectedId={usedTemplate?.id} onPick={pickTemplate} onEdit={onEditTemplates} />}
        <p className="text-sm text-ink-soft">
          這筆會記錄為 <strong className="text-ink">{actor}</strong> {isRepay ? `還款給 ${partner}` : isDeposit ? '存入' : '取出'}。
        </p>
        {canProxy && <ActorPicker role={role} proxy={proxy} onChange={chooseActor} />}
        <Field label="金額">
          <AmountInput value={amount} onChange={setAmount} autoFocus />
        </Field>
        {isRepay && (
          <p className="-mt-2 rounded-2xl border border-amber/40 bg-amber-soft/50 px-4 py-2.5 text-sm leading-relaxed text-amber-deep">
            💡 溫馨提醒：這裡只會更新網站上的還款進度，別忘了也要實際轉帳或拿現金給對方喔！
          </p>
        )}
        <Field label="目標">
          <select className="field" value={goal?.id ?? ''} onChange={(event) => chooseGoal(event.target.value)}>
            <option value="">{repayOnly ? '請選擇目標' : '未指定目標'}</option>
            {active.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
            {departed.length > 0 && (
              <optgroup label="已出發，只能還款">
                {departed.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </Field>
        {subItems.length > 0 && (
          <Field label="內項（選填）">
            <select className="field" value={subItem?.id ?? ''} onChange={(event) => setSubItemId(event.target.value)}>
              <option value="">依進度自動分配</option>
              {subItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {mode && <ModePicker modes={modes} value={mode} onChange={setChosenMode} />}
        {isAdvance && (
          <p className="rounded-2xl bg-amber-soft/60 px-4 py-3 text-sm leading-relaxed text-amber-deep">
            由你先出錢，優先推進 {partner} 負責的內項。目標卡片最下方會記下 {partner} 要還給你的金額。
          </p>
        )}
        {isRepay && (
          <div className="rounded-2xl bg-amber-soft/60 px-4 py-3 text-sm leading-relaxed text-amber-deep">
            <p className="flex items-center justify-between gap-2">
              <span>
                還沒還的代墊 <strong className="tabular-nums">{formatMoney(owed)}</strong>
              </span>
              <button type="button" className="min-h-9 shrink-0 rounded-full bg-white px-3 font-medium transition-colors hover:bg-blush-50" onClick={() => setAmount(String(owed))}>
                全部還清
              </button>
            </p>
            <p className="mt-1">只調整兩人的累積存入，不會重複增加總金額。</p>
          </div>
        )}
        {!isDeposit && <p className="text-sm text-ink-soft">可取出 {formatMoney(available)}</p>}
        <Field label="備註（選填）">
          <input className="field" maxLength={60} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
        <FormFooter error={error} busy={busy} submitLabel={isRepay ? '確認還款' : isDeposit ? '存入' : '取出'} onCancel={onClose} />
      </form>
    </Modal>
  )
}
