// V 是管理員，永遠可以使用全部功能；這裡是 V 可以替 J 開關的功能。
// byDefault 是還沒設定過時的預設值，需與 firestore.rules 一致。
// optional 的項目和預設值相同時不存：後台還是舊版規則時，其他開關照樣能儲存。
export const FEATURES = [
  { key: 'deposit', label: '存入', byDefault: true },
  { key: 'withdraw', label: '取出與完成出發', byDefault: true },
  { key: 'editGoals', label: '新增、編輯與排序目標', byDefault: true },
  { key: 'deleteGoals', label: '刪除目標', byDefault: true },
  { key: 'deleteTransactions', label: '刪除明細', byDefault: false },
  { key: 'editExpenses', label: '修改旅費', byDefault: true, optional: true },
  { key: 'deleteExpenses', label: '刪除旅費', byDefault: true, optional: true },
]

const build = (valueOf) => Object.fromEntries(FEATURES.map((feature) => [feature.key, valueOf(feature)]))

export const isAdmin = (role) => role === 'V'
export const ALL_ALLOWED = build(() => true)
export const toSaved = (values) =>
  Object.fromEntries(FEATURES.filter(({ key, byDefault, optional }) => !optional || values[key] !== byDefault).map(({ key }) => [key, values[key]]))
export const withDefaults = (saved) => build(({ key, byDefault }) => saved?.[key] ?? byDefault)
