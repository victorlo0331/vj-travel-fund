import { Component, Suspense } from 'react'
import { applyUpdate } from '../lib/version.js'

// 另外下載的分頁：下載中顯示粉色骨架；下載失敗（斷線，或網站剛更新、舊檔案已經不在）時可以重新整理，不影響其他分頁
export default class LazyPage extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(cause) {
    console.error('[分頁]', cause)
  }

  render() {
    if (this.state.failed)
      return (
        <div role="alert" className="card mt-6 px-6 py-10 text-center">
          <p className="text-ink-soft">這一頁沒有打開成功，請確認網路後重新整理。</p>
          <button type="button" className="btn btn-primary mt-5" onClick={applyUpdate}>
            重新整理
          </button>
        </div>
      )
    return (
      <Suspense
        fallback={
          <div role="status" className="animate-pulse space-y-6 pt-2">
            <span className="sr-only">讀取中</span>
            <div className="mx-auto h-10 w-32 rounded-full bg-blush-100" />
            <div className="h-72 rounded-3xl bg-blush-50" />
            <div className="h-40 rounded-3xl bg-blush-50" />
          </div>
        }
      >
        {this.props.children}
      </Suspense>
    )
  }
}
