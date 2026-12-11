// 稱號小徽章，點擊開啟雙人里程碑圖鑑。
export default function MilestoneBadge({ person, milestones, onClick }) {
  const { title, medal } = milestones
  return (
    <button
      type="button"
      aria-label={`${person} 的稱號：${title.name}${medal ? `，獎章：${medal.name}` : ''}，查看里程碑圖鑑`}
      className="mt-2 inline-flex min-h-8 items-center justify-center rounded-full border border-gold-light bg-linear-to-r from-blush-50 to-blush-100 px-2 py-1 text-xs font-medium whitespace-nowrap text-rose-deeper shadow-card transition-colors hover:border-gold sm:px-3 sm:text-sm"
      onClick={onClick}
    >
      {title.name} {title.icon}
      {medal?.icon}
    </button>
  )
}
