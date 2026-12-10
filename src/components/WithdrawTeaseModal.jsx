import { useState } from 'react'
import { formatMoney } from '../lib/format.js'
import Modal from './Modal.jsx'

const TEASES = [
  '是不是看到什麼好買的了？',
  '再忍一下，離機票和住宿又近一步啦！',
  '購物車先放著，它不會跑掉的～',
  '未來在海邊喝飲料的你，正在看著你喔！',
  '深呼吸，想想旅行當天的早餐 🥐',
]

// 取出前的小彩蛋：預設鼓勵繼續存錢，堅持要取出才開啟取出表單。
export default function WithdrawTeaseModal({ total, onWithdraw, onClose }) {
  const [tease] = useState(() => TEASES[Math.floor(Math.random() * TEASES.length)])

  return (
    <Modal title="咦？怎麼就想取出了呢？👀" onClose={onClose}>
      <p className="leading-relaxed text-pretty">
        說好的存錢一起去旅行呢～現在總金額還有 <strong className="text-rose-deep tabular-nums">{formatMoney(total)}</strong>，確定要動這筆基金嗎？🤔
      </p>
      <p className="mt-4 rounded-2xl bg-linear-to-br from-blush-50 to-blush-100 px-4 py-3 text-center font-medium text-balance text-rose-deeper">{tease}</p>
      <div className="mt-6 flex flex-col items-center gap-3">
        <button
          type="button"
          className="btn min-h-16 w-full bg-linear-to-r from-rose-deep to-rose-deeper px-8 text-xl font-bold text-white shadow-lift transition hover:brightness-110"
          onClick={onClose}
        >
          繼續存錢 💕
        </button>
        <button
          type="button"
          className="min-h-8 rounded-full bg-blush-50 px-3 text-xs text-ink-soft transition-colors hover:bg-blush-100"
          onClick={onWithdraw}
        >
          好吧給你修改
        </button>
      </div>
    </Modal>
  )
}
