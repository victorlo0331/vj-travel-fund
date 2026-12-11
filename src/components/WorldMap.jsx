import { geoArea, geoCentroid, geoEqualEarth, geoGraticule10, geoPath } from 'd3-geo'
import { feature } from 'topojson-client'
import world from 'world-atlas/countries-110m.json'
import { COUNTRIES } from '../lib/countries.js'

const WIDTH = 800
const HEIGHT = 390
const ANTARCTICA = '010'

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

const fillOf = (stat) => (stat?.departed ? 'fill-rose-deep' : 'fill-amber')

// 點亮的國家可以點選（或用鍵盤）查看；未解鎖的國家只是底圖。
export default function WorldMap({ stats, selected, onSelect }) {
  const unlocked = (country) => country && stats[country.code]?.unlocked

  const interactive = (country) => ({
    role: 'button',
    tabIndex: 0,
    'aria-label': `${country.name}，${stats[country.code].departed ? '已出發' : '存錢中'}`,
    'aria-pressed': selected === country.code,
    className: `cursor-pointer outline-none transition-opacity hover:opacity-80 focus-visible:stroke-ink ${fillOf(stats[country.code])}`,
    onClick: () => onSelect(country.code),
    onPointerEnter: (event) => event.pointerType === 'mouse' && onSelect(country.code),
    onKeyDown: (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      onSelect(country.code)
    },
  })

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="block h-auto w-full" role="group" aria-label="世界地圖，點亮的是你們存過錢或去過的國家">
      <path d={OUTLINE} className="fill-white" />
      <path d={GRATICULE} fill="none" className="stroke-blush-100" strokeWidth="0.6" />
      <g strokeWidth="0.5" strokeLinejoin="round" className="stroke-white">
        {PATHS.map(({ key, d, country }) => (unlocked(country) ? null : <path key={key} d={d} className="fill-blush-200/70" />))}
        {/* 點亮的國家畫在最上層，外框才不會被鄰國蓋住 */}
        {PATHS.filter(({ country }) => unlocked(country)).map(({ key, d, country }) => (
          <path
            key={key}
            d={d}
            strokeWidth={selected === country.code ? 2 : 0.8}
            {...interactive(country)}
            className={`${interactive(country).className} ${selected === country.code ? 'stroke-rose-deeper' : 'stroke-white'}`}
          />
        ))}
      </g>
      {/* 每個點亮的國家都加上標記點，台灣、新加坡這類小地方也看得到、點得到 */}
      {PINS.filter(({ country }) => unlocked(country)).map(({ country, at: [x, y] }) => (
        <g key={country.code} {...interactive(country)}>
          <circle cx={x} cy={y} r="12" fill="transparent" />
          {selected === country.code && <circle cx={x} cy={y} r="10" className="animate-ping fill-blush-300/50 [transform-box:fill-box] [transform-origin:center]" />}
          <circle cx={x} cy={y} r={selected === country.code ? 6.5 : 5} strokeWidth="2" className={`${fillOf(stats[country.code])} stroke-white`} />
        </g>
      ))}
      <path d={OUTLINE} fill="none" className="stroke-gold-light" strokeWidth="1" />
    </svg>
  )
}
