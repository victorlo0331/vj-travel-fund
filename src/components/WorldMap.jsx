import { geoArea, geoCentroid, geoEqualEarth, geoGraticule10, geoPath } from 'd3-geo'
import { feature } from 'topojson-client'
import world from 'world-atlas/countries-110m.json'
import { useMemo, useState } from 'react'
import { cityPoint } from '../lib/cities.js'
import { COUNTRIES } from '../lib/countries.js'

const WIDTH = 800
const HEIGHT = 390
const ANTARCTICA = '010'
const ZOOM_EASE = 'transform 700ms cubic-bezier(0.4, 0, 0.2, 1)'

const shapes = feature(world, world.objects.countries).features.filter((shape) => shape.id !== ANTARCTICA)
const projection = geoEqualEarth().fitExtent(
  [
    [6, 6],
    [WIDTH - 6, HEIGHT - 6],
  ],
  { type: 'FeatureCollection', features: shapes },
)
const draw = geoPath(projection)
const OUTLINE = draw({ type: 'Sphere' })
const GRATICULE = draw(geoGraticule10())
const byNumeric = new Map(COUNTRIES.map((country) => [country.numeric, country]))
// 標記點放在最大那塊陸地的中心，例如法國不會被海外領地拉偏
function mainland(shape) {
  if (shape.geometry.type !== 'MultiPolygon') return shape
  const parts = shape.geometry.coordinates.map((coordinates) => ({ type: 'Polygon', coordinates }))
  return parts.reduce((largest, part) => (geoArea(part) > geoArea(largest) ? part : largest))
}
// 部分地區在地圖資料中沒有代碼，用順序當 key
const PATHS = shapes.map((shape, index) => ({ key: shape.id ?? `x${index}`, d: draw(shape), country: byNumeric.get(shape.id) }))
const PINS = [
  ...shapes.filter((shape) => byNumeric.has(shape.id)).map((shape) => ({ country: byNumeric.get(shape.id), at: projection(geoCentroid(mainland(shape))) })),
  ...COUNTRIES.filter((country) => country.point).map((country) => ({ country, at: projection(country.point) })),
]

const CENTERS = new Map(PINS.map(({ country, at }) => [country.code, at]))

// 已出發且填了城市的目標，在城市座標畫光點；沒收錄座標的城市退回國家中心。同一個城市只畫一個。
function cityDots(stats) {
  const dots = new Map()
  for (const stat of Object.values(stats)) {
    const code = stat.country.code
    for (const trip of stat.trips) {
      const city = trip.city.trim()
      if (!trip.departed || !city || dots.has(`${code}:${city}`)) continue
      const point = cityPoint(code, city)
      const at = point ? projection(point) : CENTERS.get(code)
      if (at) dots.set(`${code}:${city}`, { key: `${code}:${city}`, code, city, country: stat.country.name, at })
    }
  }
  return [...dots.values()]
}

// 城市圖資載入失敗時，用世界地圖的國界當作該國輪廓
export const countryShape = (code) => shapes.find((shape) => byNumeric.get(shape.id)?.code === code)

// 放大到某個國家：把國家主體置中並放大，小國或只有座標的地區給一個固定範圍
function zoomTo(code) {
  const country = COUNTRIES.find((item) => item.code === code)
  const shape = countryShape(code)
  let bounds
  if (shape) bounds = draw.bounds(mainland(shape))
  else if (country?.point) {
    const [x, y] = projection(country.point)
    bounds = [
      [x - 6, y - 6],
      [x + 6, y + 6],
    ]
  } else return 'translate(0px, 0px) scale(1)'
  const [[x0, y0], [x1, y1]] = bounds
  const scale = Math.min(14, 0.8 / Math.max((x1 - x0) / WIDTH, (y1 - y0) / HEIGHT))
  const x = WIDTH / 2 - scale * ((x0 + x1) / 2)
  const y = HEIGHT / 2 - scale * ((y0 + y1) / 2)
  return `translate(${x}px, ${y}px) scale(${scale})`
}

const fillOf = (stat) => (stat?.departed ? 'fill-rose-deep' : 'fill-amber')

// 點亮的國家可以點選（或用鍵盤）放大查看城市；未解鎖的國家只是底圖。
// focus 有值時，平滑放大到該國，接著由城市地圖接手。全景時另外為已去過的城市畫光點。
export default function WorldMap({ stats, selected, focus, onSelect, onOpen }) {
  const unlocked = (country) => country && stats[country.code]?.unlocked
  const zoomed = Boolean(focus)
  const dots = useMemo(() => cityDots(stats), [stats])
  const [tip, setTip] = useState(null)
  // 有城市光點的國家，就不再畫國家標記點，避免兩種圓點疊在一起
  const dotted = new Set(dots.map((dot) => dot.code))

  const interactive = (country) => ({
    role: 'button',
    tabIndex: zoomed ? -1 : 0,
    'aria-label': `${country.name}，${stats[country.code].departed ? '已出發' : '存錢中'}，放大查看城市`,
    className: `cursor-pointer outline-none transition-opacity hover:opacity-80 focus-visible:stroke-ink ${fillOf(stats[country.code])}`,
    onClick: () => onOpen(country.code),
    onPointerEnter: (event) => event.pointerType === 'mouse' && !zoomed && onSelect(country.code),
    onKeyDown: (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      onOpen(country.code)
    },
  })

  // 城市光點：滑鼠移上或鍵盤聚焦時顯示「上海 · 已出發」，點一下放大到所屬國家
  const dotProps = (dot) => ({
    role: 'button',
    tabIndex: 0,
    'aria-label': `${dot.city}，已出發，放大查看${dot.country}`,
    className: 'cursor-pointer outline-none',
    onPointerEnter: (event) => {
      if (event.pointerType !== 'mouse') return
      setTip(dot)
      onSelect(dot.code)
    },
    onPointerLeave: () => setTip(null),
    onFocus: () => setTip(dot),
    onBlur: () => setTip(null),
    onClick: () => {
      setTip(null)
      onOpen(dot.code)
    },
    onKeyDown: (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      setTip(null)
      onOpen(dot.code)
    },
  })

  const dimmed = (country) => zoomed && country?.code !== focus

  return (
    <div className="relative size-full">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="block size-full"
        role="group"
        aria-label="世界地圖，點亮的是你們存過錢或去過的國家，光點是去過的城市，點一下可以放大查看城市"
      >
        <g style={{ transform: zoomed ? zoomTo(focus) : 'translate(0px, 0px) scale(1)', transformOrigin: '0 0', transition: ZOOM_EASE }}>
          <path d={OUTLINE} className="fill-white" />
          <path d={GRATICULE} fill="none" className="stroke-blush-100" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
          <g strokeWidth="0.5" strokeLinejoin="round" className="stroke-white">
            {PATHS.map(({ key, d, country }) =>
              unlocked(country) ? null : (
                <path key={key} d={d} vectorEffect="non-scaling-stroke" className={`fill-blush-200/70 transition-opacity duration-700 ${zoomed ? 'opacity-50' : ''}`} />
              ),
            )}
            {/* 點亮的國家畫在最上層，外框才不會被鄰國蓋住 */}
            {PATHS.filter(({ country }) => unlocked(country)).map(({ key, d, country }) => {
              const active = (focus ?? selected) === country.code
              return (
                <path
                  key={key}
                  d={d}
                  strokeWidth={active ? 2 : 0.8}
                  vectorEffect="non-scaling-stroke"
                  {...interactive(country)}
                  className={`${interactive(country).className} ${active ? 'stroke-rose-deeper' : 'stroke-white'} ${dimmed(country) ? 'opacity-40' : ''}`}
                />
              )
            })}
          </g>
          <path d={OUTLINE} fill="none" className="stroke-gold-light" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </g>
        {/* 每個點亮的國家都加上標記點，台灣、新加坡這類小地方也看得到、點得到；放大時先收起 */}
        {!zoomed &&
          PINS.filter(({ country }) => unlocked(country) && !dotted.has(country.code)).map(({ country, at: [x, y] }) => (
            <g key={country.code} {...interactive(country)}>
              <circle cx={x} cy={y} r="12" fill="transparent" />
              {selected === country.code && <circle cx={x} cy={y} r="10" className="animate-ping fill-blush-300/50 [transform-box:fill-box] [transform-origin:center]" />}
              <circle cx={x} cy={y} r={selected === country.code ? 6.5 : 5} strokeWidth="2" className={`${fillOf(stats[country.code])} stroke-white`} />
            </g>
          ))}
        {/* 已去過的城市光點：柔和光暈＋呼吸動畫＋白框莓果紅圓點 */}
        {!zoomed &&
          dots.map((dot) => {
            const [x, y] = dot.at
            const active = tip?.key === dot.key
            return (
              <g key={dot.key} {...dotProps(dot)}>
                <circle cx={x} cy={y} r="12" fill="transparent" />
                <circle cx={x} cy={y} r="7" className="animate-breathe fill-blush-300 [transform-box:fill-box] [transform-origin:center]" />
                <circle cx={x} cy={y} r="7.5" className="fill-rose-deep/15" />
                <circle cx={x} cy={y} r={active ? 5.5 : 4.5} strokeWidth="1.8" className={`stroke-white transition-[r] ${active ? 'fill-rose-deeper' : 'fill-rose-deep'}`} />
                <circle cx={x - 1.2} cy={y - 1.2} r="1.2" className="pointer-events-none fill-white/70" />
              </g>
            )
          })}
      </svg>
      {!zoomed && tip && (
        <p
          className={`pointer-events-none absolute z-10 flex -translate-x-1/2 items-center ${tip.at[1] < HEIGHT * 0.2 ? 'translate-y-3' : '-translate-y-[calc(100%+10px)]'} gap-1 rounded-full border border-gold-light/70 bg-white/95 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-rose-deeper shadow-card`}
          style={{ left: `${Math.min(88, Math.max(12, (tip.at[0] / WIDTH) * 100))}%`, top: `${(tip.at[1] / HEIGHT) * 100}%` }}
        >
          {tip.city} <span className="text-rose-deep">· 已出發 ✈️</span>
        </p>
      )}
    </div>
  )
}
