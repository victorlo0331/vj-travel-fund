import { formatMoney } from '../lib/format.js'

const Em = ({ children }) => <strong className="font-bold text-rose-deep tabular-nums">{children}</strong>

const PaidBadge = () => (
  <span className="ml-0.5 inline-block rounded-full bg-gold px-1.5 py-0.5 text-[0.6875rem] leading-none font-medium whitespace-nowrap text-white">已訂 ✓</span>
)

// 進度條下方的內項小字，已存到的打勾並淡化；有 onTogglePaid 時，點一下可切換「已訂」。
export function BudgetTags({ items, current, onTogglePaid }) {
  if (items.length === 0) return null
  const Tag = onTogglePaid ? 'button' : 'span'

  return (
    <>
      <ul aria-label="預算明細" className="mt-3 flex flex-wrap gap-1.5 text-xs">
        {items.map((item) => (
          <li key={item.id} className="max-w-full">
            <Tag
              {...(onTogglePaid && {
                type: 'button',
                title: item.isPaid ? '點一下取消「已訂」' : '點一下標記為「已訂」',
                'aria-pressed': Boolean(item.isPaid),
                onClick: () => onTogglePaid(item),
              })}
              className={`inline-block max-w-full rounded-full border px-2.5 text-left break-words ${
                item.id === current?.id ? 'border-gold-light bg-white' : 'border-transparent bg-blush-50'
              } ${onTogglePaid ? 'min-h-8 py-1.5 transition-colors hover:bg-blush-100' : 'py-1'}`}
            >
              <span className={item.done ? 'opacity-75' : ''}>
                {item.done && (
                  <span className="mr-1 font-bold text-rose-deep">
                    <span aria-hidden="true">✓</span>
                    <span className="sr-only">已達成</span>
                  </span>
                )}
                {item.name} <span className="font-medium whitespace-nowrap text-rose-deep tabular-nums">{formatMoney(item.amount)}</span>
              </span>
              {item.isPaid && (
                <>
                  {' '}
                  <PaidBadge />
                </>
              )}
            </Tag>
          </li>
        ))}
      </ul>
      {onTogglePaid && !items.some((item) => item.isPaid) && <p className="mt-1.5 text-xs text-ink-soft">訂好或付清了？點一下項目就能標記「已訂」。</p>}
    </>
  )
}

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
        距離你的「<Em>{current.name}</Em>」還剩 <Em>{formatMoney(currentRemaining)}</Em> 喔～加油！
      </>
    )
  }
  return (
    <>
      「{previous.name}」已達成 ✨ 距離你的「<Em>{current.name}</Em>」還剩 <Em>{formatMoney(currentRemaining)}</Em> 喔，再加把勁！
    </>
  )
}
