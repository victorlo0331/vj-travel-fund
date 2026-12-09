const tones = { V: 'bg-gold text-white', J: 'bg-blush-200 text-rose-deeper' }

export default function Avatar({ role, className = 'size-10 text-lg' }) {
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-full font-display ${tones[role]} ${className}`}>
      {role}
    </span>
  )
}
