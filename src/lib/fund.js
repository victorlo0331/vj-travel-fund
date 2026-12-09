// 交易的 type：deposit（存入）／withdraw（取出）；by：V／J
// 目標被刪除後，其交易會自動歸入「未指定目標」。
export function summarize(goals, transactions) {
  const deposits = { V: 0, J: 0 }
  const goalBalances = Object.fromEntries(goals.map((goal) => [goal.id, 0]))
  let total = 0
  let unassigned = 0

  for (const { type, by, amount, goalId } of transactions) {
    const signed = type === 'deposit' ? amount : -amount
    if (type === 'deposit') deposits[by] += amount
    total += signed
    if (goalId && goalId in goalBalances) goalBalances[goalId] += signed
    else unassigned += signed
  }

  return { deposits, total, unassigned, goalBalances }
}
