import { useEffect, useRef, useState } from 'react'

function NavIcon({ children }) {
  return (
    <svg className="size-5.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

// 由左至右的順序就是畫面順序；main 為正中間的主頁，常駐一顆同材質的玻璃水珠，和其他分頁區分
export const TABS = [
  {
    key: 'memories',
    label: '出發回憶',
    icon: (
      <NavIcon>
        <path d="M12 6.5C9.6 5 6.5 4.6 3.5 5.2v13c3-.6 6.1-.2 8.5 1.3 2.4-1.5 5.5-1.9 8.5-1.3v-13C17.5 4.6 14.4 5 12 6.5zM12 6.5v13" />
        <path d="M16.3 13.6c-1.6-1-2.2-1.8-2-2.6.3-.9 1.4-1 2-.2.6-.8 1.7-.7 2 .2.2.8-.4 1.6-2 2.6z" fill="currentColor" stroke="none" />
      </NavIcon>
    ),
  },
  {
    key: 'collection',
    label: '收藏',
    icon: (
      <NavIcon>
        <rect x="4.5" y="3" width="15" height="16.5" rx="2.2" />
        <path d="M4.5 11.2h15M7 19.5V21M17 19.5V21M8 11.2V8.6l2.2-1.9 2.2 1.9v2.6M14.6 11.2V7.6h2v3.6" />
        <path d="M9 17v-2.6a3 3 0 0 1 6 0V17z" />
      </NavIcon>
    ),
  },
  {
    key: 'home',
    label: '主頁',
    main: true,
    icon: (
      <NavIcon>
        <path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" fill="currentColor" fillOpacity="0.18" />
      </NavIcon>
    ),
  },
  {
    key: 'tasks',
    label: '旅行',
    icon: (
      <NavIcon>
        <rect x="5" y="4" width="14" height="17" rx="3" />
        <path d="M9 4.5V3h6v1.5M8.5 11l1.8 1.8L14 9.2M8.5 16.5h7" />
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
]

const COUNT = TABS.length
export const MAIN_INDEX = TABS.findIndex(({ main }) => main)

// iOS 液態玻璃風格的懸浮膠囊導覽列；選中的分頁背後有一顆會滑動的透光水滴。
// 按住導覽列左右滑動時，水滴 1:1 跟著手指（或游標）移動並微微膨脹，經過的圖示像被透鏡放大；
// 放手時吸附到最接近的分頁並切換。輕點一下照樣直接切換；鍵盤操作走按鈕的 click。
// 按住滑動時上方畫面同步跟著水滴移動：開始滑動時呼叫 onPreviewStart（回傳 true 表示畫面接手），
// 之後每次移動以 onPreview(連續進度) 回報，放手時 onPreviewEnd(最近的分頁)；沒有滑動的輕點仍走 onChange。
// indicatorRef：拖曳主內容切換分頁時，TabPager 直接移動水滴跟著手指
export default function BottomNav({ active, onChange, indicatorRef, onPreviewStart, onPreview, onPreviewEnd }) {
  const index = TABS.findIndex(({ key }) => key === active)
  // 放手後畫面吸附中：水滴先停在選中的分頁，等切換完成
  const [landing, setLanding] = useState(null)
  useEffect(() => setLanding(null), [active])
  // 按住時水滴中心所在的位置，以分頁為單位（0 ～ COUNT - 1 的小數）；沒按住時為 null
  const [lens, setLens] = useState(null)
  const gridRef = useRef(null)
  const pointer = useRef(null)
  const press = useRef(null)
  const frame = useRef(0)
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  const hovered = lens == null ? null : Math.round(lens)

  function lensAt(clientX) {
    const rect = gridRef.current.getBoundingClientRect()
    const width = rect.width / COUNT
    const center = Math.max(width / 2, Math.min(rect.width - width / 2, clientX - rect.left))
    return center / width - 0.5
  }

  function stopFrame() {
    cancelAnimationFrame(frame.current)
    frame.current = 0
  }

  function handlePointerDown(event) {
    if (event.button !== 0 || pointer.current != null) return
    pointer.current = event.pointerId
    press.current = { x: event.clientX, previewing: false, hovered: Math.round(lensAt(event.clientX)) }
    // 手指滑出按鈕也持續收到移動事件
    gridRef.current.setPointerCapture(event.pointerId)
    setLens(lensAt(event.clientX))
  }
  function handlePointerMove(event) {
    if (event.pointerId !== pointer.current) return
    const next = lensAt(event.clientX)
    // 開始滑動才讓上方畫面跟著預覽；只是按著或輕點不動畫面
    const p = press.current
    if (!p.moved && Math.abs(event.clientX - p.x) > 6) {
      p.moved = true
      p.previewing = Boolean(onPreviewStart?.())
    }
    if (p.previewing) onPreview?.(next)
    // 手指一幀內可能回報好幾次位置，水滴每幀只畫最新的一次
    p.next = next
    frame.current ||= requestAnimationFrame(() => {
      frame.current = 0
      // 換到另一個分頁時輕輕震動一下（支援的裝置才有）
      if (Math.round(p.next) !== p.hovered) navigator.vibrate?.(6)
      p.hovered = Math.round(p.next)
      setLens(p.next)
    })
  }
  function handlePointerUp(event) {
    if (event.pointerId !== pointer.current) return
    pointer.current = null
    const to = Math.round(lensAt(event.clientX))
    stopFrame()
    setLens(null)
    if (press.current.previewing) {
      if (to !== index) setLanding(to)
      onPreviewEnd?.(to)
    } else if (TABS[to]) onChange(TABS[to].key)
  }
  function handlePointerCancel(event) {
    if (event.pointerId !== pointer.current) return
    pointer.current = null
    stopFrame()
    setLens(null)
    if (press.current.previewing) onPreviewEnd?.(index)
  }

  const pressing = lens != null
  // 水滴與主頁水珠融合的程度（0～1）：越靠近主頁就脹得越高，停在主頁時兩顆剛好重合。
  // 輕點切換時由 TabPager 在滑動一開始就改 --main，滑過去的途中就開始融合
  const spot = pressing ? lens : (landing ?? index)
  const merge = Math.max(0, 1 - Math.abs(spot - MAIN_INDEX))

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
      <div
        ref={gridRef}
        className="relative grid touch-none grid-cols-5 select-none [-webkit-touch-callout:none]"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onContextMenu={(event) => event.preventDefault()}
      >
        {/* 主頁常駐的玻璃水珠：上下比導覽列各多出約 3px；不可再高，否則會碰到固定在導覽列上方的按鈕列 */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-y-2.5 w-1/5 rounded-full border border-white bg-linear-to-b from-white/90 via-blush-100/80 to-blush-200/80 shadow-[inset_0_1px_1px_rgba(255,255,255,0.95),inset_0_-3px_8px_rgba(219,112,147,0.18),0_4px_14px_rgba(219,112,147,0.2)]"
          style={{ left: `${MAIN_INDEX * (100 / COUNT)}%` }}
        >
          <span className="absolute inset-x-4 top-1 h-1/4 rounded-full bg-linear-to-b from-white to-transparent" />
        </span>
        {/* 外層負責左右位置（按住時零延遲跟手，放手後柔和吸附），內層負責膨脹與玻璃質感 */}
        <span
          ref={indicatorRef}
          aria-hidden="true"
          // 放手後的吸附動畫寫在 class；TabPager 拖曳時會暫時改 inline 的 transition，結束後清掉就回到這裡
          className="pointer-events-none absolute inset-y-0 left-0 w-1/5 transition-transform duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{
            transform: `translateX(${spot * 100}%)`,
            '--main': merge,
            transition: pressing ? 'none' : undefined,
          }}
        >
          <span
            className={`absolute inset-x-0 inset-y-[calc(var(--main)*-0.625rem)] rounded-full border ${pressing ? 'transition-[transform,background-color,box-shadow,border-color]' : 'transition-[top,bottom,transform,background-color,box-shadow,border-color]'} duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              pressing
                ? 'scale-x-[1.12] scale-y-[1.08] border-white bg-rose-300/25 shadow-[inset_0_1px_1px_rgba(255,255,255,0.95),inset_0_-2px_6px_rgba(219,112,147,0.18),0_6px_20px_rgba(219,112,147,0.35)]'
                : 'border-white/70 bg-rose-400/20 shadow-inner'
            }`}
          >
            {/* 透鏡上緣的晶亮高光 */}
            <span
              className={`absolute inset-x-3 top-0.5 h-1/3 rounded-full bg-linear-to-b from-white/80 to-transparent transition-opacity duration-300 ${pressing ? 'opacity-100' : 'opacity-0'}`}
            />
          </span>
        </span>
        {TABS.map(({ key, label, icon, building, main }, i) => {
          const selected = key === active
          // 按住時依與水滴中心的距離放大，正下方的選項轉為莓果紅
          const near = pressing ? Math.max(0, 1 - Math.abs(lens - i)) : 0
          const lit = pressing ? i === hovered : selected
          const scale = pressing ? 1 + 0.22 * near : selected ? 1.1 : 1
          return (
            <button
              key={key}
              type="button"
              aria-current={selected ? 'page' : undefined}
              className={`relative flex min-h-13 min-w-0 flex-col items-center justify-center gap-0.5 rounded-full px-0.5 transition-colors duration-200 sm:px-2 ${
                lit ? 'text-rose-deeper' : main ? 'text-rose-deep' : 'text-ink-soft hover:text-rose-deep'
              }`}
              // 滑鼠與觸控由上面的按住滑動處理；這裡只處理鍵盤（Enter／空白鍵的 click 沒有點擊次數）
              onClick={(event) => event.detail === 0 && onChange(key)}
            >
              <span
                className={`relative ${pressing ? '' : 'transition-transform duration-300'}`}
                style={{ transform: `scale(${main ? scale * 1.12 : scale}) translateY(${pressing ? -2 * near : 0}px)` }}
              >
                {icon}
                {building && (
                  <span aria-hidden="true" className="absolute -top-1.5 -right-2.5 text-[0.625rem] leading-none">
                    🚧
                  </span>
                )}
              </span>
              <span
                className={`max-w-full truncate text-[11px] leading-tight tracking-tight whitespace-nowrap sm:text-xs sm:tracking-normal ${lit || main ? 'font-bold' : 'font-medium'} ${pressing ? '' : 'transition-transform duration-300'}`}
                style={{ transform: `scale(${pressing ? 1 + 0.08 * near : 1})` }}
              >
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
