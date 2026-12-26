import { geoArea, geoCentroid, geoDistance, geoEqualEarth, geoGraticule10, geoOrthographic, geoPath } from 'd3-geo'
import { useEffect, useMemo, useRef, useState } from 'react'
import { feature } from 'topojson-client'
import world from 'world-atlas/countries-110m.json'
import { cityPoint } from '../lib/cities.js'
import { COUNTRIES } from '../lib/countries.js'

// 世界地圖有兩種視角：可左右轉動的平面地圖（Equal Earth）與可任意轉動的地球儀（正射投影）。
// 投影的旋轉角度決定世界的哪一面朝向中央；放大、平移與國家特寫則由「相機」（平移＋縮放）負責。
// 點進國家時，同一段動畫先把國家轉到中央、同時推鏡放大，城市／行政區界線用同一個投影畫在同一層。
// 外框比例需與 CountryAtlas 的 MAP_ASPECT 一致。
const VIEW_WIDTH = 800
const VIEW_HEIGHT = 440
const ANTARCTICA = '010'
// 特寫時上方留給「返回世界地圖」按鈕與區塊名稱
const PAD = 18
const TOP = 52
const MAX_ZOOM = 4000
const CAMERA_MS = 600
// 已著色城市在畫面上小於這個大小（viewBox 單位）時，加上光暈圓環與名牌
const TINY = 30
// 拖曳超過 5px 算旋轉或平移，放開後不觸發點擊
const DRAG_THRESHOLD = 5
const MODE_KEY = 'vj_map_mode'
const NONE = []
// 模型大頭針的半徑與疊起來的距離（螢幕像素）
const PIN_SIZE = 21
const PIN_GAP = 38
// 有大頭針時最多放大幾倍，夠把上海和蘇州分開
const PIN_ZOOM = 40

const shapes = feature(world, world.objects.countries).features.filter((shape) => shape.id !== ANTARCTICA)
const LAND = { type: 'FeatureCollection', features: shapes }
const byNumeric = new Map(COUNTRIES.map((country) => [country.numeric, country]))
const polygonsOf = (geometry) => (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates)
const GRATICULE = geoGraticule10()
const SPHERE = { type: 'Sphere' }

// 平面地圖的比例沿用整個世界剛好塞滿寬度的大小
const FLAT_SCALE = geoEqualEarth().fitExtent(
  [
    [6, 6],
    [VIEW_WIDTH - 6, VIEW_HEIGHT - 6],
  ],
  LAND,
).scale()
const GLOBE_RADIUS = VIEW_HEIGHT / 2 - 8

function makeProjection(mode, [lambda, phi]) {
  if (mode === 'globe') return geoOrthographic().scale(GLOBE_RADIUS).translate([VIEW_WIDTH / 2, VIEW_HEIGHT / 2]).rotate([lambda, phi]).clipAngle(90)
  return geoEqualEarth().scale(FLAT_SCALE).translate([VIEW_WIDTH / 2, VIEW_HEIGHT / 2]).rotate([lambda, 0])
}

// 平面地圖預設拉近，讓陸地上下撐滿畫面（左右可以轉動，不怕被裁掉）；地球儀則完整呈現
const FLAT_LAND = geoPath(makeProjection('flat', [0, 0])).bounds(LAND)
const FLAT_ZOOM = Math.min(1.6, (VIEW_HEIGHT - 12) / (FLAT_LAND[1][1] - FLAT_LAND[0][1]))
function worldCamera(mode) {
  if (mode === 'globe') return { x: 0, y: 0, k: 1 }
  const centerY = (FLAT_LAND[0][1] + FLAT_LAND[1][1]) / 2
  return { k: FLAT_ZOOM, x: VIEW_WIDTH / 2 - FLAT_ZOOM * (VIEW_WIDTH / 2), y: VIEW_HEIGHT / 2 - FLAT_ZOOM * centerY }
}

// 標記點放在最大那塊陸地的中心，例如法國不會被海外領地拉偏
function mainland(shape) {
  if (shape.geometry.type !== 'MultiPolygon') return shape
  const parts = shape.geometry.coordinates.map((coordinates) => ({ type: 'Polygon', coordinates }))
  return parts.reduce((largest, part) => (geoArea(part) > geoArea(largest) ? part : largest))
}
const SHAPES = shapes.map((shape, index) => ({ key: shape.id ?? `x${index}`, shape, country: byNumeric.get(shape.id) }))
// 各國中心的經緯度：國界資料的主體中心，畫不出國界的小地區用 point
const CENTERS = new Map([
  ...shapes.filter((shape) => byNumeric.has(shape.id)).map((shape) => [byNumeric.get(shape.id).code, geoCentroid(mainland(shape))]),
  ...COUNTRIES.filter((country) => country.point).map((country) => [country.code, country.point]),
])
// 世界地圖資料畫不出國界的小地區（香港、澳門、新加坡等），用一小塊圓形版圖代替，同樣填色、呼吸與點擊
const ISLETS = COUNTRIES.filter((country) => country.point && !shapes.some((shape) => byNumeric.get(shape.id) === country))

// 預設轉到點亮國家的中間（例如以亞洲為中心）；沒有點亮的國家時以台灣附近為中心
function homeRotation(stats) {
  const points = Object.values(stats)
    .filter((stat) => stat.unlocked)
    .map((stat) => CENTERS.get(stat.country.code))
    .filter(Boolean)
  if (points.length === 0) return [-121, -24]
  const x = points.reduce((sum, [lon]) => sum + Math.cos((lon * Math.PI) / 180), 0)
  const y = points.reduce((sum, [lon]) => sum + Math.sin((lon * Math.PI) / 180), 0)
  const lon = (Math.atan2(y, x) * 180) / Math.PI
  const lat = points.reduce((sum, [, value]) => sum + value, 0) / points.length
  return [-lon, -Math.max(-60, Math.min(60, lat))]
}
// 收藏地圖一打開就看著模型最多的國家，模型不會剛好落在畫面兩端
function busiest(pins, stats) {
  const counts = {}
  for (const { code } of pins) if (stats[code]) counts[code] = (counts[code] ?? 0) + 1
  const [top] = Object.keys(counts).sort((a, b) => counts[b] - counts[a])
  return top ? { [top]: stats[top] } : stats
}
// 點進國家時，把國家轉到畫面中央
function facing(mode, code) {
  const [lon, lat] = CENTERS.get(code) ?? [0, 0]
  return mode === 'globe' ? [-lon, -lat] : [-lon, 0]
}

// 已出發目標的每一座城市都在城市座標畫光點；沒收錄座標的城市退回國家中心。同一個城市只畫一個。
function cityDots(stats) {
  const dots = new Map()
  for (const stat of Object.values(stats)) {
    const code = stat.country.code
    for (const trip of stat.trips) {
      if (!trip.departed) continue
      for (const city of trip.cities) {
        if (dots.has(`${code}:${city}`)) continue
        const at = cityPoint(code, city) ?? CENTERS.get(code)
        if (at) dots.set(`${code}:${city}`, { key: `${code}:${city}`, code, city, country: stat.country.name, at })
      }
    }
  }
  return [...dots.values()]
}

// 各區塊的界線與幾何資訊，同一份圖資在同一個投影下只算一次
const geometryCache = new WeakMap()
function regionGeometry(features, projection, projectionKey) {
  if (!geometryCache.has(features)) geometryCache.set(features, new Map())
  const byProjection = geometryCache.get(features)
  if (!byProjection.has(projectionKey)) {
    const path = geoPath(projection)
    // 城市界線會放大很多倍，座標保留較多小數
    const fine = geoPath(projection).digits(4)
    byProjection.set(
      projectionKey,
      features.map((item) => {
        const parts = polygonsOf(item.geometry).map((coordinates) => {
          const polygon = { type: 'Polygon', coordinates }
          return { polygon, sphere: geoArea(polygon), area: path.area(polygon), center: path.centroid(polygon) }
        })
        const main = parts.reduce((largest, part) => (part.sphere > largest.sphere ? part : largest), parts[0])
        return { d: fine(item), name: item.properties.n, outlying: Boolean(item.properties.o), parts, main }
      }),
    )
  }
  return byProjection.get(projectionKey)
}

// 取景範圍：指定的區塊一定入鏡；others 為 true 時其他區塊只取較大的陸塊，避免遠方小島或海外領地把畫面拉得太遠
function framedBounds(geometry, path, include, others) {
  const candidates = geometry.flatMap((region, index) => (include(index) || others ? region.parts.map((part) => ({ index, part })) : []))
  const counted = candidates.filter(({ index }) => include(index) || !geometry[index].outlying)
  const largest = Math.max(0, ...counted.map(({ part }) => part.sphere))
  const kept = counted.filter(({ part }) => part.sphere >= largest * 0.03)
  if (kept.length === 0) return null
  return path.bounds({ type: 'GeometryCollection', geometries: kept.map(({ part }) => part.polygon) })
}

function fit([[x0, y0], [x1, y1]]) {
  const width = Math.max(x1 - x0, 0.05)
  const height = Math.max(y1 - y0, 0.05)
  const k = Math.min(MAX_ZOOM, (VIEW_WIDTH - PAD * 2) / width, (VIEW_HEIGHT - TOP - PAD) / height)
  return { k, x: VIEW_WIDTH / 2 - k * ((x0 + x1) / 2), y: (TOP + VIEW_HEIGHT - PAD) / 2 - k * ((y0 + y1) / 2) }
}

// 國家特寫的鏡頭：有城市圖資時依行政區取景（已著色的一定入鏡），否則用世界地圖的國界
function countryCamera(code, projection, geometry, states) {
  const path = geoPath(projection)
  const bounds = geometry.length > 0 && framedBounds(geometry, path, (index) => Boolean(states[index]), true)
  if (bounds) return fit(bounds)
  const shape = shapes.find((item) => byNumeric.get(item.id)?.code === code)
  if (shape) return fit(path.bounds(mainland(shape)))
  const [x, y] = projection(CENTERS.get(code) ?? [0, 0])
  return fit([
    [x - 3, y - 3],
    [x + 3, y + 3],
  ])
}

// cubic-bezier(0.22, 1, 0.36, 1)：起步俐落、收尾柔和
function bezier(x1, y1, x2, y2) {
  const sample = (a, b, t) => 3 * a * (1 - t) ** 2 * t + 3 * b * (1 - t) * t ** 2 + t ** 3
  return (x) => {
    let low = 0
    let high = 1
    for (let i = 0; i < 24; i++) {
      const middle = (low + high) / 2
      if (sample(x1, x2, middle) < x) low = middle
      else high = middle
    }
    return sample(y1, y2, (low + high) / 2)
  }
}
const ease = bezier(0.22, 1, 0.36, 1)
// 相機以「畫面中心看著的位置」與對數倍率內插，放大縮小速度均勻
function between(from, to, t) {
  const center = (camera) => [(VIEW_WIDTH / 2 - camera.x) / camera.k, (VIEW_HEIGHT / 2 - camera.y) / camera.k]
  const [x0, y0] = center(from)
  const [x1, y1] = center(to)
  const k = from.k * (to.k / from.k) ** t
  return { k, x: VIEW_WIDTH / 2 - k * (x0 + (x1 - x0) * t), y: VIEW_HEIGHT / 2 - k * (y0 + (y1 - y0) * t) }
}
// 經度走最短的方向
function turn([l0, p0], [l1, p1], t) {
  const delta = ((((l1 - l0) % 360) + 540) % 360) - 180
  return [l0 + delta * t, p0 + (p1 - p0) * t]
}
const sameRotation = (a, b) => Boolean(a && b) && Math.abs(((((a[0] - b[0]) % 360) + 540) % 360) - 180) < 0.01 && Math.abs(a[1] - b[1]) < 0.01

// 國家狀態：已出發為莓果紅、只在存錢中為暖琥珀金；有存錢中的目標（包含去過後再次存錢）時整塊版圖柔和呼吸
const fillOf = (stat) => (stat?.departed ? 'fill-map-departed text-map-departed' : 'fill-map-saving text-map-saving')
const breathing = (stat, zoomed) => (stat?.saving && !zoomed ? 'motion-safe:animate-country-breathe' : '')
const STATE_LABEL = { departed: '已出發 ✈️', saving: '存錢中 🐷' }
const RING = { departed: 'stroke-map-departed fill-map-departed/10', saving: 'stroke-map-saving fill-map-saving/15' }
const project = (camera, [x, y]) => [x * camera.k + camera.x, y * camera.k + camera.y]
const percent = (value, total) => `${(value / total) * 100}%`
const activate = (handler) => (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  handler()
}
const savedMode = () => {
  try {
    return localStorage.getItem(MODE_KEY) === 'globe' ? 'globe' : 'flat'
  } catch {
    return 'flat'
  }
}

// stats：各國狀態；focus：特寫中的國家；features／states：該國行政區與每塊的填色狀態；
// cities：已著色的城市 [{ key, label, state, regions }]；focusCity：要飛躍聚焦的城市 key。
// 收藏櫃的地圖模式另外傳入 pins：[{ key, code, at, image, went }]，把模型釘在 at（沒有時為國家中心），
// 畫面上靠太近的疊成一個並標出數量，放大後自然分開；onPin(疊在一起的 key 清單)；pinned 為選中的 key；
// labelOf(國家) 與 title 取代「存錢中／已出發」的說明文字。
export default function WorldMap({ stats, selected, focus, features, states, cities, focusCity, onSelect, onOpen, onPrefetch, pins = NONE, pinned = NONE, onPin, labelOf, title }) {
  const svgRef = useRef(null)
  // 地圖框（含右下角按鈕與切換膠囊），滾輪在這個範圍內都用來縮放地圖
  const frameRef = useRef(null)
  const zoomed = Boolean(focus)
  const unlocked = (country) => country && stats[country.code]?.unlocked
  const dots = useMemo(() => cityDots(stats), [stats])
  const [tip, setTip] = useState(null)
  const [picked, setPicked] = useState(null)
  const [mode, setMode] = useState(savedMode)
  const [home] = useState(() => homeRotation(pins.length ? busiest(pins, stats) : stats))

  // 旋轉角度與相機。動畫與手勢都直接更新 ref，再同步到畫面
  const [rotation, setRotationState] = useState(() => (mode === 'globe' ? home : [home[0], 0]))
  const [camera, setCameraState] = useState(() => worldCamera(mode))
  const rotationRef = useRef(rotation)
  const cameraRef = useRef(camera)
  const setRotation = (next) => {
    rotationRef.current = next
    setRotationState(next)
  }
  const setCamera = (next) => {
    cameraRef.current = next
    setCameraState(next)
  }
  const [moving, setMoving] = useState(false)
  const frame = useRef(0)

  function stop() {
    cancelAnimationFrame(frame.current)
    setMoving(false)
  }
  // 同一段動畫同時轉動地球與推鏡：轉動在前 45% 完成，讓城市界線能及早淡入；相機全程平滑放大或縮回
  function animate({ camera: toCamera, rotation: toRotation, duration = CAMERA_MS }) {
    cancelAnimationFrame(frame.current)
    const fromCamera = cameraRef.current
    const fromRotation = rotationRef.current
    const turning = toRotation && !sameRotation(fromRotation, toRotation)
    const start = performance.now()
    setMoving(true)
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration)
      if (turning) setRotation(t >= 0.45 ? toRotation : turn(fromRotation, toRotation, ease(t / 0.45)))
      setCamera(t >= 1 ? toCamera : between(fromCamera, toCamera, ease(t)))
      if (t < 1) frame.current = requestAnimationFrame(step)
      else setMoving(false)
    }
    frame.current = requestAnimationFrame(step)
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const projection = useMemo(() => makeProjection(mode, rotation), [mode, rotation])
  const path = useMemo(() => geoPath(projection), [projection])
  const worldPaths = useMemo(() => SHAPES.map((item) => ({ ...item, d: path(item.shape) })), [path])
  const outline = useMemo(() => path(SPHERE), [path])
  const graticule = useMemo(() => path(GRATICULE), [path])
  // 地球儀背面的標記點不顯示
  const center = [-rotation[0], -rotation[1]]
  const visible = (point) => mode !== 'globe' || geoDistance(point, center) < Math.PI / 2 - 0.03

  // 國家特寫固定用「國家轉到中央」的投影
  const focusRotation = useMemo(() => (focus ? facing(mode, focus) : null), [mode, focus])
  const focusProjection = useMemo(() => (focusRotation ? makeProjection(mode, focusRotation) : null), [mode, focusRotation])

  // 返回世界地圖時，城市界線先留著淡出，鏡頭縮回後才移除
  const [layer, setLayer] = useState(null)
  useEffect(() => {
    if (focus && features.length > 0) {
      setLayer({ code: focus, features, states, projection: focusProjection, rotation: focusRotation, key: `${mode}:${focus}` })
      return
    }
    if (focus) {
      setLayer(null)
      return
    }
    const timer = setTimeout(() => setLayer(null), CAMERA_MS)
    return () => clearTimeout(timer)
  }, [focus, features, states, focusProjection, focusRotation, mode])
  const geometry = useMemo(() => (layer ? regionGeometry(layer.features, layer.projection, layer.key) : NONE), [layer])
  const layerStates = layer?.states ?? NONE
  const showLayer = zoomed && layer?.code === focus
  // 地球轉到定位後，城市界線才淡入
  const layerOn = showLayer && sameRotation(rotation, layer.rotation)

  // 鏡頭目標：全景、國家特寫，或聚焦某個城市
  const base = useMemo(
    () => (focus ? countryCamera(focus, focusProjection, showLayer ? geometry : NONE, layerStates) : worldCamera(mode)),
    [focus, focusProjection, showLayer, geometry, layerStates, mode],
  )
  const target = useMemo(() => {
    const city = focusCity && showLayer && cities.find((item) => item.key === focusCity)
    if (!city) return base
    const regions = new Set(city.regions)
    const bounds = framedBounds(geometry, geoPath(layer.projection), (index) => regions.has(index), false)
    return bounds ? fit(bounds) : base
  }, [focusCity, cities, showLayer, geometry, layer, base])
  useEffect(() => {
    animate({ camera: target, rotation: focusRotation })
  }, [target, focusRotation])
  useEffect(() => setPicked(null), [focus])

  function switchMode(next) {
    if (next === mode) return
    stop()
    try {
      localStorage.setItem(MODE_KEY, next)
    } catch {
      // 無痕模式等情況存不了，下次就用預設視角
    }
    const [lambda] = rotationRef.current
    setMode(next)
    setRotation(next === 'globe' ? [lambda, home[1]] : [lambda, 0])
    setCamera(worldCamera(next))
  }

  // 縮放：世界全景為預設的 1～8 倍（收藏地圖 40 倍），國家特寫為國家全貌的 0.6～40 倍
  const limitRef = useRef(base)
  useEffect(() => {
    limitRef.current = base
  })
  // 縮放中心固定在地圖框正中央（特寫時扣掉上方按鈕列），雙指、滾輪與＋／－都一樣，不隨手指或游標位置偏移
  function zoomCenter() {
    return [VIEW_WIDTH / 2, (zoomed ? TOP + VIEW_HEIGHT : VIEW_HEIGHT) / 2]
  }
  function zoomAround(current, factor) {
    const limit = limitRef.current
    const [low, high] = zoomed ? [limit.k * 0.6, limit.k * 40] : [limit.k, limit.k * (pins.length ? PIN_ZOOM : 8)]
    const k = Math.min(high, Math.max(low, current.k * factor))
    const ratio = k / current.k
    const [px, py] = zoomCenter()
    return contain({ k, x: px - (px - current.x) * ratio, y: py - (py - current.y) * ratio })
  }
  // 地圖不會被拖出框外：以「預設視角對著中心縮放」的位置為準，只允許放大多出來的範圍內移動。
  // 回到預設比例（或更小）時自動回到正中央。地球儀與平面地圖的左右由旋轉處理，不平移。
  function contain(camera) {
    const base = limitRef.current
    const [cx, cy] = zoomCenter()
    const ratio = camera.k / base.k
    const spare = Math.max(0, ratio - 1)
    const height = zoomed ? VIEW_HEIGHT - TOP : VIEW_HEIGHT
    const slackX = zoomed ? (spare * VIEW_WIDTH) / 2 : 0
    const slackY = zoomed || mode === 'flat' ? (spare * height) / 2 : 0
    const within = (value, center, slack) => Math.max(center - slack, Math.min(center + slack, value))
    return {
      k: camera.k,
      x: within(camera.x, cx - (cx - base.x) * ratio, slackX),
      y: within(camera.y, cy - (cy - base.y) * ratio, slackY),
    }
  }
  function toView(clientX, clientY) {
    const rect = svgRef.current.getBoundingClientRect()
    const scale = VIEW_WIDTH / rect.width
    return [(clientX - rect.left) * scale, (clientY - rect.top) * scale]
  }

  // 游標在地圖框內滾動滾輪時直接縮放地圖（全景與國家特寫都是），不捲動外層頁面；移出地圖框就恢復正常捲動。
  // 向上滾放大、向下滾縮小，以地圖框中心為準，倍率限制同 zoomAround。
  useEffect(() => {
    const frameElement = frameRef.current
    if (!frameElement) return
    function wheel(event) {
      event.preventDefault()
      event.stopPropagation()
      // 以行或頁為單位的滾輪換算成像素；觸控板雙指捏合（ctrlKey）的位移很小，放大靈敏度
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? VIEW_HEIGHT : 1
      const delta = Math.max(-120, Math.min(120, event.deltaY * unit))
      stop()
      setCamera(zoomAround(cameraRef.current, Math.exp(-delta * (event.ctrlKey ? 0.01 : 0.0015))))
    }
    // React 的 onWheel 是被動監聽，preventDefault 無效，改用非被動的原生監聽
    frameElement.addEventListener('wheel', wheel, { passive: false })
    return () => frameElement.removeEventListener('wheel', wheel)
  }, [zoomed, mode])

  // 手勢：全景時拖曳旋轉（平面地圖左右轉、放大後上下平移；地球儀任意轉動），特寫時拖曳平移（不出框）；兩指只縮放、不平移
  const pointers = useRef(new Map())
  const travelled = useRef(0)
  const release = (event) => pointers.current.delete(event.pointerId)
  function drag([dx, dy]) {
    const current = cameraRef.current
    if (zoomed) return setCamera(contain({ ...current, x: current.x + dx, y: current.y + dy }))
    const [lambda, phi] = rotationRef.current
    if (mode === 'globe') {
      // 地球表面跟著手指走：拖過一個半徑約轉 57 度
      const degrees = 180 / Math.PI / (GLOBE_RADIUS * current.k)
      return setRotation([lambda + dx * degrees, Math.max(-85, Math.min(85, phi - dy * degrees))])
    }
    setRotation([lambda + (dx / (FLAT_SCALE * current.k)) * (180 / Math.PI), 0])
    // 平面地圖上下只在放大後平移（範圍由 contain 限制），預設比例時世界剛好上下撐滿、固定置中
    setCamera(contain({ ...current, y: current.y + dy }))
  }
  const gesture = {
    onPointerDown: (event) => {
      event.stopPropagation()
      if (pointers.current.size === 0) travelled.current = 0
      pointers.current.set(event.pointerId, { view: toView(event.clientX, event.clientY), screen: [event.clientX, event.clientY] })
    },
    onPointerMove: (event) => {
      const previous = pointers.current.get(event.pointerId)
      if (!previous) return
      const before = [...pointers.current.values()].map(({ view }) => view)
      const next = { view: toView(event.clientX, event.clientY), screen: [event.clientX, event.clientY] }
      travelled.current += Math.hypot(next.screen[0] - previous.screen[0], next.screen[1] - previous.screen[1])
      pointers.current.set(event.pointerId, next)
      // 還沒超過門檻前不動地圖，短按點擊才不會晃動
      if (travelled.current < DRAG_THRESHOLD) return
      stop()
      const after = [...pointers.current.values()].map(({ view }) => view)
      if (after.length >= 2) {
        // 只看兩指距離的變化，兩指一起移動不會拖動地圖
        const distance = (points) => Math.hypot(points[0][0] - points[1][0], points[0][1] - points[1][1]) || 1
        setCamera(zoomAround(cameraRef.current, distance(after) / distance(before)))
        return
      }
      drag([next.view[0] - previous.view[0], next.view[1] - previous.view[1]])
    },
    onPointerUp: release,
    onPointerCancel: release,
    onPointerLeave: release,
    // 拖曳超過門檻後放開，不算點擊國家或區塊
    onClickCapture: (event) => {
      if (travelled.current >= DRAG_THRESHOLD) event.stopPropagation()
    },
  }

  const interactive = (country) => ({
    role: 'button',
    tabIndex: zoomed ? -1 : 0,
    'aria-label': labelOf?.(country) ?? `${country.name}，${stats[country.code].departed ? (stats[country.code].saving ? '已出發，正在存錢準備再次出發' : '已出發') : '存錢中'}，放大查看城市`,
    className: `cursor-pointer outline-none transition-opacity hover:opacity-80 focus-visible:stroke-ink ${fillOf(stats[country.code])} ${breathing(stats[country.code], zoomed)}`,
    onClick: () => onOpen(country.code),
    onPointerEnter: (event) => {
      onPrefetch(country.code)
      if (event.pointerType === 'mouse' && !zoomed && pointers.current.size === 0) onSelect(country.code)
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
      if (event.pointerType !== 'mouse' || pointers.current.size > 0) return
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
  const cameraStyle = { transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.k})`, transformOrigin: '0 0' }
  const layerFade = `transition-opacity ease-out ${layerOn ? 'opacity-100 duration-500' : 'pointer-events-none opacity-0 duration-300'}`
  const globe = mode === 'globe'

  // 微型或群島城市：畫面上太小時，在主要陸塊中心加光暈圓環與名牌
  const tiny = layerOn
    ? cities.flatMap((city) => {
        const regions = city.regions.map((index) => geometry[index]).filter(Boolean)
        if (regions.length === 0) return []
        const land = regions.reduce((sum, region) => sum + region.parts.reduce((total, part) => total + part.area, 0), 0)
        if (Math.sqrt(land) * camera.k >= TINY) return []
        const main = regions.reduce((largest, region) => (region.main.sphere > largest.main.sphere ? region : largest)).main
        return [{ ...city, at: project(camera, main.center) }]
      })
    : []
  const [width, setWidth] = useState(VIEW_WIDTH)
  useEffect(() => {
    if (!pins.length) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width || VIEW_WIDTH))
    observer.observe(svgRef.current)
    return () => observer.disconnect()
  }, [pins.length > 0])
  // 模型大頭針的大小以螢幕像素為準，手機上才不會縮得看不清楚
  const unit = VIEW_WIDTH / width
  const groups = []
  for (const pin of zoomed ? NONE : pins) {
    const place = pin.at ?? CENTERS.get(pin.code)
    if (!place || !visible(place)) continue
    const at = project(camera, projection(place))
    const near = groups.find((group) => Math.hypot(group.at[0] - at[0], group.at[1] - at[1]) < PIN_GAP * unit)
    if (near) near.pins.push(pin)
    else groups.push({ at, pins: [pin] })
  }
  // 點疊在一起的大頭針：轉過去並放大到剛好看得到這幾個地方，自然分開
  function pickPins(stack) {
    onPin(stack.map((pin) => pin.key))
    const places = stack.map((pin) => pin.at ?? CENTERS.get(pin.code))
    if (places.every((place) => geoDistance(place, places[0]) < 0.002)) return
    const [lon, lat] = geoCentroid({ type: 'MultiPoint', coordinates: places })
    const toRotation = globe ? [-lon, -lat] : [-lon, 0]
    const points = places.map(makeProjection(mode, toRotation))
    const span = (axis) => [Math.min(...points.map((point) => point[axis])), Math.max(...points.map((point) => point[axis]))]
    const [x0, x1] = span(0)
    const [y0, y1] = span(1)
    const [cx, cy] = zoomCenter()
    const k = Math.max(cameraRef.current.k, Math.min(limitRef.current.k * PIN_ZOOM, (VIEW_WIDTH * 0.5) / Math.max(x1 - x0, 0.05), (VIEW_HEIGHT * 0.4) / Math.max(y1 - y0, 0.05)))
    animate({ camera: contain({ k, x: cx - (k * (x0 + x1)) / 2, y: cy - (k * (y0 + y1)) / 2 }), rotation: toRotation })
  }
  const pickedRegion = picked !== null && layerOn ? geometry[picked] : null
  const dimmed = (country) => zoomed && country?.code !== focus
  const controls = [
    ['放大地圖', '＋', () => animate({ camera: zoomAround(cameraRef.current, 1.8), duration: 400 })],
    ['縮小地圖', '－', () => animate({ camera: zoomAround(cameraRef.current, 1 / 1.8), duration: 400 })],
    ['重設視角', '⟲', () => animate({ camera: target, rotation: zoomed ? focusRotation : globe ? home : [home[0], 0] })],
  ]
  const tipAt = tip && project(camera, projection(tip.at))
  // 手指在地圖上的操作全部交給地圖：特寫、地球儀，以及放大後的平面地圖（要能上下左右拖曳）。
  // 只有預設比例的平面地圖讓瀏覽器處理上下滑動，彈窗才捲得動；放大後若仍交給瀏覽器，上下拖曳會被搶走、地圖拖不動
  const grabbing = zoomed || globe || camera.k > base.k * 1.001

  return (
    <div ref={frameRef} data-no-swipe className="relative size-full overflow-hidden overscroll-contain">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        className={`block size-full select-none ${grabbing ? 'touch-none' : 'touch-pan-y'} cursor-grab active:cursor-grabbing`}
        role="group"
        aria-label={
          title ? title : zoomed
            ? '城市與行政區地圖，可以拖曳或縮放查看細節'
            : `世界${globe ? '地球儀' : '地圖'}，點亮的是你們存過錢或去過的國家，光點是去過的城市；拖曳可以轉動視角，點一下國家可以放大查看城市`
        }
        {...gesture}
      >
        <defs>
          <filter id="vj-city-shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="0.8" stdDeviation="1" floodColor="#96374f" floodOpacity="0.35" />
          </filter>
          {/* 地球儀的光澤：左上受光、邊緣帶一點粉色大氣 */}
          <radialGradient id="vj-globe-ocean" cx="38%" cy="32%" r="75%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="70%" stopColor="#fdf1f1" />
            <stop offset="100%" stopColor="#f6ccd1" />
          </radialGradient>
          <radialGradient id="vj-globe-shine" cx="34%" cy="28%" r="60%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
        </defs>
        <g style={cameraStyle}>
          {globe && <path d={outline} fill="none" className="stroke-blush-200/60" strokeWidth="10" vectorEffect="non-scaling-stroke" />}
          <path d={outline} fill={globe ? 'url(#vj-globe-ocean)' : undefined} className={globe ? '' : 'fill-white'} />
          <path d={graticule} fill="none" className="stroke-blush-100" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
          <g strokeWidth="0.5" strokeLinejoin="round" className="stroke-white">
            {worldPaths.map(({ key, d, country }) =>
              unlocked(country) || !d ? null : (
                <path key={key} d={d} vectorEffect="non-scaling-stroke" className={`fill-blush-200/70 transition-opacity duration-500 ${zoomed ? 'opacity-50' : ''}`} />
              ),
            )}
            {/* 點亮的國家畫在最上層，外框才不會被鄰國蓋住；特寫時該國改由城市界線接手 */}
            {worldPaths
              .filter(({ country, d }) => unlocked(country) && d)
              .map(({ key, d, country }) => {
                const active = (focus ?? selected) === country.code
                const replaced = layerOn && country.code === focus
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
          {/* 城市／行政區界線：淡粉底細邊框，地球轉到定位後柔和淡入 */}
          {layer && (
            <g strokeLinejoin="round" className={layerFade}>
              {geometry.map((region, index) =>
                layerStates[index] || !region.d ? null : (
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
          {globe ? (
            <path d={outline} fill="url(#vj-globe-shine)" className="pointer-events-none stroke-gold-light" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
          ) : (
            <path d={outline} fill="none" className="stroke-gold-light" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          )}
        </g>
        {/* 已著色的城市：較高對比的外描邊＋微陰影。陰影套在鏡頭外層，才不會跟著放大 */}
        {layer && (
          <g filter="url(#vj-city-shadow)" className={layerFade}>
            <g style={cameraStyle} strokeLinejoin="round">
              {geometry.map((region, index) => {
                const state = layerStates[index]
                if (!state || !region.d) return null
                return (
                  <path
                    key={index}
                    d={region.d}
                    role="button"
                    tabIndex={layerOn ? 0 : -1}
                    aria-label={`${region.name}，${state === 'departed' ? '已出發' : '存錢中'}`}
                    aria-pressed={picked === index}
                    vectorEffect="non-scaling-stroke"
                    strokeWidth={picked === index ? 2.4 : 1.4}
                    className={`cursor-pointer outline-none transition-opacity hover:opacity-90 focus-visible:stroke-ink ${state === 'departed' ? 'fill-map-departed' : 'fill-map-saving'} ${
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
              <circle cx={x} cy={y} r="9" className={`animate-breathe [transform-box:fill-box] [transform-origin:center] ${state === 'departed' ? 'fill-blush-300' : 'fill-map-saving'}`} />
              <circle cx={x} cy={y} r="14" strokeWidth="1.6" strokeDasharray="3 2.5" className={RING[state]} />
            </g>
          ))}
        </g>
        {/* 畫不出國界的小地區：一小塊圓形版圖，跟國家一樣填色與呼吸（不加白框標記）；放大時先收起 */}
        {!zoomed &&
          ISLETS.filter((country) => unlocked(country) && visible(country.point)).map((country) => {
            const [x, y] = project(camera, projection(country.point))
            return (
              <g key={country.code} {...interactive(country)}>
                <circle cx={x} cy={y} r="10" fill="transparent" />
                <circle
                  cx={x}
                  cy={y}
                  r={selected === country.code ? 4.5 : 3.5}
                  strokeWidth={selected === country.code ? 1.5 : 0}
                  className={`${fillOf(stats[country.code])} ${breathing(stats[country.code], zoomed)} stroke-rose-deeper`}
                />
              </g>
            )
          })}
        {/* 已去過的城市光點：柔和光暈＋呼吸動畫＋白框莓果紅圓點 */}
        {!zoomed &&
          dots
            .filter((dot) => visible(dot.at))
            .map((dot) => {
              const [x, y] = project(camera, projection(dot.at))
              const active = tip?.key === dot.key
              return (
                <g key={dot.key} {...dotProps(dot)}>
                  <circle cx={x} cy={y} r="12" fill="transparent" />
                  <circle cx={x} cy={y} r="7" className="animate-breathe fill-blush-300 [transform-box:fill-box] [transform-origin:center]" />
                  <circle cx={x} cy={y} r="7.5" className="fill-map-departed/15" />
                  <circle cx={x} cy={y} r={active ? 5.5 : 4.5} strokeWidth="1.8" className={`stroke-white ${active ? 'fill-rose-deeper' : 'fill-map-departed'}`} />
                  <circle cx={x - 1.2} cy={y - 1.2} r="1.2" className="pointer-events-none fill-white/70" />
                </g>
              )
            })}
        {/* 收藏的模型：白底圓形大頭針，外框分去過（莓果紅）與還在計畫（琥珀金） */}
        {groups.map(({ at: [x, y], pins: stack }) => {
          const went = stack.some((pin) => pin.went)
          const active = stack.some((pin) => pinned.includes(pin.key))
          return (
            <g
              key={stack[0].key}
              transform={`translate(${x} ${y}) scale(${unit})`}
              role="button"
              tabIndex={0}
              aria-label={`${stack[0].label}${stack.length > 1 ? `等 ${stack.length} 款模型` : ''}，${went ? '去過' : '計畫中'}`}
              aria-pressed={active}
              className="group cursor-pointer outline-none"
              onClick={() => pickPins(stack)}
              onKeyDown={activate(() => pickPins(stack))}
            >
              <circle r={PIN_SIZE + 3} className="fill-white/90" />
              <circle r={PIN_SIZE} strokeWidth={active ? 3.5 : 2} className={`fill-white group-focus-visible:stroke-ink ${went ? 'stroke-map-departed' : 'stroke-map-saving'}`} />
              <image href={stack[0].image} x={-PIN_SIZE + 2} y={-PIN_SIZE + 2} width={PIN_SIZE * 2 - 4} height={PIN_SIZE * 2 - 4} />
              {stack.length > 1 && (
                <g transform={`translate(${PIN_SIZE * 0.72} ${-PIN_SIZE * 0.72})`}>
                  <circle r="9" strokeWidth="1.5" className="fill-rose-deep stroke-white" />
                  <text textAnchor="middle" dominantBaseline="central" fontSize="10.5" fontWeight="700" className="fill-white">
                    {stack.length}
                  </text>
                </g>
              )}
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
          <span aria-hidden="true" className={`size-1.5 rounded-full ${state === 'departed' ? 'bg-map-departed' : 'bg-map-saving'}`} />
          {label}
        </p>
      ))}
      {!zoomed && tipAt && visible(tip.at) && (
        <p
          className={`pointer-events-none absolute z-10 flex -translate-x-1/2 items-center gap-1 rounded-full border border-gold-light/70 bg-white/95 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-rose-deeper shadow-card ${
            tipAt[1] < VIEW_HEIGHT * 0.2 ? 'translate-y-3' : '-translate-y-[calc(100%+10px)]'
          }`}
          // 靠近左右邊緣時往內收，膠囊不會被裁掉
          style={{ left: `${Math.min(88, Math.max(12, (tipAt[0] / VIEW_WIDTH) * 100))}%`, top: percent(tipAt[1], VIEW_HEIGHT) }}
        >
          {tip.city} <span className="text-rose-deep">· 已出發 ✈️</span>
        </p>
      )}
      {/* 平面／地球儀切換膠囊（特寫時收起，返回按鈕在同一個位置） */}
      {!zoomed && (
        <div role="group" aria-label="地圖視角" className="absolute top-2 left-2 flex rounded-full border border-gold-light/70 bg-white/85 p-0.5 shadow-card backdrop-blur-sm">
          {[
            ['flat', '平面'],
            ['globe', '地球儀'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              className={`min-h-7 rounded-full px-3 text-xs font-medium transition-colors ${mode === value ? 'bg-rose-deep text-white shadow-card' : 'text-rose-deep hover:bg-blush-50'}`}
              onClick={() => switchMode(value)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="absolute right-2 bottom-2 flex flex-col overflow-hidden rounded-2xl border border-gold-light/70 bg-white/85 shadow-card backdrop-blur-sm">
        {controls.map(([label, icon, action]) => (
          <button
            key={label}
            type="button"
            aria-label={label}
            title={label}
            className="flex size-8 items-center justify-center text-base font-bold text-rose-deep transition-colors not-last:border-b not-last:border-blush-100 hover:bg-blush-50 sm:size-9"
            onClick={action}
          >
            {icon}
          </button>
        ))}
      </div>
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
