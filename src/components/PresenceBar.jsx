import { ROLES } from '../services/users.js'
import Avatar from './Avatar.jsx'

function StatusDot({ online }) {
  return (
    <span aria-hidden="true" className="relative flex size-2.5">
      {online && <span className="absolute inset-0 rounded-full bg-online motion-safe:animate-breathe" />}
      <span className={`relative size-2.5 rounded-full ${online ? 'bg-online' : 'bg-offline'}`} />
    </span>
  )
}

export default function PresenceBar({ role, online }) {
  return (
    <ul aria-label="線上狀態" className="flex min-w-0 shrink-0 gap-1.5 sm:gap-2">
      {ROLES.map((person) => (
        <li
          key={person}
          className="flex shrink-0 items-center gap-1 rounded-full border border-blush-100 bg-white py-0.5 pr-2.5 pl-0.5 text-xs whitespace-nowrap text-ink-soft shadow-card sm:gap-1.5 sm:py-1 sm:pr-3 sm:pl-1 sm:text-sm"
        >
          <Avatar role={person} className="size-7 text-sm sm:size-8 sm:text-base" />
          <span className="sr-only">{person}</span>
          {person === role && <span className="font-medium text-ink">你</span>}
          <StatusDot online={online[person]} />
          {online[person] ? '在線' : '離線'}
        </li>
      ))}
    </ul>
  )
}
