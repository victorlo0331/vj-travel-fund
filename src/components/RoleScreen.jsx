import { useEffect, useState } from 'react'
import { signOut } from '../services/auth.js'
import { ROLES, saveRole, subscribeUsers } from '../services/users.js'
import { ErrorDetails, Shell } from './AuthScreens.jsx'
import Avatar from './Avatar.jsx'

export default function RoleScreen({ user, onDone }) {
  const [taken, setTaken] = useState({})
  const [choice, setChoice] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => subscribeUsers(setTaken, setError), [])
  const role = choice && !taken[choice] ? choice : null

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await saveRole(user, role)
      onDone()
    } catch (cause) {
      console.error('[設定身份]', cause.code, cause.message, cause)
      setError(cause)
      setBusy(false)
    }
  }

  return (
    <Shell>
      <form onSubmit={submit}>
        <fieldset>
          <legend className="w-full text-2xl font-bold text-rose-deeper">選擇你的身份</legend>
          <p className="mt-3 text-ink-soft">之後的存入和取出都會記在這個身份，選定後不能自行更改。</p>
          <div className="mt-7 grid grid-cols-2 gap-3">
            {ROLES.map((item) => (
              <label
                key={item}
                className="flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-blush-100 bg-white px-2 py-6 transition-colors hover:bg-blush-50 has-checked:border-rose-deep has-checked:bg-blush-50 has-disabled:cursor-not-allowed has-disabled:opacity-50 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-rose-deep"
              >
                <input
                  type="radio"
                  name="role"
                  className="sr-only"
                  disabled={Boolean(taken[item])}
                  checked={role === item}
                  onChange={() => setChoice(item)}
                />
                <Avatar role={item} className="size-16 text-3xl" />
                <span className="font-medium">我是 {item}</span>
                {taken[item] && <span className="text-sm text-ink-soft">已有人選擇</span>}
              </label>
            ))}
          </div>
        </fieldset>
        {error && <ErrorDetails cause={error} />}
        <button type="submit" className="btn btn-primary mt-7 min-h-12 w-full" disabled={!role || busy}>
          {role ? `確認，我是 ${role}` : '請先選擇身份'}
        </button>
      </form>
      <button type="button" className="btn mt-2 text-sm text-ink-soft hover:bg-blush-50" onClick={signOut}>
        登出
      </button>
    </Shell>
  )
}
