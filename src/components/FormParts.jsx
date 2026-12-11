export function Field({ label, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-ink-soft">{label}</span>
      {children}
    </label>
  )
}

// 上限需與 firestore.rules 一致
const MAX_NOTES = 2000

export function NotesInput({ onChange, ...props }) {
  return (
    <textarea
      {...props}
      className="field block resize-y py-3 leading-relaxed"
      maxLength={MAX_NOTES}
      placeholder="必吃餐廳、航班、待辦事項…"
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

export function AmountInput({ value, onChange, ...props }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-ink-soft">NT$</span>
      <input
        {...props}
        className="field pl-14 text-xl font-medium tabular-nums"
        inputMode="numeric"
        autoComplete="off"
        placeholder="0"
        maxLength={9}
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, ''))}
      />
    </div>
  )
}

export function FormFooter({ error, busy, submitLabel, onCancel }) {
  return (
    <>
      <p role="alert" className="text-sm font-medium text-rose-deep empty:hidden">
        {error}
      </p>
      <div className="flex gap-3 pt-2">
        <button type="button" className="btn btn-secondary flex-1" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="btn btn-primary flex-1" disabled={busy}>
          {submitLabel}
        </button>
      </div>
    </>
  )
}
