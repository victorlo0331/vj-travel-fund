import { formatMoney } from './format.js'
import { budgetProgress, earmarksOf, goalShares, isCompleted, partnerOf, summarize } from './fund.js'

const LARGE = 5000
const SMALL = 500
const MILESTONES = [100, 80, 50]
const LAST_KEY = 'vj_last_quip'

const isNight = (hour) => hour >= 23 || hour < 4

// 整理這筆紀錄當下的情境。transactions 是存入或取出之前的明細。
export function quipContext({ goals, transactions, record, currentHour }) {
  const { by: role, amount, goalId } = record
  const next = [{ ...record, createdAt: Date.now() }, ...transactions]
  const before = summarize(goals, transactions)
  const after = summarize(goals, next)
  const type = record.advanceFor ? 'advance' : record.type
  const target = goals.find((goal) => goal.id === goalId)

  let goal = null
  if (target) {
    const itemsOf = (list) => budgetProgress(target.subItems, goalShares(goalId, list), earmarksOf(goalId, list)).items
    const balance = after.goalBalances[goalId]
    goal = {
      name: target.name,
      percentBefore: (before.goalBalances[goalId] / target.targetAmount) * 100,
      percent: (balance / target.targetAmount) * 100,
      remaining: Math.max(target.targetAmount - balance, 0),
      item: isCompleted(target) ? undefined : touchedItem(itemsOf(transactions), itemsOf(next), type === 'withdraw'),
    }
  }

  return {
    role,
    partner: partnerOf(role),
    type,
    amount,
    goal,
    owed: Math.max(after.debts[`${goalId}:${role}`]?.left ?? 0, 0),
    totals: { before: before.deposits, after: after.deposits },
    currentHour,
  }
}

// 這筆錢影響的內項：存入時優先選還沒存滿的（正在推進的那一項），取出時選被扣最多的。
function touchedItem(before, after, isWithdraw) {
  const changed = after.map((item, index) => ({ ...item, change: item.saved - before[index].saved }))
  if (isWithdraw) return changed.filter((item) => item.change < 0).sort((a, b) => a.change - b.change)[0]
  const pushed = changed.filter((item) => item.change > 0)
  return pushed.find((item) => !item.done) ?? pushed.at(-1)
}

// 每句台詞：[句型代號, 圖示, 內容, 權重]
function milestoneQuips({ goal, amount }) {
  const reached = goal && MILESTONES.find((mark) => goal.percentBefore < mark && goal.percent >= mark)
  const name = goal?.name
  if (reached === 100) {
    return [
      ['goal100-a', '🎉', `『${name}』100% 達標！行李箱可以拿出來了，我們要出發啦 ✈️`],
      ['goal100-b', '🏆', `歷史性的一刻！最後這 ${formatMoney(amount)}，讓『${name}』正式存滿 🎊`],
      ['goal100-c', '🥂', `『${name}』集滿了！今晚值得為你們乾一杯 💕`],
    ]
  }
  if (reached === 80) {
    return [
      ['goal80-a', '🛫', `『${name}』突破 80%！已經聞到機場的味道了，只差 ${formatMoney(goal.remaining)} ✨`],
      ['goal80-b', '🔥', `最後衝刺！『${name}』超過 80% 了，可以開始偷看行程囉 🗺️`],
    ]
  }
  if (reached === 50) {
    return [
      ['goal50-a', '🚩', `『${name}』過半了！從現在開始，每一步都離出發更近 💕`],
      ['goal50-b', '🎈', `一半達成！『${name}』還差 ${formatMoney(goal.remaining)}，你們超有默契 🥰`],
    ]
  }
  return []
}

function debtQuips({ type, role, partner, amount, owed, goal }) {
  const money = formatMoney(amount)
  if (type === 'advance') {
    return [
      ['advance-a', '🦸', `神隊友救場！${role} 幫 ${partner} 代墊了 ${money}，${partner} 記得用抱抱付利息 🤭`],
      ['advance-b', '🤝', `${partner} 的 ${money} 由 ${role} 先罩著，這就是被寵愛的感覺吧 💕`],
      ['advance-c', '🍰', `${role} 帥氣代墊 ${money}！${partner}，今天的甜點是不是該你請 👀`],
    ]
  }
  if (type !== 'repay') return []
  if (owed > 0) {
    return [
      ['repay-a', '💌', `${role} 還了 ${money}，信用滿分！再還 ${formatMoney(owed)} 就無債一身輕囉 ✨`],
      ['repay-b', '🌱', `有借有還，感情不散～『${goal.name}』的代墊只剩 ${formatMoney(owed)} 💕`],
    ]
  }
  return [
    ['repaid-a', '🕊️', `無債一身輕！${role} 把『${goal.name}』的代墊全部還清，信用滿分 💯`],
    ['repaid-b', '🏅', `${role} 榮獲「最佳信用獎」！${money} 準時歸還，${partner} 表示很感動 🥹`],
  ]
}

function overtakeQuips({ type, role, partner, totals }) {
  const rival = totals.before[partner]
  if (type !== 'deposit' || rival <= 0 || totals.before[role] > rival || totals.after[role] <= rival) return []
  const lead = formatMoney(totals.after[role] - rival)
  return [
    ['overtake-a', '🏎️', `超車成功！${role} 目前累積暫時領先 ${lead}，${partner} 要追上來嗎 😏`],
    ['overtake-b', '📣', `戰報快訊：${role} 以 ${lead} 之差超越 ${partner}，存錢王寶座換人坐 👑`],
  ]
}

function depositQuips({ role, amount, goal, currentHour }) {
  const money = formatMoney(amount)
  const quips = [
    ['deposit-a', '💝', `太棒了 ${role}！又存入 ${money}，離一起看世界更近一步囉 💕`, 1],
    ['deposit-b', '🧳', `叮咚！${role} 的 ${money} 已經變成旅行的期待值 ✨`, 1],
    ['deposit-c', '🥰', `有 ${role} 真好～未來的我們先為這 ${money} 說聲謝謝 💗`, 1],
  ]
  const item = goal?.item
  if (item?.done) {
    quips.push(['item-done-a', '✅', `『${item.name}』存滿了！清單又可以打勾一項，超有成就感 🎀`, 6])
    quips.push(['item-done-b', '🎁', `恭喜解鎖『${item.name}』！${role} 這筆補得剛剛好 💕`, 6])
  } else if (item) {
    const left = formatMoney(item.amount - item.saved)
    quips.push(['item-left', '🎯', `離『${item.name}』達標${item.percent >= 50 ? '只剩' : '還差'} ${left} 囉，再加把勁 ✨`, 6])
    if (item.percent > 0) quips.push(['item-percent', '🚀', `這筆存入直接把『${item.name}』推進到 ${item.percent}% 啦！`, 6])
  } else if (goal?.percentBefore >= 100) {
    quips.push(['goal-extra', '🥂', `『${goal.name}』早就達標了還繼續存，這趟是要升級豪華版了吧 ✨`, 6])
  } else if (goal) {
    quips.push(['goal-left', '🗺️', `『${goal.name}』還差 ${formatMoney(goal.remaining)}，一起慢慢把它填滿吧 💕`, 5])
  }
  if (amount >= LARGE) {
    quips.push(['large-a', '💎', `壕氣神隊友出現了！${role} 一出手就是 ${money}，請收下我的膝蓋 🙇`, 6])
    quips.push(['large-b', '🤩', `${money}！旅遊基金被 ${role} 的霸氣嚇到臉紅了 💗`, 6])
  }
  if (amount <= SMALL) {
    quips.push(['small-a', '🐿️', `積沙成塔！${role} 像小松鼠一樣，又藏好了 ${money} 🌰`, 5])
    quips.push(['small-b', '🌱', `${money} 也是滿滿的心意，小錢錢會長成大旅行喔 🌷`, 5])
  }
  if (isNight(currentHour)) {
    quips.push(['night-a', '🦉', `這麼晚了，夜貓子 ${role} 還在努力存旅遊基金？存完快去睡啦 🌙`, 6])
    quips.push(['night-b', '🌙', `深夜存下 ${money}，今晚的夢裡應該會有海邊和夕陽 💤`, 6])
  }
  return quips
}

function withdrawQuips({ role, partner, amount, goal, currentHour }) {
  const money = formatMoney(amount)
  if (amount >= LARGE) {
    const place = goal ? `『${goal.name}』` : '存錢筒'
    return [
      ['quake-a', '🌋', `旅遊基金大地震！${money} 瞬間消失，${place}請就地掩護 🫨`],
      ['quake-b', '🚨', `警報警報！${role} 搬走了 ${money}，${place}需要一個擁抱 🥺`],
      ['quake-c', '📉', `${place}震度 7 級！${money} 離家出走，記得帶它回來 💕`],
    ]
  }
  const quips = [
    ['withdraw-a', '🥺', `${role} 領走了 ${money}，旅遊基金表示：要早點回來喔`, 1],
    ['withdraw-b', '🕵️', `${money} 已離開存錢筒，${partner} 可能會想知道它去哪了 🤭`, 1],
  ]
  if (goal) {
    quips.push(['goal-snack', '👀', `從『${goal.name}』拿走 ${money}，確定不是偷拿去買宵夜嗎？`, 5])
    quips.push(['goal-away', '🧳', `『${goal.name}』默默退後了一步，現在還差 ${formatMoney(goal.remaining)} 😢`, goal.remaining > 0 ? 4 : 0])
  }
  if (goal?.item) {
    quips.push(['item-cry', '💸', `『${goal.item.name}』的進度條正在默默哭泣中…`, 5])
    quips.push(['item-drop', '🫣', `『${goal.item.name}』退回 ${goal.item.percent}% 了，它說它會堅強的 🥲`, 5])
  }
  if (isNight(currentHour)) quips.push(['night-out', '🌙', `深夜領出 ${money}？先說好，鹽酥雞要分 ${partner} 一半 🍗`, 6])
  return quips
}

// 依優先順序取第一組符合的情境；同一組內按權重隨機，並避開 lastId 的句型。
export function pickQuip(context, lastId, random = Math.random) {
  const groups = context.type === 'withdraw' ? [withdrawQuips] : [milestoneQuips, debtQuips, overtakeQuips, depositQuips]
  const quips = groups.map((build) => build(context)).find((list) => list.length > 0)
  const fresh = quips.filter(([id, , , weight = 1]) => id !== lastId && weight > 0)
  let rest = random() * fresh.reduce((sum, [, , , weight = 1]) => sum + weight, 0)
  const [id, icon, text] = fresh.find(([, , , weight = 1]) => (rest -= weight) < 0) ?? fresh.at(-1)
  return { id, icon, text }
}

// 記在這台裝置上，重新整理後也不會連續出現同一句；無法存取時只是少了這個保護。
export function nextQuip(context) {
  let lastId = null
  try {
    lastId = localStorage.getItem(LAST_KEY)
  } catch {
    // 略過
  }
  const quip = pickQuip(context, lastId)
  try {
    localStorage.setItem(LAST_KEY, quip.id)
  } catch {
    // 略過
  }
  return quip
}
