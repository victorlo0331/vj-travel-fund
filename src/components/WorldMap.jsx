import { geoArea, geoCentroid, geoEqualEarth, geoGraticule10, geoPath } from 'd3-geo'
import { feature } from 'topojson-client'
import world from 'world-atlas/countries-110m.json'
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
// focus 有值時，平滑放大到該國，接著由城市地圖接手。
export default function WorldMap({ stats, selected, focus, onSelect, onOpen }) {
  const unlocked = (country) => country && stats[country.code]?.unlocked
  const zoomed = Boolean(focus)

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

  const dimmed = (country) => zoomed && country?.code !== focus

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="block size-full"
      role="group"
      aria-label="世界地圖，點亮的是你們存過錢或去過的國家，點一下可以放大查看城市"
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
        PINS.filter(({ country }) => unlocked(country)).map(({ country, at: [x, y] }) => (
          <g key={country.code} {...interactive(country)}>
            <circle cx={x} cy={y} r="12" fill="transparent" />
            {selected === country.code && <circle cx={x} cy={y} r="10" className="animate-ping fill-blush-300/50 [transform-box:fill-box] [transform-origin:center]" />}
            <circle cx={x} cy={y} r={selected === country.code ? 6.5 : 5} strokeWidth="2" className={`${fillOf(stats[country.code])} stroke-white`} />
          </g>
        ))}
    </svg>
  )
}
