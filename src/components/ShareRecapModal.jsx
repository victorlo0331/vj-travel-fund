import { useEffect, useState } from 'react'
import { drawRecap } from '../lib/recapImage.js'
import Checkbox from './Checkbox.jsx'
import { flagUrl } from './CountryFlagBadge.jsx'
import Modal from './Modal.jsx'

const fileOf = (blob, name) => new File([blob], `${name.replace(/[\\/:*?"<>|\s]+/g, '_')}_出發回憶.png`, { type: 'image/png' })
// 手機可以直接叫出系統的分享選單，不支援的（多半是電腦）只提供下載
const canShare = () => {
  try {
    return Boolean(navigator.canShare?.({ files: [new File([''], 'recap.png', { type: 'image/png' })] }))
  } catch {
    return false
  }
}

function Option({ checked, onChange, title, hint }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl px-2 py-1.5 transition-colors hover:bg-blush-50">
      <Checkbox checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className="min-w-0">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-ink-soft">{hint}</span>
      </span>
    </label>
  )
}

// 分享圖的預覽。金額與小語預設不放，要自己勾選
export default function ShareRecapModal({ recap: latest, onClose }) {
  // 開著的時候沿用打開當下的內容，背景更新時不會一直重畫
  const [recap] = useState(latest)
  const [money, setMoney] = useState(false)
  const [notes, setNotes] = useState(false)
  const [picture, setPicture] = useState(null) // { file, url }
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [shareable] = useState(canShare)
  const { goal } = recap
  const hasMoney = recap.saving.total > 0 || recap.spending?.total > 0
  const hasNotes = Boolean(goal.memoryNotes.V || goal.memoryNotes.J)

  // 先把圖準備好，按下分享時才能馬上叫出系統選單
  useEffect(() => {
    let active = true
    let url = ''
    setPicture(null)
    setError('')
    drawRecap(recap, { flagUrl: flagUrl(recap.country), money, notes }).then(
      (blob) => {
        if (!active) return
        const file = fileOf(blob, goal.name)
        url = URL.createObjectURL(file)
        setPicture({ file, url })
      },
      (cause) => {
        console.error('[分享圖]', cause)
        if (active) setError('圖片沒有做成功，請再試一次。')
      },
    )
    return () => {
      active = false
      // 剛按下載就關閉時，等瀏覽器存好再釋放
      if (url) setTimeout(() => URL.revokeObjectURL(url), 10_000)
    }
  }, [recap, goal.name, money, notes, attempt])

  async function share() {
    try {
      await navigator.share({ files: [picture.file] })
    } catch (cause) {
      // 使用者自己關掉分享選單不算失敗
      if (cause.name === 'AbortError') return
      console.error('[分享圖]', cause)
      setError('沒有分享成功，可以改用「下載圖片」。')
    }
  }

  return (
    <Modal title="分享這趟旅行" onClose={onClose}>
      <div className="flex h-[min(46dvh,26rem)] items-center justify-center rounded-3xl bg-blush-50 p-3">
        {picture ? (
          <img src={picture.url} alt={`${goal.name}的回憶分享圖`} className="max-h-full max-w-full rounded-xl shadow-card" />
        ) : (
          <p role="status" className="text-sm text-ink-soft">
            {error ? '' : '圖片製作中…'}
          </p>
        )}
      </div>
      <p role="alert" className="mt-3 text-sm font-medium text-rose-deep empty:hidden">
        {error}
      </p>
      {error && !picture && (
        <button type="button" className="btn btn-secondary mt-2 w-full" onClick={() => setAttempt((count) => count + 1)}>
          再試一次
        </button>
      )}
      <div className="mt-3">
        {hasMoney && <Option checked={money} onChange={setMoney} title="放上金額" hint="旅遊基金與當地花費" />}
        {hasNotes && <Option checked={notes} onChange={setNotes} title="放上旅行小語" hint="兩人寫下的小語" />}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {shareable && (
          <button type="button" className="btn btn-primary min-h-12 flex-1 whitespace-nowrap" disabled={!picture} onClick={share}>
            分享
          </button>
        )}
        <a
          href={picture?.url}
          download={picture?.file.name}
          aria-disabled={!picture}
          className={`btn min-h-12 flex-1 whitespace-nowrap ${shareable ? 'btn-secondary' : 'btn-primary'} ${picture ? '' : 'pointer-events-none opacity-50'}`}
        >
          下載圖片
        </a>
        <button type="button" className="btn min-h-12 text-ink-soft hover:bg-blush-50" onClick={onClose}>
          關閉
        </button>
      </div>
    </Modal>
  )
}
