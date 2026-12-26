import { CheckIcon } from './Icons.jsx'

// 管理模式的勾選框
export default function Checkbox({ className = '', ...props }) {
  return (
    <span className={`relative flex size-6 shrink-0 ${className}`}>
      <input
        {...props}
        type="checkbox"
        className="peer size-6 cursor-pointer appearance-none rounded-lg border-2 border-blush-300 bg-white transition-colors checked:border-rose-deep checked:bg-rose-deep"
      />
      <span className="pointer-events-none absolute inset-0 hidden items-center justify-center text-white peer-checked:flex">
        <CheckIcon />
      </span>
    </span>
  )
}
