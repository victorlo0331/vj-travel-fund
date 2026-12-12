import { useState } from 'react'
import { applyUpdate, useUpdateAvailable } from '../lib/version.js'

export default function UpdateBanner() {
  const available = useUpdateAvailable()
  const [updating, setUpdating] = useState(false)

  return (
    <>
      {/* 預留捲動空間，避免浮動條擋住頁面最下方的內容 */}
      {available && <div className="h-28" aria-hidden="true" />}
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pb-[calc(5.75rem+env(safe-area-inset-bottom))]">
        {available && (
          <div className="pointer-events-auto mx-auto flex max-w-lg animate-slide-up items-center gap-3 rounded-3xl border border-gold-light bg-linear-to-r from-blush-50 to-blush-100 py-3 pr-3 pl-5 shadow-lift">
            <p className="min-w-0 flex-1 text-sm leading-relaxed text-balance">
              <strong className="block text-base text-rose-deeper">有更新囉～ ✨</strong>
              發現新功能與優化，點此更新網頁
            </p>
            <button
              type="button"
              className="btn btn-primary shrink-0"
              disabled={updating}
              onClick={() => {
                setUpdating(true)
                applyUpdate()
              }}
            >
              {updating ? '更新中…' : '立即更新'}
            </button>
          </div>
        )}
      </div>
    </>
  )
}
