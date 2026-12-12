import { useInstallPrompt } from '../lib/useInstallPrompt.js'
import Modal from './Modal.jsx'

const GUIDES = [
  {
    key: 'ios',
    icon: '🍎',
    title: 'iPhone（Safari）',
    steps: ['用 Safari 開啟這個網站', '點下方工具列的「分享」按鈕 ⬆️', '往下滑，選「加入主畫面」➕', '按右上角「加入」就完成囉'],
  },
  {
    key: 'android',
    icon: '🤖',
    title: 'Android（Chrome）',
    steps: ['用 Chrome 開啟這個網站', '點右上角「⋮」選單', '選「安裝應用程式」或「加到主畫面」', '按「安裝」就完成囉'],
  },
]

export default function InstallAppModal({ onClose }) {
  const install = useInstallPrompt()

  return (
    <Modal title="📲 安裝成手機 App" onClose={onClose}>
      <div className="flex items-center gap-4 rounded-2xl bg-linear-to-br from-blush-50 to-blush-100 p-4">
        <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" className="size-16 shrink-0 rounded-2xl shadow-card" />
        <p className="text-sm leading-relaxed text-ink-soft">
          加到手機桌面後，點圖示就會以<strong className="text-rose-deeper">全螢幕 App</strong> 開啟，沒有網址列，存錢更順手 💕
        </p>
      </div>

      {install && (
        <button type="button" className="btn btn-primary mt-4 min-h-12 w-full" onClick={() => install().then(onClose)}>
          立即安裝到這台裝置 ✨
        </button>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {GUIDES.map(({ key, icon, title, steps }) => (
          <section key={key} className="rounded-2xl border border-blush-100 bg-white p-4 shadow-card">
            <h3 className="flex items-center gap-2 font-bold text-rose-deeper">
              <span aria-hidden="true" className="text-xl">
                {icon}
              </span>
              {title}
            </h3>
            <ol className="mt-3 space-y-2">
              {steps.map((step, index) => (
                <li key={step} className="flex gap-2.5 text-sm leading-relaxed">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-blush-100 text-xs font-bold text-rose-deep tabular-nums">
                    {index + 1}
                  </span>
                  <span className="min-w-0">{step}</span>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-ink-soft">小提醒：第一次從桌面 App 開啟時，需要再用 Google 帳號登入一次喔。</p>

      <button type="button" className="btn btn-secondary mt-5 w-full" onClick={onClose}>
        知道了
      </button>
    </Modal>
  )
}
