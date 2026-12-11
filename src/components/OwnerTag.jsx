import { OWNERS, ownerOf } from '../lib/fund.js'

export const ownerTones = {
  V: 'border-gold bg-gold text-white',
  J: 'border-blush-200 bg-blush-200 text-rose-deeper',
  shared: 'border-gold-light bg-cream text-gold',
}

// 內項的歸屬小標籤：V、J 或共同。
export default function OwnerTag({ item }) {
  const owner = ownerOf(item)
  return (
    <span className={`inline-flex min-w-5 shrink-0 items-center justify-center rounded-full border px-1.5 py-0.5 text-[0.6875rem] leading-none font-medium whitespace-nowrap ${ownerTones[owner]}`}>
      {OWNERS[owner]}
    </span>
  )
}
