import { useMemo } from 'react'
import { formatMoney } from '../lib/format.js'
import { MEDALS, TITLES } from '../lib/milestones.js'
import { countryStats } from '../lib/countries.js'
import { summarize } from '../lib/fund.js'
import Avatar from './Avatar.jsx'
import CountryAtlas from './CountryAtlas.jsx'
import Modal from './Modal.jsx'

const PEOPLE = ['V', 'J']

function Progress({ person, milestones }) {
  const { net, count, title, nextTitle, nextMedal } = milestones
  const value = Math.max(net, 0)
  const percent = nextTitle ? Math.floor(((value - title.min) / (nextTitle.min - title.min)) * 100) : 100

  return (
    <li className="rounded-2xl bg-linear-to-br from-blush-50 to-blush-100 p-4">
      <div className="flex items-center gap-3">
        <Avatar role={person} />
        <div className="min-w-0">
          <p className="font-bold text-rose-deeper">
            {title.name} {title.icon}
          </p>
          <p className="text-sm text-ink-soft tabular-nums">
            淨存入 {formatMoney(value)}・存入 {count} 次
          </p>
        </div>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-white" aria-hidden="true">
        <div className="h-full rounded-full bg-linear-to-r from-blush-300 to-gold" style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-2 text-sm leading-relaxed">
        {nextTitle ? (
          <>
            再存 <strong className="text-rose-deep tabular-nums">{formatMoney(nextTitle.min - net)}</strong> 解鎖「{nextTitle.name} {nextTitle.icon}」
          </>
        ) : (
          '千萬旅神就是你！最高稱號已經到手 ✨'
        )}
      </p>
      {nextMedal && (
        <p className="mt-1 text-sm text-ink-soft">
          再存 {nextMedal.min - count} 次獲得「{nextMedal.name} {nextMedal.icon}」
        </p>
      )}
    </li>
  )
}

// 尚未解鎖的稱號與獎章離門檻還有多遠（format 決定還差的單位：金額或次數）（V 暖琥珀金、J 莓果紅，跟頭像顏色一致）。
// people 只有一人時（從 V 或 J 的卡片點開）只畫那個人的一條，不加頭像
const BAR = { V: 'from-map-saving/70 to-gold', J: 'from-blush-300 to-map-departed' }

function Distance({ level, valueOf, format, people }) {
  const single = people.length === 1
  return (
    <span className="mt-1 block basis-full space-y-1 pl-8">
      {people.map((person) => {
        const value = valueOf(person)
        const percent = level.min > 0 ? Math.min(100, Math.floor((value / level.min) * 100)) : 100
        const left = Math.max(0, level.min - value)
        return (
          <span key={person} className="flex items-center gap-2 text-[0.6875rem] text-ink-soft tabular-nums">
            {!single && <Avatar role={person} className="size-5 text-[0.6875rem]" />}
            <span
              role="progressbar"
              aria-label={`${person} 距離解鎖「${level.name}」`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="h-1.5 min-w-10 flex-1 overflow-hidden rounded-full bg-blush-100"
            >
              <span className={`block h-full rounded-full bg-linear-to-r ${BAR[person]}`} style={{ width: `${percent}%` }} />
            </span>
            <span className="w-8 shrink-0 text-right font-medium text-rose-deep">{percent}%</span>
            <span className="shrink-0 whitespace-nowrap">還差 {format(left)}</span>
          </span>
        )
      })}
    </span>
  )
}

// viewer：從誰的卡片點開；有的話，該成員還沒達到的稱號都畫出他自己的進度，否則兩人都沒解鎖的稱號畫兩條對照
function Gallery({ heading, levels, valueOf, describe, format, viewer }) {
  return (
    <section>
      <h3 className="mb-1 text-sm font-medium text-ink-soft">{heading}</h3>
      <ul className="divide-y divide-blush-100">
        {levels.map((level) => {
          const owners = PEOPLE.filter((person) => valueOf(person) >= level.min)
          return (
            <li key={level.name} className="flex min-h-12 flex-wrap items-center gap-x-3 py-2">
              <span aria-hidden="true" className={`text-xl ${owners.length === 0 ? 'opacity-40 grayscale' : ''}`}>
                {level.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{level.name}</span>
                <span className="block text-xs text-ink-soft tabular-nums">{describe(level)}</span>
              </span>
              {owners.length === 0 ? (
                <span className="text-xs whitespace-nowrap text-ink-soft">🔒 尚未解鎖</span>
              ) : (
                <span className="flex gap-1">
                  {owners.map((person) => (
                    <Avatar key={person} role={person} className="size-7 text-sm" />
                  ))}
                  <span className="sr-only">{owners.join('、')} 已解鎖</span>
                </span>
              )}
              {/* 進度條獨立一行、對齊稱號名稱，手機窄螢幕也不會擠在「尚未解鎖」旁邊 */}
              {format && (viewer ? !owners.includes(viewer) : owners.length === 0) && (
                <Distance level={level} valueOf={valueOf} format={format} people={viewer ? [viewer] : PEOPLE} />
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export default function MilestonesModal({ person, milestones, goals, transactions, onClose }) {
  const stats = useMemo(() => countryStats(goals, transactions, summarize(goals, transactions).goalBalances), [goals, transactions])
  return (
    <Modal title="雙人里程碑圖鑑 💕" wide onClose={onClose}>
      <div className="space-y-5">
        <ul className="grid gap-3 sm:grid-cols-2">
          {PEOPLE.map((person) => (
            <Progress key={person} person={person} milestones={milestones[person]} />
          ))}
        </ul>
        <CountryAtlas stats={stats} />
        <Gallery
          heading="存錢稱號"
          levels={TITLES}
          valueOf={(person) => Math.max(milestones[person].net, 0)}
          describe={({ min }) => (min === 0 ? '開始一起存錢就擁有' : `淨存入滿 ${formatMoney(min)}`)}
          format={formatMoney}
          viewer={person}
        />
        <Gallery
          heading="存入次數獎章"
          levels={MEDALS}
          valueOf={(person) => milestones[person].count}
          describe={({ min }) => `累積存入 ${min} 次`}
          format={(count) => `${count} 次`}
          viewer={person}
        />
        <p className="text-xs leading-relaxed text-ink-soft">淨存入是自己存入減去自己取出的金額，完成出發的旅費不會讓稱號降級。</p>
        <button type="button" className="btn btn-primary w-full sm:mx-auto sm:flex sm:max-w-xs" onClick={onClose}>
          繼續一起存錢
        </button>
      </div>
    </Modal>
  )
}
