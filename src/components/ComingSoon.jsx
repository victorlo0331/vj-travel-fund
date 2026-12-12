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

// 戴工程帽的粉色小熊與珍珠奶茶
function BearIllustration() {
  return (
    <svg viewBox="0 0 240 200" className="h-full w-full" role="img" aria-label="戴著工程帽的粉色小熊捧著珍珠奶茶">
      <ellipse cx="120" cy="186" rx="86" ry="9" fill="#f6ccd1" opacity="0.6" />
      {/* 珍珠奶茶 */}
      <g>
        <rect x="171" y="62" width="6" height="58" rx="3" fill="#e0718a" transform="rotate(14 174 90)" />
        <path d="M150 100 L196 100 L189 178 Q173 184 157 178 Z" fill="#fff6ef" stroke="#e3b7ae" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M152 118 L194 118 L189 178 Q173 184 157 178 Z" fill="#f3d0b8" />
        <ellipse cx="173" cy="100" rx="25" ry="6" fill="#fdf1f1" stroke="#e3b7ae" strokeWidth="2.5" />
        {[
          [162, 166],
          [172, 170],
          [182, 166],
          [166, 157],
          [178, 158],
          [172, 148],
        ].map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="4.6" fill="#6b3f3a" />
        ))}
        <path d="M164 130 q9 -6 18 0 q-9 9 -18 0 Z" fill="#ef8fa3" opacity="0.8" />
      </g>
      {/* 小熊 */}
      <g>
        <ellipse cx="96" cy="150" rx="46" ry="36" fill="#f6b9c3" />
        <ellipse cx="96" cy="156" rx="26" ry="22" fill="#fde4e6" />
        <ellipse cx="68" cy="180" rx="15" ry="8" fill="#eea3b1" />
        <ellipse cx="124" cy="180" rx="15" ry="8" fill="#eea3b1" />
        <circle cx="64" cy="64" r="14" fill="#f6b9c3" />
        <circle cx="128" cy="64" r="14" fill="#f6b9c3" />
        <circle cx="64" cy="64" r="7" fill="#fde4e6" />
        <circle cx="128" cy="64" r="7" fill="#fde4e6" />
        <circle cx="96" cy="94" r="42" fill="#f6b9c3" />
        <Face cx={96} cy={94} gap={30} />
        <ellipse cx="96" cy="109" rx="14" ry="10" fill="#fff1ee" />
        <ellipse cx="96" cy="104" rx="4.5" ry="3.4" fill="#4a2f36" />
        <path d="M90 111 q6 5 12 0" stroke="#4a2f36" strokeWidth="2" fill="none" strokeLinecap="round" />
        <HardHat x={58} y={38} width={76} />
        {/* 抱著奶茶的手 */}
        <ellipse cx="147" cy="138" rx="13" ry="10" fill="#f6b9c3" transform="rotate(-20 147 138)" />
      </g>
      <Sparkle x={36} y={52} r={7} color="#f3c27a" />
      <Sparkle x={212} y={64} r={6} />
      <circle cx="30" cy="110" r="3" fill="#edaab3" />
    </svg>
  )
}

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

// 戴工程帽的小豬撲滿正在蓋粉色小城堡
function PiggyIllustration() {
  return (
    <svg viewBox="0 0 240 200" className="h-full w-full" role="img" aria-label="戴著工程帽的小豬撲滿正在蓋粉色小城堡">
      <ellipse cx="120" cy="188" rx="96" ry="8" fill="#f6ccd1" opacity="0.6" />
      {/* 城堡 */}
      <g>
        <rect x="142" y="92" width="72" height="92" rx="4" fill="#fbe3e5" stroke="#edaab3" strokeWidth="2.5" />
        <rect x="132" y="70" width="24" height="114" rx="3" fill="#f6ccd1" stroke="#edaab3" strokeWidth="2.5" />
        <rect x="200" y="70" width="24" height="114" rx="3" fill="#f6ccd1" stroke="#edaab3" strokeWidth="2.5" />
        <path d="M128 72 L144 38 L160 72 Z" fill="#e0718a" />
        <path d="M196 72 L212 38 L228 72 Z" fill="#e0718a" />
        <path d="M212 38 L212 22" stroke="#b14660" strokeWidth="2" />
        <path d="M212 22 L226 27 L212 32 Z" fill="#f3c27a" />
        <path d="M168 184 L168 158 Q178 144 188 158 L188 184 Z" fill="#e0718a" />
        <path d="M178 112 Q170 106 172 101 Q175 97 178 102 Q181 97 184 101 Q186 106 178 112 Z" fill="#e0718a" />
        {/* 還沒蓋好的屋頂：虛線與漂浮的磚塊 */}
        <path d="M150 92 L178 66 L206 92" stroke="#e0718a" strokeWidth="2.5" strokeDasharray="4 6" fill="none" strokeLinecap="round" />
        <rect x="170" y="48" width="16" height="9" rx="2" fill="#edaab3" transform="rotate(-12 178 52)" />
      </g>
      {/* 小豬撲滿 */}
      <g>
        <path d="M18 128 q-10 -6 -4 -14 q6 -6 10 2" stroke="#eea3b1" strokeWidth="3" fill="none" strokeLinecap="round" />
        <rect x="34" y="160" width="14" height="22" rx="6" fill="#eea3b1" />
        <rect x="88" y="160" width="14" height="22" rx="6" fill="#eea3b1" />
        <ellipse cx="68" cy="134" rx="50" ry="40" fill="#f6b9c3" />
        <rect x="56" y="98" width="24" height="6" rx="3" fill="#b14660" />
        <path d="M86 100 L96 80 L104 104 Z" fill="#eea3b1" />
        <Face cx={92} cy={126} gap={24} />
        <ellipse cx="114" cy="140" rx="13" ry="10" fill="#eea3b1" />
        <ellipse cx="110" cy="140" rx="2.4" ry="3.4" fill="#b14660" />
        <ellipse cx="118" cy="140" rx="2.4" ry="3.4" fill="#b14660" />
        <HardHat x={80} y={80} width={46} />
        {/* 捧著一塊磚 */}
        <rect x="104" y="156" width="26" height="14" rx="3" fill="#edaab3" stroke="#e0718a" strokeWidth="2" />
        <ellipse cx="106" cy="166" rx="8" ry="7" fill="#f6b9c3" />
        {/* 金幣 */}
        <circle cx="62" cy="86" r="8" fill="#f3c27a" stroke="#d99a4e" strokeWidth="2" />
        <path d="M62 82 v8" stroke="#d99a4e" strokeWidth="2" strokeLinecap="round" />
      </g>
      <Sparkle x={112} y={40} r={7} color="#f3c27a" />
      <Sparkle x={26} y={60} r={6} />
    </svg>
  )
}

export const COMING_SOON = {
  dev1: { Illustration: BearIllustration, title: 'V&J 美食靈感口袋施工中 🧋', text: '小熊正在幫你們收集想吃的餐廳、甜點與飲料，之後旅行前一打開就知道要吃什麼！', progress: 35 },
  dev2: { Illustration: PlaneIllustration, title: '雙人回憶拍立得牆搭建中 📸', text: '小飛機正在搬運相紙與愛心夾子，很快就能把每趟旅行的照片貼成一整面回憶牆。', progress: 20 },
  dev3: { Illustration: PiggyIllustration, title: '更多浪漫新功能籌備中 ✨', text: '小豬撲滿一邊存錢一邊蓋城堡，裡面藏著還不能說的驚喜，敬請期待～', progress: 10 },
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
