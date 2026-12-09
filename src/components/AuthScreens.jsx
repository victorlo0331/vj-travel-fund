import { useState } from 'react'
import { signIn, signOut } from '../services/auth.js'
import { GoogleIcon } from './Icons.jsx'

function Shell({ children }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-linear-to-b from-blush-100 to-cream p-5">
      <div className="card w-full max-w-md px-6 py-12 text-center sm:px-10">{children}</div>
    </main>
  )
}

const signInErrors = {
  // 使用者自己關掉視窗，不需要提示
  'auth/popup-closed-by-user': '',
  'auth/cancelled-popup-request': '',
  'auth/popup-blocked': '瀏覽器擋住了登入視窗，請允許彈出式視窗後再試一次。',
  'auth/network-request-failed': '連不上網路，請確認連線後再試一次。',
  'auth/unauthorized-domain': '這個網址還沒加入 Firebase 的授權網域。',
}

export function LoadingScreen() {
  return (
    <Shell>
      <p role="status" className="text-ink-soft">
        確認登入狀態中…
      </p>
    </Shell>
  )
}

export function LoginScreen() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSignIn() {
    setBusy(true)
    setError('')
    try {
      await signIn()
    } catch (cause) {
      const message = signInErrors[cause.code] ?? '登入沒有成功，請再試一次。'
      if (message) console.error(cause)
      setError(message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell>
      <h1 className="font-display text-4xl text-rose-deeper">V&J的旅遊基金</h1>
      <p className="mt-4 text-ink-soft">一起存，一起出發。</p>
      <button
        type="button"
        className="btn mt-10 min-h-12 w-full border border-gold-light bg-white hover:bg-blush-50"
        disabled={busy}
        onClick={handleSignIn}
      >
        <GoogleIcon />
        {busy ? '登入中…' : '使用 Google 登入'}
      </button>
      <p role="alert" className="mt-4 text-sm font-medium text-rose-deep empty:hidden">
        {error}
      </p>
    </Shell>
  )
}

function ErrorDetails({ cause }) {
  return (
    <dl className="mt-6 rounded-2xl bg-blush-50 px-4 py-3 text-left text-sm break-words text-ink-soft">
      <dt className="font-medium text-ink">錯誤代碼</dt>
      <dd>{cause.code ?? cause.name}</dd>
      <dt className="mt-2 font-medium text-ink">錯誤訊息</dt>
      <dd>
        {cause.step}失敗：{cause.message}
      </dd>
    </dl>
  )
}

export function BlockedScreen({ email, cause }) {
  return (
    <Shell>
      <h1 className="text-2xl font-bold text-rose-deeper">此基金僅限 V&J 登入</h1>
      <p className="mt-3 break-words text-ink-soft">目前登入的帳號是 {email}</p>
      <ErrorDetails cause={cause} />
      <button type="button" className="btn btn-primary mt-8 w-full" onClick={signOut}>
        登出
      </button>
    </Shell>
  )
}

export function SessionErrorScreen({ cause, onRetry }) {
  return (
    <Shell>
      <h1 className="text-2xl font-bold text-rose-deeper">無法確認登入權限</h1>
      <p className="mt-3 text-ink-soft">請確認網路連線後再試一次。</p>
      <ErrorDetails cause={cause} />
      <div className="mt-8 flex gap-3">
        <button type="button" className="btn btn-secondary flex-1" onClick={signOut}>
          登出
        </button>
        <button type="button" className="btn btn-primary flex-1" onClick={onRetry}>
          再試一次
        </button>
      </div>
    </Shell>
  )
}
