import { useEffect, useState } from 'react'

const SHOW_MS = 3300 // 與 index.css 的 --animate-praise 一致

const TONES = {
  deposit: { falling: ['💗', '💕', '🌸'], card: 'border-gold-light to-blush-100', text: 'text-rose-deeper' },
  withdraw: { falling: ['💸', '🍑', '🧡'], card: 'border-peach to-peach-soft', text: 'text-peach-deep' },
}

export const createFalling = (icons) =>
  Array.from({ length: 16 }, (_, id) => ({
    id,
    icon: icons[id % icons.length],
    style: {
      left: `${Math.random() * 96}%`,
      fontSize: `${0.9 + Math.random() * 1.1}rem`,
      animationDelay: `${Math.random() * 0.8}s`,
      animationDuration: `${1.5 + Math.random() * 0.5}s`,
    },
  }))

// 存入或取出成功後的互動小卡片，自動淡出或點一下關閉；不擋住後面的操作。
export default function PraiseCard({ isWithdraw, icon, text, onClose }) {
  const tone = TONES[isWithdraw ? 'withdraw' : 'deposit']
  const [falling] = useState(() => createFalling(tone.falling))

  useEffect(() => {
    const timer = setTimeout(onClose, SHOW_MS)
    return () => clearTimeout(timer)
  }, [onClose])

  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center overflow-hidden p-6">
      <div aria-hidden="true">
        {falling.map(({ id, icon, style }) => (
          <span key={id} className="animate-heart-fall absolute top-0" style={style}>
            {icon}
          </span>
        ))}
      </div>
      <button
        type="button"
        className={`animate-praise pointer-events-auto relative w-full max-w-sm rounded-3xl border bg-linear-to-br from-white px-6 py-7 text-center shadow-lift ${tone.card}`}
        onClick={onClose}
      >
        <span aria-hidden="true" className="block text-4xl">
          {icon}
        </span>
        <span className={`mt-3 block text-lg leading-relaxed font-bold text-balance break-words ${tone.text}`}>{text}</span>
        <span className="mt-2 block text-xs text-ink-soft">點一下關閉</span>
      </button>
    </div>
  )
}
