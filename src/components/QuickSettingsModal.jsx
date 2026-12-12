import { useState } from 'react'
import { MAX_AMOUNT, isCompleted } from '../lib/fund.js'
import { GRACE_DAYS, MAX_LABEL, MAX_TEMPLATES, newTemplateId, resolveTemplate } from '../lib/quickDeposits.js'
import { useSubmit } from '../lib/useSubmit.js'
import { saveQuickSettings } from '../services/quickDeposits.js'
import { AmountInput, Field, FormFooter } from './FormParts.jsx'
import { PlusIcon, TrashIcon } from './Icons.jsx'
import Modal from './Modal.jsx'

const DAYS = Array.from({ length: 31 }, (_, index) => index + 1)

// 編輯中的模板：金額以字串保存，目標已不存在或已出發時先退回未指定
function toDraft(template, goals) {
  const { goal, subItem } = resolveTemplate(template, goals)
  return { ...template, amount: String(template.amount), goalId: goal?.id ?? '', subItemId: subItem?.id ?? '' }
}

function TemplateEditor({ template, index, goals, onChange, onRemove }) {
  const goal = goals.find((item) => item.id === template.goalId)
  const update = (changes) => onChange({ ...template, ...changes })

  return (
    <li className="space-y-3 rounded-2xl border border-blush-100 bg-linear-to-br from-white to-blush-50 p-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Field label={`模板 ${index + 1} 名稱`}>
            <input
              className="field"
              maxLength={MAX_LABEL}
              placeholder="例如：發薪日固定存"
              value={template.label}
              onChange={(event) => update({ label: event.target.value })}
            />
          </Field>
        </div>
        <button type="button" className="btn-icon mt-7" aria-label={`刪除模板 ${template.label || index + 1}`} onClick={onRemove}>
          <TrashIcon />
        </button>
      </div>
      <Field label="預設金額">
        <AmountInput value={template.amount} onChange={(amount) => update({ amount })} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="預設目標">
          <select className="field" value={template.goalId} onChange={(event) => update({ goalId: event.target.value, subItemId: '' })}>
            <option value="">未指定目標</option>
            {goals.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        {goal?.subItems.length > 0 && (
          <Field label="預設內項（選填）">
            <select className="field" value={template.subItemId} onChange={(event) => update({ subItemId: event.target.value })}>
              <option value="">依進度自動分配</option>
              {goal.subItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl px-1 text-sm font-medium text-rose-deeper">
        <input type="radio" name="primary" className="size-4 shrink-0 accent-rose-deep" checked={template.isMonthlyPrimary} onChange={() => update({ isMonthlyPrimary: true })} />
        🌟 設為每月發薪日主打提醒
      </label>
    </li>
  )
}

export default function QuickSettingsModal({ role, settings, goals, onClose }) {
  const active = goals.filter((goal) => !isCompleted(goal))
  const [payday, setPayday] = useState(settings.payday ? String(settings.payday) : '')
  const [templates, setTemplates] = useState(() => settings.templates.map((template) => toDraft(template, active)))
  const { busy, error, setError, run } = useSubmit(onClose)

  function change(next) {
    // 主打提醒只能有一個
    setTemplates(templates.map((item) => (item.id === next.id ? next : next.isMonthlyPrimary ? { ...item, isMonthlyPrimary: false } : item)))
    setError('')
  }

  function add() {
    setTemplates([
      ...templates,
      { id: newTemplateId(), label: '', amount: '', goalId: '', subItemId: '', isMonthlyPrimary: !templates.some((item) => item.isMonthlyPrimary) },
    ])
  }

  function remove(id) {
    const rest = templates.filter((item) => item.id !== id)
    // 刪掉主打時，改由第一個模板接手
    if (rest.length > 0 && !rest.some((item) => item.isMonthlyPrimary)) rest[0] = { ...rest[0], isMonthlyPrimary: true }
    setTemplates(rest)
  }

  function submit(event) {
    event.preventDefault()
    const invalid = templates.findIndex((item) => !item.label.trim() || !(Number(item.amount) > 0) || Number(item.amount) > MAX_AMOUNT)
    if (invalid >= 0) return setError(`請填好模板 ${invalid + 1} 的名稱與大於 0 的金額。`)
    if (payday && !templates.some((item) => item.isMonthlyPrimary)) return setError('設定發薪日提醒時，請至少新增一個主打模板。')
    run(() =>
      saveQuickSettings(role, {
        payday: Number(payday) || null,
        templates: templates.map(({ id, label, amount, goalId, subItemId, isMonthlyPrimary }) => ({
          id,
          label: label.trim(),
          amount: Number(amount),
          goalId: goalId || null,
          ...(goalId && subItemId && { subItemId }),
          isMonthlyPrimary: Boolean(isMonthlyPrimary),
        })),
      }),
    )
  }

  return (
    <Modal title="⚙️ 發薪日與快捷模板" onClose={onClose}>
      <form className="space-y-5" onSubmit={submit}>
        <p className="text-sm leading-relaxed text-ink-soft">這是 {role} 專屬的設定。發薪日當天起 {GRACE_DAYS} 天內，主畫面會提醒你用主打模板一鍵存入。</p>
        <Field label="每月發薪日">
          <select className="field" value={payday} onChange={(event) => setPayday(event.target.value)}>
            <option value="">不提醒</option>
            {DAYS.map((day) => (
              <option key={day} value={day}>
                每月 {day} 號{day >= 29 ? '（當月沒有這天時以月底計算）' : ''}
              </option>
            ))}
          </select>
        </Field>

        <section className="space-y-3">
          <h3 className="text-sm font-medium text-ink-soft">⚡ 快捷存款模板</h3>
          {templates.length === 0 && <p className="rounded-2xl bg-blush-50 px-4 py-3 text-sm text-ink-soft">還沒有模板，新增一個常用的存款組合吧！</p>}
          <ul className="space-y-3">
            {templates.map((template, index) => (
              <TemplateEditor
                key={template.id}
                template={template}
                index={index}
                goals={active}
                onChange={change}
                onRemove={() => remove(template.id)}
              />
            ))}
          </ul>
          {templates.length < MAX_TEMPLATES && (
            <button type="button" className="btn btn-secondary w-full border-dashed" onClick={add}>
              <PlusIcon />
              新增模板
            </button>
          )}
        </section>
        <FormFooter error={error} busy={busy} submitLabel="儲存" onCancel={onClose} />
      </form>
    </Modal>
  )
}
