function NavIcon({ children }) {
  return (
    <svg className="size-5.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

export const TABS = [
  {
    key: 'home',
    label: '主頁',
    icon: (
      <NavIcon>
        <path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" />
      </NavIcon>
    ),
  },
  {
    key: 'tasks',
    label: '旅行任務',
    icon: (
      <NavIcon>
        <rect x="5" y="4" width="14" height="17" rx="3" />
        <path d="M9 4.5V3h6v1.5M8.5 11l1.8 1.8L14 9.2M8.5 16.5h7" />
      </NavIcon>
    ),
  },
  {
    key: 'dev1',
    label: '美食口袋',
    building: true,
    icon: (
      <NavIcon>
        <path d="M7 8h10l-1.4 12a1 1 0 0 1-1 .9H9.4a1 1 0 0 1-1-.9zM6 8h12M13 8l2-5" />
        <circle cx="10.5" cy="17" r=".6" fill="currentColor" />
        <circle cx="13.5" cy="17" r=".6" fill="currentColor" />
      </NavIcon>
    ),
  },
  {
    key: 'dev2',
    label: '回憶拍立得',
    building: true,
    icon: (
      <NavIcon>
        <rect x="4" y="4" width="16" height="17" rx="2" />
        <rect x="7" y="7" width="10" height="9" rx="1" />
        <path d="M12 13.6c-1.6-1-2.2-1.8-2-2.6.3-.9 1.4-1 2-.2.6-.8 1.7-.7 2 .2.2.8-.4 1.6-2 2.6z" fill="currentColor" stroke="none" />
      </NavIcon>
    ),
  },
  {
    key: 'dev3',
    label: '神秘彩蛋',
    building: true,
    icon: (
      <NavIcon>
        <path d="M12 3c3.6 0 6.5 5 6.5 9.5a6.5 6.5 0 0 1-13 0C5.5 8 8.4 3 12 3z" />
        <path d="M6 11.5l2.5 1.5 2-1.5 2 1.5 2-1.5 2 1.5 1.6-1" />
      </NavIcon>
    ),
  },
]

// iOS 液態玻璃風格的懸浮膠囊導覽列；選中的分頁背後有一顆會滑動的透光水滴。
// indicatorRef：拖曳切換分頁時，TabPager 直接移動水滴跟著手指
export default function BottomNav({ active, onChange, indicatorRef }) {
  const index = TABS.findIndex(({ key }) => key === active)

  return (
    <>
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-[calc(5.5rem+env(safe-area-inset-bottom))] bg-linear-to-t from-cream via-cream/85 to-transparent"
    />
    <nav
      aria-label="主要分頁"
      className="fixed inset-x-3 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 mx-auto max-w-[30rem] rounded-full border border-white/80 bg-white/65 p-1.5 shadow-[0_8px_32px_rgba(219,112,147,0.18)] backdrop-blur-xl backdrop-saturate-150"
    >
      {/* 玻璃上緣的反光 */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-6 top-0 h-px bg-linear-to-r from-transparent via-white to-transparent" />
      <div className="relative grid grid-cols-5">
        <span
          ref={indicatorRef}
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-1/5 rounded-full border border-white/70 bg-rose-400/20 shadow-inner backdrop-blur-md transition-transform duration-300 ease-out"
          style={{ transform: `translateX(${index * 100}%)` }}
        />
        {TABS.map(({ key, label, icon, building }) => {
          const selected = key === active
          return (
            <button
              key={key}
              type="button"
              aria-current={selected ? 'page' : undefined}
              className={`relative flex min-h-13 min-w-0 flex-col items-center justify-center gap-0.5 rounded-full px-0.5 transition-colors sm:px-2 duration-300 ${
                selected ? 'text-rose-deeper' : 'text-ink-soft hover:text-rose-deep'
              }`}
              onClick={() => onChange(key)}
            >
              <span className={`relative transition-transform duration-300 ${selected ? 'scale-110' : ''}`}>
                {icon}
                {building && (
                  <span aria-hidden="true" className="absolute -top-1.5 -right-2.5 text-[0.625rem] leading-none">
                    🚧
                  </span>
                )}
              </span>
              <span className={`max-w-full truncate text-[11px] leading-tight tracking-tight whitespace-nowrap sm:text-xs sm:tracking-normal ${selected ? 'font-bold' : 'font-medium'}`}>
                {label}
                {building && <span className="sr-only">（施工中）</span>}
              </span>
            </button>
          )
        })}
      </div>
    </nav>
    </>
  )
}
