const tones = { V: 'bg-gold text-white', J: 'bg-blush-200 text-rose-deeper' }

export default function Avatar({ role }) {
  return (
    <span aria-hidden="true" className={`inline-flex size-10 shrink-0 items-center justify-center rounded-full font-display text-lg ${tones[role]}`}>
      {role}
    </span>
  )
}
