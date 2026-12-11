import { formatMoney } from '../lib/format.js'
import { OWNERS, ownerOf } from '../lib/fund.js'
import OwnerTag from './OwnerTag.jsx'
import PaidHint from './PaidHint.jsx'

const Em = ({ children }) => <strong className="font-bold text-rose-deep tabular-nums">{children}</strong>

const PaidBadge = () => (
  <span className="inline-block rounded-full bg-gold px-1.5 py-0.5 text-[0.6875rem] leading-none font-medium whitespace-nowrap text-white">已訂 ✓</span>
)

const barTones = {
  V: 'bg-gold',
  J: 'bg-blush-300',
  shared: 'bg-linear-to-r from-blush-300 to-gold',
}

// 進度條下方的預算內項，一項一列並各有小進度條。
// 有 onTogglePaid 時，點一下可切換「已訂」；有 onHintSeen 時顯示操作提示。
export function BudgetRows({ items, onTogglePaid, onHintSeen }) {
  if (items.length === 0) return null
  const Row = onTogglePaid ? 'button' : 'div'

  return (
    <>
      <ul aria-label="預算明細" className="mt-3 divide-y divide-blush-100 rounded-2xl bg-blush-50/60 px-1 py-1">
        {items.map((item) => (
          <li key={item.id}>
            <Row
              {...(onTogglePaid && {
                type: 'button',
                title: item.isPaid ? '點一下取消「已訂」' : '點一下標記為「已訂」',
                'aria-pressed': Boolean(item.isPaid),
                onClick: () => onTogglePaid(item),
              })}
              className={`block w-full rounded-xl px-2 py-2 text-left text-sm ${onTogglePaid ? 'transition-colors hover:bg-blush-100/70' : ''}`}
            >
              {/* 手機分成兩行：名稱一行，金額與百分比靠右一行 */}
              <span className="flex flex-col gap-x-3 gap-y-1 sm:flex-row sm:items-start sm:justify-between">
                <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
                  <OwnerTag item={item} />
                  <span className="min-w-0 break-words">{item.name}</span>
                  {item.isPaid && <PaidBadge />}
                </span>
                <span className="shrink-0 text-right whitespace-nowrap tabular-nums">
                  <span className="sr-only">目標與已存金額：</span>
                  <span className="text-ink-soft">{formatMoney(item.amount)} / </span>
                  <span className="font-medium text-rose-deep">{formatMoney(item.saved)}</span>
                  <span className={`ml-1 inline-block min-w-9 text-xs ${item.done ? 'font-bold text-rose-deep' : 'text-ink-soft'}`}>{item.percent}%</span>
                </span>
              </span>
              <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-blush-100">
                <span className={`block h-full rounded-full transition-[width] duration-500 ${barTones[ownerOf(item)]}`} style={{ width: `${item.percent}%` }} />
              </span>
            </Row>
          </li>
        ))}
      </ul>
      {onHintSeen && <PaidHint onSeen={onHintSeen} />}
    </>
  )
}

// 有歸屬的內項加上負責人，共同的則稱「你們的」。
const belongsTo = (item) => (ownerOf(item) === 'shared' ? '你們的' : ` ${OWNERS[ownerOf(item)]} 的`)

export function StageMessage({ progress, remaining }) {
  const { current, previous, currentRemaining } = progress

  if (remaining <= 0) return <Em>太棒了！預算全部達標，準備快樂出發囉 ✈️💕</Em>
  if (!current) {
    return (
      <>
        距離目標還剩 <Em>{formatMoney(remaining)}</Em> 喔～一起加油！
      </>
    )
  }
  if (!previous) {
    return (
      <>
        距離{belongsTo(current)}「<Em>{current.name}</Em>」還剩 <Em>{formatMoney(currentRemaining)}</Em> 喔～加油！
      </>
    )
  }
  return (
    <>
      {ownerOf(previous) !== 'shared' && belongsTo(previous).trimStart()}「{previous.name}」已達成 ✨ 距離{belongsTo(current)}「<Em>{current.name}</Em>」還剩 <Em>{formatMoney(currentRemaining)}</Em> 喔，再加把勁！
    </>
  )
}
