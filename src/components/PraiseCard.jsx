import { useEffect, useState } from 'react'
import { formatMoney } from '../lib/format.js'

const SHOW_MS = 2800 // 與 index.css 的 --animate-praise 一致：停留約 2.5 秒後淡出

const PRAISES = [
  (role, amount) => `太棒了 ${role}！又存入 ${amount}，離一起看世界更近一步囉 💕`,
  (role, amount) => `神隊友認證 ✨ 謝謝 ${role} 存入 ${amount}，為這趟旅行加滿能量！`,
  (role, amount) => `存錢超有儀式感～${role} 存下的 ${amount} 都是未來的快樂回憶 ✈️`,
  (role, amount) => `叮咚！${role} 的 ${amount} 已經變成旅行的期待值 🧳`,
  (role, amount) => `有 ${role} 真好～未來的我們先為這 ${amount} 說聲謝謝 🥰`,
]

const REPAY_PRAISES = [
  (role, amount) => `還款完成 ✨ ${role} 歸還了 ${amount}，有借有還感情更好 💕`,
  (role, amount) => `${role} 的 ${amount} 已經還囉～謝謝你這麼貼心 🥰`,
]

const createHearts = () =>
  Array.from({ length: 16 }, (_, id) => ({
    id,
    icon: ['💗', '💕', '🌸'][id % 3],
    style: {
      left: `${Math.random() * 96}%`,
      fontSize: `${0.9 + Math.random() * 1.1}rem`,
      animationDelay: `${Math.random() * 0.8}s`,
      animationDuration: `${1.5 + Math.random() * 0.5}s`,
    },
  }))

// 存入成功後的誇讚小卡片，自動淡出或點一下關閉；不擋住後面的操作。
export default function PraiseCard({ role, amount, isRepay, onClose }) {
  const [praise] = useState(() => {
    const praises = isRepay ? REPAY_PRAISES : PRAISES
    return praises[Math.floor(Math.random() * praises.length)]
  })
  const [hearts] = useState(createHearts)

  useEffect(() => {
    const timer = setTimeout(onClose, SHOW_MS)
    return () => clearTimeout(timer)
  }, [onClose])

  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center overflow-hidden p-6">
      <div aria-hidden="true">
        {hearts.map(({ id, icon, style }) => (
          <span key={id} className="animate-heart-fall absolute top-0" style={style}>
            {icon}
          </span>
        ))}
      </div>
      <button
        type="button"
        className="animate-praise pointer-events-auto relative w-full max-w-sm rounded-3xl border border-gold-light bg-linear-to-br from-white to-blush-100 px-6 py-7 text-center shadow-lift"
        onClick={onClose}
      >
        <span aria-hidden="true" className="block text-4xl">
          💝
        </span>
        <span className="mt-3 block text-lg leading-relaxed font-bold text-balance text-rose-deeper">{praise(role, formatMoney(amount))}</span>
        <span className="mt-2 block text-xs text-ink-soft">點一下關閉</span>
      </button>
    </div>
  )
}
