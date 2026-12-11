import { formatMoney } from '../lib/format.js'
import Modal from './Modal.jsx'

// 登記還款後提醒：網站只記錄進度，錢還是要實際轉給對方。
export default function RepayReminderModal({ amount, creditor, settled, onClose }) {
  return (
    <Modal title="還款紀錄已更新 ✨" onClose={onClose}>
      <div className="text-center">
        <p aria-hidden="true" className="mx-auto flex size-16 items-center justify-center rounded-full bg-linear-to-br from-blush-50 to-amber-soft text-3xl shadow-card">
          💸
        </p>
        <p className="mt-4 leading-relaxed text-pretty">
          除了在這邊登記償還 <strong className="text-rose-deep tabular-nums">{formatMoney(amount)}</strong> 之外，記得也要實際轉帳給{' '}
          <strong className="text-rose-deeper">{creditor}</strong> 喔！💸
        </p>
        {settled && <p className="mt-3 rounded-2xl bg-blush-50 px-4 py-2.5 font-medium text-rose-deeper">恭喜這筆代墊已全數結清 🎉</p>}
        <button type="button" className="btn btn-primary mt-6 w-full" onClick={onClose}>
          好，我記得轉帳！💕
        </button>
      </div>
    </Modal>
  )
}
