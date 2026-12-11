import { useState } from 'react'

// 執行寫入動作：處理送出中狀態，成功後呼叫 onDone，失敗則顯示錯誤並保留表單內容。
export function useSubmit(onDone) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run(action) {
    setBusy(true)
    setError('')
    try {
      await action()
      onDone()
    } catch (cause) {
      console.error(cause)
      setError(
        cause.code === 'permission-denied'
          ? '沒有儲存成功：Firebase 後台的安全規則不允許這個動作（permission-denied）。'
          : (cause.userMessage ?? '沒有儲存成功，請確認網路後再試一次。'),
      )
      setBusy(false)
    }
  }

  return { busy, error, setError, run }
}
