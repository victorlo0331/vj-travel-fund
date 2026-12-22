import { formatDateTime } from '../lib/format.js'
import { useOffline } from '../lib/offline.js'

// 離線時的提示：畫面上是上次存下的內容，只能看不能改
export default function OfflineBar() {
  const { offline, savedAt } = useOffline()
  return (
    <div role="status">
      {offline && (
        <p className="mt-3 rounded-2xl bg-amber-soft/70 px-4 py-2.5 text-center text-sm leading-relaxed text-balance text-amber-deep">
          📴 目前離線，只能查看{savedAt ? `（${formatDateTime(savedAt)} 存下的內容）` : ''}，連上網路後會自動更新
        </p>
      )}
    </div>
  )
}
