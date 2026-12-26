// 「真的去過」的小郵戳：櫃上蓋在模型左上角，點開後放大顯示。year 為最近一次去的年份，不知道時只寫「去過」
export default function CollectionStamp({ year, large = false, className = '' }) {
  return (
    <span className={`collection-stamp ${large ? 'is-large' : ''} ${className}`}>
      <span>去過</span>
      {year && <span className="tabular-nums">{year}</span>}
    </span>
  )
}
