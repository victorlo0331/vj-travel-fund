import { EXPENSE_CATEGORIES, isCash, isSettle, other, twdOf } from './expenses.js'
import { TRANSACTION_TYPES } from './fund.js'

const pad = (number) => String(number).padStart(2, '0')
const toDay = (date) => [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-')
const toTime = (date) => [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join(':')

// 開頭是 = + - @ 的文字會被 Excel 當成公式，前面加上單引號讓它維持文字。
const toText = (value) => (/^[=+\-@\t\r]/.test(value) ? `'${value}` : value)
const toCell = (value) => `"${String(value).replaceAll('"', '""')}"`

const toNote = ({ type, by, creditor, advanceFor, createdBy, amount, note }) =>
  [type === 'repay' && `${by} 還款給 ${creditor} NT$${amount}（不計入總金額）`, advanceFor && `幫 ${advanceFor} 代墊`, createdBy && `${createdBy} 代為新增`, note].filter(Boolean).join('：')

// 取出與完成出發以負數、還款以 0 表示，金額欄直接加總就等於目前總金額。
export function toCsv(transactions) {
  const rows = transactions.map((item) => {
    const date = new Date(item.createdAt)
    return [
      `${toDay(date)} ${toTime(date)}`,
      item.by,
      TRANSACTION_TYPES[item.type],
      item.type === 'deposit' ? item.amount : item.type === 'repay' ? 0 : -item.amount,
      toText(item.goalName ?? '未指定目標'),
      toText(toNote(item)),
    ]
  })
  return toLines([['日期時間', '操作人', '類型', '金額', '目標', '備註'], ...rows])
}
const toLines = (rows) => rows.map((row) => row.map(toCell).join(',')).join('\r\n')

// 旅費和存款分開計算，所以排成另一張表，不混進上面的金額欄
function expensesToCsv(expenses, goals) {
  const nameOf = (goalId) => goals.find(({ id }) => id === goalId)?.name ?? '已刪除的旅程'
  const rows = [...expenses]
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((item) => {
      const kind = isCash(item) ? '帶去的現金' : isSettle(item) ? `結清（補給 ${other(item.paidBy)}）` : '當地花費'
      const spend = !isCash(item) && !isSettle(item)
      return [
        spend ? item.date : toDay(new Date(item.createdAt)),
        toText(nameOf(item.goalId)),
        kind,
        item.paidBy,
        spend ? EXPENSE_CATEGORIES[item.category].label : '',
        spend ? (item.method === 'cash' ? '現金' : '刷卡或其他') : '',
        spend ? (item.split === 'shared' ? '兩人平分' : `只算 ${item.split} 的`) : '',
        item.currency,
        item.amount,
        item.rate,
        twdOf(item),
        toText(item.note),
      ]
    })
  return toLines([['旅費明細（和存款分開計算）'], ['日期', '旅程', '類型', '付款人', '類別', '付款方式', '分攤', '幣別', '金額', '匯率', '折合台幣', '備註'], ...rows])
}

export function downloadCsv(transactions, expenses, goals) {
  const text = [toCsv(transactions), expenses.length > 0 && expensesToCsv(expenses, goals)].filter(Boolean).join('\r\n\r\n')
  // 開頭的 BOM 讓 Excel 以 UTF-8 開啟，中文才不會亂碼
  const url = URL.createObjectURL(new Blob(['﻿', text], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `VJ旅遊基金明細_${toDay(new Date())}.csv`
  document.body.append(link)
  link.click()
  link.remove()
  // 等瀏覽器開始下載後再釋放
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
