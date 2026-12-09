const money = new Intl.NumberFormat('zh-TW')
const dateTime = new Intl.DateTimeFormat('zh-TW', {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

export const formatMoney = (amount) => `NT$${money.format(amount)}`
export const formatDateTime = (ms) => dateTime.format(ms)
