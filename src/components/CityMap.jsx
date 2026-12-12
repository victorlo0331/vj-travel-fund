import { geoArea, geoCentroid, geoMercator, geoPath } from 'd3-geo'
import { useMemo, useState } from 'react'
import { countryShape } from './WorldMap.jsx'

const CITY_WIDTH = 800
const CITY_HEIGHT = 520
const PAD = 22
// 上方留給「返回世界地圖」按鈕與區塊名稱
const TOP = 56

const polygonsOf = (geometry) => (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates)

// 取景範圍：已著色的區塊一定入鏡；其他區塊只取較大的陸塊，避免遠方小島或海外領地把本土縮得太小
function framing(features, states) {
  const parts = features.flatMap((feature, index) =>
    polygonsOf(feature.geometry).map((coordinates) => ({ index, polygon: { type: 'Polygon', coordinates } })),
  )
  const areas = parts.map(({ polygon }) => geoArea(polygon))
  const largest = Math.max(0, ...areas.filter((_, i) => !features[parts[i].index].properties.o))
  const kept = parts.filter(({ index }, i) => states[index] || (!features[index].properties.o && areas[i] >= largest * 0.03))
  return { type: 'GeometryCollection', geometries: (kept.length > 0 ? kept : parts).map(({ polygon }) => polygon) }
}

function fitted(target) {
  const [longitude] = geoCentroid(target)
  // 以國家中心經度為中央經線，跨越換日線的國家（俄羅斯、斐濟、美國阿拉斯加）也能完整呈現
  return geoMercator()
    .rotate([-longitude, 0])
    .fitExtent(
      [
        [PAD, TOP],
        [CITY_WIDTH - PAD, CITY_HEIGHT - PAD],
      ],
      target,
    )
}

const FILL = { departed: 'fill-rose-deep', saving: 'fill-amber' }
const STATE_LABEL = { departed: '已出發 ✈️', saving: '存錢中 🐷' }

function RegionChip({ name, state }) {
  return (
    <p className="pointer-events-none absolute top-2 right-2 flex max-w-[60%] items-center gap-1.5 rounded-full border border-gold-light/70 bg-white/90 px-3 py-1 text-xs font-medium text-rose-deeper shadow-card backdrop-blur-sm">
      <span className="truncate">{name}</span>
      {state && <span className={`shrink-0 ${state === 'departed' ? 'text-rose-deep' : 'text-amber-deep'}`}>{STATE_LABEL[state]}</span>}
    </p>
  )
}

// 國家放大後的城市／行政區地圖：畫出每個區塊的界線，以填色區分已出發與存錢中，不另外釘標記點。
// states[i] 是第 i 個區塊的狀態（'departed'、'saving' 或 undefined）。
export default function CityMap({ code, countryName, features, states }) {
  const [picked, setPicked] = useState(null)

  const { paths, outline } = useMemo(() => {
    if (features.length === 0) {
      const shape = countryShape(code)
      return { paths: [], outline: shape ? geoPath(fitted(shape))(shape) : null }
    }
    const draw = geoPath(fitted(framing(features, states)))
    return {
      paths: features.map((feature, index) => ({ index, name: feature.properties.n, d: draw(feature) })),
      outline: null,
    }
  }, [code, features, states])

  const plain = paths.filter(({ index }) => !states[index])
  const colored = paths.filter(({ index }) => states[index])
  const pickedPath = paths.find(({ index }) => index === picked)

  const select = (index) => setPicked((current) => (current === index ? null : index))
  const keySelect = (index) => (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    select(index)
  }

  return (
    <>
      <svg viewBox={`0 0 ${CITY_WIDTH} ${CITY_HEIGHT}`} className="block size-full" role="group" aria-label={`${countryName}的城市與行政區地圖`}>
        {outline && <path d={outline} className="fill-blush-100 stroke-rose-deep/40" strokeWidth="1" strokeLinejoin="round" />}
        <g strokeLinejoin="round">
          {plain.map(({ index, name, d }) => (
            <path
              key={index}
              d={d}
              strokeWidth={picked === index ? 1.6 : 0.6}
              className={`cursor-pointer fill-blush-100 transition-colors hover:fill-blush-200 ${picked === index ? 'stroke-rose-deeper' : 'stroke-rose-deep/35'}`}
              onClick={() => select(index)}
            >
              <title>{name}</title>
            </path>
          ))}
          {/* 已著色的區塊畫在最上層，外框才不會被鄰近區塊蓋住 */}
          {colored.map(({ index, name, d }) => (
            <path
              key={index}
              d={d}
              role="button"
              tabIndex={0}
              aria-label={`${name}，${states[index] === 'departed' ? '已出發' : '存錢中'}`}
              aria-pressed={picked === index}
              strokeWidth={picked === index ? 2 : 1}
              className={`cursor-pointer outline-none transition-opacity hover:opacity-85 focus-visible:stroke-ink ${FILL[states[index]]} ${picked === index ? 'stroke-rose-deeper' : 'stroke-white'}`}
              onClick={() => select(index)}
              onKeyDown={keySelect(index)}
            >
              <title>{name}</title>
            </path>
          ))}
        </g>
      </svg>
      {pickedPath && <RegionChip name={pickedPath.name} state={states[pickedPath.index]} />}
    </>
  )
}
