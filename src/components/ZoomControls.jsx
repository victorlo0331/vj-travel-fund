// 放大／縮小／重設視角按鈕組：與「雙人里程碑圖鑑」世界地圖右下角的按鈕同一款（白底圓角直排、細線分隔）
// controls：[[標籤, 圖示, 動作], …]；className 決定擺放位置
export default function ZoomControls({ controls, className = 'right-2 bottom-2' }) {
  return (
    <div className={`absolute flex flex-col overflow-hidden rounded-2xl border border-gold-light/70 bg-white/85 shadow-card backdrop-blur-sm ${className}`}>
      {controls.map(([label, icon, action]) => (
        <button
          key={label}
          type="button"
          aria-label={label}
          title={label}
          className="flex size-8 items-center justify-center text-base font-bold text-rose-deep transition-colors not-last:border-b not-last:border-blush-100 hover:bg-blush-50 sm:size-9"
          onClick={action}
        >
          {icon}
        </button>
      ))}
    </div>
  )
}
