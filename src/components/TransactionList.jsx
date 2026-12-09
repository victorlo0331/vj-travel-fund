import { useState } from 'react'
import { formatDateTime, formatMoney } from '../lib/format.js'
import Avatar from './Avatar.jsx'

const PAGE_SIZE = 10

export default function TransactionList({ transactions }) {
  const [limit, setLimit] = useState(PAGE_SIZE)

  return (
    <section aria-labelledby="transactions-title">
      <h2 id="transactions-title" className="mb-4 flex min-h-11 items-center text-xl font-bold">
        存提款明細
      </h2>
      {transactions.length === 0 ? (
        <p className="card px-6 py-10 text-center text-ink-soft">還沒有紀錄，存入第一筆就會出現在這裡。</p>
      ) : (
        <div className="card px-5">
          <ul className="divide-y divide-blush-100">
            {transactions.slice(0, limit).map((item) => {
              const isDeposit = item.type === 'deposit'
              return (
                <li key={item.id} className="flex items-start gap-3 py-4">
                  <Avatar role={item.by} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <p className="font-medium">
                        {item.by} {isDeposit ? '存入' : '取出'}
                      </p>
                      <p className={`font-bold tabular-nums ${isDeposit ? 'text-rose-deep' : 'text-ink'}`}>
                        {isDeposit ? '+' : '−'}
                        {formatMoney(item.amount)}
                      </p>
                    </div>
                    <p className="text-sm break-words text-ink-soft">
                      {item.goalName ?? '未指定目標'}
                      {item.note && `：${item.note}`}
                    </p>
                    <time className="text-xs text-ink-soft tabular-nums" dateTime={new Date(item.createdAt).toISOString()}>
                      {formatDateTime(item.createdAt)}
                    </time>
                  </div>
                </li>
              )
            })}
          </ul>
          {transactions.length > limit && (
            <button type="button" className="btn mb-3 w-full text-rose-deep hover:bg-blush-50" onClick={() => setLimit(limit + PAGE_SIZE)}>
              顯示更多
            </button>
          )}
        </div>
      )}
    </section>
  )
}
