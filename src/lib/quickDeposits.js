import { isCompleted } from './fund.js'

// 個人的發薪日與快捷存款模板：userSettings/{V|J} = { payday?, templates, skippedMonth? }
// templates = [{ id, label, amount, goalId, subItemId?, isMonthlyPrimary }]；上限需與 firestore.rules 一致。
export const MAX_TEMPLATES = 10
export const MAX_LABEL = 20
// 發薪日當天與之後 3 天都會提醒
export const GRACE_DAYS = 3

export const newTemplateId = () => `tpl_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

const monthKey = (year, month) => `${year}-${String(month + 1).padStart(2, '0')}`

// 發薪日 31 號而當月只有 30 天時，以當月最後一天計算。
function paydayIn(year, month, payday) {
  const last = new Date(year, month + 1, 0).getDate()
  return new Date(year, month, Math.min(payday, last))
}

// 今天落在哪個月的提醒期間（發薪日起 GRACE_DAYS 天內，月底發薪時可能跨到下個月）；不在期間內回傳 null。
// 回傳 { key: 'YYYY-MM', start: 該月 1 號的時間 }，該月內有存入過就算完成。
export function paydayCycle(payday, now = new Date()) {
  if (!payday) return null
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  for (const offset of [0, -1]) {
    const year = now.getFullYear()
    const month = now.getMonth() + offset
    const start = paydayIn(year, month, payday)
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + GRACE_DAYS)
    if (today >= start && today <= end) {
      return { key: monthKey(start.getFullYear(), start.getMonth()), start: new Date(start.getFullYear(), start.getMonth(), 1).getTime() }
    }
  }
  return null
}

// 模板實際要存入的目標與內項：目標已刪除或已出發時退回未指定目標，內項不存在時不指定。
export function resolveTemplate(template, goals) {
  const goal = goals.find((item) => item.id === template.goalId && !isCompleted(item))
  const subItem = goal?.subItems.find((item) => item.id === template.subItemId)
  return { goal, subItem }
}

// 這個月是否已經用主打模板（或相同目標＋金額）存入過。
const isDoneBy = (template, goal, role, since) => (item) =>
  item.type === 'deposit' &&
  item.by === role &&
  item.createdAt >= since &&
  (item.templateId === template.id || ((item.goalId ?? null) === (goal?.id ?? null) && item.amount === template.amount))

// 需要提醒時回傳 { template, goal, subItem, cycleKey }，否則回傳 null。
export function paydayReminder(settings, role, goals, transactions, now = new Date()) {
  const template = settings?.templates.find((item) => item.isMonthlyPrimary)
  const cycle = paydayCycle(settings?.payday, now)
  if (!template || !cycle || settings.skippedMonth === cycle.key) return null
  const { goal, subItem } = resolveTemplate(template, goals)
  if (transactions.some(isDoneBy(template, goal, role, cycle.start))) return null
  return { template, goal, subItem, cycleKey: cycle.key }
}

// 由模板建立存入紀錄（不含 note 以外的使用者輸入）。
export const templateRecord = (template, goals, role) => {
  const { goal, subItem } = resolveTemplate(template, goals)
  return {
    type: 'deposit',
    by: role,
    amount: template.amount,
    goalId: goal?.id ?? null,
    goalName: goal?.name ?? null,
    subItemId: subItem?.id,
    templateId: template.id,
    note: template.label,
  }
}
