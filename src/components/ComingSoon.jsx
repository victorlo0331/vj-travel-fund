// 尚在開發中的分頁：各自有一張可愛的施工中插畫、開發進度條與回主頁的按鈕。

// 共用的小零件：迷你工程帽
function HardHat({ x, y, width = 70 }) {
  const s = width / 70
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M6 30 Q35 -8 64 30 Z" fill="#f3c27a" stroke="#d99a4e" strokeWidth="2" strokeLinejoin="round" />
      <path d="M35 4 L35 30" stroke="#d99a4e" strokeWidth="3" strokeLinecap="round" />
      <rect x="0" y="27" width="70" height="8" rx="4" fill="#f0b25e" stroke="#d99a4e" strokeWidth="2" />
      <path d="M18 15 Q24 8 30 7" stroke="#fff6e6" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.8" />
    </g>
  )
}

const Sparkle = ({ x, y, r = 6, color = '#ffffff' }) => (
  <path d={`M${x} ${y - r} L${x + r * 0.3} ${y - r * 0.3} L${x + r} ${y} L${x + r * 0.3} ${y + r * 0.3} L${x} ${y + r} L${x - r * 0.3} ${y + r * 0.3} L${x - r} ${y} L${x - r * 0.3} ${y - r * 0.3} Z`} fill={color} />
)

const Face = ({ cx, cy, gap = 26 }) => (
  <g>
    <circle cx={cx - gap / 2} cy={cy} r="3.6" fill="#4a2f36" />
    <circle cx={cx + gap / 2} cy={cy} r="3.6" fill="#4a2f36" />
    <circle cx={cx - gap / 2 + 1.2} cy={cy - 1.2} r="1.1" fill="#fff" />
    <circle cx={cx + gap / 2 + 1.2} cy={cy - 1.2} r="1.1" fill="#fff" />
    <circle cx={cx - gap / 2 - 8} cy={cy + 9} r="6" fill="#ef8fa3" opacity="0.45" />
    <circle cx={cx + gap / 2 + 8} cy={cy + 9} r="6" fill="#ef8fa3" opacity="0.45" />
  </g>
)

// 戴安全帽、拿著愛心相機的 Q 版小飛機
function PlaneIllustration() {
  return (
    <svg viewBox="0 0 240 200" className="h-full w-full" role="img" aria-label="戴著安全帽、拿著愛心相機的 Q 版小飛機">
      {/* 雲朵 */}
      <g fill="#ffffff" opacity="0.95">
        <path d="M18 160 a14 14 0 0 1 24 -10 a16 16 0 0 1 30 6 a11 11 0 0 1 4 21 h-52 a10 10 0 0 1 -6 -17 Z" />
        <path d="M168 40 a10 10 0 0 1 18 -6 a12 12 0 0 1 22 5 a8 8 0 0 1 2 15 h-38 a7 7 0 0 1 -4 -14 Z" />
      </g>
      <ellipse cx="120" cy="188" rx="70" ry="7" fill="#f6ccd1" opacity="0.6" />
      {/* 尾翼與機翼 */}
      <path d="M44 92 L30 52 Q30 46 37 48 L66 84 Z" fill="#e0718a" />
      <path d="M96 118 L70 160 Q68 168 77 166 L128 122 Z" fill="#edaab3" stroke="#e0718a" strokeWidth="2" strokeLinejoin="round" />
      {/* 機身 */}
      <path d="M38 100 Q38 76 80 74 L160 72 Q204 74 204 104 Q204 132 160 134 L80 134 Q38 132 38 110 Z" fill="#ffffff" stroke="#edaab3" strokeWidth="3" />
      <path d="M44 112 Q100 120 200 112" stroke="#f6ccd1" strokeWidth="6" fill="none" strokeLinecap="round" />
      <circle cx="84" cy="96" r="7" fill="#fbe3e5" stroke="#edaab3" strokeWidth="2" />
      <circle cx="106" cy="96" r="7" fill="#fbe3e5" stroke="#edaab3" strokeWidth="2" />
      <circle cx="128" cy="96" r="7" fill="#fbe3e5" stroke="#edaab3" strokeWidth="2" />
      {/* 臉 */}
      <Face cx={174} cy={102} gap={18} />
      <path d="M170 113 q4 4 8 0" stroke="#4a2f36" strokeWidth="2" fill="none" strokeLinecap="round" />
      <HardHat x={151} y={51} width={48} />
      {/* 上方機翼 */}
      <path d="M104 80 L84 46 Q82 40 90 41 L130 78 Z" fill="#f6b9c3" stroke="#e0718a" strokeWidth="2" strokeLinejoin="round" />
      {/* 愛心相機 */}
      <path d="M150 134 Q156 146 160 150" stroke="#b14660" strokeWidth="2.5" fill="none" />
      <g transform="translate(140 148) rotate(-8)">
        <rect x="0" y="6" width="44" height="30" rx="8" fill="#e0718a" />
        <rect x="8" y="0" width="14" height="9" rx="3" fill="#b14660" />
        <circle cx="22" cy="21" r="10" fill="#fff6ef" />
        <path d="M22 27 Q14 21 17 17 Q20 14 22 18 Q24 14 27 17 Q30 21 22 27 Z" fill="#e0718a" />
        <circle cx="37" cy="12" r="2.4" fill="#fff6ef" />
      </g>
      <Sparkle x={202} y={150} r={7} color="#f3c27a" />
      <Sparkle x={26} y={34} r={6} />
    </svg>
  )
}

export const COMING_SOON = {
  dev2: { Illustration: PlaneIllustration, title: '雙人回憶拍立得牆搭建中 📸', text: '小飛機正在搬運相紙與愛心夾子，很快就能把每趟旅行的照片貼成一整面回憶牆。', progress: 20 },
}

export default function ComingSoon({ tab, onGoHome }) {
  const { Illustration, title, text, progress } = COMING_SOON[tab]
  return (
    <div className="mx-auto max-w-lg pt-2">
      <section className="card overflow-hidden text-center">
        <div className="relative bg-linear-to-br from-blush-100 via-blush-50 to-amber-soft/60 px-6 pt-8 pb-4">
          <span className="absolute top-4 right-4 rounded-full border border-amber/50 bg-white/80 px-3 py-1 text-xs font-medium text-amber-deep shadow-card">🚧 施工中</span>
          <div className="mx-auto aspect-6/5 w-full max-w-72">
            <Illustration />
          </div>
        </div>
        <div className="px-6 pt-5 pb-7">
          <h1 className="text-xl font-bold text-balance text-rose-deeper sm:text-2xl">{title}</h1>
          <p className="mt-3 text-sm leading-relaxed text-pretty text-ink-soft">{text}</p>
          <div className="mt-6 text-left">
            <div className="flex items-baseline justify-between text-sm tabular-nums">
              <span className="font-medium text-ink-soft">開發進度</span>
              <span className="font-medium text-gold">{progress}%</span>
            </div>
            <div role="progressbar" aria-label="開發進度" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} className="mt-2 h-3 overflow-hidden rounded-full bg-blush-100">
              <div
                className="h-full rounded-full bg-[repeating-linear-gradient(135deg,var(--color-blush-300)_0_10px,var(--color-gold-light)_10px_20px)]"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
          <button type="button" className="btn btn-primary mt-7 min-h-12 w-full" onClick={onGoHome}>
            先回主頁存旅遊基金 💕
          </button>
        </div>
      </section>
    </div>
  )
}
