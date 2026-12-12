import { geoArea, geoCentroid, geoEqualEarth, geoGraticule10, geoPath } from 'd3-geo'
import { useEffect, useMemo, useRef, useState } from 'react'
import { feature } from 'topojson-client'
import world from 'world-atlas/countries-110m.json'
import { cityPoint } from '../lib/cities.js'
import { COUNTRIES } from '../lib/countries.js'

// 世界全景、國家特寫與城市聚焦共用同一個「相機」：同一張地圖平移縮放，
// 城市／行政區界線也用世界地圖的投影畫在同一層，所以放大縮小是一段連續的推鏡。
// 外框比例需與 CountryAtlas 的 MAP_ASPECT 一致。
const VIEW_WIDTH = 800
const VIEW_HEIGHT = 440
const ANTARCTICA = '010'
// 特寫時上方留給「返回世界地圖」按鈕與區塊名稱
const PAD = 18
const TOP = 52
const MAX_ZOOM = 4000
const CAMERA_MS = 600
const CAMERA_EASE = `transform ${CAMERA_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`
// 已著色城市在畫面上小於這個大小（viewBox 單位）時，加上光暈圓環與名牌
const TINY = 30
const WORLD = { x: 0, y: 0, k: 1 }
const NONE = []

const shapes = feature(world, world.objects.countries).features.filter((shape) => shape.id !== ANTARCTICA)
const projection = geoEqualEarth().fitExtent(
  [
    [6, 6],
    [VIEW_WIDTH - 6, VIEW_HEIGHT - 6],
  ],
  { type: 'FeatureCollection', features: shapes },
)
const draw = geoPath(projection)
// 城市界線會放大很多倍，座標保留較多小數
const drawFine = geoPath(projection).digits(4)
const OUTLINE = draw({ type: 'Sphere' })
const GRATICULE = draw(geoGraticule10())
const byNumeric = new Map(COUNTRIES.map((country) => [country.numeric, country]))
const polygonsOf = (geometry) => (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates)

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

// 已出發目標的每一座城市都在城市座標畫光點；沒收錄座標的城市退回國家中心。同一個城市只畫一個。
function cityDots(stats) {
  const dots = new Map()
  for (const stat of Object.values(stats)) {
    const code = stat.country.code
    for (const trip of stat.trips) {
      if (!trip.departed) continue
      for (const city of trip.cities) {
        if (dots.has(`${code}:${city}`)) continue
        const point = cityPoint(code, city)
        const at = point ? projection(point) : CENTERS.get(code)
        if (at) dots.set(`${code}:${city}`, { key: `${code}:${city}`, code, city, country: stat.country.name, at })
      }
    }
  }
  return [...dots.values()]
}

// 各區塊的界線與幾何資訊，同一份圖資只算一次
const geometryCache = new WeakMap()
function regionGeometry(features) {
  if (!geometryCache.has(features)) {
    geometryCache.set(
      features,
      features.map((item) => {
        const parts = polygonsOf(item.geometry).map((coordinates) => {
          const polygon = { type: 'Polygon', coordinates }
          return { polygon, sphere: geoArea(polygon), area: draw.area(polygon), center: draw.centroid(polygon) }
        })
        const main = parts.reduce((largest, part) => (part.sphere > largest.sphere ? part : largest), parts[0])
        return { d: drawFine(item), name: item.properties.n, outlying: Boolean(item.properties.o), parts, main }
      }),
    )
  }
  return geometryCache.get(features)
}

// 取景範圍：指定的區塊一定入鏡；others 為 true 時其他區塊只取較大的陸塊，避免遠方小島或海外領地把畫面拉得太遠
function framedBounds(geometry, include, others) {
  const candidates = geometry.flatMap((region, index) => (include(index) || others ? region.parts.map((part) => ({ index, part })) : []))
  const counted = candidates.filter(({ index }) => include(index) || !geometry[index].outlying)
  const largest = Math.max(0, ...counted.map(({ part }) => part.sphere))
  const kept = counted.filter(({ part }) => part.sphere >= largest * 0.03)
  if (kept.length === 0) return null
  return draw.bounds({ type: 'GeometryCollection', geometries: kept.map(({ part }) => part.polygon) })
}

function fit([[x0, y0], [x1, y1]]) {
  const width = Math.max(x1 - x0, 0.05)
  const height = Math.max(y1 - y0, 0.05)
  const k = Math.min(MAX_ZOOM, (VIEW_WIDTH - PAD * 2) / width, (VIEW_HEIGHT - TOP - PAD) / height)
  return { k, x: VIEW_WIDTH / 2 - k * ((x0 + x1) / 2), y: (TOP + VIEW_HEIGHT - PAD) / 2 - k * ((y0 + y1) / 2) }
}

// 國家特寫的鏡頭：有城市圖資時依行政區取景（已著色的一定入鏡），否則用世界地圖的國界
function countryCamera(code, geometry, states) {
  const bounds = geometry.length > 0 && framedBounds(geometry, (index) => Boolean(states[index]), true)
  if (bounds) return fit(bounds)
  const shape = shapes.find((item) => byNumeric.get(item.id)?.code === code)
  if (shape) return fit(draw.bounds(mainland(shape)))
  const center = CENTERS.get(code)
  return center ? fit([center.map((value) => value - 3), center.map((value) => value + 3)]) : WORLD
}

const fillOf = (stat) => (stat?.departed ? 'fill-rose-deep' : 'fill-amber')
const STATE_LABEL = { departed: '已出發 ✈️', saving: '存錢中 🐷' }
const RING = { departed: 'stroke-rose-deep fill-rose-deep/10', saving: 'stroke-amber fill-amber/15' }
const project = (camera, [x, y]) => [x * camera.k + camera.x, y * camera.k + camera.y]
const percent = (value, total) => `${(value / total) * 100}%`
const activate = (handler) => (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  handler()
}

// stats：各國狀態；focus：特寫中的國家；features／states：該國行政區與每塊的填色狀態；
// cities：已著色的城市 [{ key, label, state, regions }]；focusCity：要飛躍聚焦的城市 key。
export default function WorldMap({ stats, selected, focus, features, states, cities, focusCity, onSelect, onOpen, onPrefetch }) {
  const svgRef = useRef(null)
  const zoomed = Boolean(focus)
  const unlocked = (country) => country && stats[country.code]?.unlocked
  const dots = useMemo(() => cityDots(stats), [stats])
  const dotted = new Set(dots.map((dot) => dot.code))
  const [tip, setTip] = useState(null)
  const [picked, setPicked] = useState(null)

  // 返回世界地圖時，城市界線先留著淡出，鏡頭縮回後才移除
  const [layer, setLayer] = useState(null)
  useEffect(() => {
    if (focus && features.length > 0) {
      setLayer({ code: focus, features, states })
      return
    }
    if (focus) {
      setLayer(null)
      return
    }
    const timer = setTimeout(() => setLayer(null), CAMERA_MS)
    return () => clearTimeout(timer)
  }, [focus, features, states])
  const geometry = useMemo(() => (layer ? regionGeometry(layer.features) : NONE), [layer])
  const layerStates = layer?.states ?? NONE
  const showLayer = zoomed && layer?.code === focus

  // 鏡頭目標：全景、國家特寫，或聚焦某個城市
  const base = useMemo(() => (focus ? countryCamera(focus, showLayer ? geometry : NONE, layerStates) : WORLD), [focus, showLayer, geometry, layerStates])
  const target = useMemo(() => {
    const city = focusCity && showLayer && cities.find((item) => item.key === focusCity)
    if (!city) return base
    const regions = new Set(city.regions)
    const bounds = framedBounds(geometry, (index) => regions.has(index), false)
    return bounds ? fit(bounds) : base
  }, [focusCity, cities, showLayer, geometry, base])

  const [camera, setCamera] = useState({ ...WORLD, animate: false })
  const cameraRef = useRef(camera)
  const [moving, setMoving] = useState(false)
  const movingTimer = useRef(null)
  // 以動畫移動鏡頭；移動途中先藏起光暈與名牌，停下來再淡入
  function glide(next) {
    cameraRef.current = { ...next, animate: true }
    setCamera(cameraRef.current)
    setMoving(true)
    clearTimeout(movingTimer.current)
    movingTimer.current = setTimeout(() => setMoving(false), CAMERA_MS)
  }
  useEffect(() => glide(target), [target])
  useEffect(() => () => clearTimeout(movingTimer.current), [])
  useEffect(() => setPicked(null), [focus])

  // 特寫時支援滾輪、拖曳、雙指縮放與放大縮小按鈕；倍率限制在國家全貌的 0.6～40 倍
  // （整頁鎖定縮放後，地圖仍可自己放大看細節）
  const limitRef = useRef(base)
  useEffect(() => {
    cameraRef.current = camera
    limitRef.current = base
  })
  function zoomAround(current, [px, py], factor) {
    const k = Math.min(limitRef.current.k * 40, Math.max(limitRef.current.k * 0.6, current.k * factor))
    const ratio = k / current.k
    return { k, x: px - (px - current.x) * ratio, y: py - (py - current.y) * ratio, animate: false }
  }
  function toView(clientX, clientY) {
    const rect = svgRef.current.getBoundingClientRect()
    const scale = VIEW_WIDTH / rect.width
    return [(clientX - rect.left) * scale, (clientY - rect.top) * scale]
  }
  function move(next) {
    cameraRef.current = next
    setCamera(next)
  }

  useEffect(() => {
    const svg = svgRef.current
    if (!svg || !zoomed) return
    function wheel(event) {
      event.preventDefault()
      move(zoomAround(cameraRef.current, toView(event.clientX, event.clientY), Math.exp(-event.deltaY * 0.0015)))
    }
    // React 的 onWheel 無法阻止頁面捲動，改用非被動的監聽
    svg.addEventListener('wheel', wheel, { passive: false })
    return () => svg.removeEventListener('wheel', wheel)
  }, [zoomed])

  const pointers = useRef(new Map())
  const dragged = useRef(0)
  const release = (event) => pointers.current.delete(event.pointerId)
  const gesture = zoomed
    ? {
        onPointerDown: (event) => {
          if (pointers.current.size === 0) dragged.current = 0
          pointers.current.set(event.pointerId, toView(event.clientX, event.clientY))
        },
        onPointerMove: (event) => {
          if (!pointers.current.has(event.pointerId)) return
          const before = [...pointers.current.values()]
          pointers.current.set(event.pointerId, toView(event.clientX, event.clientY))
          const after = [...pointers.current.values()]
          const current = cameraRef.current
          if (after.length >= 2) {
            const middle = (points) => [(points[0][0] + points[1][0]) / 2, (points[0][1] + points[1][1]) / 2]
            const distance = (points) => Math.hypot(points[0][0] - points[1][0], points[0][1] - points[1][1]) || 1
            const [mx0, my0] = middle(before)
            const [mx1, my1] = middle(after)
            dragged.current += 10
            move(zoomAround({ ...current, x: current.x + mx1 - mx0, y: current.y + my1 - my0 }, [mx1, my1], distance(after) / distance(before)))
          } else {
            const [x0, y0] = before[0]
            const [x1, y1] = after[0]
            dragged.current += Math.abs(x1 - x0) + Math.abs(y1 - y0)
            move({ ...current, x: current.x + x1 - x0, y: current.y + y1 - y0, animate: false })
          }
        },
        onPointerUp: release,
        onPointerCancel: release,
        onPointerLeave: release,
        // 拖曳或縮放後放開，不算點擊區塊
        onClickCapture: (event) => {
          if (dragged.current > 6) event.stopPropagation()
        },
      }
    : {}

  const interactive = (country) => ({
    role: 'button',
    tabIndex: zoomed ? -1 : 0,
    'aria-label': `${country.name}，${stats[country.code].departed ? '已出發' : '存錢中'}，放大查看城市`,
    className: `cursor-pointer outline-none transition-opacity hover:opacity-80 focus-visible:stroke-ink ${fillOf(stats[country.code])}`,
    onClick: () => onOpen(country.code),
    onPointerEnter: (event) => {
      onPrefetch(country.code)
      if (event.pointerType === 'mouse' && !zoomed) onSelect(country.code)
    },
    onPointerDown: () => onPrefetch(country.code),
    onFocus: () => onPrefetch(country.code),
    onKeyDown: activate(() => onOpen(country.code)),
  })

  // 城市光點：滑鼠移上或鍵盤聚焦時顯示「上海 · 已出發」，點一下放大到所屬國家
  const dotProps = (dot) => ({
    role: 'button',
    tabIndex: 0,
    'aria-label': `${dot.city}，已出發，放大查看${dot.country}`,
    className: 'cursor-pointer outline-none',
    onPointerEnter: (event) => {
      onPrefetch(dot.code)
      if (event.pointerType !== 'mouse') return
      setTip(dot)
      onSelect(dot.code)
    },
    onPointerDown: () => onPrefetch(dot.code),
    onPointerLeave: () => setTip(null),
    onFocus: () => {
      onPrefetch(dot.code)
      setTip(dot)
    },
    onBlur: () => setTip(null),
    onClick: () => {
      setTip(null)
      onOpen(dot.code)
    },
    onKeyDown: activate(() => {
      setTip(null)
      onOpen(dot.code)
    }),
  })

  const selectRegion = (index) => setPicked((current) => (current === index ? null : index))
  const cameraStyle = {
    transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.k})`,
    transformOrigin: '0 0',
    transition: camera.animate ? CAMERA_EASE : 'none',
  }
  const layerFade = `transition-opacity ease-out ${showLayer ? 'opacity-100 delay-150 duration-500' : 'pointer-events-none opacity-0 duration-300'}`

  // 微型或群島城市：畫面上太小時，在主要陸塊中心加光暈圓環與名牌
  const tiny = showLayer
    ? cities.flatMap((city) => {
        const regions = city.regions.map((index) => geometry[index]).filter(Boolean)
        if (regions.length === 0) return []
        const land = regions.reduce((sum, region) => sum + region.parts.reduce((total, part) => total + part.area, 0), 0)
        if (Math.sqrt(land) * camera.k >= TINY) return []
        const main = regions.reduce((largest, region) => (region.main.sphere > largest.main.sphere ? region : largest)).main
        return [{ ...city, at: project(camera, main.center) }]
      })
    : []
  const pickedRegion = picked !== null && showLayer ? geometry[picked] : null
  const dimmed = (country) => zoomed && country?.code !== focus

  return (
    <div className="relative size-full overflow-hidden">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        className={`block size-full select-none ${zoomed ? 'cursor-grab touch-none active:cursor-grabbing' : ''}`}
        role="group"
        aria-label={zoomed ? '城市與行政區地圖，可以拖曳或縮放查看細節' : '世界地圖，點亮的是你們存過錢或去過的國家，光點是去過的城市，點一下可以放大查看城市'}
        {...gesture}
      >
        <defs>
          <filter id="vj-city-shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="0.8" stdDeviation="1" floodColor="#96374f" floodOpacity="0.35" />
          </filter>
        </defs>
        <g style={cameraStyle}>
          <path d={OUTLINE} className="fill-white" />
          <path d={GRATICULE} fill="none" className="stroke-blush-100" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
          <g strokeWidth="0.5" strokeLinejoin="round" className="stroke-white">
            {PATHS.map(({ key, d, country }) =>
              unlocked(country) ? null : (
                <path key={key} d={d} vectorEffect="non-scaling-stroke" className={`fill-blush-200/70 transition-opacity duration-500 ${zoomed ? 'opacity-50' : ''}`} />
              ),
            )}
            {/* 點亮的國家畫在最上層，外框才不會被鄰國蓋住；特寫時該國改由城市界線接手 */}
            {PATHS.filter(({ country }) => unlocked(country)).map(({ key, d, country }) => {
              const active = (focus ?? selected) === country.code
              const replaced = showLayer && country.code === focus
              return (
                <path
                  key={key}
                  d={d}
                  strokeWidth={active ? 2 : 0.8}
                  vectorEffect="non-scaling-stroke"
                  {...interactive(country)}
                  className={`${interactive(country).className} duration-500 ${active ? 'stroke-rose-deeper' : 'stroke-white'} ${dimmed(country) ? 'opacity-40' : ''} ${
                    replaced ? 'pointer-events-none opacity-0' : ''
                  }`}
                />
              )
            })}
          </g>
          {/* 城市／行政區界線：淡粉底細邊框，跟著鏡頭柔和淡入 */}
          {layer && (
            <g strokeLinejoin="round" className={layerFade}>
              {geometry.map((region, index) =>
                layerStates[index] ? null : (
                  <path
                    key={index}
                    d={region.d}
                    vectorEffect="non-scaling-stroke"
                    strokeWidth={picked === index ? 1.6 : 0.6}
                    className={`cursor-pointer fill-blush-100 transition-colors hover:fill-blush-200 ${picked === index ? 'stroke-rose-deeper' : 'stroke-rose-deep/35'}`}
                    onClick={() => selectRegion(index)}
                  >
                    <title>{region.name}</title>
                  </path>
                ),
              )}
            </g>
          )}
          <path d={OUTLINE} fill="none" className="stroke-gold-light" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </g>
        {/* 已著色的城市：較高對比的外描邊＋微陰影。陰影套在鏡頭外層，才不會跟著放大 */}
        {layer && (
          <g filter="url(#vj-city-shadow)" className={layerFade}>
            <g style={cameraStyle} strokeLinejoin="round">
              {geometry.map((region, index) => {
                const state = layerStates[index]
                if (!state) return null
                return (
                  <path
                    key={index}
                    d={region.d}
                    role="button"
                    tabIndex={showLayer ? 0 : -1}
                    aria-label={`${region.name}，${state === 'departed' ? '已出發' : '存錢中'}`}
                    aria-pressed={picked === index}
                    vectorEffect="non-scaling-stroke"
                    strokeWidth={picked === index ? 2.4 : 1.4}
                    className={`cursor-pointer outline-none transition-opacity hover:opacity-90 focus-visible:stroke-ink ${state === 'departed' ? 'fill-rose-deep' : 'fill-amber'} ${
                      picked === index ? 'stroke-ink/70' : state === 'departed' ? 'stroke-rose-deeper' : 'stroke-amber-deep'
                    }`}
                    onClick={() => selectRegion(index)}
                    onKeyDown={activate(() => selectRegion(index))}
                  >
                    <title>{region.name}</title>
                  </path>
                )
              })}
            </g>
          </g>
        )}
        {/* 微型／群島城市的光暈定位圈，鏡頭停下來才出現 */}
        <g className={`pointer-events-none transition-opacity duration-300 ${moving ? 'opacity-0' : 'opacity-100'}`}>
          {tiny.map(({ key, state, at: [x, y] }) => (
            <g key={key}>
              <circle cx={x} cy={y} r="9" className={`animate-breathe [transform-box:fill-box] [transform-origin:center] ${state === 'departed' ? 'fill-blush-300' : 'fill-amber'}`} />
              <circle cx={x} cy={y} r="14" strokeWidth="1.6" strokeDasharray="3 2.5" className={RING[state]} />
            </g>
          ))}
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
                <circle cx={x} cy={y} r={active ? 5.5 : 4.5} strokeWidth="1.8" className={`stroke-white ${active ? 'fill-rose-deeper' : 'fill-rose-deep'}`} />
                <circle cx={x - 1.2} cy={y - 1.2} r="1.2" className="pointer-events-none fill-white/70" />
              </g>
            )
          })}
      </svg>
      {/* 微型城市的毛玻璃名牌 */}
      {tiny.map(({ key, label, state, at: [x, y] }) => (
        <p
          key={key}
          className={`pointer-events-none absolute flex -translate-y-1/2 items-center gap-1 rounded-full border border-white/70 bg-white/60 px-2 py-0.5 text-[0.6875rem] font-bold whitespace-nowrap shadow-card backdrop-blur-md transition-opacity duration-300 ${
            moving ? 'opacity-0' : 'opacity-100'
          } ${state === 'departed' ? 'text-rose-deeper' : 'text-amber-deep'}`}
          style={{ left: `calc(${percent(x, VIEW_WIDTH)} + 14px)`, top: percent(y, VIEW_HEIGHT) }}
        >
          <span aria-hidden="true" className={`size-1.5 rounded-full ${state === 'departed' ? 'bg-rose-deep' : 'bg-amber'}`} />
          {label}
        </p>
      ))}
      {!zoomed && tip && (
        <p
          className={`pointer-events-none absolute z-10 flex -translate-x-1/2 items-center gap-1 rounded-full border border-gold-light/70 bg-white/95 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-rose-deeper shadow-card ${
            tip.at[1] < VIEW_HEIGHT * 0.2 ? 'translate-y-3' : '-translate-y-[calc(100%+10px)]'
          }`}
          // 靠近左右邊緣時往內收，膠囊不會被裁掉
          style={{ left: `${Math.min(88, Math.max(12, (tip.at[0] / VIEW_WIDTH) * 100))}%`, top: percent(tip.at[1], VIEW_HEIGHT) }}
        >
          {tip.city} <span className="text-rose-deep">· 已出發 ✈️</span>
        </p>
      )}
      {zoomed && (
        <div className="absolute right-2 bottom-2 flex flex-col overflow-hidden rounded-2xl border border-gold-light/70 bg-white/85 shadow-card backdrop-blur-sm">
          {[
            ['放大地圖', '＋', () => glide(zoomAround(cameraRef.current, [VIEW_WIDTH / 2, (TOP + VIEW_HEIGHT) / 2], 1.8))],
            ['縮小地圖', '－', () => glide(zoomAround(cameraRef.current, [VIEW_WIDTH / 2, (TOP + VIEW_HEIGHT) / 2], 1 / 1.8))],
            ['回到原本視角', '⟲', () => glide(target)],
          ].map(([label, icon, action]) => (
            <button
              key={label}
              type="button"
              aria-label={label}
              title={label}
              className="flex size-9 items-center justify-center text-base font-bold text-rose-deep transition-colors not-last:border-b not-last:border-blush-100 hover:bg-blush-50"
              onClick={action}
            >
              {icon}
            </button>
          ))}
        </div>
      )}
      {pickedRegion && (
        <p className="pointer-events-none absolute top-2 right-2 flex max-w-[55%] items-center gap-1.5 rounded-full border border-gold-light/70 bg-white/90 px-3 py-1 text-xs font-medium text-rose-deeper shadow-card backdrop-blur-sm">
          <span className="truncate">{pickedRegion.name}</span>
          {layerStates[picked] && (
            <span className={`shrink-0 ${layerStates[picked] === 'departed' ? 'text-rose-deep' : 'text-amber-deep'}`}>{STATE_LABEL[layerStates[picked]]}</span>
          )}
        </p>
      )}
    </div>
  )
}
